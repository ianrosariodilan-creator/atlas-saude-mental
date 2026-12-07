import { STRUCTURE_COLORS } from '../viewer/materials.js';

function hexToRgb(intHex) {
  return [(intHex >> 16) & 255, (intHex >> 8) & 255, intHex & 255];
}

/**
 * 2D Radiological MRI Slice Panel rendered alongside the 3D brain in `Lado a Lado (50/50)` mode.
 * Supports Axial, Coronal, and Sagittal views, mouse-wheel slice scrolling, hover structure ID,
 * and optional colored contour overlay of active submodule structures.
 */
export class MriSplitView {
  constructor(rootEl, { onWheelSlice, onToggleContour, onSelectStructure } = {}) {
    this.rootEl = rootEl;
    this.onWheelSlice = onWheelSlice;
    this.onToggleContour = onToggleContour;
    this.onSelectStructure = onSelectStructure;

    this.showContours = true;
    this.lastRenderState = null;

    this.offscreen = document.createElement('canvas');
    this.offCtx = this.offscreen.getContext('2d', { willReadFrequently: true });

    this._renderShell();
    this._bindEvents();
  }

  _renderShell() {
    this.rootEl.innerHTML = `
      <div class="mri-panel-header">
        <div class="mri-badges">
          <span class="pill pill-accent" id="mri-badge-mod">RM T1</span>
          <span class="pill pill-neutral" id="mri-badge-plane">Axial</span>
          <span class="mri-coord-readout" id="mri-coord-readout">Z = 0 mm</span>
        </div>
        <label class="mri-contour-toggle">
          <input type="checkbox" id="mri-toggle-contour" checked />
          <span>Contorno das Estruturas</span>
        </label>
      </div>

      <div class="mri-canvas-stage" id="mri-canvas-stage">
        <canvas id="mri-2d-canvas"></canvas>
        <div class="mri-orient mri-orient-top" id="mri-orient-top">A</div>
        <div class="mri-orient mri-orient-bottom" id="mri-orient-bottom">P</div>
        <div class="mri-orient mri-orient-left" id="mri-orient-left">D</div>
        <div class="mri-orient mri-orient-right" id="mri-orient-right">E</div>
        <div class="mri-hover-pill" id="mri-2d-hover" hidden></div>
      </div>

      <div class="mri-panel-footer">
        <span id="mri-footer-note">Convenção radiológica · Use o scroll sobre a fatia para navegar</span>
      </div>
    `;

    this.canvas = this.rootEl.querySelector('#mri-2d-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.stageEl = this.rootEl.querySelector('#mri-canvas-stage');
    this.hoverEl = this.rootEl.querySelector('#mri-2d-hover');
  }

  setSpoilerMask(masked) {
    this.spoilerMask = Boolean(masked);
    if (this.spoilerMask && this.hoverEl) {
      this.hoverEl.hidden = true;
    }
  }

  _bindEvents() {
    this.rootEl.querySelector('#mri-toggle-contour').addEventListener('change', (e) => {
      this.showContours = e.target.checked;
      this.onToggleContour?.(this.showContours);
      if (this.lastRenderState) {
        this.render(this.lastRenderState);
      }
    });

    this.stageEl.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const delta = e.deltaY > 0 ? -1 : 1;
        this.onWheelSlice?.(delta);
      },
      { passive: false }
    );

    this.canvas.addEventListener('pointermove', (e) => {
      const sid = this._pickStructureAt(e.clientX, e.clientY);
      if (!sid) {
        this.hoverEl.hidden = true;
        this.canvas.style.cursor = 'crosshair';
        return;
      }
        const label = this.spoilerMask
        ? 'Estrutura ??? (Sem Spoiler)'
        : this.lastRenderState?.structureNameOverrides?.[sid] ||
          this.lastRenderState?.centroids?.[sid]?.name ||
          sid;
      this.hoverEl.textContent = label;
      this.hoverEl.hidden = false;
      this.canvas.style.cursor = 'pointer';
    });

