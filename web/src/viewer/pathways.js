import * as THREE from 'three';
import { setMaterialVisualState } from './materials.js';

const MIDLINE_STRUCTURES = new Set(['raphe', 'pag', 'pituitary']);

function getAnchorVector(centroids, nodeId, hemi) {
  const entry = centroids[nodeId];
  if (!entry) return null;
  const coords = MIDLINE_STRUCTURES.has(nodeId) ? entry.center : entry[hemi];
  if (!coords) return null;
  return new THREE.Vector3(coords.x, coords.y, coords.z);
}

function buildCustomWaypoints(customWaypoints, hemi) {
  if (!Array.isArray(customWaypoints) || customWaypoints.length < 2) return null;
  const signX = hemi === 'left' ? -1 : 1;
  return customWaypoints.map(([absX, y, z]) => new THREE.Vector3(signX * Math.abs(absX), y, z));
}

/**
 * Create a longitudinal dashed alphaMap CanvasTexture in memory (no external asset needed).
 * White = opaque dash, dark gray = faint gap.
 */
function createDashedAlphaTexture(repeatCount) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 8;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#181818';
  ctx.fillRect(0, 0, 64, 8);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 36, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(8, repeatCount), 1);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Build curved CatmullRomCurve3 control points in RAS coordinates for a neural pathway,
 * adding subtle lateral/dorsal arching so parallel or cyclic segments remain distinct.
 */
function buildPathwayPoints(centroids, nodes, hemi, pathwayIndex) {
  const rawPoints = nodes
    .map((id) => getAnchorVector(centroids, id, hemi))
    .filter(Boolean);

  if (rawPoints.length < 2) return null;

  const isClosedLoop = nodes.length > 2 && nodes[0] === nodes[nodes.length - 1];
  const signX = hemi === 'left' ? -1 : 1;
  const controlPoints = [];

  for (let i = 0; i < rawPoints.length - 1; i++) {
    const start = rawPoints[i];
    const end = rawPoints[i + 1];
    if (i === 0) {
      controlPoints.push(start.clone());
    }

    const chord = new THREE.Vector3().subVectors(end, start);
    const dist = chord.length();
    if (dist > 1e-3) {
      const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
      const archMag = Math.min(7.5, Math.max(2.2, dist * 0.11));
      const loopSign = isClosedLoop && i >= rawPoints.length / 2 ? -1 : 1;
      const spreadAngle = ((pathwayIndex % 5) - 2) * 0.35;

      const offset = new THREE.Vector3(
        signX * Math.cos(spreadAngle) * 0.55 * loopSign,
        Math.sin(spreadAngle) * 0.45,
        (0.85 + 0.15 * Math.cos(pathwayIndex)) * loopSign
      )
        .normalize()
        .multiplyScalar(archMag);

      mid.add(offset);
      controlPoints.push(mid);
    }

    controlPoints.push(end.clone());
  }

  return controlPoints;
}

/**
 * Manages 3D neural pathway tubes (CatmullRomCurve3 + TubeGeometry)
 * with Hyperactive (↑) vs Hypoactive (↓) visual encoding and directional animated particles.
 */
export class PathwayRenderer {
  constructor(parentGroup) {
    this.group = new THREE.Group();
    this.group.name = 'neural_pathways_group';
    parentGroup.add(this.group);

    this.tubeMeshes = [];
    this.particles = [];
    this.textures = [];
    this.hemiFilter = 'both';
    this.activeClipPlane = null;
    this.elapsed = 0;
    this._lastSubmodule = null;
    this._lastCentroids = null;
    this._lastPalette = null;
    this.pathwayOverrides = new Map();
  }

