import * as THREE from 'three';
import { AtlasViewer } from '../../web/src/viewer/AtlasViewer.js';
import { mriDataLoader } from '../../web/src/viewer/MriDataLoader.js';
import { MriSplitView } from '../../web/src/ui/MriSplitView.js';
import {
  FROSTED_CORTICAL_IDS,
  STRUCTURE_COLORS,
  applyMaterialAlertPulse,
} from '../../web/src/viewer/materials.js';

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function smootherstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/**
 * Evaluates cubic-bezier(x1, y1, x2, y2) for t in [0, 1] via Newton-Raphson + bisection.
 */
function cubicBezier01(t, x1 = 0.22, y1 = 1.0, x2 = 0.36, y2 = 1.0) {
  const x = clamp(t, 0, 1);
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const sampleCurveX = (u) => ((3 * x1 - 3 * x2 + 1) * u + (3 * x2 - 6 * x1)) * u * u + 3 * x1 * u;
  const sampleCurveY = (u) => ((3 * y1 - 3 * y2 + 1) * u + (3 * y2 - 6 * y1)) * u * u + 3 * y1 * u;
  const sampleDerivX = (u) => (3 * (3 * x1 - 3 * x2 + 1) * u + 2 * (3 * x2 - 6 * x1)) * u + 3 * x1;

  let u = x;
  for (let i = 0; i < 6; i++) {
    const err = sampleCurveX(u) - x;
    if (Math.abs(err) < 1e-5) break;
    const d = sampleDerivX(u);
    if (Math.abs(d) < 1e-6) break;
    u = clamp(u - err / d, 0, 1);
  }
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 8; i++) {
    const val = sampleCurveX(u);
    if (Math.abs(val - x) < 1e-5) break;
    if (val < x) lo = u;
    else hi = u;
    u = 0.5 * (lo + hi);
  }
  return sampleCurveY(u);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function pulseScaleAt(dtPulse) {
  if (dtPulse < 0) return 1.0;
  if (dtPulse < 0.2) {
    return 1.0 + 0.07 * easeInOutCubic(dtPulse / 0.2);
  }
  if (dtPulse < 0.55) {
    return 1.07 - 0.05 * easeInOutCubic((dtPulse - 0.2) / 0.35);
  }
  return 1.02;
}

