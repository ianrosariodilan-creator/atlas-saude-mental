import './loop1x1.css';
import * as THREE from 'three';
import { AtlasViewer } from '../../web/src/viewer/AtlasViewer.js';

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

function smootherstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/**
 * Smooth periodic envelope in [0, 1) -> [0, 1]:
 * 0.00..0.08: intact closed brain
 * 0.08..0.42: outward layered explosion
 * 0.42..0.60: open floating plateau
 * 0.60..0.92: smooth magnetic reassembly
 * 0.92..1.00: intact closed brain (matches u=0 seamlessly)
 */
function explodeCurve(u, tierDelay = 0) {
  const openStart = 0.08 + tierDelay;
  const openEnd = 0.42 + tierDelay * 0.45;
  const closeStart = 0.60 - tierDelay * 0.35;
  const closeEnd = 0.92 - tierDelay * 0.5;

  if (u < openStart) return 0;
  if (u < openEnd) return smootherstep((u - openStart) / (openEnd - openStart));
  if (u < closeStart) return 1;
  if (u < closeEnd) return 1 - smootherstep((u - closeStart) / (closeEnd - closeStart));
  return 0;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatBrandHtml(brand) {
  const idx = brand.indexOf('-');
  if (idx > 0 && idx < brand.length - 1) {
    const left = escapeHtml(brand.slice(0, idx));
    const right = escapeHtml(brand.slice(idx + 1));
    return `<span class="brand-prefix">${left}</span><span class="brand-sep">-</span><span class="brand-author">${right}</span>`;
  }
  return `<span class="brand-author">${escapeHtml(brand)}</span>`;
}

function getMeshCentroidRas(mesh, centroids) {
  const sid = mesh.userData?.id;
  const hemi = mesh.userData?.hemisphere;
  const entry = centroids?.[sid];
  if (entry) {
    const pt = hemi === 'left' ? entry.left : hemi === 'right' ? entry.right : entry.center;
    if (pt) return new THREE.Vector3(pt.x, pt.y, pt.z);
  }
  if (!mesh.geometry.boundingBox) {
    mesh.geometry.computeBoundingBox();
  }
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
    return {
      offsetRas: new THREE.Vector3(signX * 44, radialDir.y * 8, 10),
      tierDelay: 0.0,
    };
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
    return {
      offsetRas: new THREE.Vector3(signX * 6, -7, -10),
      tierDelay: 0.12,
    };
  }
  if (LAYER_5_HYPOTHAL_PIT.has(sid)) {
    if (sid === 'pituitary') {
      return { offsetRas: new THREE.Vector3(0, 12, -18), tierDelay: 0.12 };
    }
    if (sid === 'hypothalamus') {
      return { offsetRas: new THREE.Vector3(signX * 2, 8, -12), tierDelay: 0.12 };
    }
    return { offsetRas: new THREE.Vector3(0, 5, -8), tierDelay: 0.12 };
  }
  if (LAYER_5_BRAINSTEM.has(sid)) {
    return {
      offsetRas: new THREE.Vector3(sid === 'lc' ? signX * 3 : 0, -12, -22),
      tierDelay: 0.12,
    };
  }

  return {
    offsetRas: radialDir.clone().multiplyScalar(16),
    tierDelay: 0.08,
  };
}

class LoopDirector1x1 {
  constructor(viewportEl) {
    this.viewportEl = viewportEl;
    this.viewer = null;
    this.explodeItems = [];
    this.target = new THREE.Vector3(0, -8, -6);
  }

  async init() {
    this.viewer = new AtlasViewer(this.viewportEl);
    cancelAnimationFrame(this.viewer._rafId);
    this.viewer.controls.enableDamping = false;
    this.viewer.renderer.setPixelRatio(1);

    await this.viewer.load();
    cancelAnimationFrame(this.viewer._rafId);

    this.viewer.setFreeOverview({ animateCamera: false, ventriclesOnly: false });
    this.viewer.setLabelMode('hidden');
    this.viewer.setLayerVisible('cortex', true);
    this.viewer.setLayerVisible('structures', true);
    this.viewer.setLayerVisible('pathways', false);
    this.viewer.setCortexOpacity(0.54);

    const allMeshes = [
      ...this.viewer.cortexMeshes,
      ...this.viewer.brainstemRefMeshes,
      ...this.viewer.structureMeshes,
    ];

    this.explodeItems = allMeshes.map((mesh) => {
      const { offsetRas, tierDelay } = computeExplodeSpec(mesh, this.viewer.centroids);
      return {
        mesh,
        basePos: mesh.position.clone(),
        offsetRas,
        tierDelay,
      };
    });

    this.renderAt(0);
  }

