import * as THREE from 'three';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MIDLINE_STRUCTURES = new Set([
  'raphe',
  'pag',
  'pituitary',
  'acc',
  'vmpfc',
  'third_ventricle',
  'fourth_ventricle',
  'optic_chiasm',
  'sphenoid_sinus',
  'art_acoa',
  'art_basilar',
  'ven_sss',
  'ven_ssi',
  'ven_reto',
  'ven_confluencia',
  'ven_galeno',
  'r2_mesencefalo',
  'r2_ponte',
  'r2_bulbo',
]);

/**
 * 2D screen-space label manager with automatic vertical decluttering (collision avoidance)
 * and crisp SVG leader lines pointing to each structure's exact 3D RAS centroid.
 */
export class LabelOverlay {
  constructor(container) {
    this.container = container;
    this.mode = 'hover'; // 'hidden' | 'hover' | 'all'
    this.studyState = { active: false, targetId: null, revealedName: null, hideAllLabels: false };
    this.interventionAlerts = new Map(); // sid -> { severity, title }
    this.items = new Map(); // sid -> { sid, name, entry, badgeEl, lineEl, dotEl }

    this.root = document.createElement('div');
    this.root.className = 'label-overlay-root';

    this.svg = document.createElementNS(SVG_NS, 'svg');
    this.svg.setAttribute('class', 'label-leaders-svg');

    this.badgesLayer = document.createElement('div');
    this.badgesLayer.className = 'label-badges-layer';

    this.root.appendChild(this.svg);
    this.root.appendChild(this.badgesLayer);
    this.container.appendChild(this.root);

    this._tmpVec = new THREE.Vector3();
  }

  setMode(mode) {
    if (mode !== 'hidden' && mode !== 'hover' && mode !== 'all') return;
    this.mode = mode;
  }

  setStudyState({ active, targetId = null, revealedName = null, hideAllLabels = false } = {}) {
    this.studyState = {
      active: Boolean(active),
      targetId: targetId || null,
      revealedName: revealedName || null,
      hideAllLabels: Boolean(hideAllLabels),
    };
    if (!this.studyState.active) {
      for (const item of this.items.values()) {
        item.badgeEl.textContent = item.name;
        item.badgeEl.classList.remove('is-mystery');
      }
    }
  }

  setInterventionAlerts(alertsMapOrNull) {
    this.interventionAlerts = alertsMapOrNull ? new Map(alertsMapOrNull) : new Map();
    if (this.interventionAlerts.size === 0) {
      for (const item of this.items.values()) {
        item.badgeEl.classList.remove('is-alert-warning', 'is-alert-danger');
        item.lineEl.classList.remove('is-alert-warning', 'is-alert-danger');
        item.dotEl.classList.remove('is-alert-warning', 'is-alert-danger');
        if (!this.studyState.active) {
          item.badgeEl.textContent = item.name;
        }
      }
    }
  }

  registerCentroids(centroids) {
    this.clear();
    for (const [sid, entry] of Object.entries(centroids)) {
      if (sid === 'cortex_glass' || sid === 'brainstem_ref') continue;

      const badgeEl = document.createElement('div');
      badgeEl.className = 'brain-label-badge';
      badgeEl.textContent = entry.name;
      badgeEl.style.display = 'none';

      const lineEl = document.createElementNS(SVG_NS, 'polyline');
      lineEl.setAttribute('class', 'leader-line');
      lineEl.style.display = 'none';

      const dotEl = document.createElementNS(SVG_NS, 'circle');
      dotEl.setAttribute('class', 'leader-dot');
      dotEl.setAttribute('r', '2.6');
      dotEl.style.display = 'none';

      this.badgesLayer.appendChild(badgeEl);
      this.svg.appendChild(lineEl);
      this.svg.appendChild(dotEl);

      this.items.set(sid, { sid, name: entry.name, entry, badgeEl, lineEl, dotEl });
    }
  }

  clear() {
    this.badgesLayer.innerHTML = '';
    this.svg.innerHTML = '';
    this.items.clear();
  }

