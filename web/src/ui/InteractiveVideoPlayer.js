import * as THREE from 'three';
import { mriDataLoader } from '../viewer/MriDataLoader.js';
import {
  FROSTED_CORTICAL_IDS,
  applyMaterialAlertPulse,
} from '../viewer/materials.js';
import { resolveAsset } from '../utils/assets.js';

const WATCHED_STORAGE_KEY = 'atlas_watched_videos_v1';

const LAYER_2_CORTICAL = new Set(['dlpfc', 'vmpfc', 'ofc', 'acc', 'motor_sma', 'insula']);
const LAYER_3_LIMBIC_STRIATAL = new Set([
  'hippocampus',
  'amygdala',
  'caudate',
  'putamen',
  'lateral_ventricles',
]);
const LAYER_4_DEEP_BASAL = new Set(['thalamus', 'accumbens', 'gpe', 'gpi', 'vep', 'stn', 'exa']);
const LAYER_5_MIDBRAIN = new Set(['snc', 'snr', 'vta']);
const LAYER_5_HYPOTHAL_PIT = new Set(['hypothalamus', 'third_ventricle', 'pituitary']);
const LAYER_5_BRAINSTEM = new Set(['brainstem_ref', 'raphe', 'lc', 'pag', 'fourth_ventricle']);

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function smootherstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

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

function pulseScaleAt(dtPulse) {
  if (dtPulse < 0) return 1.0;
  if (dtPulse < 0.2) return 1.0 + 0.07 * easeInOutCubic(dtPulse / 0.2);
  if (dtPulse < 0.55) return 1.07 - 0.05 * easeInOutCubic((dtPulse - 0.2) / 0.35);
  return 1.02;
}

function formatSec(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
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

function explodeCurve(u, tierDelay = 0) {
  const openStart = 0.06 + tierDelay;
  const openEnd = 0.42 + tierDelay * 0.45;
  const closeStart = 0.62 - tierDelay * 0.35;
  const closeEnd = 0.94 - tierDelay * 0.5;
  if (u < openStart) return 0;
  if (u < openEnd) return smootherstep((u - openStart) / (openEnd - openStart));
  if (u < closeStart) return 1;
  if (u < closeEnd) return 1 - smootherstep((u - closeStart) / (closeEnd - closeStart));
  return 0;
}

function getMeshCentroidRas(mesh, centroids) {
  const sid = mesh.userData?.id;
  const hemi = mesh.userData?.hemisphere;
  const entry = centroids?.[sid];
  if (entry) {
    const pt = hemi === 'left' ? entry.left : hemi === 'right' ? entry.right : entry.center;
    if (pt) return new THREE.Vector3(pt.x, pt.y, pt.z);
  }
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const c = new THREE.Vector3();
  mesh.geometry.boundingBox.getCenter(c);
  return c.add(mesh.position);
}

function computeExplodeSpec(mesh, centroids) {
  const sid = mesh.userData?.id || '';
  const hemi = mesh.userData?.hemisphere || 'unknown';
  const brainCenter = new THREE.Vector3(0, -14, 4);
  const meshCentroid = getMeshCentroidRas(mesh, centroids);

  const radial = meshCentroid.clone().sub(brainCenter);
  if (radial.lengthSq() < 1e-4) radial.set(0, 0, 1);
  const radialDir = radial.normalize();

  const signX =
    hemi === 'left'
      ? -1
      : hemi === 'right'
      ? 1
      : Math.abs(meshCentroid.x) > 0.5
      ? Math.sign(meshCentroid.x)
      : 0;

  if (sid === 'cortex_glass') {
    return { offsetRas: new THREE.Vector3(signX * 44, radialDir.y * 8, 10), tierDelay: 0.0 };
  }
  if (LAYER_2_CORTICAL.has(sid)) {
    return {
      offsetRas: radialDir.clone().multiplyScalar(36).add(new THREE.Vector3(signX * 10, 0, 4)),
      tierDelay: 0.04,
    };
  }
  if (LAYER_3_LIMBIC_STRIATAL.has(sid)) {
    return {
      offsetRas: radialDir.clone().multiplyScalar(23).add(new THREE.Vector3(signX * 6, 0, 2)),
      tierDelay: 0.08,
    };
  }
  if (LAYER_4_DEEP_BASAL.has(sid)) {
    return {
      offsetRas: radialDir.clone().multiplyScalar(13).add(new THREE.Vector3(signX * 4, 0, 0)),
      tierDelay: 0.11,
    };
  }
  if (LAYER_5_MIDBRAIN.has(sid)) {
    return { offsetRas: new THREE.Vector3(signX * 6, -7, -10), tierDelay: 0.12 };
  }
  if (LAYER_5_HYPOTHAL_PIT.has(sid)) {
    if (sid === 'pituitary') return { offsetRas: new THREE.Vector3(0, 12, -18), tierDelay: 0.12 };
    if (sid === 'hypothalamus') return { offsetRas: new THREE.Vector3(signX * 2, 8, -12), tierDelay: 0.12 };
    return { offsetRas: new THREE.Vector3(0, 5, -8), tierDelay: 0.12 };
  }
  if (LAYER_5_BRAINSTEM.has(sid)) {
    return {
      offsetRas: new THREE.Vector3(sid === 'lc' ? signX * 3 : 0, -12, -22),
      tierDelay: 0.12,
    };
  }
  return { offsetRas: radialDir.clone().multiplyScalar(16), tierDelay: 0.08 };
}

function createMorphAlphaTexture(repeatCount) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 8;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#101010';
  ctx.fillRect(0, 0, 64, 8);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 34, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(8, repeatCount), 1);
  tex.needsUpdate = true;
  tex.userData._ctx = ctx;
  return tex;
}

function setTubeDashSolidness(tubeMesh, solidness) {
  const tex = tubeMesh?.userData?._morphAlpha;
  const ctx = tex?.userData?._ctx;
  if (!tex || !ctx) return;

  const g = clamp(solidness, 0, 1);
  const lastG = tubeMesh.userData._lastSolidness ?? -1;
  if (Math.abs(lastG - g) < 0.008) return;
  tubeMesh.userData._lastSolidness = g;

  const wasNull = tubeMesh.material.alphaMap === null;
  if (g >= 0.96) {
    if (!wasNull) {
      tubeMesh.material.alphaMap = null;
      tubeMesh.material.needsUpdate = true;
    }
    return;
  }
  if (wasNull) {
    tubeMesh.material.alphaMap = tex;
    tubeMesh.material.needsUpdate = true;
  }

  const gapGray = Math.round(lerp(16, 255, g));
  const hex = gapGray.toString(16).padStart(2, '0');
  ctx.fillStyle = `#${hex}${hex}${hex}`;
  ctx.fillRect(0, 0, 64, 8);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, Math.round(lerp(34, 64, g)), 8);
  tex.needsUpdate = true;
}