  clear() {
    for (const child of [...this.group.children]) {
      this.group.remove(child);
    }
    for (const mesh of this.tubeMeshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    for (const p of this.particles) {
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    for (const tex of this.textures) {
      tex.dispose();
    }
    this.tubeMeshes = [];
    this.particles = [];
    this.textures = [];
  }

  setSubmodule(submodule, centroids, palette, overridesMap = null) {
    this.clear();
    this._lastSubmodule = submodule || null;
    this._lastCentroids = centroids || null;
    this._lastPalette = palette || null;
    this.pathwayOverrides = overridesMap ? new Map(overridesMap) : new Map();

    if (!submodule || !Array.isArray(submodule.pathways)) return;

    submodule.pathways.forEach((pathway, pathwayIndex) => {
      const hex = palette?.[pathway.type] || '#38bdf8';
      const color = new THREE.Color(hex);
      const basalActivity = pathway.activity || 'normal';
      const override = this.pathwayOverrides.get(pathway.name) || null;
      const activity = override?.newActivity || basalActivity;
      const particleColor = color.clone().lerp(new THREE.Color(0xffffff), activity === 'hyper' ? 0.65 : 0.35);

      const hasLateralNodes =
        pathway.bilateral === false
          ? false
          : pathway.nodes.some((id) => !MIDLINE_STRUCTURES.has(id));
      const hemis = hasLateralNodes ? ['left', 'right'] : ['left'];

      for (const hemi of hemis) {
        const pts = pathway.customWaypoints
          ? buildCustomWaypoints(pathway.customWaypoints, hemi)
          : buildPathwayPoints(centroids, pathway.nodes, hemi, pathwayIndex);
        if (!pts || pts.length < 2) continue;

        const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
        const curveLen = curve.getLength();
        const tubularSegments = Math.min(140, Math.max(36, Math.round(curveLen * 1.4)));

        // Visual encoding for Hyper (↑) vs Hypo (↓) vs Normal (•)
        let tubeRadius = 0.85;
        let baseEmissive = 0.44;
        let tubeTransparent = false;
        let tubeOpacity = 1.0;
        let tubeDepthWrite = true;
        let tubeRenderOrder = 0;
        let alphaMap = null;
        let particleRadius = 1.25;
        let particleCount = Math.min(6, Math.max(3, Math.round(curveLen / 30)));
        let speedMultiplier = 1.0;

        if (activity === 'hyper') {
          tubeRadius = 1.24;
          baseEmissive = 0.82;
          particleRadius = 1.56;
          particleCount = Math.min(9, Math.max(5, Math.round(curveLen / 20)));
          speedMultiplier = 1.85;
        } else if (activity === 'hypo') {
          tubeRadius = 0.52;
          baseEmissive = 0.22;
          tubeTransparent = true;
          tubeOpacity = 0.62;
          tubeDepthWrite = false;
          tubeRenderOrder = 0.25;
          alphaMap = createDashedAlphaTexture(Math.round(curveLen / 7.5));
          this.textures.push(alphaMap);
          particleRadius = 0.92;
          particleCount = Math.min(3, Math.max(2, Math.round(curveLen / 55)));
          speedMultiplier = 0.38;
        }

        const tubeGeo = new THREE.TubeGeometry(curve, tubularSegments, tubeRadius, 10, false);
        const tubeMat = new THREE.MeshStandardMaterial({
          color,
          emissive: color.clone(),
          emissiveIntensity: baseEmissive,
          roughness: 0.28,
          metalness: 0.1,
          transparent: tubeTransparent,
          opacity: tubeOpacity,
          depthWrite: tubeDepthWrite,
          alphaMap,
        });
        tubeMat.userData.baseEmissiveIntensity = baseEmissive;
        tubeMat.userData.baseTransparent = tubeTransparent;
        tubeMat.userData.baseOpacity = tubeOpacity;
        tubeMat.userData.baseDepthWrite = tubeDepthWrite;

        const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
        tubeMesh.renderOrder = tubeRenderOrder;
        tubeMesh.userData = {
          kind: 'pathway',
          pathwayIndex,
          name: pathway.name,
          pathwayType: pathway.type,
          basalActivity,
          activity,
          effectLabel: override?.effectLabel || null,
          nodes: pathway.nodes,
          hemisphere: hasLateralNodes ? hemi : 'bilateral',
          colorHex: hex,
        };

        this.group.add(tubeMesh);
        this.tubeMeshes.push(tubeMesh);

        const baseSpeed = Math.min(0.45, Math.max(0.18, 32 / Math.max(curveLen, 20)));
        const speed = baseSpeed * speedMultiplier;
        const pGeo = new THREE.SphereGeometry(particleRadius, 10, 10);

        for (let k = 0; k < particleCount; k++) {
          const pMat = new THREE.MeshBasicMaterial({
            color: particleColor,
            transparent: activity === 'hypo',
            opacity: activity === 'hypo' ? 0.65 : 1.0,
          });
          const pMesh = new THREE.Mesh(pGeo, pMat);
          pMesh.renderOrder = 0;
          const phaseOffset = k / particleCount;
          pMesh.position.copy(curve.getPointAt(phaseOffset));
          this.group.add(pMesh);
          this.particles.push({
            mesh: pMesh,
            curve,
            phaseOffset,
            speed,
            pathwayIndex,
            hemisphere: tubeMesh.userData.hemisphere,
            baseOpacity: activity === 'hypo' ? 0.65 : 1.0,
          });
        }
      }
    });

    this._applyHemisphereFilter();
    if (this.activeClipPlane) {
      this.setClippingPlane(this.activeClipPlane);
    }
  }

  setPathwayOverrides(overridesMap = null) {
    if (!this._lastSubmodule) return;
    this.setSubmodule(this._lastSubmodule, this._lastCentroids, this._lastPalette, overridesMap);
  }

  setHemisphereFilter(hemi) {
    this.hemiFilter = hemi;
    this._applyHemisphereFilter();
    if (this.activeClipPlane) {
      this.setClippingPlane(this.activeClipPlane);
    }
  }

  setClippingPlane(planeOrNull) {
    this.activeClipPlane = planeOrNull || null;
    const planes = planeOrNull ? [planeOrNull] : [];
    for (const mesh of this.tubeMeshes) {
      mesh.material.clippingPlanes = planes;
      mesh.material.side = planeOrNull ? THREE.DoubleSide : THREE.FrontSide;
      mesh.material.needsUpdate = true;
    }
    for (const p of this.particles) {
      p.mesh.material.clippingPlanes = planes;
      p.mesh.material.needsUpdate = true;
    }
  }

  _isHemiVisible(itemHemi) {
    if (this.hemiFilter === 'both') return true;
    if (itemHemi === 'bilateral') return true;
    return itemHemi === this.hemiFilter;
  }

  _applyHemisphereFilter() {
    for (const mesh of this.tubeMeshes) {
      mesh.visible = this._isHemiVisible(mesh.userData.hemisphere);
    }
    for (const p of this.particles) {
      p.mesh.visible = this._isHemiVisible(p.hemisphere);
    }
  }

  /**
   * Apply Cross-Highlighting: keep matching pathwayIndices highlighted/default and ghost others.
   * Pass null to restore all pathways to default.
   */
  applyCrossHighlight(focusedIndices, selectedIndex = null, hoveredIndex = null) {
    const isolateSelected = selectedIndex !== null && selectedIndex !== undefined;

    for (const mesh of this.tubeMeshes) {
      const idx = mesh.userData.pathwayIndex;
      const hemiOk = this._isHemiVisible(mesh.userData.hemisphere);
      if (isolateSelected) {
        const match = idx === selectedIndex;
        mesh.visible = hemiOk && match;
        if (match) {
          setMaterialVisualState(mesh.material, 'selected');
        }
        continue;
      }

      mesh.visible = hemiOk;
      if (idx === hoveredIndex) {
        setMaterialVisualState(mesh.material, 'hovered');
      } else if (focusedIndices && !focusedIndices.has(idx)) {
        setMaterialVisualState(mesh.material, 'ghost');
      } else {
        setMaterialVisualState(mesh.material, 'default');
      }
    }

    for (const p of this.particles) {
      const hemiOk = this._isHemiVisible(p.hemisphere);
      if (isolateSelected) {
        const match = p.pathwayIndex === selectedIndex;
        p.mesh.visible = hemiOk && match;
        p.mesh.material.transparent = false;
        p.mesh.material.opacity = 1.0;
        continue;
      }

      p.mesh.visible = hemiOk;
      const isFocused = !focusedIndices || focusedIndices.has(p.pathwayIndex);
      p.mesh.material.transparent = !isFocused || p.baseOpacity < 1.0;
      p.mesh.material.opacity = isFocused ? p.baseOpacity : 0.12;
    }
  }

  setVisible(visible) {
    this.group.visible = visible;
  }

  getPickables() {
    if (!this.group.visible) return [];
    return this.tubeMeshes.filter((m) => m.visible);
  }

  update(dt) {
    if (!this.group.visible) return;
    this.elapsed += dt;

    for (const mesh of this.tubeMeshes) {
      if (!mesh.visible) continue;
      if (
        mesh.userData.activity === 'hyper' &&
        (mesh.material.userData.currentVisualState ?? 'default') === 'default'
      ) {
        mesh.material.emissiveIntensity = 0.72 + 0.22 * Math.sin(this.elapsed * 4.5 + mesh.userData.pathwayIndex);
      }
    }

    for (const item of this.particles) {
      if (!item.mesh.visible) continue;
      const t = (item.phaseOffset + this.elapsed * item.speed) % 1.0;
      item.mesh.position.copy(item.curve.getPointAt(t));
    }
  }
}