  _resolveAnchorRas(sid, entry, hemiFilter, cameraPos, balancedIndex) {
    if (hemiFilter === 'left') return entry.left;
    if (hemiFilter === 'right') return entry.right;
    if (MIDLINE_STRUCTURES.has(sid)) return entry.center || entry.right;

    // When viewing laterally in 'both' mode, anchor labels to the hemisphere facing the camera
    if (Math.abs(cameraPos.x) > 65) {
      return cameraPos.x < 0 ? entry.left : entry.right;
    }
    // From frontal/superior views, distribute bilateral labels evenly across left and right
    return balancedIndex % 2 === 0 ? entry.left : entry.right;
  }

  _relaxColumn(list, minY, maxY, minGap) {
    if (list.length === 0) return;
    list.sort((a, b) => a.ly - b.ly);

    list[0].ly = Math.max(minY, list[0].ly);
    for (let i = 1; i < list.length; i++) {
      list[i].ly = Math.max(list[i].ly, list[i - 1].ly + minGap);
    }

    const last = list.length - 1;
    list[last].ly = Math.min(maxY, list[last].ly);
    for (let i = last - 1; i >= 0; i--) {
      list[i].ly = Math.min(list[i].ly, list[i + 1].ly - minGap);
    }

    // Final safety clamp if many items are compressed
    if (list[0].ly < minY) {
      list[0].ly = minY;
      for (let i = 1; i < list.length; i++) {
        list[i].ly = Math.max(list[i].ly, list[i - 1].ly + Math.max(18, minGap - 3));
      }
    }
  }