export class InteractiveVideoPlayer {
  constructor({
    viewer,
    mriSplitView,
    viewportWrapEl,
    mriSplitPaneEl,
    sceneHudEl,
    playerDockEl,
    endOverlayEl,
    callbacks = {},
  }) {
    this.viewer = viewer;
    this.mriSplitView = mriSplitView;
    this.viewportWrapEl = viewportWrapEl;
    this.mriSplitPaneEl = mriSplitPaneEl;
    this.sceneHudEl = sceneHudEl;
    this.playerDockEl = playerDockEl;
    this.endOverlayEl = endOverlayEl;
    this.callbacks = callbacks;

    this.manifest = [];
    this.watchedSet = this._loadWatchedSet();
    this.currentMeta = null;
    this.episode = null;
    this.clinicalScenes = [];
    this.allPathways = [];
    this.baseSubmodule = null;

    this.active = false;
    this.state = 'paused'; // 'playing' | 'paused' | 'ended'
    this.currentTime = 0;
    this.clinicalEndSec = 60;
    this.playbackRate = 1;
    this.showAllLabelsOnPause = false;
    this.manualMriSlice = null;

    this.audio = null;
    this.mriMeta = null;
    this.mriCache = {
      sheets: new Map(),
      textures: new Map(),
      segByPlane: new Map(),
    };

    this.activeSceneIndex = -1;
    this.activeSubtitleKey = '';
    this.lastChipsKey = '';
    this.currentShowBrainstem = false;
    this._lastCamPose = null;
    this._shotStartPose = null;
    this._shotEndPose = null;
    this._resumeTween = null;
    this._endedLoopSec = 0;

    this.explodeItems = [];
    this._savedCortexStyle = null;
    this._ctaTarget = new THREE.Vector3(0, -34, -12);
    this._dragStart = null;
    this._isScrubbing = false;
    this._loadSeq = 0;

    this._onCanvasPointerDown = (e) => {
      if (!this.active || this.state !== 'playing') return;
      this._dragStart = { x: e.clientX, y: e.clientY };
    };
    this._onCanvasPointerMove = (e) => {
      if (!this.active || this.state !== 'playing' || !this._dragStart) return;
      const dist = Math.hypot(e.clientX - this._dragStart.x, e.clientY - this._dragStart.y);
      if (dist > 6) {
        this._dragStart = null;
        this.pause({ reason: 'drag' });
      }
    };
    this._onCanvasPointerUp = () => {
      this._dragStart = null;
    };
    this._onKeyDown = (e) => {
      if (!this.active) return;
      if (this.callbacks.isModalOpen?.()) return;
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (this.state === 'playing') this.pause({ reason: 'shortcut' });
        else if (this.state === 'ended') this.restartAndPlay();
        else this.play();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        this.seek(this.currentTime - 5);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        this.seek(this.currentTime + 5);
      }
    };
  }

  _loadWatchedSet() {
    try {
      const raw = localStorage.getItem(WATCHED_STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  _saveWatchedSet() {
    try {
      localStorage.setItem(WATCHED_STORAGE_KEY, JSON.stringify([...this.watchedSet]));
    } catch {
      // ignore storage quota errors
    }
  }

  markWatched(videoId) {
    if (!videoId || this.watchedSet.has(videoId)) return;
    this.watchedSet.add(videoId);
    this._saveWatchedSet();
    this.callbacks.onWatchedChanged?.(new Set(this.watchedSet));
  }

  async loadManifest() {
    if (this.manifest.length > 0) return this.manifest;
    const resp = await fetch(resolveAsset('videos/videos_manifest.json'));
    if (!resp.ok) {
      throw new Error(`Falha ao carregar catálogo de vídeos (${resp.status})`);
    }
    const data = await resp.json();
    this.manifest = Array.isArray(data?.episodes) ? data.episodes : [];
    return this.manifest;
  }

  _buildExplodeItems() {
    const meshes = [
      ...this.viewer.cortexMeshes,
      ...this.viewer.brainstemRefMeshes,
      ...this.viewer.structureMeshes,
    ];
    this.explodeItems = meshes.map((mesh) => {
      if (!mesh.userData._videoBasePos) {
        mesh.userData._videoBasePos = mesh.position.clone();
      }
      const { offsetRas, tierDelay } = computeExplodeSpec(mesh, this.viewer.centroids);
      return {
        mesh,
        basePos: mesh.userData._videoBasePos.clone(),
        offsetRas,
        tierDelay,
      };
    });
  }

  _resetStructureTransforms() {
    for (const item of this.explodeItems) {
      item.mesh.scale.setScalar(1);
      item.mesh.position.copy(item.basePos);
    }
    for (const mesh of this.viewer.structureMeshes) {
      mesh.renderOrder = FROSTED_CORTICAL_IDS.has(mesh.userData?.id) ? 0.5 : 0;
    }
  }

  _bindStageListeners() {
    const dom = this.viewer?.renderer?.domElement;
    if (dom) {
      dom.addEventListener('pointerdown', this._onCanvasPointerDown);
      dom.addEventListener('pointermove', this._onCanvasPointerMove);
      dom.addEventListener('pointerup', this._onCanvasPointerUp);
    }
    document.addEventListener('keydown', this._onKeyDown);
  }

  _unbindStageListeners() {
    const dom = this.viewer?.renderer?.domElement;
    if (dom) {
      dom.removeEventListener('pointerdown', this._onCanvasPointerDown);
      dom.removeEventListener('pointermove', this._onCanvasPointerMove);
      dom.removeEventListener('pointerup', this._onCanvasPointerUp);
    }
    document.removeEventListener('keydown', this._onKeyDown);
  }

  _ensureLabelBaseNames() {
    for (const item of this.viewer.labelOverlay.items.values()) {
      if (!item._baseName) item._baseName = item.name;
    }
  }

  activate() {
    if (this.active) return;
    this.active = true;
    this._buildExplodeItems();
    this._ensureLabelBaseNames();

    const cm = this.viewer.cortexMaterial;
    if (cm?.uniforms && !this._savedCortexStyle) {
      this._savedCortexStyle = {
        fresnelPower: cm.uniforms.uFresnelPower.value,
        baseHex: cm.uniforms.uBaseColor.value.getHex(),
      };
      cm.uniforms.uFresnelPower.value = 3.6;
      cm.uniforms.uBaseColor.value.setHex(0x0d1f38);
    }

    for (const mesh of this.viewer.structureMeshes) {
      const sid = mesh.userData?.id;
      const hemi = mesh.userData?.hemisphere;
      const entry = this.viewer.centroids?.[sid];
      const pt = entry ? (hemi === 'left' ? entry.left : hemi === 'right' ? entry.right : entry.center) : null;
      if (pt) {
        mesh.userData._centroidRas = new THREE.Vector3(pt.x, pt.y, pt.z);
      } else {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        mesh.userData._centroidRas = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
      }
      mesh.userData._baseRenderOrder = FROSTED_CORTICAL_IDS.has(sid) ? 0.55 : 0;
    }

    this._bindStageListeners();
    this.viewer.setGuidedViewportObstruction(148, { expanded: true, adjustZoom: false });
    this.viewer.customRenderHook = (dt) => this._onTick(dt);

    if (this.sceneHudEl) this.sceneHudEl.hidden = false;
    if (this.playerDockEl) this.playerDockEl.hidden = false;
  }

  deactivate() {
    if (!this.active) return;
    this.active = false;
    this._loadSeq += 1;
    this._stopAudio();
    this._unbindStageListeners();

    this.viewer.customRenderHook = null;
    this.viewer.controls.enabled = true;
    this.viewer.camera.fov = 42;
    this.viewer.camera.updateProjectionMatrix();
    this.viewer.setGuidedViewportObstruction(0, { expanded: false, adjustZoom: false });

    this._resetStructureTransforms();
    for (const item of this.viewer.labelOverlay.items.values()) {
      if (item._baseName) {
        item.name = item._baseName;
        item.badgeEl.textContent = item._baseName;
      }
    }

    if (this._savedCortexStyle && this.viewer.cortexMaterial?.uniforms) {
      this.viewer.cortexMaterial.uniforms.uFresnelPower.value = this._savedCortexStyle.fresnelPower;
      this.viewer.cortexMaterial.uniforms.uBaseColor.value.setHex(this._savedCortexStyle.baseHex);
      this._savedCortexStyle = null;
    }

    this.viewer.fiberTractRenderer?.setState({ visible: false, hemiFilter: 'both' });
    this.viewer.setMriState({ modality: 'off' });
    this.mriSplitView?.setVisible(false);
    if (this.mriSplitPaneEl) {
      this.mriSplitPaneEl.innerHTML = '';
      this.mriSplitPaneEl.hidden = true;
    }
    this.viewportWrapEl?.classList.remove('is-mri-split');
    this.viewer._onResize();

    if (this.sceneHudEl) {
      this.sceneHudEl.innerHTML = '';
      this.sceneHudEl.hidden = true;
    }
    if (this.playerDockEl) {
      this.playerDockEl.innerHTML = '';
      this.playerDockEl.hidden = true;
    }
    if (this.endOverlayEl) {
      this.endOverlayEl.innerHTML = '';
      this.endOverlayEl.hidden = true;
    }

    this.viewer.alertHalosGroup.visible = false;
    this.viewer.setIntervention(null);
    this.viewer.clearGuidedStepFocus();
    this.viewer._syncAllMeshMaterials?.();
    this.activeSceneIndex = -1;
    this.state = 'paused';
  }

  _stopAudio() {
    if (this.audio) {
      this.audio.pause();
      this.audio.src = '';
      this.audio = null;
    }
  }

  _findSubmodule(subId) {
    for (const prob of this.viewer.problemsMap?.problems || []) {
      const sub = prob.submodules?.find((s) => s.id === subId);
      if (sub) return sub;
    }
    return null;
  }

  async loadEpisode(videoId, { autoPlay = false } = {}) {
    await this.loadManifest();
    const meta = this.manifest.find((m) => m.id === videoId) || this.manifest[0];
    if (!meta) throw new Error('Nenhum episódio encontrado no manifesto.');

    const seq = ++this._loadSeq;
    this.activate();
    this._stopAudio();
    this.episode = null;
    this.clinicalScenes = [];
    this.state = 'paused';
    this.currentTime = 0;
    this.activeSceneIndex = -1;
    this.activeSubtitleKey = '';
    this.lastChipsKey = '';
    this.manualMriSlice = null;
    this._resumeTween = null;
    this._endedLoopSec = 0;
    this.currentMeta = meta;
    if (this.sceneHudEl) {
      this.sceneHudEl.innerHTML = `
        <div class="video-scene-kicker tone-default">CARREGANDO EPISÓDIO</div>
        <div class="video-scene-title">${escapeHtml(meta.shortTitle || meta.title || '')}</div>
      `;
    }
    if (this.endOverlayEl) {
      this.endOverlayEl.hidden = true;
      this.endOverlayEl.innerHTML = '';
    }

    const epResp = await fetch(resolveAsset(meta.episodeFile));
    if (!epResp.ok) throw new Error(`Falha ao carregar roteiro ${meta.id}`);
    const episode = await epResp.json();
    if (seq !== this._loadSeq) return;

    const needsTracts = (episode.scenes || []).some((s) => s.fiberTracts?.visible);
    if (needsTracts) {
      await this.viewer.ensureMorphoLoaded();
      if (seq !== this._loadSeq) return;
      const tractCentroids = this.viewer.fiberTractRenderer?.getCentroidsMap?.() || {};
      if (Object.keys(tractCentroids).length > 0) {
        this.viewer.labelOverlay.registerCentroids({
          ...this.viewer.centroids,
          ...tractCentroids,
        });
        this._ensureLabelBaseNames();
      }
    }

    // Preload MRI planes used in this episode
    this.mriMeta = await mriDataLoader.getMeta();
    const usedPlanes = Array.from(
      new Set(
        (episode.scenes || [])
          .map((s) => s.mri?.plane)
          .filter((p) => p && this.mriMeta?.planes?.[p])
      )
    );
    await Promise.all(
      usedPlanes.map(async (planeName) => {
        const pMeta = this.mriMeta.planes[planeName];
        const t1Files = pMeta.files.t1 || [];
        await Promise.all(
          t1Files.map(async (_, pageIdx) => {
            const key = `t1:${planeName}:${pageIdx}`;
            if (this.mriCache.sheets.has(key) && this.mriCache.textures.has(key)) return;
            const [img, tex] = await Promise.all([
              mriDataLoader.getSheetImage('t1', planeName, pageIdx),
              mriDataLoader.getTexture('t1', planeName, pageIdx),
            ]);
            this.mriCache.sheets.set(key, img);
            this.mriCache.textures.set(key, tex);
          })
        );
        if (!this.mriCache.segByPlane.has(planeName)) {
          const seg = await mriDataLoader.getSegmentationData(planeName);
          this.mriCache.segByPlane.set(planeName, seg);
        }
      })
    );
    if (seq !== this._loadSeq) return;

    this.episode = episode;
    this.clinicalScenes = (episode.scenes || []).filter((s) => s.layout !== 'cta-outro');
    this.clinicalEndSec =
      Number(meta.clinicalEndSec) ||
      (this.clinicalScenes.length > 0
        ? Number(this.clinicalScenes[this.clinicalScenes.length - 1].endSec)
        : Number(episode.durationSec) || 60);

    const baseSub = this._findSubmodule(episode.submoduleId) || this._findSubmodule(meta.primarySubmoduleId);
    this.baseSubmodule = baseSub;
    const subIds = Array.from(
      new Set([episode.submoduleId, ...(Array.isArray(episode.submoduleIds) ? episode.submoduleIds : [])].filter(Boolean))
    );
    const seenPw = new Set();
    const mergedPw = [];
    for (const sid of subIds) {
      const sObj = this._findSubmodule(sid);
      for (const p of sObj?.pathways || []) {
        if (seenPw.has(p.name)) continue;
        seenPw.add(p.name);
        mergedPw.push({ ...p, nodes: [...p.nodes] });
      }
    }
    for (const p of episode.extraPathways || []) {
      if (seenPw.has(p.name)) continue;
      seenPw.add(p.name);
      mergedPw.push({ ...p, nodes: [...p.nodes] });
    }
    this.allPathways = mergedPw;

    const audio = new Audio(resolveAsset(meta.audioFile));
    audio.preload = 'auto';
    audio.playbackRate = this.playbackRate;
    audio.addEventListener('ended', () => {
      if (seq === this._loadSeq && this.active && this.state === 'playing') {
        this._enterEndedState();
      }
    });
    this.audio = audio;

    this.viewer.setHemisphere('both');
    this.viewer.setLayerVisible('cortex', true);
    this.viewer.setLayerVisible('structures', true);
    this.viewer.setLayerVisible('pathways', true);

    this._renderDockStructure();
    this._renderAtTime(0, { applyCamera: true });
    this.viewer.controls.enabled = true;

    this.callbacks.onEpisodeLoaded?.(meta);

    if (autoPlay) {
      await this.play();
    }
  }

  async play() {
    if (!this.active || !this.episode || !this.audio) return;
    if (this.state === 'ended') {
      this.restartAndPlay();
      return;
    }

    if (this.currentTime >= this.clinicalEndSec - 0.05) {
      this.currentTime = 0;
    }

    // Prepare smooth 0.6s resume tween if user orbited or zoomed during pause
    this.manualMriSlice = null;
    this.viewer.selectedObject = null;
    this.viewer.controls.enabled = false;
    this.viewer.cameraTween = null;

    this._resumeTween = {
      elapsed: 0,
      duration: 0.6,
      fromPos: this.viewer.camera.position.clone(),
      fromTarget: this.viewer.controls.target.clone(),
      fromFov: this.viewer.camera.fov,
    };

    if (this.endOverlayEl) {
      this.endOverlayEl.hidden = true;
      this.endOverlayEl.innerHTML = '';
    }

    this.state = 'playing';
    this.audio.currentTime = this.currentTime;
    this.audio.playbackRate = this.playbackRate;
    try {
      await this.audio.play();
    } catch {
      // Autoplay blocked by browser policy; keep clock running or fallback to paused
      this.state = 'paused';
      this.viewer.controls.enabled = true;
      this._resumeTween = null;
      this._updatePlayPauseButtons();
      return;
    }

    this.callbacks.onPlayStateChange?.('playing');
    this._updatePlayPauseButtons();
    this._syncPauseMriSlider();
  }

  pause({ reason = 'user' } = {}) {
    if (!this.active) return;
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
    this._resumeTween = null;
    if (this.state !== 'ended') {
      this.state = 'paused';
      this.viewer.controls.enabled = true;
    }
    this.callbacks.onPlayStateChange?.(this.state, reason);
    this._updatePlayPauseButtons();
    this._syncPauseMriSlider();
  }

  restartAndPlay() {
    if (!this.active || !this.episode) return;
    this.currentTime = 0;
    this.activeSceneIndex = -1;
    this.manualMriSlice = null;
    this.state = 'paused';
    if (this.endOverlayEl) {
      this.endOverlayEl.hidden = true;
      this.endOverlayEl.innerHTML = '';
    }
    this._renderAtTime(0, { applyCamera: true });
    void this.play();
  }

  seek(targetSec) {
    if (!this.active || !this.episode) return;
    const t = clamp(Number(targetSec) || 0, 0, Math.max(0, this.clinicalEndSec - 0.05));
    this.currentTime = t;
    this.manualMriSlice = null;
    this._resumeTween = null;
    if (this.state === 'ended') {
      this.state = 'paused';
      if (this.endOverlayEl) {
        this.endOverlayEl.hidden = true;
        this.endOverlayEl.innerHTML = '';
      }
    }
    if (this.audio) {
      this.audio.currentTime = t;
    }
    this._renderAtTime(t, { applyCamera: true });
    this._updatePlayPauseButtons();
    this._syncPauseMriSlider();
  }

  setPlaybackRate(rate) {
    const r = Number(rate) || 1;
    this.playbackRate = r;
    if (this.audio) this.audio.playbackRate = r;
    this.playerDockEl?.querySelectorAll('.video-speed-btn').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.speed) === r);
    });
  }

  loadAndPlayNext() {
    if (!this.manifest.length || !this.currentMeta) return;
    const idx = this.manifest.findIndex((m) => m.id === this.currentMeta.id);
    const nextItem = this.manifest[(idx + 1) % this.manifest.length];
    if (nextItem) {
      void this.loadEpisode(nextItem.id, { autoPlay: true });
    }
  }

  getCurrentScene() {
    if (!this.clinicalScenes.length) return null;
    const t = clamp(this.currentTime, 0, Math.max(0, this.clinicalEndSec - 0.001));
    let idx = this.clinicalScenes.findIndex((s) => t >= s.startSec && t < s.endSec);
    if (idx === -1) idx = this.clinicalScenes.length - 1;
    return this.clinicalScenes[idx] || null;
  }

  getCurrentContextSubmoduleId() {
    const scene = this.getCurrentScene();
    return scene?.contextSubmoduleId || this.currentMeta?.primarySubmoduleId || this.episode?.submoduleId || null;
  }

  focusItemFromChip(kind, id) {
    if (!this.active || !id) return;
    if (this.state === 'playing') {
      this.pause({ reason: 'chip' });
    }
    const candidates = this.viewer._getCandidateMeshesForId(id) || [];
    const hitMesh = candidates.find((m) => m.visible) || candidates[0] || null;
    if (hitMesh) {
      this.viewer.selectedObject = hitMesh;
      this.viewer.focusStructureById(id, {
        hemi: hitMesh.userData?.hemisphere,
        select: false,
        animate: true,
      });
    }
    const payload = hitMesh?.userData || {
      kind,
      id,
      name: this.viewer.centroids?.[id]?.name || this.viewer.morphoCentroids?.[id]?.name || id,
    };
    this.callbacks.onInspectItem?.(payload);
  }

  _enterEndedState() {
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
    this.state = 'ended';
    this._resumeTween = null;
    this._endedLoopSec = 0;
    this.currentTime = this.clinicalEndSec;
    this.viewer.controls.enabled = false;
    this.markWatched(this.currentMeta?.id);

    this.viewportWrapEl?.classList.remove('is-mri-split');
    if (this.mriSplitPaneEl) this.mriSplitPaneEl.hidden = true;
    this.mriSplitView?.setVisible(false);
    this.viewer.setMriState({ modality: 'off' });
    this.viewer._onResize();

    this.viewer.fiberTractRenderer?.setState({ visible: false, hemiFilter: 'both' });
    this.viewer.setFreeOverview({ animateCamera: false, ventriclesOnly: false });
    this.viewer.setLabelMode('hidden');
    this.viewer.setIntervention(null);
    this.viewer.alertHalosGroup.visible = false;
    this.viewer.setLayerVisible('cortex', true);
    this.viewer.setLayerVisible('structures', true);
    this.viewer.setLayerVisible('pathways', false);
    this.viewer.setCortexOpacity(0.5);
    this.viewer.clearGuidedStepFocus();
    this.currentShowBrainstem = true;
    for (const mesh of this.viewer.brainstemRefMeshes) {
      mesh.visible = true;
    }

    this._renderEndOverlay();
    this._updatePlayPauseButtons();
    this.callbacks.onPlayStateChange?.('ended');
  }

  _renderEndOverlay() {
    if (!this.endOverlayEl || !this.currentMeta) return;
    const idx = this.manifest.findIndex((m) => m.id === this.currentMeta.id);
    const nextItem = this.manifest[(idx + 1) % Math.max(1, this.manifest.length)];
    const nextLabel = nextItem ? nextItem.shortTitle.split('—')[0].trim() : 'Próximo';

    this.endOverlayEl.innerHTML = `
      <div class="video-end-card">
        <div class="video-end-eyebrow">EPISÓDIO CONCLUÍDO · ESTUDO INTEGRADO</div>
        <h3>${escapeHtml(this.currentMeta.shortTitle)}</h3>
        <p>Circuito neuroanatômico e manejo consolidados. Escolha seu próximo passo no Atlas:</p>
        <div class="video-end-actions">
          <button type="button" class="video-end-btn is-secondary" data-end-act="replay">↺ Rever vídeo</button>
          <button type="button" class="video-end-btn is-primary" data-end-act="tutoria">🧠 Explorar na Tutoria</button>
          <button type="button" class="video-end-btn is-accent" data-end-act="exams">📝 Fazer questões deste Problema</button>
          <button type="button" class="video-end-btn is-secondary" data-end-act="next">⏭ Próximo: ${escapeHtml(nextLabel)}</button>
        </div>
      </div>
    `;
    this.endOverlayEl.hidden = false;

    this.endOverlayEl.querySelector('[data-end-act="replay"]')?.addEventListener('click', () => {
      this.restartAndPlay();
    });
    this.endOverlayEl.querySelector('[data-end-act="tutoria"]')?.addEventListener('click', () => {
      this.callbacks.onOpenInTutoria?.(this.currentMeta);
    });
    this.endOverlayEl.querySelector('[data-end-act="exams"]')?.addEventListener('click', () => {
      this.callbacks.onOpenProblemExams?.(this.currentMeta);
    });
    this.endOverlayEl.querySelector('[data-end-act="next"]')?.addEventListener('click', () => {
      this.loadAndPlayNext();
    });
  }

  _onTick(dt) {
    if (!this.active || !this.episode) return;

    if (this.state === 'ended') {
      this._endedLoopSec = (this._endedLoopSec + dt) % 6.0;
      this._renderEndedFrame(this._endedLoopSec / 6.0);
      return;
    }

    if (this.state === 'playing' && this.audio) {
      const t = this.audio.currentTime;
      this.currentTime = t;
      if (t >= this.clinicalEndSec) {
        this._enterEndedState();
        return;
      }

      if (this._resumeTween) {
        this._resumeTween.elapsed += dt;
      }

      this._renderAtTime(t, { applyCamera: true });

      if (this._resumeTween) {
        const u = clamp(this._resumeTween.elapsed / this._resumeTween.duration, 0, 1);
        const k = smootherstep(u);
        const targetPos = this.viewer.camera.position.clone();
        const targetLook = this.viewer.controls.target.clone();
        const targetFov = this.viewer.camera.fov;

        this.viewer.camera.position.lerpVectors(this._resumeTween.fromPos, targetPos, k);
        this.viewer.controls.target.lerpVectors(this._resumeTween.fromTarget, targetLook, k);
        this.viewer.camera.fov = lerp(this._resumeTween.fromFov, targetFov, k);
        this.viewer.camera.updateProjectionMatrix();
        this.viewer.controls.update();
        if (u >= 1) {
          this._resumeTween = null;
        }
        this.viewer.renderer.render(this.viewer.scene, this.viewer.camera);
      }
      return;
    }

    // Paused: keep controls alive, animate cameraTween if user clicked a small structure or chip, and keep pathways gently ticking
    if (this.viewer.cameraTween) {
      this.viewer.cameraTween.elapsed += dt;
      const rawT = Math.min(1, this.viewer.cameraTween.elapsed / this.viewer.cameraTween.duration);
      const easeT = easeInOutCubic(rawT);
      this.viewer.camera.position.lerpVectors(this.viewer.cameraTween.startPos, this.viewer.cameraTween.endPos, easeT);
      this.viewer.controls.target.lerpVectors(this.viewer.cameraTween.startTarget, this.viewer.cameraTween.endTarget, easeT);
      if (rawT >= 1) this.viewer.cameraTween = null;
    }
    this.viewer.controls.update();
    this._renderAtTime(this.currentTime, { applyCamera: false });
  }

  _renderEndedFrame(u) {
    for (const item of this.explodeItems) {
      const e = explodeCurve(u, item.tierDelay);
      item.mesh.position.copy(item.basePos).addScaledVector(item.offsetRas, e);
    }
    const eShell = explodeCurve(u, 0.0);
    this.viewer.setCortexOpacity(lerp(0.5, 0.22, eShell));

    const globalExplode = explodeCurve(u, 0.03);
    const theta = -Math.PI * 0.78 + Math.PI * 2.0 * u;
    const elev = 0.24 + 0.06 * Math.sin(Math.PI * 2 * u);
    const radius = 320 + 60 * globalExplode;
    const cosE = Math.cos(elev);

    if (Math.abs(this.viewer.camera.fov - 40) > 0.01) {
      this.viewer.camera.fov = 40;
      this.viewer.camera.updateProjectionMatrix();
    }
    this.viewer.camera.position.set(
      this._ctaTarget.x + radius * cosE * Math.cos(theta),
      this._ctaTarget.y + radius * Math.sin(elev),
      this._ctaTarget.z + radius * cosE * Math.sin(theta)
    );
    this.viewer.controls.target.copy(this._ctaTarget);
    this.viewer.controls.update();
    this.viewer.renderer.render(this.viewer.scene, this.viewer.camera);
    this.viewer.labelOverlay.update({
      camera: this.viewer.camera,
      brainRootGroup: this.viewer.brainRootGroup,
      activeStructureIds: this.viewer.activeStructureIds,
      structuresVisible: false,
      hemiFilter: this.viewer.hemiFilter,
      selectedId: null,
      hoveredId: null,
      highlightedIds: new Set(),
      mriClipTest: null,
    });
  }

  _buildFilteredIntervention(drugId, visibleStructsSet, suppressAlerts = false) {
    if (!drugId) return null;
    const subIds = Array.from(
      new Set([
        this.episode.submoduleId,
        ...(Array.isArray(this.episode.submoduleIds) ? this.episode.submoduleIds : []),
      ].filter(Boolean))
    );
    let found = null;
    for (const sid of subIds) {
      const list = this.viewer.pharmacology?.submodules?.[sid]?.interventions || [];
      found = list.find((d) => d.id === drugId) || null;
      if (found) break;
    }
    if (!found) return null;
    return {
      ...found,
      primaryTargets: (found.primaryTargets || []).filter((id) => visibleStructsSet.has(id)),
      adverseAlerts: suppressAlerts
        ? []
        : (found.adverseAlerts || []).filter((al) => visibleStructsSet.has(al.structureId)),
    };
  }

  _rasToWorld(rasArrOrVec) {
    const v = Array.isArray(rasArrOrVec) ? new THREE.Vector3(...rasArrOrVec) : rasArrOrVec.clone();
    this.viewer.brainRootGroup.updateMatrixWorld(true);
    return v.applyMatrix4(this.viewer.brainRootGroup.matrixWorld);
  }

  _resolveTargetWorld(poseSpec) {
    if (poseSpec.targetSid) {
      const entry = this.viewer.centroids?.[poseSpec.targetSid];
      const pt = entry?.center || entry?.left || entry?.right;
      if (pt) return this._rasToWorld(new THREE.Vector3(pt.x, pt.y, pt.z));
    }
    if (Array.isArray(poseSpec.targetRas)) return this._rasToWorld(poseSpec.targetRas);
    if (Array.isArray(poseSpec.targetWorld)) return new THREE.Vector3(...poseSpec.targetWorld);
    return new THREE.Vector3(0, -6, -8);
  }

  _normalizeCameraPose(poseSpec) {
    return {
      target: this._resolveTargetWorld(poseSpec),
      distance: Number(poseSpec.distance ?? 170) * 1.06,
      elevation: Number(poseSpec.elevation ?? 0.25),
      azimuth: Number(poseSpec.azimuth ?? -2.1),
      fov: Number(poseSpec.fov ?? 40),
    };
  }

  _applySceneConfig(scene) {
    const hasMri = Boolean(scene.mri && (scene.layout === '3d-mri' || scene.layout === 'mri-solo' || scene.layout === '3d-mri-overlay'));
    const wasSplit = this.viewportWrapEl?.classList.contains('is-mri-split');

    if (this.viewportWrapEl) {
      this.viewportWrapEl.classList.toggle('is-mri-split', hasMri);
    }
    if (this.mriSplitPaneEl) {
      this.mriSplitPaneEl.hidden = !hasMri;
    }
    this.mriSplitView?.setVisible(hasMri);
    if (wasSplit !== hasMri) {
      this.viewer._onResize();
    }

    this._resetStructureTransforms();
    for (const item of this.viewer.labelOverlay.items.values()) {
      if (item._baseName) {
        item.name = item._baseName;
        item.badgeEl.textContent = item._baseName;
      }
    }
    for (const item of this.viewer.labelOverlay.items.values()) {
      item.name = item._baseName || item.name;
    }

    const visibleStructs = scene.visibleStructures || [];
    const visibleSet = new Set(visibleStructs);
    const visiblePwNames = new Set(scene.visiblePathways || []);

    const sceneSubmodule = {
      id: this.baseSubmodule?.id || this.episode.submoduleId,
      label: this.baseSubmodule?.label || this.episode.title,
      structures: [...visibleStructs],
      pathways: this.allPathways
        .filter((p) => visiblePwNames.has(p.name))
        .map((p) => ({ ...p, nodes: [...p.nodes] })),
    };

    this.viewer.setSubmodule(sceneSubmodule, { animateCamera: false });
    this.viewer.setLayerVisible('cortex', scene.showCortex ?? true);
    this.viewer.setLayerVisible('structures', scene.showStructures ?? true);
    this.viewer.setLayerVisible('pathways', sceneSubmodule.pathways.length > 0);
    this.viewer.setCortexOpacity(scene.cortexOpacity ?? 0.34);

    const defaultLabelMode = scene.progressiveDisclosure ? 'hover' : 'all';
    this.viewer.setLabelMode(scene.labelMode || defaultLabelMode);
    this.viewer.clearGuidedStepFocus();

    const intervention = this._buildFilteredIntervention(
      scene.interventionId,
      visibleSet,
      Boolean(scene.suppressAlerts)
    );
    this.viewer.setIntervention(intervention, { compareBasal: false });

    for (const mesh of this.viewer.pathwayRenderer.tubeMeshes) {
      if (mesh.userData.basalActivity === 'hypo' || mesh.userData.activity === 'hypo') {
        const repeatCount = mesh.material?.alphaMap?.repeat?.x || 10;
        const morphTex = createMorphAlphaTexture(repeatCount);
        this.viewer.pathwayRenderer.textures.push(morphTex);
        mesh.material.alphaMap = morphTex;
        mesh.material.transparent = true;
        mesh.material.needsUpdate = true;
        mesh.userData._morphAlpha = morphTex;
        mesh.userData._lastSolidness = -1;
        setTubeDashSolidness(mesh, 0);
      }
    }
    for (const p of this.viewer.pathwayRenderer.particles) {
      p._baseSpeed = p.speed;
    }

    this.currentShowBrainstem =
      Boolean(scene.showBrainstem) || visibleSet.has('raphe') || visibleSet.has('lc');
    for (const mesh of this.viewer.brainstemRefMeshes) {
      mesh.visible = this.currentShowBrainstem;
    }

    if (scene.cameraSpec) {
      const spec = scene.cameraSpec;
      const endPose = this._normalizeCameraPose(spec.to || spec);
      let startPose;
      if (spec.from) {
        startPose = this._normalizeCameraPose(spec.from);
      } else if (spec.transitionType === 'tween' && this._lastCamPose) {
        startPose = { ...this._lastCamPose, target: this._lastCamPose.target.clone() };
      } else {
        startPose = { ...endPose, target: endPose.target.clone() };
      }
      this._shotStartPose = startPose;
      this._shotEndPose = endPose;
    } else {
      this._shotStartPose = null;
      this._shotEndPose = null;
    }

    this._renderSceneHud(scene);
    this._syncPauseMriSlider();
  }

  _renderSceneHud(scene) {
    if (!this.sceneHudEl) return;
    const toneClass = scene.badgeTone ? `tone-${scene.badgeTone}` : 'tone-default';
    const dtiLegendHtml =
      scene.fiberTracts?.visible && scene.fiberTracts?.showLegend
        ? `
          <div class="video-dti-pill">
            <span class="dti-hud-tag">DTI-RGB · HCP1065</span>
            <span class="dti-axis"><i class="dti-dot dti-r"></i>L-R</span>
            <span class="dti-axis"><i class="dti-dot dti-g"></i>A-P</span>
            <span class="dti-axis"><i class="dti-dot dti-b"></i>S-I</span>
          </div>`
        : '';

    this.sceneHudEl.innerHTML = `
      <div class="video-scene-kicker ${toneClass}">${escapeHtml(scene.badge || '')}</div>
      <div class="video-scene-title">${escapeHtml(scene.title || '')}</div>
      ${dtiLegendHtml}
    `;
  }

  _updateCamera(scene, u, t) {
    if (scene.cameraSpec && this._shotStartPose && this._shotEndPose) {
      const spec = scene.cameraSpec;
      const dur = Math.max(0.001, scene.endSec - scene.startSec);
      const transDur = spec.transitionType === 'tween' ? spec.transitionSec || dur : 0.001;
      const rawTrans = spec.transitionType === 'tween' ? clamp((t - scene.startSec) / transDur, 0, 1) : 1;
      const k = cubicBezier01(rawTrans, 0.22, 1.0, 0.36, 1.0);
      const breathU = 0.45 * u + 0.55 * (0.5 - 0.5 * Math.cos(Math.PI * clamp(u, 0, 1)));

      const s = this._shotStartPose;
      const e = this._shotEndPose;
      const target = new THREE.Vector3().lerpVectors(s.target, e.target, k);
      const dollyPct = spec.dollyBreathPct ?? 0.045;
      const dist = lerp(s.distance, e.distance, k) * (1 - dollyPct * breathU);
      const elev = lerp(s.elevation, e.elevation, k);
      const microRad = ((spec.microOrbitDeg ?? 4.0) * Math.PI) / 180;
      const azim = lerp(s.azimuth, e.azimuth, k) + microRad * clamp(u, 0, 1);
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
      this._lastCamPose = { target: target.clone(), distance: dist, elevation: elev, azimuth: azim, fov };
      return;
    }

    // Legacy camera path (used in tag.json)
    const easedU = easeInOutCubic(u);
    const fromPos = new THREE.Vector3(...(scene.camera?.fromPos || [-175, 58, -170]));
    const toPos = new THREE.Vector3(...(scene.camera?.toPos || scene.camera?.fromPos || [-175, 58, -170]));
    const fromTarget = new THREE.Vector3(...(scene.camera?.fromTarget || [0, -6, -8]));
    const toTarget = new THREE.Vector3(...(scene.camera?.toTarget || scene.camera?.fromTarget || [0, -6, -8]));

    const pos = new THREE.Vector3().lerpVectors(fromPos, toPos, easedU);
    if (scene.camera?.arcHeight) pos.y += Math.sin(u * Math.PI) * scene.camera.arcHeight;
    const target = new THREE.Vector3().lerpVectors(fromTarget, toTarget, easedU);
    pos.sub(target).multiplyScalar(1.06).add(target);

    if (Math.abs(this.viewer.camera.fov - 42) > 0.01) {
      this.viewer.camera.fov = 42;
      this.viewer.camera.updateProjectionMatrix();
    }
    this.viewer.camera.position.copy(pos);
    this.viewer.controls.target.copy(target);
    this.viewer.controls.update();
  }

  _setMeshStyle(mesh, { opacity, emissiveIntensity, transparent, depthWrite, frostedScale, frostedHighlight, frostedMinAlpha }) {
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
    const customLabelMap = new Map();

    for (const h of highlights) {
      const start = h.startSec ?? scene.startSec;
      const end = h.endSec ?? scene.endSec;
      if (t >= start && t <= end) activeMap.set(h.id, h);
      else if (t > end) revealedSet.add(h.id);

      const lblRange = Array.isArray(h.labelSec) ? h.labelSec : [start, end];
      const isLast = lblRange[1] >= scene.endSec - 0.001;
      if (t >= lblRange[0] && (isLast ? t <= lblRange[1] : t < lblRange[1])) {
        labelIds.add(h.id);
        if (h.label) customLabelMap.set(h.id, h.label);
      }
    }

    for (const mesh of this.viewer.structureMeshes) {
      if (!mesh.visible) continue;
      const sid = mesh.userData.id;
      const activeHit = activeMap.get(sid);
      const occCap = occluders[sid];

      if (activeHit) {
        const isTransMesh = FROSTED_CORTICAL_IDS.has(sid) || sid === 'hypothalamus';
        mesh.renderOrder = isTransMesh ? 0.55 : 0;
        this._setMeshStyle(mesh, {
          opacity: 1.0,
          emissiveIntensity: activeHit.intensity ?? 0.88,
          transparent: isTransMesh,
          depthWrite: !isTransMesh,
          frostedScale: 0.52,
          frostedHighlight: 0.45,
          frostedMinAlpha: 0.16,
        });
        const s = pulseScaleAt(t - (activeHit.startSec ?? scene.startSec));
        const c = mesh.userData._centroidRas;
        mesh.scale.setScalar(s);
        mesh.position.set((1 - s) * c.x, (1 - s) * c.y, (1 - s) * c.z);
        continue;
      }

      mesh.scale.setScalar(1);
      mesh.position.set(0, 0, 0);

      if (occCap !== undefined) {
        mesh.renderOrder = 0.65;
        this._setMeshStyle(mesh, {
          opacity: occCap,
          emissiveIntensity: 0.04,
          transparent: true,
          depthWrite: false,
          frostedScale: clamp(occCap / 0.55, 0.08, 0.45),
          frostedHighlight: 0.0,
          frostedMinAlpha: 0.0,
        });
      } else if (revealedSet.has(sid)) {
        const isTransMesh = FROSTED_CORTICAL_IDS.has(sid) || sid === 'hypothalamus';
        mesh.renderOrder = mesh.userData._baseRenderOrder ?? 0;
        this._setMeshStyle(mesh, {
          opacity: 0.78,
          emissiveIntensity: 0.24,
          transparent: true,
          depthWrite: !isTransMesh,
          frostedScale: 0.34,
          frostedHighlight: 0.15,
          frostedMinAlpha: 0.06,
        });
      } else {
        mesh.renderOrder = 0.6;
        this._setMeshStyle(mesh, {
          opacity: 0.16,
          emissiveIntensity: 0.08,
          transparent: true,
          depthWrite: false,
          frostedScale: 0.18,
          frostedHighlight: 0.0,
          frostedMinAlpha: 0.0,
        });
      }
    }

    return { labelIds, customLabelMap };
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
    const speedScaleByIdx = new Map();

    if (mode === 'hyper_loop') {
      for (const mesh of pr.tubeMeshes) {
        mesh.material.emissiveIntensity = 0.86 + 0.26 * Math.sin(t * 7.2 + mesh.userData.pathwayIndex);
        speedScaleByIdx.set(mesh.userData.pathwayIndex, 1.35);
      }
    } else if (mode === 'hypo_sputter') {
      const flicker = Math.pow(0.5 + 0.5 * Math.sin(t * 10.5) * Math.cos(t * 3.7), 2);
      for (const mesh of pr.tubeMeshes) {
        setTubeDashSolidness(mesh, 0);
        mesh.material.transparent = true;
        mesh.material.opacity = 0.16 + 0.38 * flicker;
        mesh.material.emissiveIntensity = 0.22;
        speedScaleByIdx.set(mesh.userData.pathwayIndex, 0.55);
      }
    } else if (mode === 'pathology_mix') {
      const flicker = Math.pow(0.5 + 0.5 * Math.sin(t * 8.2) * Math.cos(t * 3.1), 2);
      for (const mesh of pr.tubeMeshes) {
        if (mesh.userData.basalActivity === 'hypo') {
          setTubeDashSolidness(mesh, 0);
          mesh.material.transparent = true;
          mesh.material.opacity = 0.72 + 0.18 * flicker;
          mesh.material.emissiveIntensity = 0.34 + 0.14 * flicker;
          speedScaleByIdx.set(mesh.userData.pathwayIndex, 0.52);
        } else {
          mesh.material.transparent = false;
          mesh.material.opacity = 1.0;
          mesh.material.emissiveIntensity = 0.88 + 0.24 * Math.sin(t * 6.8 + mesh.userData.pathwayIndex);
          speedScaleByIdx.set(mesh.userData.pathwayIndex, 1.4);
        }
      }
    } else if (mode === 'serotonin_restore') {
      const gStart = sem.growStartSec ?? scene.startSec;
      const gEnd = sem.growEndSec ?? scene.endSec;
      const g = smootherstep((t - gStart) / Math.max(0.01, gEnd - gStart));
      for (const mesh of pr.tubeMeshes) {
        if (mesh.userData.pathwayType === 'serotonin') {
          setTubeDashSolidness(mesh, g);
          mesh.material.transparent = true;
          mesh.material.opacity = lerp(0.32, 1.0, g);
          mesh.material.emissiveIntensity = lerp(0.24, 0.96, g);
          speedScaleByIdx.set(mesh.userData.pathwayIndex, lerp(0.65, 1.35, g));
        } else {
          mesh.material.transparent = true;
          mesh.material.opacity = lerp(0.95, 0.42, g);
          mesh.material.emissiveIntensity = lerp(0.9, 0.22, g);
          speedScaleByIdx.set(mesh.userData.pathwayIndex, lerp(1.25, 0.45, g));
        }
      }
    } else if (mode === 'therapeutic_restore') {
      const gStart = sem.growStartSec ?? scene.startSec;
      const gEnd = sem.growEndSec ?? scene.endSec;
      const uProg = smootherstep((t - gStart) / Math.max(0.01, gEnd - gStart));
      const g = clamp(lerp(sem.progressFrom ?? 0, sem.progressTo ?? 1, uProg), 0, 1);
      const restoreTypes = new Set(sem.restoreTypes || ['serotonin']);
      for (const mesh of pr.tubeMeshes) {
        if (restoreTypes.has(mesh.userData.pathwayType) || mesh.userData.basalActivity === 'hypo') {
          const pwG = restoreTypes.has(mesh.userData.pathwayType) || sem.restoreHypoFull ? g : Math.max(0, g * 0.55);
          setTubeDashSolidness(mesh, pwG);
          mesh.material.transparent = true;
          mesh.material.opacity = lerp(0.74, 1.0, pwG);
          mesh.material.emissiveIntensity = lerp(0.34, 0.92, pwG);
          speedScaleByIdx.set(mesh.userData.pathwayIndex, lerp(0.55, 1.24, pwG));
        } else {
          mesh.material.transparent = true;
          mesh.material.opacity = lerp(0.95, 0.36, g);
          mesh.material.emissiveIntensity = lerp(0.9, 0.22, g);
          speedScaleByIdx.set(mesh.userData.pathwayIndex, lerp(1.35, 0.46, g));
        }
      }
    } else if (mode === 'bipolar_seesaw') {
      const maniaStart = sem.maniaStartSec ?? scene.startSec;
      const depStart = sem.depStartSec ?? scene.endSec;
      const dep = smootherstep((t - depStart) / 0.9);
      const maniaIn = smootherstep((t - maniaStart) / 0.5);
      for (const mesh of pr.tubeMeshes) {
        if (mesh.userData.pathwayType === 'dopamine') {
          const pulse = 0.5 + 0.5 * Math.sin(t * 9.0 + mesh.userData.pathwayIndex);
          const e = lerp(0.6, 1.0, maniaIn) * (0.88 + 0.12 * pulse);
          if (!mesh.userData._morphAlpha) {
            const morphTex = createMorphAlphaTexture(mesh.material?.alphaMap?.repeat?.x || 12);
            pr.textures.push(morphTex);
            mesh.userData._morphAlpha = morphTex;
            mesh.userData._lastSolidness = -1;
          }
          setTubeDashSolidness(mesh, 1 - dep);
          mesh.material.transparent = true;
          mesh.material.opacity = lerp(1.0, 0.45, dep);
          mesh.material.emissiveIntensity = lerp(e, 0.18, dep);
          speedScaleByIdx.set(mesh.userData.pathwayIndex, lerp(1.55, 0.32, dep));
        } else {
          setTubeDashSolidness(mesh, 0);
          mesh.material.transparent = true;
          mesh.material.opacity = 0.55;
          mesh.material.emissiveIntensity = 0.28;
          speedScaleByIdx.set(mesh.userData.pathwayIndex, 0.6);
        }
      }
    } else if (mode === 'manic_switch_surge') {
      const s = smootherstep((t - (sem.surgeStartSec ?? scene.startSec)) / 0.8);
      const pulse = 0.5 + 0.5 * Math.sin(t * 12.0);
      for (const mesh of pr.tubeMeshes) {
        setTubeDashSolidness(mesh, lerp(0.25, 1.0, s));
        mesh.material.transparent = true;
        mesh.material.opacity = lerp(0.7, 1.0, s);
        mesh.material.emissiveIntensity = lerp(0.38, 0.9 + 0.35 * pulse, s);
        speedScaleByIdx.set(mesh.userData.pathwayIndex, lerp(0.6, 2.3, s));
      }
    } else if (mode === 'withdrawal_shift') {
      const drop = smootherstep((t - (sem.dropStartSec ?? scene.startSec)) / 2.2);
      const stress = smootherstep((t - (sem.stressStartSec ?? scene.startSec + 3.0)) / 1.0);
      const pulse = 0.5 + 0.5 * Math.sin(t * 9.5);
      for (const mesh of pr.tubeMeshes) {
        if (mesh.userData.pathwayType === 'dopamine') {
          if (!mesh.userData._morphAlpha) {
            const morphTex = createMorphAlphaTexture(mesh.material?.alphaMap?.repeat?.x || 12);
            pr.textures.push(morphTex);
            mesh.userData._morphAlpha = morphTex;
            mesh.userData._lastSolidness = -1;
          }
          setTubeDashSolidness(mesh, 1 - drop);
          mesh.material.transparent = true;
          mesh.material.opacity = lerp(0.95, 0.36, drop);
          mesh.material.emissiveIntensity = lerp(0.85, 0.14, drop);
          speedScaleByIdx.set(mesh.userData.pathwayIndex, lerp(1.3, 0.28, drop));
        } else {
          mesh.material.transparent = true;
          mesh.material.opacity = lerp(0.22, 1.0, stress);
          mesh.material.emissiveIntensity = lerp(0.18, 0.86 + 0.28 * pulse, stress);
          speedScaleByIdx.set(mesh.userData.pathwayIndex, lerp(0.45, 1.85, stress));
        }
      }
    }

    for (const p of pr.particles) {
      if (!p.mesh.visible) continue;
      const speedScale = speedScaleByIdx.get(p.pathwayIndex) ?? 1.0;
      const effSpeed = (p._baseSpeed ?? p.speed) * speedScale;
      const tCurve = (p.phaseOffset + t * effSpeed) % 1.0;
      p.mesh.position.copy(p.curve.getPointAt(tCurve));
    }
  }

  _applyFiberTracts(scene, t) {
    const ftr = this.viewer?.fiberTractRenderer;
    const activeTractIds = new Set();
    if (!ftr || ftr.tractEntries.length === 0) return activeTractIds;

    const cfg = scene.fiberTracts;
    if (!cfg || !cfg.visible) {
      ftr.setState({ visible: false, hemiFilter: 'both' });
      return activeTractIds;
    }

    ftr.setState({ visible: true, hemiFilter: cfg.hemiFilter || 'both' });
    const allowedSet = Array.isArray(cfg.visibleTracts) ? new Set(cfg.visibleTracts) : null;
    const focusSet = new Set(Array.isArray(cfg.focusTracts) ? cfg.focusTracts : []);

    for (const h of scene.activeHighlights || []) {
      if (!ftr.meshesById.has(h.id)) continue;
      const start = h.startSec ?? scene.startSec;
      const end = h.endSec ?? scene.endSec;
      if (t >= start && t <= end) focusSet.add(h.id);
    }

    const hasFocus = focusSet.size > 0;
    const baseOp = cfg.opacity ?? 0.92;
    const dimOp = cfg.dimOpacity ?? 0.12;

    for (const entry of ftr.tractEntries) {
      const hemiOk = ftr._isHemiAllowed(entry.hemisphere);
      const bundleOk = !allowedSet || allowedSet.has(entry.bundleId);
      entry.lineObj.visible = hemiOk && bundleOk;
      if (!entry.lineObj.visible) continue;

      activeTractIds.add(entry.bundleId);
      const mat = entry.lineObj.material;
      const isFocused = !hasFocus || focusSet.has(entry.bundleId);
      mat.transparent = true;
      mat.opacity = isFocused ? baseOp : dimOp;
      mat.depthWrite = hasFocus ? isFocused : false;
      mat.needsUpdate = true;
    }
    return activeTractIds;
  }

  _applyGlobalNetworkWave(scene, t) {
    const w = scene.globalNetworkWave;
    const peakEnd = w.peakEndSec ?? scene.endSec;
    const dimEnd = w.dimEndSec ?? scene.endSec;
    const highPulse = 0.5 + 0.5 * Math.sin(t * (w.pulseHz ?? 5.2));
    let energy;
    if (t < peakEnd) {
      const rampIn = smootherstep((t - scene.startSec) / 1.2);
      energy = lerp(0.45, 0.82 + 0.18 * highPulse, rampIn);
    } else {
      const d = smootherstep((t - peakEnd) / Math.max(0.01, dimEnd - peakEnd));
      energy = lerp(0.82 + 0.18 * highPulse, w.floorEnergy ?? 0.14, d);
    }

    for (const mesh of this.viewer.structureMeshes) {
      if (!mesh.visible) continue;
      const isFrosted = FROSTED_CORTICAL_IDS.has(mesh.userData.id);
      mesh.renderOrder = isFrosted ? 0.55 : 0;
      this._setMeshStyle(mesh, {
        opacity: lerp(0.35, 1.0, energy),
        emissiveIntensity: lerp(0.05, 0.85, energy),
        transparent: isFrosted || energy < 0.98,
        depthWrite: !isFrosted && energy >= 0.98,
        frostedScale: lerp(0.18, 0.52, energy),
        frostedHighlight: lerp(0.0, 0.45, energy),
        frostedMinAlpha: 0.0,
      });
    }

    const ftr = this.viewer?.fiberTractRenderer;
    if (ftr && ftr.visible) {
      for (const entry of ftr.tractEntries) {
        if (!entry.lineObj.visible) continue;
        entry.lineObj.material.transparent = true;
        entry.lineObj.material.opacity = lerp(0.32, 0.94, energy);
        entry.lineObj.material.needsUpdate = true;
      }
    }
  }

  _updateMri(scene, easedU) {
    const hasMri = Boolean(scene.mri && (scene.layout === '3d-mri' || scene.layout === 'mri-solo' || scene.layout === '3d-mri-overlay'));
    if (!hasMri || !this.mriMeta) {
      this.viewer.setMriState({ modality: 'off' });
      return;
    }

    const plane = scene.mri.plane || 'axial';
    const planeMeta = this.mriMeta.planes[plane];
    if (!planeMeta) return;

    const fromMm = scene.mri.fromMm ?? planeMeta.default_mm;
    const toMm = scene.mri.toMm ?? fromMm;
    const rawMm = this.manualMriSlice !== null ? this.manualMriSlice : Math.round(lerp(fromMm, toMm, easedU));
    const sliceMm = clamp(rawMm, planeMeta.min_mm, planeMeta.max_mm);
    const sliceIndex = sliceMm - planeMeta.min_mm;
    const { pageIndex, localIndex } = mriDataLoader.getPageAndLocalIndex(planeMeta, sliceIndex);

    const sheetImage = this.mriCache.sheets.get(`t1:${plane}:${pageIndex}`);
    const texture = this.mriCache.textures.get(`t1:${plane}:${pageIndex}`);
    const segData = this.mriCache.segByPlane.get(plane) || null;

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
      flipCut: Boolean(scene.mri.flipCut),
    });

    const activeIds = new Set(scene.mri.highlightStructures || scene.visibleStructures || []);
    this.mriSplitView?.render({
      modality: 't1',
      plane,
      planeMeta,
      sliceIndex,
      localIndex,
      sliceMm,
      sheetImage,
      segData,
      segIds: this.mriMeta.seg_ids,
      activeStructureIds: activeIds,
      centroids: this.viewer.centroids,
      brightness: scene.mri.brightness ?? 1.12,
      contrast: scene.mri.contrast ?? 1.18,
    });
  }

  _renderAtTime(timeSec, { applyCamera = true } = {}) {
    if (!this.episode || !this.clinicalScenes.length) return;
    const t = clamp(timeSec, 0, Math.max(0, this.clinicalEndSec - 0.0001));
    let sceneIdx = this.clinicalScenes.findIndex((s) => t >= s.startSec && t < s.endSec);
    if (sceneIdx === -1) sceneIdx = this.clinicalScenes.length - 1;
    const scene = this.clinicalScenes[sceneIdx];

    if (sceneIdx !== this.activeSceneIndex) {
      this.activeSceneIndex = sceneIdx;
      this.activeSubtitleKey = '';
      this.lastChipsKey = '';
      this._applySceneConfig(scene);
      this._updateActiveChapterUI(sceneIdx);
    }

    const dur = Math.max(0.001, scene.endSec - scene.startSec);
    const u = clamp((t - scene.startSec) / dur, 0, 1);
    const easedU = easeInOutCubic(u);

    if (applyCamera) {
      this._updateCamera(scene, u, t);
    }

    this._updateMri(scene, easedU);

    let progressiveLabelIds = null;
    let customLabelMap = null;
    if (scene.progressiveDisclosure) {
      const pd = this._applyProgressiveDisclosure(scene, t);
      progressiveLabelIds = pd.labelIds;
      customLabelMap = pd.customLabelMap;
    }

    for (const [sid, item] of this.viewer.labelOverlay.items.entries()) {
      item.name = customLabelMap?.get(sid) || scene.customLabels?.[sid] || item._baseName || item.name;
    }

    this._applyPathwaySemantics(scene, t);
    const activeTractLabelIds = this._applyFiberTracts(scene, t);

    if (scene.globalNetworkWave) {
      this._applyGlobalNetworkWave(scene, t);
    }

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
        if (alertInfo) applyMaterialAlertPulse(mesh.material, alertInfo.severity, pulse01);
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
    let highlightedIds = scene.progressiveDisclosure ? new Set(progressiveLabelIds) : new Set(structureIds);
    for (const tid of activeTractLabelIds) {
      if (!scene.progressiveDisclosure || progressiveLabelIds?.has(tid)) {
        highlightedIds.add(tid);
      }
    }

    if (this.state === 'paused') {
      if (this.showAllLabelsOnPause) {
        highlightedIds = new Set([...(scene.visibleStructures || []), ...activeTractLabelIds]);
        this.viewer.setLabelMode('all');
      } else {
        const hoverModeSet = new Set(highlightedIds);
        for (const sid of scene.visibleStructures || []) {
          if (scene.activeHighlights?.some((h) => h.id === sid && t >= (h.startSec ?? scene.startSec))) {
            hoverModeSet.add(sid);
          }
        }
        highlightedIds = hoverModeSet;
        this.viewer.setLabelMode(scene.labelMode || (scene.progressiveDisclosure ? 'hover' : 'all'));
      }
    } else {
      this.viewer.setLabelMode(scene.labelMode || (scene.progressiveDisclosure ? 'hover' : 'all'));
    }

    const selData = this.viewer.selectedObject?.userData;
    const selectedId = selData?.kind === 'structure' || selData?.kind === 'tract' ? selData.id : null;
    if (selectedId) highlightedIds.add(selectedId);

    this.viewer.labelOverlay.update({
      camera: this.viewer.camera,
      brainRootGroup: this.viewer.brainRootGroup,
      activeStructureIds:
        activeTractLabelIds.size > 0
          ? new Set([...this.viewer.activeStructureIds, ...activeTractLabelIds])
          : this.viewer.activeStructureIds,
      structuresVisible: this.viewer.layers.structures,
      hemiFilter: this.viewer.hemiFilter,
      selectedId,
      hoveredId: this.viewer.hoveredObject?.userData?.id || null,
      highlightedIds,
      mriClipTest: null,
    });

    this._updateDockProgressAndSubtitles(scene, t);
  }

  _renderDockStructure() {
    if (!this.playerDockEl || !this.episode) return;
    const dur = Math.max(1, this.clinicalEndSec);

    const chapterMarkers = this.clinicalScenes
      .map((sc, idx) => {
        const leftPct = clamp((sc.startSec / dur) * 100, 0, 99.2);
        return `
          <button
            type="button"
            class="video-chapter-dot"
            data-scene-idx="${idx}"
            data-seek-sec="${sc.startSec}"
            style="left:${leftPct.toFixed(2)}%"
            title="Cap. ${idx + 1}: ${escapeHtml(sc.title || sc.badge || '')}"
          ></button>`;
      })
      .join('');

    this.playerDockEl.innerHTML = `
      <div class="video-dock-top-row">
        <div class="video-subtitle-box" id="video-subtitle-box"></div>
        <div class="video-now-chips" id="video-now-chips" aria-label="Estruturas em cena agora"></div>
      </div>

      <div class="video-mri-pause-bar" id="video-mri-pause-bar" hidden>
        <span class="video-mri-pause-label" id="video-mri-pause-label">Fatia RM</span>
        <input type="range" id="video-mri-pause-slider" min="-76" max="86" value="0" step="1" />
        <span class="video-mri-pause-val" id="video-mri-pause-val">0 mm</span>
        <button type="button" class="mini-btn" id="btn-video-mri-reset">↺ Fatia do vídeo</button>
      </div>

      <div class="video-timeline-wrap">
        <div class="video-timeline-track" id="video-timeline-track">
          <div class="video-timeline-fill" id="video-timeline-fill"></div>
          <div class="video-chapters-layer" id="video-chapters-layer">${chapterMarkers}</div>
          <input
            type="range"
            id="video-scrubber"
            class="video-scrubber"
            min="0"
            max="${dur.toFixed(2)}"
            step="0.05"
            value="0"
            aria-label="Linha do tempo do vídeo"
          />
        </div>
      </div>

      <div class="video-controls-row">
        <div class="video-controls-left">
          <button type="button" class="video-ctrl-btn" id="btn-video-back" title="Voltar 5 segundos (←)">⏮ 5s</button>
          <button type="button" class="video-ctrl-btn is-play" id="btn-video-play" title="Play / Pausar (Espaço)">▶ Play</button>
          <button type="button" class="video-ctrl-btn" id="btn-video-fwd" title="Avançar 5 segundos (→)">5s ⏭</button>
          <span class="video-time-readout" id="video-time-readout">00:00 / ${formatSec(dur)}</span>
        </div>
        <div class="video-controls-right">
          <button type="button" class="video-ctrl-btn" id="btn-video-labels" hidden title="Mostrar todos os rótulos enquanto pausado">Rótulos</button>
          <div class="video-speed-group" role="group" aria-label="Velocidade">
            ${[0.75, 1, 1.25, 1.5]
              .map(
                (sp) =>
                  `<button type="button" class="video-speed-btn ${sp === this.playbackRate ? 'is-active' : ''}" data-speed="${sp}">${sp}x</button>`
              )
              .join('')}
          </div>
        </div>
      </div>
    `;

    this.playerDockEl.querySelector('#btn-video-play')?.addEventListener('click', () => {
      if (this.state === 'playing') this.pause({ reason: 'button' });
      else if (this.state === 'ended') this.restartAndPlay();
      else this.play();
    });
    this.playerDockEl.querySelector('#btn-video-back')?.addEventListener('click', () => {
      this.seek(this.currentTime - 5);
    });
    this.playerDockEl.querySelector('#btn-video-fwd')?.addEventListener('click', () => {
      this.seek(this.currentTime + 5);
    });
    this.playerDockEl.querySelector('#btn-video-labels')?.addEventListener('click', (e) => {
      this.showAllLabelsOnPause = !this.showAllLabelsOnPause;
      e.currentTarget.classList.toggle('is-active', this.showAllLabelsOnPause);
      this._renderAtTime(this.currentTime, { applyCamera: false });
    });

    this.playerDockEl.querySelectorAll('.video-speed-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.setPlaybackRate(btn.dataset.speed));
    });

    this.playerDockEl.querySelectorAll('.video-chapter-dot').forEach((dot) => {
      dot.addEventListener('click', (e) => {
        e.stopPropagation();
        const sec = Number(dot.dataset.seekSec || 0);
        this.seek(sec + 0.04);
      });
    });

    const scrubber = this.playerDockEl.querySelector('#video-scrubber');
    if (scrubber) {
      scrubber.addEventListener('input', () => {
        this._isScrubbing = true;
        const val = Number(scrubber.value || 0);
        if (this.state === 'playing') this.pause({ reason: 'scrub' });
        this.seek(val);
      });
      scrubber.addEventListener('change', () => {
        this._isScrubbing = false;
      });
    }

    const mriSlider = this.playerDockEl.querySelector('#video-mri-pause-slider');
    if (mriSlider) {
      mriSlider.addEventListener('input', () => {
        this.manualMriSlice = Number(mriSlider.value);
        this._syncPauseMriSlider();
        this._renderAtTime(this.currentTime, { applyCamera: false });
      });
    }
    this.playerDockEl.querySelector('#btn-video-mri-reset')?.addEventListener('click', () => {
      this.manualMriSlice = null;
      this._syncPauseMriSlider();
      this._renderAtTime(this.currentTime, { applyCamera: false });
    });

    this._updatePlayPauseButtons();
  }

  _updatePlayPauseButtons() {
    const playBtn = this.playerDockEl?.querySelector('#btn-video-play');
    if (playBtn) {
      if (this.state === 'playing') {
        playBtn.textContent = '⏸ Pausar';
        playBtn.classList.remove('is-resume');
      } else if (this.currentTime > 0.25 && this.state === 'paused') {
        playBtn.textContent = '▶ Retomar rota';
        playBtn.classList.add('is-resume');
      } else {
        playBtn.textContent = '▶ Play';
        playBtn.classList.remove('is-resume');
      }
    }
    const labelsBtn = this.playerDockEl?.querySelector('#btn-video-labels');
    if (labelsBtn) {
      labelsBtn.hidden = this.state !== 'paused';
      labelsBtn.classList.toggle('is-active', this.showAllLabelsOnPause);
    }
  }

  _syncPauseMriSlider() {
    const bar = this.playerDockEl?.querySelector('#video-mri-pause-bar');
    if (!bar) return;
    const scene = this.getCurrentScene();
    const hasMri = Boolean(
      this.state === 'paused' &&
        scene?.mri &&
        (scene.layout === '3d-mri' || scene.layout === 'mri-solo' || scene.layout === '3d-mri-overlay') &&
        this.mriMeta?.planes?.[scene.mri.plane || 'axial']
    );
    bar.hidden = !hasMri;
    if (!hasMri) return;

    const plane = scene.mri.plane || 'axial';
    const pMeta = this.mriMeta.planes[plane];
    const dur = Math.max(0.001, scene.endSec - scene.startSec);
    const easedU = easeInOutCubic(clamp((this.currentTime - scene.startSec) / dur, 0, 1));
    const scriptMm = clamp(
      Math.round(lerp(scene.mri.fromMm ?? pMeta.default_mm, scene.mri.toMm ?? scene.mri.fromMm ?? pMeta.default_mm, easedU)),
      pMeta.min_mm,
      pMeta.max_mm
    );
    const activeMm = this.manualMriSlice !== null ? clamp(this.manualMriSlice, pMeta.min_mm, pMeta.max_mm) : scriptMm;

    const planeLabel = plane === 'axial' ? 'Axial (Z)' : plane === 'coronal' ? 'Coronal (Y)' : 'Sagital (X)';
    const lblEl = this.playerDockEl.querySelector('#video-mri-pause-label');
    const sliderEl = this.playerDockEl.querySelector('#video-mri-pause-slider');
    const valEl = this.playerDockEl.querySelector('#video-mri-pause-val');
    const resetBtn = this.playerDockEl.querySelector('#btn-video-mri-reset');

    if (lblEl) lblEl.textContent = `RM ${planeLabel}`;
    if (sliderEl) {
      sliderEl.min = String(pMeta.min_mm);
      sliderEl.max = String(pMeta.max_mm);
      sliderEl.value = String(activeMm);
    }
    if (valEl) valEl.textContent = `${activeMm > 0 ? '+' : ''}${activeMm} mm`;
    if (resetBtn) resetBtn.hidden = this.manualMriSlice === null;
  }

  _updateActiveChapterUI(sceneIdx) {
    this.playerDockEl?.querySelectorAll('.video-chapter-dot').forEach((dot) => {
      const idx = Number(dot.dataset.sceneIdx);
      dot.classList.toggle('is-active', idx === sceneIdx);
      dot.classList.toggle('is-past', idx < sceneIdx);
    });
  }

  _updateDockProgressAndSubtitles(scene, t) {
    if (!this.playerDockEl) return;
    const dur = Math.max(1, this.clinicalEndSec);
    const pct = clamp((t / dur) * 100, 0, 100);

    const fillEl = this.playerDockEl.querySelector('#video-timeline-fill');
    if (fillEl) fillEl.style.width = `${pct.toFixed(2)}%`;

    const scrubber = this.playerDockEl.querySelector('#video-scrubber');
    if (scrubber && !this._isScrubbing) scrubber.value = t.toFixed(2);

    const readout = this.playerDockEl.querySelector('#video-time-readout');
    if (readout) readout.textContent = `${formatSec(t)} / ${formatSec(dur)}`;

    // Subtitles
    const subs = scene.subtitles || [];
    let subIdx = subs.findIndex((s) => t >= s.startSec && t < s.endSec);
    if (subIdx === -1 && subs.length > 0) {
      subIdx = t >= subs[subs.length - 1].startSec ? subs.length - 1 : 0;
    }
    const subKey = `${this.activeSceneIndex}:${subIdx}`;
    if (subKey !== this.activeSubtitleKey) {
      this.activeSubtitleKey = subKey;
      const box = this.playerDockEl.querySelector('#video-subtitle-box');
      if (box) {
        const subText = subIdx >= 0 ? subs[subIdx].text : scene.title || '';
        box.innerHTML = formatRichText(subText || '');
      }
    }

    // "Em cena agora" clickable chips (structures + HCP1065 tracts)
    const activeIds = [];
    const seen = new Set();
    for (const h of scene.activeHighlights || []) {
      const s = h.startSec ?? scene.startSec;
      const e = h.endSec ?? scene.endSec;
      if (t >= s && t <= e && !seen.has(h.id)) {
        seen.add(h.id);
        activeIds.push(h.id);
      }
    }
    for (const tid of scene.fiberTracts?.focusTracts || []) {
      if (!seen.has(tid)) {
        seen.add(tid);
        activeIds.push(tid);
      }
    }
    if (activeIds.length === 0) {
      for (const sid of (scene.visibleStructures || []).slice(0, 5)) {
        if (!seen.has(sid)) {
          seen.add(sid);
          activeIds.push(sid);
        }
      }
    }

    const chipsKey = `${this.activeSceneIndex}:${activeIds.join(',')}`;
    if (chipsKey !== this.lastChipsKey) {
      this.lastChipsKey = chipsKey;
      const chipsWrap = this.playerDockEl.querySelector('#video-now-chips');
      if (chipsWrap) {
        const tractMap = this.viewer.fiberTractRenderer?.getCentroidsMap?.() || {};
        chipsWrap.innerHTML =
          '<span class="video-chips-prefix">Em cena:</span>' +
          activeIds
            .slice(0, 5)
            .map((id) => {
              const isTract = Boolean(tractMap[id]);
              const name =
                tractMap[id]?.name ||
                this.viewer.centroids?.[id]?.name ||
                this.viewer.morphoCentroids?.[id]?.name ||
                id;
              const shortName = name.replace(/\s*\([^)]*\)\s*/g, '').trim();
              return `<button type="button" class="video-now-chip ${isTract ? 'is-tract' : ''}" data-chip-kind="${isTract ? 'tract' : 'structure'}" data-chip-id="${escapeHtml(id)}" title="Pausar e explicar ${escapeHtml(name)}">${escapeHtml(shortName)}</button>`;
            })
            .join('');

        chipsWrap.querySelectorAll('.video-now-chip').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.focusItemFromChip(btn.dataset.chipKind, btn.dataset.chipId);
          });
        });
      }
    }
  }
}