function hexIntToCss(hexInt) {
  return `#${(hexInt ?? 0x38bdf8).toString(16).padStart(6, '0')}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRichText(text) {
  let out = escapeHtml(text);
  out = out.replace(/\[\[color:(#[0-9a-fA-F]{6})\|([^\]]+)\]\]/g, (_, color, label) => {
    return `<mark style="color:${color}">${label}</mark>`;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}

export class ReelsDirector {
  constructor(domRefs) {
    this.dom = domRefs;
    this.episode = null;
    this.viewer = null;
    this.mriSplitView = null;
    this.mriMeta = null;
    this.mriCache = {
      sheets: new Map(),
      textures: new Map(),
      segData: null,
    };
    this.baseSubmodule = null;
    this.allPathways = [];
    this.currentShowBrainstem = false;
    this.activeSceneIndex = -1;
    this.activeSubtitleIndex = -1;
    this.totalDurationSec = 64;
    this._lastCamPose = null;
    this._shotStartPose = null;
    this._shotEndPose = null;
  }

  async init(episode) {
    this.episode = episode;
    this.totalDurationSec = Number(episode.durationSec) || 64;

    this.viewer = new AtlasViewer(this.dom.viewport3d);
    cancelAnimationFrame(this.viewer._rafId);
    this.viewer.controls.enableDamping = false;
    this.viewer.renderer.setPixelRatio(1);

    await this.viewer.load();
    cancelAnimationFrame(this.viewer._rafId);

    // Precompute RAS centroids on every structure mesh for in-place pulse scaling
    for (const mesh of this.viewer.structureMeshes) {
      const sid = mesh.userData?.id;
      const hemi = mesh.userData?.hemisphere;
      const entry = this.viewer.centroids?.[sid];
      let c = entry ? (hemi === 'left' ? entry.left : hemi === 'right' ? entry.right : entry.center) : null;
      if (c) {
        mesh.userData._centroidRas = new THREE.Vector3(c.x, c.y, c.z);
      } else {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        mesh.userData._centroidRas = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
      }
      mesh.userData._baseRenderOrder = FROSTED_CORTICAL_IDS.has(sid) ? 0.5 : 0;
    }

    // Preload axial T1 sheets, Three.js textures, and segmentation mask synchronously
    this.mriMeta = await mriDataLoader.getMeta();
    const axialMeta = this.mriMeta.planes.axial;
    const t1Files = axialMeta.files.t1 || [];
    await Promise.all(
      t1Files.map(async (_, pageIdx) => {
        const [img, tex] = await Promise.all([
          mriDataLoader.getSheetImage('t1', 'axial', pageIdx),
          mriDataLoader.getTexture('t1', 'axial', pageIdx),
        ]);
        this.mriCache.sheets.set(`t1:axial:${pageIdx}`, img);
        this.mriCache.textures.set(`t1:axial:${pageIdx}`, tex);
      })
    );
    this.mriCache.segData = await mriDataLoader.getSegmentationData('axial');

    this.mriSplitView = new MriSplitView(this.dom.mriSplitPane);
    this.mriSplitView.setShowContours(true);

    const baseSub = this._findSubmodule(episode.submoduleId);
    if (!baseSub) {
      throw new Error(`Submodule "${episode.submoduleId}" not found in problems_map.json`);
    }
    this.baseSubmodule = baseSub;
    this.allPathways = [
      ...(baseSub.pathways || []).map((p) => ({ ...p, nodes: [...p.nodes] })),
      ...(episode.extraPathways || []).map((p) => ({ ...p, nodes: [...p.nodes] })),
    ];

    this.viewer.setHemisphere('both');
    this.viewer.setLayerVisible('cortex', true);
    this.viewer.setLayerVisible('structures', true);
    this.viewer.setLayerVisible('pathways', true);

    this.renderAt(0);
  }

  _findSubmodule(subId) {
    for (const prob of this.viewer.problemsMap?.problems || []) {
      const sub = prob.submodules?.find((s) => s.id === subId);
      if (sub) return sub;
    }
    return null;
  }

  _buildFilteredIntervention(drugId, visibleStructsSet, suppressAlerts = false) {
    if (!drugId) return null;
    const list = this.viewer.pharmacology?.submodules?.[this.episode.submoduleId]?.interventions || [];
    const found = list.find((d) => d.id === drugId);
    if (!found) return null;

    return {
      ...found,
      primaryTargets: (found.primaryTargets || []).filter((id) => visibleStructsSet.has(id)),
      adverseAlerts: suppressAlerts
        ? []
        : (found.adverseAlerts || []).filter((al) => visibleStructsSet.has(al.structureId)),
    };
  }

  _applyBrainstemVisibility() {
    for (const mesh of this.viewer.brainstemRefMeshes) {
      mesh.visible = this.currentShowBrainstem;
    }
  }

  _resetStructureMeshesTransform() {
    for (const mesh of this.viewer.structureMeshes) {
      mesh.scale.setScalar(1);
      mesh.position.set(0, 0, 0);
      mesh.renderOrder = mesh.userData._baseRenderOrder ?? 0;
    }
  }

  _rasToWorld(rasArrOrVec) {
    const v = Array.isArray(rasArrOrVec)
      ? new THREE.Vector3(...rasArrOrVec)
      : rasArrOrVec.clone();
    this.viewer.brainRootGroup.updateMatrixWorld(true);
    return v.applyMatrix4(this.viewer.brainRootGroup.matrixWorld);
  }

  _resolveTargetWorld(poseSpec) {
    if (poseSpec.targetSid) {
      const entry = this.viewer.centroids?.[poseSpec.targetSid];
      const pt = entry?.center || entry?.left || entry?.right;
      if (pt) {
        return this._rasToWorld(new THREE.Vector3(pt.x, pt.y, pt.z));
      }
    }
    if (Array.isArray(poseSpec.targetRas)) {
      return this._rasToWorld(poseSpec.targetRas);
    }
    if (Array.isArray(poseSpec.targetWorld)) {
      return new THREE.Vector3(...poseSpec.targetWorld);
    }
    return new THREE.Vector3(0, -6, -8);
  }

  _normalizeCameraPose(poseSpec) {
    return {
      target: this._resolveTargetWorld(poseSpec),
      distance: Number(poseSpec.distance ?? 170),
      elevation: Number(poseSpec.elevation ?? 0.25),
      azimuth: Number(poseSpec.azimuth ?? -2.1),
      fov: Number(poseSpec.fov ?? 40),
    };
  }

  _applySceneConfig(scene) {
    const isMri = scene.layout === '3d-mri';
    this.dom.reelFrame.classList.toggle('mode-3d-mri', isMri);
    this.dom.reelFrame.classList.toggle('mode-3d-clean', !isMri);

    this.dom.mriDeckWrap.hidden = !isMri;
    this.mriSplitView.setVisible(isMri);
    this.viewer._onResize();

    this.dom.sceneBadge.textContent = scene.badge || `CENA ${this.activeSceneIndex + 1}`;
    this.dom.sceneBadge.className = 'scene-kicker';
    if (scene.badgeTone) {
      this.dom.sceneBadge.classList.add(`tone-${scene.badgeTone}`);
    }
    this.dom.sceneTitle.textContent = scene.title || '';

    this._resetStructureMeshesTransform();

    const visibleStructs = scene.visibleStructures || [];
    const visibleSet = new Set(visibleStructs);
    const visiblePwNames = new Set(scene.visiblePathways || []);

    const sceneSubmodule = {
      id: this.baseSubmodule.id,
      label: this.baseSubmodule.label,
      structures: [...visibleStructs],
      pathways: this.allPathways
        .filter((p) => visiblePwNames.has(p.name))
        .map((p) => ({ ...p, nodes: [...p.nodes] })),
    };

    this.viewer.setSubmodule(sceneSubmodule, { animateCamera: false });

    // Cache original speeds for deterministic pathway semantics
    for (const p of this.viewer.pathwayRenderer.particles) {
      p._baseSpeed = p.speed;
    }

    this.viewer.setLayerVisible('cortex', scene.showCortex ?? true);
    this.viewer.setLayerVisible('structures', scene.showStructures ?? true);
    this.viewer.setLayerVisible('pathways', sceneSubmodule.pathways.length > 0);
    this.viewer.setCortexOpacity(scene.cortexOpacity ?? 0.36);

    const defaultLabelMode = scene.progressiveDisclosure ? 'hover' : 'all';
    this.viewer.setLabelMode(scene.labelMode || defaultLabelMode);
    this.viewer.clearGuidedStepFocus();

    const intervention = this._buildFilteredIntervention(
      scene.interventionId,
      visibleSet,
      Boolean(scene.suppressAlerts)
    );
    this.viewer.setIntervention(intervention, { compareBasal: false });

    this.currentShowBrainstem =
      Boolean(scene.showBrainstem) || visibleSet.has('raphe') || visibleSet.has('lc');
    this._applyBrainstemVisibility();

    // Configure cinematic camera start & end poses
    if (scene.cameraSpec) {
      const spec = scene.cameraSpec;
      const endPose = this._normalizeCameraPose(spec.to || spec);
      let startPose;
      if (spec.from) {
        startPose = this._normalizeCameraPose(spec.from);
      } else if (spec.transitionType === 'tween' && this._lastCamPose) {
        startPose = {
          ...this._lastCamPose,
          target: this._lastCamPose.target.clone(),
        };
      } else {
        startPose = {
          ...endPose,
          target: endPose.target.clone(),
        };
      }
      this._shotStartPose = startPose;
      this._shotEndPose = endPose;
    } else {
      this._shotStartPose = null;
      this._shotEndPose = null;
    }

    if (isMri) {
      this._renderMriStructureChips(scene.mri?.highlightStructures || visibleStructs);
    } else {
      this.dom.mriStructuresBar.innerHTML = '';
    }
  }

  _setMeshHierarchyStyle(mesh, { opacity, emissiveIntensity, transparent, depthWrite, frostedScale, frostedHighlight, frostedMinAlpha }) {
    const mat = mesh.material;
    if (!mat) return;

    if (mat.userData?.isFrostedShader && mat.uniforms) {
      const wasTrans = mat.transparent;
      mat.uniforms.uOpacityScale.value = frostedScale;
      mat.uniforms.uHighlight.value = frostedHighlight;
      mat.uniforms.uMinAlpha.value = frostedMinAlpha;
      mat.transparent = transparent;
      mat.depthWrite = depthWrite;
      if (wasTrans !== transparent) mat.needsUpdate = true;
      return;
    }

    if ('emissiveIntensity' in mat) {
      const wasTrans = mat.transparent;
      mat.transparent = transparent;
      mat.opacity = opacity;
      mat.depthWrite = depthWrite;
      mat.emissiveIntensity = emissiveIntensity;
      if (wasTrans !== transparent) mat.needsUpdate = true;
    }
  }

  _applyProgressiveDisclosure(scene, t) {
    const highlights = scene.activeHighlights || [];
    const occluders = scene.occluderOpacity || {};

    const activeMap = new Map();
    const revealedSet = new Set();
    const labelIds = new Set();

    for (const h of highlights) {
      const start = h.startSec ?? scene.startSec;
      const end = h.endSec ?? scene.endSec;
      if (t >= start && t <= end) {
        activeMap.set(h.id, h);
      } else if (t > end) {
        revealedSet.add(h.id);
      }

      const lblRange = Array.isArray(h.labelSec) ? h.labelSec : [start, end];
      const isLast = lblRange[1] >= scene.endSec - 0.001;
      if (t >= lblRange[0] && (isLast ? t <= lblRange[1] : t < lblRange[1])) {
        labelIds.add(h.id);
      }
    }

    for (const mesh of this.viewer.structureMeshes) {
      if (!mesh.visible) continue;
      const sid = mesh.userData.id;
      const activeHit = activeMap.get(sid);
      const occCap = occluders[sid];

      if (activeHit) {
        const intensity = activeHit.intensity ?? 0.88;
        mesh.renderOrder = FROSTED_CORTICAL_IDS.has(sid) ? 0.5 : 0;
        this._setMeshHierarchyStyle(mesh, {
          opacity: 1.0,
          emissiveIntensity: intensity,
          transparent: FROSTED_CORTICAL_IDS.has(sid),
          depthWrite: !FROSTED_CORTICAL_IDS.has(sid),
          frostedScale: 1.25,
          frostedHighlight: 0.78,
          frostedMinAlpha: 0.76,
        });

        const s = pulseScaleAt(t - (activeHit.startSec ?? scene.startSec));
        const c = mesh.userData._centroidRas;
        mesh.scale.setScalar(s);
        mesh.position.set((1 - s) * c.x, (1 - s) * c.y, (1 - s) * c.z);
        continue;
      }

      // Reset scale/position when not actively pulsing
      mesh.scale.setScalar(1);
      mesh.position.set(0, 0, 0);

      if (occCap !== undefined) {
        mesh.renderOrder = 0.65;
        this._setMeshHierarchyStyle(mesh, {
          opacity: occCap,
          emissiveIntensity: 0.04,
          transparent: true,
          depthWrite: false,
          frostedScale: clamp(occCap / 0.55, 0.08, 0.45),
          frostedHighlight: 0.0,
          frostedMinAlpha: 0.0,
        });
      } else if (revealedSet.has(sid)) {
        mesh.renderOrder = mesh.userData._baseRenderOrder ?? 0;
        this._setMeshHierarchyStyle(mesh, {
          opacity: 0.78,
          emissiveIntensity: 0.24,
          transparent: true,
          depthWrite: !FROSTED_CORTICAL_IDS.has(sid),
          frostedScale: 0.68,
          frostedHighlight: 0.14,
          frostedMinAlpha: 0.0,
        });
      } else {
        // Ghost context until spoken
        mesh.renderOrder = 0.6;
        this._setMeshHierarchyStyle(mesh, {
          opacity: 0.14,
          emissiveIntensity: 0.08,
          transparent: true,
          depthWrite: false,
          frostedScale: 0.22,
          frostedHighlight: 0.0,
          frostedMinAlpha: 0.0,
        });
      }
    }

    return labelIds;
  }

  _applyPathwaySemantics(scene, t) {
    const sem = scene.pathwaySemantics;
    const pr = this.viewer.pathwayRenderer;
    if (!sem) {
      pr.elapsed = t;
      pr.update(0);
      return;
    }

    const mode = sem.mode;
    let speedScaleByIdx = new Map();

    if (mode === 'hyper_loop') {
      for (const mesh of pr.tubeMeshes) {
        mesh.material.emissiveIntensity = 0.86 + 0.26 * Math.sin(t * 7.2 + mesh.userData.pathwayIndex);
        speedScaleByIdx.set(mesh.userData.pathwayIndex, 1.35);
      }
    } else if (mode === 'hypo_sputter') {
      const flicker = Math.pow(0.5 + 0.5 * Math.sin(t * 10.5) * Math.cos(t * 3.7), 2);
      for (const mesh of pr.tubeMeshes) {
        mesh.material.transparent = true;
        mesh.material.opacity = 0.16 + 0.38 * flicker;
        mesh.material.emissiveIntensity = 0.22;
        speedScaleByIdx.set(mesh.userData.pathwayIndex, 0.55);
      }
    } else if (mode === 'serotonin_restore') {
      const gStart = sem.growStartSec ?? scene.startSec;
      const gEnd = sem.growEndSec ?? scene.endSec;
      const g = smootherstep((t - gStart) / Math.max(0.01, gEnd - gStart));

      for (const mesh of pr.tubeMeshes) {
        if (mesh.userData.pathwayType === 'serotonin') {
          mesh.material.transparent = true;
          mesh.material.opacity = lerp(0.32, 1.0, g);
          mesh.material.emissiveIntensity = lerp(0.24, 0.96, g);
          speedScaleByIdx.set(mesh.userData.pathwayIndex, lerp(0.65, 1.35, g));
        } else {
          // Calming down hyperactive CSTC pathway as 5-HT rises
          mesh.material.transparent = true;
          mesh.material.opacity = lerp(0.95, 0.42, g);
          mesh.material.emissiveIntensity = lerp(0.9, 0.22, g);
          speedScaleByIdx.set(mesh.userData.pathwayIndex, lerp(1.25, 0.45, g));
        }
      }
    }

    for (const p of pr.particles) {
      if (!p.mesh.visible) continue;
      const speedScale = speedScaleByIdx.get(p.pathwayIndex) ?? 1.0;
      const effSpeed = (p._baseSpeed ?? p.speed) * speedScale;
      const tCurve = (p.phaseOffset + t * effSpeed) % 1.0;
      p.mesh.position.copy(p.curve.getPointAt(tCurve));

      if (mode === 'hypo_sputter') {
        p.mesh.material.transparent = true;
        p.mesh.material.opacity = Math.max(0.04, 0.85 * (1 - tCurve * 0.88));
      } else if (mode === 'serotonin_restore') {
        const gStart = sem.growStartSec ?? scene.startSec;
        const gEnd = sem.growEndSec ?? scene.endSec;
        const g = smootherstep((t - gStart) / Math.max(0.01, gEnd - gStart));
        const pwMesh = pr.tubeMeshes.find((m) => m.userData.pathwayIndex === p.pathwayIndex);
        p.mesh.material.transparent = true;
        p.mesh.material.opacity =
          pwMesh?.userData?.pathwayType === 'serotonin' ? lerp(0.45, 1.0, g) : lerp(1.0, 0.4, g);
      }
    }
  }

  _updateCamera(scene, u, t) {
    if (scene.cameraSpec && this._shotStartPose && this._shotEndPose) {
      const spec = scene.cameraSpec;
      const dur = Math.max(0.001, scene.endSec - scene.startSec);
      const transDur = spec.transitionType === 'tween' ? spec.transitionSec || dur : 0.001;
      const rawTrans = spec.transitionType === 'tween' ? clamp((t - scene.startSec) / transDur, 0, 1) : 1;
      const k = cubicBezier01(rawTrans, 0.22, 1.0, 0.36, 1.0);

      const s = this._shotStartPose;
      const e = this._shotEndPose;
      const target = new THREE.Vector3().lerpVectors(s.target, e.target, k);
      const dist = lerp(s.distance, e.distance, k);
      const elev = lerp(s.elevation, e.elevation, k);
      const microRad = ((spec.microOrbitDeg ?? 0) * Math.PI) / 180;
      const azim = lerp(s.azimuth, e.azimuth, k) + microRad * cubicBezier01(u, 0.22, 1.0, 0.36, 1.0);
      const fov = lerp(s.fov, e.fov, k);

      const cosE = Math.cos(elev);
      this.viewer.camera.position.set(
        target.x + dist * cosE * Math.cos(azim),
        target.y + dist * Math.sin(elev),
        target.z + dist * cosE * Math.sin(azim)
      );
      if (Math.abs(this.viewer.camera.fov - fov) > 0.01) {
        this.viewer.camera.fov = fov;
        this.viewer.camera.updateProjectionMatrix();
      }
      this.viewer.controls.target.copy(target);
      this.viewer.controls.update();

      this._lastCamPose = {
        target: target.clone(),
        distance: dist,
        elevation: elev,
        azimuth: azim,
        fov,
      };
      return;
    }

    // Legacy camera path (used by tag.json)
    const easedU = easeInOutCubic(u);
    const fromPos = new THREE.Vector3(...(scene.camera?.fromPos || [-175, 58, -170]));
    const toPos = new THREE.Vector3(...(scene.camera?.toPos || scene.camera?.fromPos || [-175, 58, -170]));
    const fromTarget = new THREE.Vector3(...(scene.camera?.fromTarget || [0, -6, -8]));
    const toTarget = new THREE.Vector3(...(scene.camera?.toTarget || scene.camera?.fromTarget || [0, -6, -8]));

    const pos = new THREE.Vector3().lerpVectors(fromPos, toPos, easedU);
    if (scene.camera?.arcHeight) {
      pos.y += Math.sin(u * Math.PI) * scene.camera.arcHeight;
    }
    const target = new THREE.Vector3().lerpVectors(fromTarget, toTarget, easedU);

    if (Math.abs(this.viewer.camera.fov - 42) > 0.01) {
      this.viewer.camera.fov = 42;
      this.viewer.camera.updateProjectionMatrix();
    }
    this.viewer.camera.position.copy(pos);
    this.viewer.controls.target.copy(target);
    this.viewer.controls.update();
  }

  _renderMriStructureChips(structureIds) {
    const chips = structureIds
      .map((sid) => {
        const name = this.viewer.centroids?.[sid]?.name || sid;
        const color = hexIntToCss(STRUCTURE_COLORS[sid]);
        return `<span class="mri-struct-chip"><span class="mri-struct-dot" style="background:${color}"></span>${escapeHtml(name)}</span>`;
      })
      .join('');
    this.dom.mriStructuresBar.innerHTML = chips;
  }

  _updateMriAtProgress(scene, easedU) {
    if (scene.layout !== '3d-mri' || !scene.mri) {
      this.viewer.setMriState({ modality: 'off' });
      return;
    }

    const plane = scene.mri.plane || 'axial';
    const planeMeta = this.mriMeta.planes[plane];
    const fromMm = scene.mri.fromMm ?? planeMeta.default_mm;
    const toMm = scene.mri.toMm ?? fromMm;
    const rawMm = Math.round(lerp(fromMm, toMm, easedU));
    const sliceMm = clamp(rawMm, planeMeta.min_mm, planeMeta.max_mm);
    const sliceIndex = sliceMm - planeMeta.min_mm;
    const { pageIndex, localIndex } = mriDataLoader.getPageAndLocalIndex(planeMeta, sliceIndex);

    const sheetImage = this.mriCache.sheets.get(`t1:${plane}:${pageIndex}`);
    const texture = this.mriCache.textures.get(`t1:${plane}:${pageIndex}`);

    this.viewer.setMriState({
      modality: 't1',
      plane,
      mode: 'split',
      planeMeta,
      sliceIndex,
      localIndex,
      sliceMm,
      texture,
      cutStructures: scene.mri.cutStructures ?? false,
      flipCut: false,
    });

    const activeIds = new Set(scene.mri.highlightStructures || scene.visibleStructures || []);
    this.mriSplitView.render({
      modality: 't1',
      plane,
      planeMeta,
      sliceIndex,
      localIndex,
      sliceMm,
      sheetImage,
      segData: this.mriCache.segData,
      segIds: this.mriMeta.seg_ids,
      activeStructureIds: activeIds,
      centroids: this.viewer.centroids,
      brightness: scene.mri.brightness ?? 1.12,
      contrast: scene.mri.contrast ?? 1.18,
    });
  }

  _updateSubtitles(scene, timeSec) {
    const subs = scene.subtitles || [];
    let subIdx = subs.findIndex((s) => timeSec >= s.startSec && timeSec < s.endSec);
    if (subIdx === -1 && subs.length > 0) {
      subIdx = timeSec >= subs[subs.length - 1].startSec ? subs.length - 1 : 0;
    }
    const subKey = `${this.activeSceneIndex}:${subIdx}`;
    if (this.activeSubtitleIndex === subKey || subIdx < 0) return;

    this.activeSubtitleIndex = subKey;
    const sub = subs[subIdx];
    this.dom.subtitleText.innerHTML = formatRichText(sub.text || '');
  }

  renderAt(timeSec) {
    if (!this.episode || !this.viewer) return;

    const t = clamp(timeSec, 0, this.totalDurationSec - 0.0001);
    const scenes = this.episode.scenes || [];
    let sceneIdx = scenes.findIndex((s) => t >= s.startSec && t < s.endSec);
    if (sceneIdx === -1) sceneIdx = scenes.length - 1;
    const scene = scenes[sceneIdx];

    if (sceneIdx !== this.activeSceneIndex) {
      this.activeSceneIndex = sceneIdx;
      this.activeSubtitleIndex = -1;
      this._applySceneConfig(scene);
    }

    const dur = Math.max(0.001, scene.endSec - scene.startSec);
    const u = clamp((t - scene.startSec) / dur, 0, 1);
    const easedU = easeInOutCubic(u);

    const totalPct = (clamp(timeSec, 0, this.totalDurationSec) / this.totalDurationSec) * 100;
    this.dom.reelProgressFill.style.width = `${totalPct.toFixed(2)}%`;

    this._updateCamera(scene, u, t);
    this._updateMriAtProgress(scene, easedU);
    this._applyBrainstemVisibility();

    let progressiveLabelIds = null;
    if (scene.progressiveDisclosure) {
      progressiveLabelIds = this._applyProgressiveDisclosure(scene, t);
    }

    this._applyPathwaySemantics(scene, t);

    const hasAlertAnimation = Boolean(
      this.viewer.activeIntervention &&
        !this.viewer.isComparingBasal &&
        this.viewer._alertMap.size > 0 &&
        this.viewer.layers.structures
    );
    this.viewer.alertHalosGroup.visible = hasAlertAnimation;
    if (hasAlertAnimation) {
      const pulse01 = 0.5 + 0.5 * Math.sin(t * 4.8);
      for (const mesh of this.viewer.structureMeshes) {
        if (!mesh.visible) continue;
        const alertInfo = this.viewer._alertMap.get(mesh.userData.id);
        if (alertInfo) {
          applyMaterialAlertPulse(mesh.material, alertInfo.severity, pulse01);
        }
      }
      for (const item of this.viewer._alertSprites) {
        item.sprite.visible = true;
        const s = item.baseScale * (0.9 + 0.24 * pulse01);
        item.sprite.scale.set(s, s, 1);
        item.sprite.material.opacity = 0.42 + 0.44 * pulse01;
      }
    }

    this.viewer.renderer.render(this.viewer.scene, this.viewer.camera);

    const { structureIds } = this.viewer._computeHighlightSets();
    this.viewer.labelOverlay.update({
      camera: this.viewer.camera,
      brainRootGroup: this.viewer.brainRootGroup,
      activeStructureIds: this.viewer.activeStructureIds,
      structuresVisible: this.viewer.layers.structures,
      hemiFilter: this.viewer.hemiFilter,
      selectedId: null,
      hoveredId: null,
      highlightedIds: scene.progressiveDisclosure ? progressiveLabelIds : structureIds,
      mriClipTest: null,
    });

    this._updateSubtitles(scene, t);
  }
}