  update({
    camera,
    brainRootGroup,
    activeStructureIds,
    structuresVisible,
    hemiFilter,
    selectedId,
    hoveredId,
    highlightedIds,
    mriClipTest = null,
    bottomObstructionPx = 0,
  }) {
    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;
    this.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

    if (!structuresVisible || (!this.studyState.active && this.mode === 'hidden')) {
      for (const item of this.items.values()) {
        item.badgeEl.style.display = 'none';
        item.lineEl.style.display = 'none';
        item.dotEl.style.display = 'none';
      }
      return;
    }

    // Determine which structures should display a label in current mode
    const visibleItems = [];
    let idxCounter = 0;

    for (const item of this.items.values()) {
      const { sid, entry } = item;
      const isActive = activeStructureIds.has(sid);
      const isFocused = sid === selectedId || sid === hoveredId || highlightedIds?.has(sid);
      const alertInfo = !this.studyState.active ? this.interventionAlerts.get(sid) || null : null;

      let show = false;
      if (this.studyState.active) {
        if (this.studyState.hideAllLabels) {
          show = Boolean(this.studyState.revealedName && this.studyState.targetId && sid === this.studyState.targetId);
          if (show) {
            item.badgeEl.textContent = this.studyState.revealedName;
            item.badgeEl.classList.remove('is-mystery');
          }
        } else {
          show = Boolean(this.studyState.targetId && sid === this.studyState.targetId);
          item.badgeEl.classList.remove('is-alert-warning', 'is-alert-danger');
          item.lineEl.classList.remove('is-alert-warning', 'is-alert-danger');
          item.dotEl.classList.remove('is-alert-warning', 'is-alert-danger');
          if (show) {
            const revealed = Boolean(this.studyState.revealedName);
            item.badgeEl.textContent = revealed ? this.studyState.revealedName : '???';
            item.badgeEl.classList.toggle('is-mystery', !revealed);
          }
        }
      } else {
        item.badgeEl.classList.remove('is-mystery');
        item.badgeEl.classList.toggle('is-alert-warning', alertInfo?.severity === 'warning');
        item.badgeEl.classList.toggle('is-alert-danger', alertInfo?.severity === 'danger');
        item.lineEl.classList.toggle('is-alert-warning', alertInfo?.severity === 'warning');
        item.lineEl.classList.toggle('is-alert-danger', alertInfo?.severity === 'danger');
        item.dotEl.classList.toggle('is-alert-warning', alertInfo?.severity === 'warning');
        item.dotEl.classList.toggle('is-alert-danger', alertInfo?.severity === 'danger');
        item.badgeEl.textContent = alertInfo ? `⚠ ${item.name}` : item.name;

        if (this.mode === 'all') {
          show = isActive;
        } else if (this.mode === 'hover') {
          show = isActive && (isFocused || Boolean(alertInfo));
        }
      }

      if (!show) {
        item.badgeEl.style.display = 'none';
        item.lineEl.style.display = 'none';
        item.dotEl.style.display = 'none';
        continue;
      }

      const anchorRas = this._resolveAnchorRas(sid, entry, hemiFilter, camera.position, idxCounter++);
      if (!anchorRas) {
        item.badgeEl.style.display = 'none';
        item.lineEl.style.display = 'none';
        item.dotEl.style.display = 'none';
        continue;
      }

      if (mriClipTest && !mriClipTest(anchorRas)) {
        item.badgeEl.style.display = 'none';
        item.lineEl.style.display = 'none';
        item.dotEl.style.display = 'none';
        continue;
      }

      this._tmpVec.set(anchorRas.x, anchorRas.y, anchorRas.z);
      this._tmpVec.applyMatrix4(brainRootGroup.matrixWorld);
      this._tmpVec.project(camera);

      if (this._tmpVec.z < -1 || this._tmpVec.z > 1) {
        item.badgeEl.style.display = 'none';
        item.lineEl.style.display = 'none';
        item.dotEl.style.display = 'none';
        continue;
      }

      const ax = (this._tmpVec.x * 0.5 + 0.5) * width;
      const ay = (-this._tmpVec.y * 0.5 + 0.5) * height;

      visibleItems.push({
        item,
        ax,
        ay,
        ly: ay,
        isFocused,
        isSelected: sid === selectedId,
      });
    }

    const leftCol = [];
    const rightCol = [];
    for (const rec of visibleItems) {
      if (rec.ax < width * 0.5) {
        leftCol.push(rec);
      } else {
        rightCol.push(rec);
      }
    }

    const minY = 26;
    const maxY = Math.max(minY + 40, height - Math.max(48, bottomObstructionPx + 18));
    const minGap = 25;

    this._relaxColumn(leftCol, minY, maxY, minGap);
    this._relaxColumn(rightCol, minY, maxY, minGap);

    const applyColumn = (col, side) => {
      for (const rec of col) {
        const { item, ax, ay, ly, isFocused, isSelected } = rec;
        item.badgeEl.style.display = 'block';
        const badgeW = item.badgeEl.offsetWidth || 160;
        const margin = 12;

        // Offset horizontally away from central nuclei cluster while guaranteeing full badge stays inside viewport
        const lx =
          side === 'left'
            ? Math.max(badgeW + margin, Math.min(ax - 32, width * 0.36))
            : Math.min(width - badgeW - margin, Math.max(ax + 32, width * 0.64));

        const elbowX = side === 'left' ? lx + 12 : lx - 12;

        item.badgeEl.style.left = `${lx.toFixed(1)}px`;
        item.badgeEl.style.top = `${ly.toFixed(1)}px`;
        item.badgeEl.classList.toggle('align-right', side === 'left');
        item.badgeEl.classList.toggle('align-left', side === 'right');
        item.badgeEl.classList.toggle('is-focused', Boolean(isFocused));
        item.badgeEl.classList.toggle('is-selected', Boolean(isSelected));

        item.lineEl.style.display = 'block';
        item.lineEl.setAttribute(
          'points',
          `${ax.toFixed(1)},${ay.toFixed(1)} ${elbowX.toFixed(1)},${ly.toFixed(1)} ${lx.toFixed(1)},${ly.toFixed(1)}`
        );
        item.lineEl.classList.toggle('is-focused', Boolean(isFocused));

        item.dotEl.style.display = 'block';
        item.dotEl.setAttribute('cx', ax.toFixed(1));
        item.dotEl.setAttribute('cy', ay.toFixed(1));
        item.dotEl.classList.toggle('is-focused', Boolean(isFocused));
      }
    };

    applyColumn(leftCol, 'left');
    applyColumn(rightCol, 'right');
  }
}