    this.canvas.addEventListener('pointerleave', () => {
      this.hoverEl.hidden = true;
    });

    this.canvas.addEventListener('click', (e) => {
      const sid = this._pickStructureAt(e.clientX, e.clientY);
      if (sid) {
        this.onSelectStructure?.(sid);
      }
    });

    this._ro = new ResizeObserver(() => {
      if (!this.rootEl.hidden && this.lastRenderState) {
        this.render(this.lastRenderState);
      }
    });
    this._ro.observe(this.stageEl);
  }

  _resolveLayers({ segSheets, segData, segIds, segLayers }) {
    if (Array.isArray(segLayers) && segLayers.length > 0) {
      return segLayers.map((layer) => ({
        sheetData: segSheets?.[layer.sheet] || (layer.sheet === 'seg' ? segData : null),
        channel: layer.channel ?? 0,
        ids: layer.ids || {},
      }));
    }
    if (segData && segIds) {
      return [{ sheetData: segData, channel: 0, ids: segIds }];
    }
    return [];
  }

  _pickStructureAt(clientX, clientY) {
    const st = this.lastRenderState;
    if (!st || !st.planeMeta) return null;
    const layers = this._resolveLayers(st);
    if (layers.length === 0) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;

    const { planeMeta, sliceIndex, activeStructureIds, focusedStructureIds } = st;
    const segCols = planeMeta.seg_cols ?? planeMeta.cols;
    const segTw = planeMeta.seg_tile_w ?? planeMeta.tile_w;
    const segTh = planeMeta.seg_tile_h ?? planeMeta.tile_h;
    // Radiological horizontal flip on all 3 planes (R on left for axial/coronal; A on left for sagittal)
    const tx = Math.min(segTw - 1, Math.max(0, Math.floor((1.0 - nx) * segTw)));
    const ty = Math.min(segTh - 1, Math.max(0, Math.floor(ny * segTh)));

    const col = sliceIndex % segCols;
    const row = Math.floor(sliceIndex / segCols);
    const sx = col * segTw + tx;
    const sy = row * segTh + ty;

    const pickOrder = layers.length === 5 ? [4, 0, 1, 2, 3] : layers.map((_, i) => layers.length - 1 - i);
    const isAllowed = (sid) =>
      Boolean(sid) && (!activeStructureIds || activeStructureIds.has(sid));

    // Check focused structures first if any are highlighted on top
    if (focusedStructureIds && focusedStructureIds.size > 0) {
      for (const li of pickOrder) {
        const layer = layers[li];
        if (!layer.sheetData) continue;
        const val = layer.sheetData.data[(sy * layer.sheetData.width + sx) * 4 + layer.channel];
        if (!val) continue;
        const sid = layer.ids[String(val)];
        if (isAllowed(sid) && focusedStructureIds.has(sid)) return sid;
      }
    }

    for (const li of pickOrder) {
      const layer = layers[li];
      if (!layer.sheetData) continue;
      const val = layer.sheetData.data[(sy * layer.sheetData.width + sx) * 4 + layer.channel];
      if (!val) continue;
      const sid = layer.ids[String(val)];
      if (isAllowed(sid)) return sid;
    }
    return null;
  }

  setVisible(visible) {
    this.rootEl.hidden = !visible;
    if (!visible) {
      this.hoverEl.hidden = true;
    }
  }

  setShowContours(checked) {
    this.showContours = checked;
    const cb = this.rootEl.querySelector('#mri-toggle-contour');
    if (cb) cb.checked = checked;
  }

  render(state) {
    this.lastRenderState = state;
    const {
      modality,
      plane,
      planeMeta,
      sliceIndex,
      localIndex = null,
      sliceMm,
      sheetImage,
      segData = null,
      segIds = null,
      segSheets = null,
      segLayers = null,
      activeStructureIds,
      focusedStructureIds = null,
      brightness = 1.0,
      contrast = 1.0,
    } = state;

    if (!planeMeta || !sheetImage) return;

    // Update header & radiological orientation markers
    this.rootEl.querySelector('#mri-badge-mod').textContent = modality === 't2' ? 'RM T2' : 'RM T1';
    const planeLabel = plane === 'axial' ? 'Axial' : plane === 'coronal' ? 'Coronal' : 'Sagital';
    this.rootEl.querySelector('#mri-badge-plane').textContent = planeLabel;
    const axisChar = plane === 'axial' ? 'Z' : plane === 'coronal' ? 'Y' : 'X';
    const sign = sliceMm > 0 ? '+' : '';
    this.rootEl.querySelector('#mri-coord-readout').textContent = `${axisChar} = ${sign}${sliceMm} mm`;

    const topEl = this.rootEl.querySelector('#mri-orient-top');
    const botEl = this.rootEl.querySelector('#mri-orient-bottom');
    const leftEl = this.rootEl.querySelector('#mri-orient-left');
    const rightEl = this.rootEl.querySelector('#mri-orient-right');
    const noteEl = this.rootEl.querySelector('#mri-footer-note');

    if (plane === 'axial') {
      topEl.textContent = 'A';
      botEl.textContent = 'P';
      leftEl.textContent = 'D';
      rightEl.textContent = 'E';
      noteEl.textContent = 'Convenção radiológica (D à esquerda) · Scroll navega fatias';
    } else if (plane === 'coronal') {
      topEl.textContent = 'S';
      botEl.textContent = 'I';
      leftEl.textContent = 'D';
      rightEl.textContent = 'E';
      noteEl.textContent = 'Convenção radiológica (D à esquerda) · Scroll navega fatias';
    } else {
      topEl.textContent = 'S';
      botEl.textContent = 'I';
      leftEl.textContent = 'A';
      rightEl.textContent = 'P';
      const hemiText = sliceMm < 0 ? 'Hemisfério Esquerdo' : sliceMm > 0 ? 'Hemisfério Direito' : 'Linha Média';
      noteEl.textContent = `${hemiText} (Anterior à esquerda) · Scroll navega fatias`;
    }

    const stageW = Math.max(120, this.stageEl.clientWidth - 28);
    const stageH = Math.max(120, this.stageEl.clientHeight - 28);
    const aspect = planeMeta.phys_w / planeMeta.phys_h;

    let drawW = stageW;
    let drawH = drawW / aspect;
    if (drawH > stageH) {
      drawH = stageH;
      drawW = drawH * aspect;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.style.width = `${Math.round(drawW)}px`;
    this.canvas.style.height = `${Math.round(drawH)}px`;
    this.canvas.width = Math.round(drawW * dpr);
    this.canvas.height = Math.round(drawH * dpr);

    const tileIdx = localIndex ?? sliceIndex;
    const col = tileIdx % planeMeta.cols;
    const row = Math.floor(tileIdx / planeMeta.cols);
    const sx = col * planeMeta.tile_w;
    const sy = row * planeMeta.tile_h;
    const tw = planeMeta.tile_w;
    const th = planeMeta.tile_h;

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, drawW, drawH);

    // Radiological horizontal flip
    ctx.translate(drawW, 0);
    ctx.scale(-1, 1);
    ctx.imageSmoothingEnabled = true;
    ctx.filter = `brightness(${Math.round(brightness * 100)}%) contrast(${Math.round(contrast * 100)}%)`;
    ctx.drawImage(sheetImage, sx, sy, tw, th, 0, 0, drawW, drawH);
    ctx.filter = 'none';

    const segLayersResolved = this._resolveLayers({ segSheets, segData, segIds, segLayers });
    if (this.showContours && segLayersResolved.length > 0) {
      const segCols = planeMeta.seg_cols ?? planeMeta.cols;
      const segTw = planeMeta.seg_tile_w ?? tw;
      const segTh = planeMeta.seg_tile_h ?? th;
      const segCol = sliceIndex % segCols;
      const segRow = Math.floor(sliceIndex / segCols);
      this._drawContours(ctx, {
        layers: segLayersResolved,
        activeStructureIds,
        focusedStructureIds,
        sx: segCol * segTw,
        sy: segRow * segTh,
        tw: segTw,
        th: segTh,
        drawW,
        drawH,
      });
    }

    ctx.restore();
  }

  _drawContours(
    ctx,
    { layers, activeStructureIds, focusedStructureIds, sx, sy, tw, th, drawW, drawH }
  ) {
    if (this.offscreen.width !== tw || this.offscreen.height !== th) {
      this.offscreen.width = tw;
      this.offscreen.height = th;
    }
    const overlayImg = this.offCtx.createImageData(tw, th);
    const out = overlayImg.data;
    const hasFocus = Boolean(focusedStructureIds && focusedStructureIds.size > 0);
    const drawOrder = layers.length === 5 ? [3, 2, 1, 0, 4] : layers.map((_, i) => i);

    const prepared = drawOrder.map((li) => {
      const layer = layers[li];
      const unfocusedColors = new Map();
      const focusedColors = new Map();
      if (layer.sheetData) {
        for (const [idxStr, sid] of Object.entries(layer.ids)) {
          if (activeStructureIds && !activeStructureIds.has(sid)) continue;
          const colorHex = STRUCTURE_COLORS[sid] ?? 0x38bdf8;
          const rgb = hexToRgb(colorHex);
          const idxNum = Number(idxStr);
          if (hasFocus && focusedStructureIds.has(sid)) {
            focusedColors.set(idxNum, rgb);
          } else {
            unfocusedColors.set(idxNum, rgb);
          }
        }
      }
      return { layer, unfocusedColors, focusedColors };
    });

    const paintPass = (layer, colorMap, edgeAlpha, fillAlpha) => {
      if (!layer.sheetData || colorMap.size === 0) return false;
      const src = layer.sheetData.data;
      const sw = layer.sheetData.width;
      const ch = layer.channel;
      const getLabel = (x, y) => {
        if (x < 0 || x >= tw || y < 0 || y >= th) return 0;
        return src[((sy + y) * sw + (sx + x)) * 4 + ch];
      };
      let painted = false;
      for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
          const lbl = getLabel(x, y);
          if (!lbl) continue;
          const rgb = colorMap.get(lbl);
          if (!rgb) continue;
          const isEdge =
            getLabel(x - 1, y) !== lbl ||
            getLabel(x + 1, y) !== lbl ||
            getLabel(x, y - 1) !== lbl ||
            getLabel(x, y + 1) !== lbl;
          const p = (y * tw + x) * 4;
          out[p] = rgb[0];
          out[p + 1] = rgb[1];
          out[p + 2] = rgb[2];
          out[p + 3] = isEdge ? edgeAlpha : fillAlpha;
          painted = true;
        }
      }
      return painted;
    };

    let anyPainted = false;
    const baseEdgeAlpha = hasFocus ? 145 : 235;
    const baseFillAlpha = hasFocus ? 26 : 58;
    for (const item of prepared) {
      if (paintPass(item.layer, item.unfocusedColors, baseEdgeAlpha, baseFillAlpha)) {
        anyPainted = true;
      }
    }
    if (hasFocus) {
      for (const item of prepared) {
        if (paintPass(item.layer, item.focusedColors, 255, 80)) {
          anyPainted = true;
        }
      }
    }

    if (!anyPainted) return;
    this.offCtx.putImageData(overlayImg, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.offscreen, 0, 0, tw, th, 0, 0, drawW, drawH);
  }

  dispose() {
    this._ro?.disconnect();
  }
}