  renderAt(rawU) {
    if (!this.viewer) return;
    const u = ((rawU % 1) + 1) % 1;

    // 1. Update layered exploded positions in RAS
    for (const item of this.explodeItems) {
      const e = explodeCurve(u, item.tierDelay);
      item.mesh.position.copy(item.basePos).addScaledVector(item.offsetRas, e);
    }

    // 2. Soften outer cortical glass shell during open plateau so internal nuclei shine
    const eShell = explodeCurve(u, 0.0);
    this.viewer.setCortexOpacity(lerp(0.54, 0.26, eShell));

    // 3. Seamless 360-degree camera orbit synchronized with explosion distance
    const globalExplode = explodeCurve(u, 0.03);
    const theta = -Math.PI * 0.75 + Math.PI * 2 * u;
    const elev = 0.28 + 0.09 * Math.sin(Math.PI * 2 * u);
    const radius = 305 + 95 * globalExplode;

    const cosElev = Math.cos(elev);
    this.viewer.camera.position.set(
      this.target.x + radius * cosElev * Math.cos(theta),
      this.target.y + radius * Math.sin(elev),
      this.target.z + radius * cosElev * Math.sin(theta)
    );
    this.viewer.controls.target.copy(this.target);
    this.viewer.controls.update();

    this.viewer.renderer.render(this.viewer.scene, this.viewer.camera);
  }
}

async function start() {
  const params = new URLSearchParams(window.location.search);
  const isHeadless = params.get('headless') === '1';
  const brand = params.get('brand') || 'NeuroAtlas-DilanRosario';

  if (isHeadless) {
    document.body.classList.add('is-headless');
  }

  const brandTextEl = document.getElementById('brand-text');
  if (brandTextEl) {
    brandTextEl.innerHTML = formatBrandHtml(brand);
  }

  const viewportEl = document.getElementById('viewport-1x1');
  const director = new LoopDirector1x1(viewportEl);
  await director.init();

  window.__LOOP_DIRECTOR = director;
  window.renderLoopAt = (u) => director.renderAt(u);
  window.__LOOP_READY = true;

  if (!isHeadless) {
    setupInteractivePreview(director);
  }
}

function setupInteractivePreview(director) {
  const loopFrame = document.getElementById('loop-frame');
  const controlsEl = document.getElementById('preview-controls');
  const playBtn = document.getElementById('btn-play-pause');
  const scrubber = document.getElementById('timeline-scrubber');
  const readout = document.getElementById('time-readout');

  controlsEl.hidden = false;

  function fitFrame() {
    const availW = window.innerWidth - 40;
    const availH = window.innerHeight - 90;
    const scale = Math.min(availW / 1080, availH / 1080, 1);
    loopFrame.style.transform = `scale(${scale.toFixed(4)})`;
    loopFrame.style.marginTop = `${((1080 * scale - 1080) / 2).toFixed(1)}px`;
    loopFrame.style.marginBottom = `${((1080 * scale - 1080) / 2).toFixed(1)}px`;
  }
  fitFrame();
  window.addEventListener('resize', fitFrame);

  let playing = true;
  let u = 0;
  let lastTs = 0;
  const durationSec = 6.0;

  function updateUI(val) {
    scrubber.value = String(val);
    readout.textContent = `${Math.round(val * 100)}%`;
  }

  function tick(ts) {
    if (!playing) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min((ts - lastTs) / 1000, 0.1);
    lastTs = ts;
    u = (u + dt / durationSec) % 1;
    director.renderAt(u);
    updateUI(u);
    requestAnimationFrame(tick);
  }

  playBtn.addEventListener('click', () => {
    playing = !playing;
    playBtn.textContent = playing ? '⏸ Pausar' : '▶ Play';
    lastTs = 0;
    if (playing) requestAnimationFrame(tick);
  });

  scrubber.addEventListener('input', () => {
    playing = false;
    playBtn.textContent = '▶ Play';
    u = Number(scrubber.value);
    director.renderAt(u);
    updateUI(u);
  });

  requestAnimationFrame(tick);
}

start().catch((err) => {
  console.error(err);
  window.__LOOP_ERROR = String(err);
});
