import * as THREE from 'three';

/**
 * Renders population-averaged HCP1065 tractography streamlines in MNI152 2009 RAS
 * using standard DTI directionally-encoded color (DEC-RGB):
 *   Red   = |tx| (Left-Right / commissural)
 *   Green = |ty| (Anterior-Posterior / association)
 *   Blue  = |tz| (Superior-Inferior / projection)
 */
export class FiberTractRenderer {
  constructor(parentGroup) {
    this.group = new THREE.Group();
    this.group.name = 'hcp1065_fiber_tracts';
    this.group.visible = false;
    parentGroup.add(this.group);

    this.tractEntries = []; // { bundleId, part, lineObj, baseColor }
    this.meshesById = new Map();
    this.centroidsMap = {};
    this.provenance = null;
    this.hemiFilter = 'both';
    this.visible = false;
  }

  clear() {
    for (const child of [...this.group.children]) {
      this.group.remove(child);
    }
    for (const entry of this.tractEntries) {
      entry.lineObj.geometry.dispose();
      entry.lineObj.material.dispose();
    }
    this.tractEntries = [];
    this.meshesById.clear();
    this.centroidsMap = {};
    this.provenance = null;
  }

  loadFromBuffers(metaJson, arrayBuffer) {
    this.clear();
    if (!metaJson || !arrayBuffer) return;

    this.provenance = metaJson.provenance || null;
    const scale = typeof metaJson.scale === 'number' ? metaJson.scale : 0.01;
    const int16 = new Int16Array(arrayBuffer);

    for (const bundle of metaJson.bundles || []) {
      const bid = bundle.id;
      this.centroidsMap[bid] = {
        id: bid,
        name: bundle.name,
        atlas: 'HCP1065',
        ...(bundle.centroids || {}),
      };
      if (!this.meshesById.has(bid)) {
        this.meshesById.set(bid, []);
      }

      for (const part of bundle.parts || []) {
        const lengths = part.lengths || [];
        let totalSegments = 0;
        for (const len of lengths) {
          if (len >= 2) totalSegments += len - 1;
        }
        if (totalSegments === 0) continue;

        const positions = new Float32Array(totalSegments * 2 * 3);
        const colors = new Float32Array(totalSegments * 2 * 3);
        let pointCursor = part.pointOffset || 0;
        let writeIdx = 0;

        for (const len of lengths) {
          if (len < 2) {
            pointCursor += len;
            continue;
          }

          // Decode points in mm and compute smoothed per-vertex DTI DEC-RGB colors
          const pts = new Float32Array(len * 3);
          const ptColors = new Float32Array(len * 3);
          for (let k = 0; k < len; k++) {
            const src = (pointCursor + k) * 3;
            pts[k * 3] = int16[src] * scale;
            pts[k * 3 + 1] = int16[src + 1] * scale;
            pts[k * 3 + 2] = int16[src + 2] * scale;
          }

          for (let k = 0; k < len; k++) {
            const prev = Math.max(0, k - 1);
            const next = Math.min(len - 1, k + 1);
            const dx = pts[next * 3] - pts[prev * 3];
            const dy = pts[next * 3 + 1] - pts[prev * 3 + 1];
            const dz = pts[next * 3 + 2] - pts[prev * 3 + 2];
            const norm = Math.hypot(dx, dy, dz) || 1;
            const ax = Math.abs(dx) / norm;
            const ay = Math.abs(dy) / norm;
            const az = Math.abs(dz) / norm;

            ptColors[k * 3] = Math.min(1, Math.pow(ax, 0.78) * 1.08);
            ptColors[k * 3 + 1] = Math.min(1, Math.pow(ay, 0.78) * 1.08);
            ptColors[k * 3 + 2] = Math.min(1, Math.pow(az, 0.78) * 1.08);
          }

          for (let k = 0; k < len - 1; k++) {
            const a = k * 3;
            const b = (k + 1) * 3;
            positions[writeIdx] = pts[a];
            positions[writeIdx + 1] = pts[a + 1];
            positions[writeIdx + 2] = pts[a + 2];
            colors[writeIdx] = ptColors[a];
            colors[writeIdx + 1] = ptColors[a + 1];
            colors[writeIdx + 2] = ptColors[a + 2];

            positions[writeIdx + 3] = pts[b];
            positions[writeIdx + 4] = pts[b + 1];
            positions[writeIdx + 5] = pts[b + 2];
            colors[writeIdx + 3] = ptColors[b];
            colors[writeIdx + 4] = ptColors[b + 1];
            colors[writeIdx + 5] = ptColors[b + 2];
            writeIdx += 6;
          }

          pointCursor += len;
        }

        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geom.computeBoundingSphere();

        const mat = new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.86,
          depthWrite: false,
        });

        const lineObj = new THREE.LineSegments(geom, mat);
        lineObj.renderOrder = 0.42;
        lineObj.userData = {
          kind: 'tract',
          id: bid,
          name: bundle.name,
          atlas: 'HCP1065 · DTI-RGB',
          hemisphere: part.hemisphere,
        };

        this.group.add(lineObj);
        this.tractEntries.push({
          bundleId: bid,
          hemisphere: part.hemisphere,
          lineObj,
        });
        this.meshesById.get(bid).push(lineObj);
      }
    }

    this._syncVisibility();
  }

  _isHemiAllowed(hemi) {
    if (this.hemiFilter === 'both') return true;
    if (hemi === 'commissural') return true;
    return hemi === this.hemiFilter;
  }

  _syncVisibility() {
    this.group.visible = Boolean(this.visible);
    for (const entry of this.tractEntries) {
      entry.lineObj.visible = Boolean(this.visible) && this._isHemiAllowed(entry.hemisphere);
    }
  }

  setState({ visible = false, hemiFilter = 'both' } = {}) {
    this.visible = Boolean(visible);
    this.hemiFilter = hemiFilter || 'both';
    this._syncVisibility();
  }

  applyHighlight({ selectedId = null, hoveredId = null, highlightedIds = null, studyTargetId = null } = {}) {
    const activeTractIds = new Set();
    if (studyTargetId && this.meshesById.has(studyTargetId)) activeTractIds.add(studyTargetId);
    if (hoveredId && this.meshesById.has(hoveredId)) activeTractIds.add(hoveredId);
    if (selectedId && this.meshesById.has(selectedId)) activeTractIds.add(selectedId);
    if (highlightedIds) {
      for (const id of highlightedIds) {
        if (this.meshesById.has(id)) activeTractIds.add(id);
      }
    }

    const hasFocus = activeTractIds.size > 0;
    for (const entry of this.tractEntries) {
      const mat = entry.lineObj.material;
      const isFocused = activeTractIds.has(entry.bundleId);
      if (!hasFocus) {
        mat.opacity = 0.86;
        mat.depthWrite = false;
      } else if (isFocused) {
        mat.opacity = 0.98;
        mat.depthWrite = true;
      } else {
        mat.opacity = 0.09;
        mat.depthWrite = false;
      }
      mat.needsUpdate = true;
    }
  }

  getPickables() {
    if (!this.visible) return [];
    return this.tractEntries.filter((e) => e.lineObj.visible).map((e) => e.lineObj);
  }

  getCentroidsMap() {
    return this.centroidsMap;
  }

  getProvenance() {
    return this.provenance;
  }

  dispose() {
    this.clear();
  }
}
