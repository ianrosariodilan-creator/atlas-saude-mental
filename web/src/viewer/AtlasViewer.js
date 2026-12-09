import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import { resolveAsset } from '../utils/assets.js';
import {
  FROSTED_CORTICAL_IDS,
  VENTRICULAR_IDS,
  applyMaterialAlertPulse,
  applyMriSectionClipping,
  createBrainstemRefMaterial,
  createCortexGlassMaterial,
  createMorphoTerritoryMaterial,
  createStructureMaterial,
  setMaterialVisualState,
} from './materials.js';
import { PathwayRenderer } from './pathways.js';
import { VascularRenderer } from './VascularRenderer.js';
import { FiberTractRenderer } from './FiberTractRenderer.js';
import { LabelOverlay } from './LabelOverlay.js';
import { MriSlice3D } from './MriSlice3D.js';

export const CAMERA_PRESETS = {
  anterolateral: { pos: [-165, 62, -160], target: [0, -6, -8] },
  frontal: { pos: [0, 12, -235], target: [0, -6, -8] },
  left: { pos: [-235, 10, -8], target: [0, -6, -8] },
  right: { pos: [235, 10, -8], target: [0, -6, -8] },
  superior: { pos: [0, 245, -18], target: [0, -6, -8] },
  deep: { pos: [-115, 36, -110], target: [0, -8, -4] },
  inferior_willis: { pos: [0, -210, -45], target: [0, -16, 6] },
  cavernous_focus: { pos: [-36, -18.0, -108], target: [0, -27.2, -1.5] },
  cavernous_coronal: { pos: [0, -23.5, -114], target: [0, -27.5, -1.5] },
  cavernous_lateral: { pos: [-96, -15.0, -64], target: [0, -26.8, 0.0] },
  cavernous_superior: { pos: [-18, 52, -74], target: [0, -26.5, -1.5] },
};

const CAVERNOUS_INNER_PRIORITY_IDS = new Set([
  'art_aci',
  'cn_vi',
  'cn_iii',
  'cn_iv',
  'cn_v1',
  'cn_v2',
  'pituitary',
]);

const SMALL_FOCUS_IDS = new Set([
  'stn',
  'vta',
  'snc',
  'snr',
  'lc',
  'raphe',
  'pag',
  'vep',
  'accumbens',
  'gpi',
  'gpe',
  'exa',
  'hypothalamus',
  'pituitary',
  'mammillary',
  'amygdala',
  'r3_heschl',
  'r3_tlv',
  'r4_entorhinal',
  'r4_ifg_orbitalis',
  'r5_cc_genu',
  'optic_chiasm',
  'art_acoa',
  'art_acop',
  'ven_cavernoso',
  'ven_galeno',
  'ven_confluencia',
  'cn_iii',
  'cn_iv',
  'cn_v1',
  'cn_v2',
  'cn_vi',
  'sphenoid_sinus',
]);

const MORPHO_CEREBRAL_TERRITORY_IDS = new Set(['terr_aca', 'terr_acm', 'terr_acp']);
const MORPHO_BRAINSTEM_TERRITORY_IDS = new Set(['terr_mesencefalo', 'terr_ponte', 'terr_bulbo']);
const MORPHO_CEREBELLUM_TERRITORY_IDS = new Set(['terr_cerebelo_sca', 'terr_cerebelo_aica', 'terr_cerebelo_pica']);
const MORPHO_TERRITORY_IDS = new Set([
  ...MORPHO_CEREBRAL_TERRITORY_IDS,
  ...MORPHO_BRAINSTEM_TERRITORY_IDS,
  ...MORPHO_CEREBELLUM_TERRITORY_IDS,
]);
const LCR_VENTRICLE_IDS = new Set([
  'r3_flv',
  'r3_lv_body',
  'r3_olv_atrium',
  'r3_tlv',
  'third_ventricle',
  'fourth_ventricle',
]);

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function createAlertHaloTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const cx = 64;
  const cy = 64;

  const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 62);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.35)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.65, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.82, 'rgba(255, 255, 255, 0.28)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class AtlasViewer {
  constructor(container, { onSelect, onHover } = {}) {
    this.container = container;
    this.onSelect = onSelect;
    this.onHover = onHover;

    this.centroids = {};
    this.problemsMap = null;
    this.guidedStudy = null;
    this.pharmacology = null;
    this.examsBank = null;
    this.activeSubmodule = null;
    this.activeIntervention = null;
    this.isComparingBasal = false;
    this.ventriclesOnly = false;
    this.activeStructureIds = new Set();

    this.cortexMeshes = [];
    this.brainstemRefMeshes = [];
    this.structureMeshes = [];
    this.meshesById = new Map();

    // Modo Morfo state
    this.morphoTerritoryMeshes = [];
    this.morphoMeshesById = new Map();
    this.morphoCentroids = {};
    this.morphoRoteiros = null;
    this._morphoLoadPromise = null;
    this._userCortexOpacity = 0.55;
    this.morphoConfig = {
      active: false,
      submoduleId: null,
      submode: 'willis',
      territoryRegion: 'all',
      overlayArteries: false,
    };

    this.selectedObject = null;
    this.hoveredObject = null;
    this.externalFocus = null; // { kind: 'structure' | 'pathway', id?, pathwayIndex? }
    this.guidedFocus = null; // { structureIds: Set<string>, pathwayIndices: Set<number> }
    this.pulsingStructureId = null;
    this._pulseElapsed = 0;
    this.studyTargetSelected = false;
    this.studyBlindHover = false;
    this._alertPulseElapsed = 0;
    this._alertMap = new Map();
    this._alertSprites = [];
    this._alertHaloTexture = null;

    this.hemiFilter = 'both'; // 'left' | 'right' | 'both'
    this.layers = {
      cortex: true,
      structures: true,
      pathways: true,
    };

    this.clipConfig = {
      sagittal: { enabled: false, value: 0, flip: false },
      coronal: { enabled: false, value: 10, flip: false },
      axial: { enabled: false, value: 20, flip: false },
    };

    this._mriSplitActive = false;
    this._mriOverlayClip = null;
    this.cameraTween = null;
    this._bottomCardObstructionPx = 0;
    this._viewOffsetCurrentY = 0;
    this._viewOffsetTargetY = 0;
    this.customRenderHook = null;
    this._guidedZoomScale = 1.0;

    this._initScene();
    this._bindEvents();
    this._animate();
  }

  _initScene() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b14);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 1, 1200);
    this.camera.position.set(...CAMERA_PRESETS.anterolateral.pos);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.localClippingEnabled = true;
    this.container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.78);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
    keyLight.position.set(-140, 180, -140);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
    fillLight.position.set(160, 60, 140);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.45);
    rimLight.position.set(0, -140, 120);
    this.scene.add(rimLight);

    // 2D Decluttered Labels + SVG Leader Lines
    this.labelOverlay = new LabelOverlay(this.container);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 38;
    this.controls.maxDistance = 420;
    this.controls.target.set(...CAMERA_PRESETS.anterolateral.target);
    this.controls.update();

    // Cancel camera tween immediately on user drag/wheel
    this._onControlsStart = () => {
      this.cameraTween = null;
    };
    this.controls.addEventListener('start', this._onControlsStart);

    // Single -90 deg X rotation on root group to map MNI152 RAS (Z-up) -> Three.js (Y-up)
    this.brainRootGroup = new THREE.Group();
    this.brainRootGroup.name = 'mni152_2009c_root';
    this.brainRootGroup.rotation.x = -Math.PI / 2;
    this.scene.add(this.brainRootGroup);

    this.cortexMaterial = createCortexGlassMaterial(0.55);
    this.brainstemRefMaterial = createBrainstemRefMaterial();
    this.pathwayRenderer = new PathwayRenderer(this.brainRootGroup);
    this.vascularRenderer = new VascularRenderer(this.brainRootGroup);
    this.fiberTractRenderer = new FiberTractRenderer(this.brainRootGroup);
    this.mriSlice3D = new MriSlice3D(this.brainRootGroup);
    this.alertHalosGroup = new THREE.Group();
    this.alertHalosGroup.name = 'pharma_alert_halos';
    this.brainRootGroup.add(this.alertHalosGroup);
    this._alertHaloTexture = createAlertHaloTexture();

    this.raycaster = new THREE.Raycaster();
    this.raycaster.params.Line = { threshold: 2.0 };
    this.pointer = new THREE.Vector2();
    this.pointerDownPos = new THREE.Vector2();
    this.clock = new THREE.Clock();
  }

  async load() {
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(resolveAsset('draco/'));

    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);

    const [gltf, centroidsResp, problemsResp, guidedResp, pharmaResp, examsResp] = await Promise.all([
      gltfLoader.loadAsync(resolveAsset('models/mental_health_atlas.glb')),
      fetch(resolveAsset('data/centroids.json')),
      fetch(resolveAsset('data/problems_map.json')),
      fetch(resolveAsset('data/guided_study.json')),
      fetch(resolveAsset('data/pharmacology.json')),
      fetch(resolveAsset('data/exams_bank.json')),
    ]);

    if (!centroidsResp.ok) throw new Error(`Failed to load centroids.json (${centroidsResp.status})`);
    if (!problemsResp.ok) throw new Error(`Failed to load problems_map.json (${problemsResp.status})`);
    if (!guidedResp.ok) throw new Error(`Failed to load guided_study.json (${guidedResp.status})`);
    if (!pharmaResp.ok) throw new Error(`Failed to load pharmacology.json (${pharmaResp.status})`);
    if (!examsResp.ok) throw new Error(`Failed to load exams_bank.json (${examsResp.status})`);

    this.centroids = await centroidsResp.json();
    this.problemsMap = await problemsResp.json();
    this.guidedStudy = await guidedResp.json();
    this.pharmacology = await pharmaResp.json();
    this.examsBank = await examsResp.json();

    const structureMaterials = new Map();

    gltf.scene.traverse((obj) => {
      if (!obj.isMesh) return;
      const meta = obj.userData?.id ? obj.userData : obj.parent?.userData;
      if (!meta?.id) return;

      const sid = meta.id;
      obj.userData = {
        kind: 'structure',
        id: sid,
        name: meta.name || sid,
        atlas: meta.atlas || 'MNI152_2009c',
        hemisphere: meta.hemisphere || 'unknown',
      };

      if (sid === 'cortex_glass') {
        obj.material = this.cortexMaterial;
        obj.renderOrder = 1;
        this.cortexMeshes.push(obj);
      } else if (sid === 'brainstem_ref') {
        obj.material = this.brainstemRefMaterial;
        obj.renderOrder = 1;
        this.brainstemRefMeshes.push(obj);
      } else {
        if (!structureMaterials.has(sid)) {
          structureMaterials.set(sid, createStructureMaterial(sid));
        }
        const mat = structureMaterials.get(sid).clone();
        mat.userData = { ...structureMaterials.get(sid).userData };
        obj.material = mat;
        obj.renderOrder = FROSTED_CORTICAL_IDS.has(sid) ? 0.5 : 0;
        this.structureMeshes.push(obj);

        if (!this.meshesById.has(sid)) {
          this.meshesById.set(sid, []);
        }
        this.meshesById.get(sid).push(obj);
      }
    });

    this.brainRootGroup.add(gltf.scene);
    this.brainRootGroup.updateMatrixWorld(true);
    this.allCentroids = { ...this.centroids, ...this.vascularRenderer.getCentroidsMap() };
    this.labelOverlay.registerCentroids(this.allCentroids);
    this.setFreeOverview({ animateCamera: false });
    dracoLoader.dispose();

    return {
      problemsMap: this.problemsMap,
      centroids: this.centroids,
      guidedStudy: this.guidedStudy,
      pharmacology: this.pharmacology,
      examsBank: this.examsBank,
    };
  }

  async ensureMorphoLoaded() {
    if (this.morphoRoteiros) {
      return {
        morphoRoteiros: this.morphoRoteiros,
        morphoCentroids: this.morphoCentroids,
        allCentroids: this.allCentroids,
      };
    }
    if (this._morphoLoadPromise) return this._morphoLoadPromise;

    this._morphoLoadPromise = (async () => {
      const dracoLoader = new DRACOLoader();
      dracoLoader.setDecoderPath(resolveAsset('draco/'));
      const gltfLoader = new GLTFLoader();
      gltfLoader.setDRACOLoader(dracoLoader);

      const [
        gltfR1,
        gltfR2,
        gltfR3,
        gltfR4,
        gltfR5,
        r1CentroidsResp,
        r2CentroidsResp,
        r3CentroidsResp,
        r4CentroidsResp,
        r5CentroidsResp,
        hcpMetaResp,
        hcpBinResp,
        roteirosResp,
      ] = await Promise.all([
        gltfLoader.loadAsync(resolveAsset('models/morpho_r1.glb')),
        gltfLoader.loadAsync(resolveAsset('models/morpho_r2.glb')),
        gltfLoader.loadAsync(resolveAsset('models/morpho_r3.glb')),
        gltfLoader.loadAsync(resolveAsset('models/morpho_r4.glb')),
        gltfLoader.loadAsync(resolveAsset('models/morpho_r5.glb')),
        fetch(resolveAsset('data/morpho_r1_centroids.json')),
        fetch(resolveAsset('data/morpho_r2_centroids.json')),
        fetch(resolveAsset('data/morpho_r3_centroids.json')),
        fetch(resolveAsset('data/morpho_r4_centroids.json')),
        fetch(resolveAsset('data/morpho_r5_centroids.json')),
        fetch(resolveAsset('data/hcp1065_r5_tracts.json')),
        fetch(resolveAsset('data/hcp1065_r5_tracts.bin')),
        fetch(resolveAsset('data/morpho_roteiros.json')),
      ]);

      if (!r1CentroidsResp.ok) {
        throw new Error(`Failed to load morpho_r1_centroids.json (${r1CentroidsResp.status})`);
      }
      if (!r2CentroidsResp.ok) {
        throw new Error(`Failed to load morpho_r2_centroids.json (${r2CentroidsResp.status})`);
      }
      if (!r3CentroidsResp.ok) {
        throw new Error(`Failed to load morpho_r3_centroids.json (${r3CentroidsResp.status})`);
      }
      if (!r4CentroidsResp.ok) {
        throw new Error(`Failed to load morpho_r4_centroids.json (${r4CentroidsResp.status})`);
      }
      if (!r5CentroidsResp.ok) {
        throw new Error(`Failed to load morpho_r5_centroids.json (${r5CentroidsResp.status})`);
      }
      if (!hcpMetaResp.ok || !hcpBinResp.ok) {
        throw new Error(`Failed to load HCP1065 R5 tractography (${hcpMetaResp.status}/${hcpBinResp.status})`);
      }
      if (!roteirosResp.ok) {
        throw new Error(`Failed to load morpho_roteiros.json (${roteirosResp.status})`);
      }

      const [r1Centroids, r2Centroids, r3Centroids, r4Centroids, r5Centroids, hcpMeta, hcpBuffer] =
        await Promise.all([
          r1CentroidsResp.json(),
          r2CentroidsResp.json(),
          r3CentroidsResp.json(),
          r4CentroidsResp.json(),
          r5CentroidsResp.json(),
          hcpMetaResp.json(),
          hcpBinResp.arrayBuffer(),
        ]);
      this.fiberTractRenderer.loadFromBuffers(hcpMeta, hcpBuffer);
      this.morphoCentroids = {
        ...r1Centroids,
        ...r2Centroids,
        ...r3Centroids,
        ...r4Centroids,
        ...r5Centroids,
        ...this.fiberTractRenderer.getCentroidsMap(),
      };
      this.morphoRoteiros = await roteirosResp.json();

      const morphoMaterials = new Map();
      const registerMorphoScene = (gltfScene) => {
        gltfScene.traverse((obj) => {
          if (!obj.isMesh) return;
          const meta = obj.userData?.id ? obj.userData : obj.parent?.userData;
          if (!meta?.id) return;
          const sid = meta.id;
          obj.userData = {
            kind: 'structure',
            isMorphoMesh: true,
            id: sid,
            name: meta.name || sid,
            atlas: meta.atlas || 'CerebrA',
            hemisphere: meta.hemisphere || 'unknown',
          };
          if (!morphoMaterials.has(sid)) {
            morphoMaterials.set(
              sid,
              MORPHO_TERRITORY_IDS.has(sid)
                ? createMorphoTerritoryMaterial(sid)
                : createStructureMaterial(sid)
            );
          }
          const mat = morphoMaterials.get(sid).clone();
          mat.userData = { ...morphoMaterials.get(sid).userData };
          obj.material = mat;
          obj.visible = false;
          obj.renderOrder = MORPHO_TERRITORY_IDS.has(sid)
            ? 0.35
            : FROSTED_CORTICAL_IDS.has(sid)
            ? 0.5
            : 0;

          this.morphoTerritoryMeshes.push(obj);
          if (!this.morphoMeshesById.has(sid)) {
            this.morphoMeshesById.set(sid, []);
          }
          this.morphoMeshesById.get(sid).push(obj);

          if (!this.meshesById.has(sid)) {
            this.meshesById.set(sid, []);
          }
          this.meshesById.get(sid).push(obj);
        });
        this.brainRootGroup.add(gltfScene);
      };

      registerMorphoScene(gltfR1.scene);
      registerMorphoScene(gltfR2.scene);
      registerMorphoScene(gltfR3.scene);
      registerMorphoScene(gltfR4.scene);
      registerMorphoScene(gltfR5.scene);
      this.brainRootGroup.updateMatrixWorld(true);
      dracoLoader.dispose();

      this.allCentroids = {
        ...this.centroids,
        ...this.morphoCentroids,
        ...this.vascularRenderer.getCentroidsMap(),
      };
      this.labelOverlay.registerCentroids(this.allCentroids);
      this._applyVisibility();

      return {
        morphoRoteiros: this.morphoRoteiros,
        morphoCentroids: this.morphoCentroids,
        allCentroids: this.allCentroids,
      };
    })();

    return this._morphoLoadPromise;
  }

  /**
   * Reset all selection, hover, cross-highlighting, and tooltip states cleanly.
   */
  _resetInteractionState() {
    this.selectedObject = null;
    this.hoveredObject = null;
    this.externalFocus = null;
    this.pulsingStructureId = null;
    this.studyTargetSelected = false;
    this.renderer.domElement.style.cursor = 'grab';
    this.onHover?.(null);
    this._refreshCrossHighlight();
  }

  setFreeOverview({ animateCamera = true, ventriclesOnly = false } = {}) {
    this.activeSubmodule = null;
    this.guidedFocus = null;
    this.activeIntervention = null;
    this.isComparingBasal = false;
    this._alertMap.clear();
    this._rebuildAlertHalos();
    this.labelOverlay.setInterventionAlerts(null);
    this.ventriclesOnly = Boolean(ventriclesOnly);
    this.activeStructureIds = this.ventriclesOnly
      ? new Set(VENTRICULAR_IDS)
      : new Set(Array.from(this.meshesById.keys()).filter((id) => !this.morphoMeshesById.has(id)));
    this.pathwayRenderer.clear();
    this._resetInteractionState();
    this._syncEffectiveCortexOpacity();
    this._applyVisibility();
    if (animateCamera) {
      if (this.ventriclesOnly) {
        this._tweenTo([-152, 38, -132], [0, -8, 10], 620);
      } else {
        this._tweenTo(CAMERA_PRESETS.anterolateral.pos, CAMERA_PRESETS.anterolateral.target, 620);
      }
    }
  }

  setSubmodule(submodule, { animateCamera = true } = {}) {
    this.activeSubmodule = submodule;
    this.guidedFocus = null;
    this.activeIntervention = null;
    this.isComparingBasal = false;
    this._alertMap.clear();
    this._rebuildAlertHalos();
    this.labelOverlay.setInterventionAlerts(null);
    this.ventriclesOnly = false;
    this.activeStructureIds = new Set(submodule?.structures || []);
    const centroidsMap = this.allCentroids || this.centroids;
    this.pathwayRenderer.setSubmodule(submodule, centroidsMap, this.problemsMap?.pathwayPalette);
    this.pathwayRenderer.setHemisphereFilter(this.hemiFilter);
    this._resetInteractionState();
    this._syncEffectiveCortexOpacity();
    this._applyVisibility();
    if (animateCamera) {
      this._frameSubmoduleGently();
    }
  }

  _clearAlertHalos() {
    for (const item of this._alertSprites) {
      this.alertHalosGroup.remove(item.sprite);
      item.sprite.material.dispose();
    }
    this._alertSprites = [];
  }

  _rebuildAlertHalos() {
    this._clearAlertHalos();
    if (!this.activeIntervention || this.isComparingBasal || this.labelOverlay.studyState.active) {
      return;
    }

    for (const [sid, alert] of this._alertMap.entries()) {
      const entry = this.centroids[sid];
      if (!entry) continue;
      const anchors =
        this.hemiFilter === 'left'
          ? [entry.left]
          : this.hemiFilter === 'right'
          ? [entry.right]
          : entry.center && Math.abs(entry.center.x) < 3.5
          ? [entry.center]
          : [entry.left, entry.right];

      const hex = alert.severity === 'danger' ? 0xef4444 : 0xf59e0b;
      const baseScale = SMALL_FOCUS_IDS.has(sid) ? 14 : 21;

      for (const pos of anchors) {
        if (!pos) continue;
        const mat = new THREE.SpriteMaterial({
          map: this._alertHaloTexture,
          color: hex,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          depthTest: false,
        });
        const sprite = new THREE.Sprite(mat);
        sprite.position.set(pos.x, pos.y, pos.z);
        sprite.scale.set(baseScale, baseScale, 1);
        sprite.renderOrder = 0.85;
        this.alertHalosGroup.add(sprite);
        this._alertSprites.push({ sprite, sid, baseScale, severity: alert.severity });
      }
    }
  }

  setIntervention(interventionOrNull, { compareBasal = false } = {}) {
    this.activeIntervention = interventionOrNull || null;
    this.isComparingBasal = Boolean(compareBasal);
    this._alertPulseElapsed = 0;

    if (!this.activeIntervention || this.isComparingBasal || !this.activeSubmodule) {
      this._alertMap.clear();
      this._rebuildAlertHalos();
      this.pathwayRenderer.setPathwayOverrides(null);
      this.labelOverlay.setInterventionAlerts(null);
      this._refreshCrossHighlight();
      return;
    }

    const overridesMap = new Map();
    for (const pe of this.activeIntervention.pathwayEffects || []) {
      overridesMap.set(pe.pathwayName, pe);
    }
    this.pathwayRenderer.setPathwayOverrides(overridesMap);

    this._alertMap.clear();
    for (const al of this.activeIntervention.adverseAlerts || []) {
      const prev = this._alertMap.get(al.structureId);
      if (!prev || al.severity === 'danger') {
        this._alertMap.set(al.structureId, al);
      }
    }
    this.labelOverlay.setInterventionAlerts(this._alertMap);
    this._rebuildAlertHalos();
    this._refreshCrossHighlight();
  }

  _frameSubmoduleGently() {
    // Gently re-center target on the average centroid of active structures without jarring jumps
    const centroidsMap = this.allCentroids || this.centroids;
    const pts = [];
    for (const sid of this.activeStructureIds) {
      const entry = centroidsMap[sid];
      if (!entry) continue;
      const c = this.hemiFilter === 'left' ? entry.left : this.hemiFilter === 'right' ? entry.right : entry.center;
      if (c) pts.push(new THREE.Vector3(c.x, c.y, c.z));
    }
    if (pts.length === 0) return;

    const avgRas = pts.reduce((acc, v) => acc.add(v), new THREE.Vector3()).divideScalar(pts.length);
    this.brainRootGroup.updateMatrixWorld(true);
    const worldTarget = avgRas.applyMatrix4(this.brainRootGroup.matrixWorld);

    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const dist = THREE.MathUtils.clamp(dir.length(), 165, 250);
    dir.normalize().multiplyScalar(dist);
    const nextPos = new THREE.Vector3().addVectors(worldTarget, dir);
    this._tweenTo([nextPos.x, nextPos.y, nextPos.z], [worldTarget.x, worldTarget.y, worldTarget.z], 580);
  }

  setHemisphere(hemi) {
    if (hemi !== 'left' && hemi !== 'right' && hemi !== 'both') return;
    this.hemiFilter = hemi;
    this.pathwayRenderer.setHemisphereFilter(hemi);
    this._resetInteractionState();
    this._applyVisibility();
    this._rebuildAlertHalos();
  }

  setLabelMode(mode) {
    this.labelOverlay.setMode(mode);
  }

  setLayerVisible(layerName, visible) {
    if (!(layerName in this.layers)) return;
    this.layers[layerName] = visible;
    this._applyVisibility();
  }

  setCortexOpacity(opacity01) {
    const clamped = THREE.MathUtils.clamp(opacity01, 0, 1);
    this._userCortexOpacity = clamped;
    this._syncEffectiveCortexOpacity();
  }

  _syncEffectiveCortexOpacity() {
    const subId = this.morphoConfig.submoduleId;
    if (
      !this.morphoConfig.active ||
      (subId !== 'r1_especifico' &&
        subId !== 'r2_especifico' &&
        subId !== 'r3_especifico' &&
        subId !== 'r4_especifico' &&
        subId !== 'r5_especifico')
    ) {
      this.cortexMaterial.uniforms.uOpacity.value = this._userCortexOpacity;
      return;
    }
    const submode = this.morphoConfig.submode;
    if (subId === 'r2_especifico') {
      this.cortexMaterial.uniforms.uOpacity.value =
        submode === 'macroscopia'
          ? Math.min(this._userCortexOpacity, 0.14)
          : Math.min(this._userCortexOpacity, 0.2);
      return;
    }
    if (subId === 'r3_especifico') {
      this.cortexMaterial.uniforms.uOpacity.value =
        submode === 'giros_ft'
          ? Math.min(this._userCortexOpacity, 0.14)
          : Math.min(this._userCortexOpacity, 0.18);
      return;
    }
    if (subId === 'r4_especifico') {
      this.cortexMaterial.uniforms.uOpacity.value =
        submode === 'cpf_controle'
          ? Math.min(this._userCortexOpacity, 0.16)
          : Math.min(this._userCortexOpacity, 0.2);
      return;
    }
    if (subId === 'r5_especifico') {
      this.cortexMaterial.uniforms.uOpacity.value =
        submode === 'conectividade_hcp1065'
          ? Math.min(this._userCortexOpacity, 0.15)
          : Math.min(this._userCortexOpacity, 0.18);
      return;
    }
    if (submode === 'territories') {
      this.cortexMaterial.uniforms.uOpacity.value = Math.min(this._userCortexOpacity, 0.16);
    } else if (submode === 'cavernous') {
      this.cortexMaterial.uniforms.uOpacity.value = Math.min(this._userCortexOpacity, 0.07);
    } else {
      this.cortexMaterial.uniforms.uOpacity.value = Math.min(this._userCortexOpacity, 0.2);
    }
  }

  setMorphoConfig(nextConfig = {}) {
    this.morphoConfig = {
      ...this.morphoConfig,
      ...nextConfig,
    };
    this._syncEffectiveCortexOpacity();
    this._applyVisibility();
    this._refreshCrossHighlight();
  }

  _getActiveMultiSubmodeIds() {
    const subId = this.morphoConfig.submoduleId;
    if (
      !this.morphoConfig.active ||
      (subId !== 'r2_especifico' &&
        subId !== 'r3_especifico' &&
        subId !== 'r4_especifico' &&
        subId !== 'r5_especifico')
    ) {
      return new Set();
    }
    const fallbackSubmode =
      subId === 'r3_especifico'
        ? 'giros_ft'
        : subId === 'r4_especifico'
        ? 'cpf_controle'
        : subId === 'r5_especifico'
        ? 'substratos_tp'
        : 'macroscopia';
    const submode = this.morphoConfig.submode || fallbackSubmode;
    const list =
      this.morphoConfig.submodeStructures || this.activeSubmodule?.submodeStructures?.[submode];
    return new Set(list || this.activeSubmodule?.structures || []);
  }

  _getVisibleMorphoTerritoryIds() {
    if (!this.morphoConfig.active || this.morphoConfig.submoduleId !== 'r1_especifico') {
      return new Set();
    }
    const submode = this.morphoConfig.submode;
    if (submode === 'cavernous') {
      return new Set(['optic_chiasm']);
    }
    if (submode !== 'territories') {
      return new Set();
    }
    const region = this.morphoConfig.territoryRegion || 'all';
    if (region === 'cerebro') return new Set(MORPHO_CEREBRAL_TERRITORY_IDS);
    if (region === 'tronco') return new Set(MORPHO_BRAINSTEM_TERRITORY_IDS);
    if (region === 'cerebelo') return new Set(MORPHO_CEREBELLUM_TERRITORY_IDS);
    if (region === 'tronco_cerebelo') {
      return new Set([...MORPHO_BRAINSTEM_TERRITORY_IDS, ...MORPHO_CEREBELLUM_TERRITORY_IDS]);
    }
    return new Set(MORPHO_TERRITORY_IDS);
  }

  setClippingPlane(axis, config) {
    this.clipConfig[axis] = { ...this.clipConfig[axis], ...config };
    this._updateClippingPlanes();
  }

  resetClippingPlanes() {
    this.clipConfig.sagittal.enabled = false;
    this.clipConfig.coronal.enabled = false;
    this.clipConfig.axial.enabled = false;
    this._updateClippingPlanes();
  }

  _updateClippingPlanes() {
    if (this._mriSplitActive || this._mriOverlayClip) return;
    const planes = [];
    const { sagittal, coronal, axial } = this.clipConfig;

    if (sagittal.enabled) {
      const sign = sagittal.flip ? 1 : -1;
      planes.push(new THREE.Plane(new THREE.Vector3(sign, 0, 0), sagittal.flip ? -sagittal.value : sagittal.value));
    }
    if (coronal.enabled) {
      const sign = coronal.flip ? -1 : 1;
      planes.push(new THREE.Plane(new THREE.Vector3(0, 0, sign), coronal.flip ? -coronal.value : coronal.value));
    }
    if (axial.enabled) {
      const sign = axial.flip ? 1 : -1;
      planes.push(new THREE.Plane(new THREE.Vector3(0, sign, 0), axial.flip ? -axial.value : axial.value));
    }

    // Apply clipping planes ONLY to cortical shell, never to solid internal structures
    this.cortexMaterial.clippingPlanes = planes;
    this.cortexMaterial.needsUpdate = true;
  }

  _buildMriPlane(plane, sliceMm, flip = false, planeOffsetMm = 0) {
    if (plane === 'axial') {
      // Default (+ -> - erasure): keeps Z_ras <= sliceMm - offset
      return flip
        ? new THREE.Plane(new THREE.Vector3(0, 1, 0), -(sliceMm + planeOffsetMm))
        : new THREE.Plane(new THREE.Vector3(0, -1, 0), sliceMm - planeOffsetMm);
    }
    if (plane === 'coronal') {
      // Default (+ -> - erasure): keeps Y_ras <= sliceMm - offset (Y_ras = -Z_world)
      return flip
        ? new THREE.Plane(new THREE.Vector3(0, 0, -1), -(sliceMm + planeOffsetMm))
        : new THREE.Plane(new THREE.Vector3(0, 0, 1), sliceMm - planeOffsetMm);
    }
    // sagittal: default (+ -> - erasure) keeps X_ras <= sliceMm - offset
    return flip
      ? new THREE.Plane(new THREE.Vector3(1, 0, 0), -(sliceMm + planeOffsetMm))
      : new THREE.Plane(new THREE.Vector3(-1, 0, 0), sliceMm - planeOffsetMm);
  }

  getMriActiveStructureIds() {
    const isolatedPwNodes = this._getSelectedPathwayNodeSet();
    const subId = this.morphoConfig.submoduleId;
    const isR1Specific = this.morphoConfig.active && subId === 'r1_especifico';
    const isMultiMorpho =
      this.morphoConfig.active &&
      (subId === 'r2_especifico' ||
        subId === 'r3_especifico' ||
        subId === 'r4_especifico' ||
        subId === 'r5_especifico');

    if (isR1Specific) {
      const submode = this.morphoConfig.submode;
      if (submode === 'territories') {
        return this._getVisibleMorphoTerritoryIds();
      }
      if (submode === 'cavernous') {
        return new Set(['pituitary', 'optic_chiasm']);
      }
      return new Set();
    }

    if (isMultiMorpho) {
      const multiSet = this._getActiveMultiSubmodeIds();
      if (!isolatedPwNodes) return multiSet;
      const intersected = new Set();
      for (const sid of multiSet) {
        if (isolatedPwNodes.has(sid)) intersected.add(sid);
      }
      return intersected;
    }

    return isolatedPwNodes || this.activeStructureIds;
  }

  getMriFocusedStructureIds() {
    if (this.labelOverlay.studyState.active) {
      if (this.labelOverlay.studyState.hideAllLabels && !this.labelOverlay.studyState.revealedName) {
        return null;
      }
      return this.labelOverlay.studyState.targetId
        ? new Set([this.labelOverlay.studyState.targetId])
        : null;
    }
    const selData = this.selectedObject?.userData;
    if (selData?.id && (selData.kind === 'structure' || selData.kind === 'tract')) {
      return new Set([selData.id]);
    }
    if (this.guidedFocus?.structureIds?.size > 0) {
      return this.guidedFocus.structureIds;
    }
    return null;
  }

  setMriState({
    modality,
    plane,
    mode,
    planeMeta,
    sliceIndex,
    localIndex = null,
    sliceMm,
    texture,
    sliceOpacity = 0.85,
    brightness = 1.0,
    contrast = 1.0,
    cutStructures = true,
    flipCut = false,
  }) {
    const internalTargets = [
      ...this.structureMeshes,
      ...this.brainstemRefMeshes,
      ...this.morphoTerritoryMeshes,
    ];

    if (!modality || modality === 'off' || !planeMeta) {
      this._mriSplitActive = false;
      this._mriOverlayClip = null;
      this.mriSlice3D.hideAll();
      applyMriSectionClipping(internalTargets, null);
      this.pathwayRenderer.setClippingPlane(null);
      this._updateClippingPlanes();
      return;
    }

    if (mode === 'split') {
      this._mriSplitActive = true;
      this._mriOverlayClip = null;
      this.pathwayRenderer.setClippingPlane(null);
      this.mriSlice3D.update({
        visibleMode: 'guide',
        plane,
        planeMeta,
        sliceIndex,
        localIndex,
        sliceMm,
      });

      const sectionPlane = this._buildMriPlane(plane, sliceMm, flipCut, 0);
      this.cortexMaterial.clippingPlanes = [sectionPlane];
      this.cortexMaterial.needsUpdate = true;

      if (cutStructures) {
        applyMriSectionClipping(internalTargets, sectionPlane);
      } else {
        applyMriSectionClipping(internalTargets, null);
      }
      return;
    }

    // 'overlay' mode: progressively erase 3D anatomy on the clipped side (+ -> - by default)
    this._mriSplitActive = false;
    const clipPlane = this._buildMriPlane(plane, sliceMm, flipCut, 0.18);
    this._mriOverlayClip = { plane, sliceMm, flip: flipCut };

    this.cortexMaterial.clippingPlanes = [clipPlane];
    this.cortexMaterial.needsUpdate = true;
    applyMriSectionClipping(internalTargets, clipPlane);
    this.pathwayRenderer.setClippingPlane(clipPlane);

    this.mriSlice3D.update({
      visibleMode: 'overlay',
      plane,
      planeMeta,
      sliceIndex,
      localIndex,
      sliceMm,
      texture,
      opacity: sliceOpacity,
      brightness,
      contrast,
    });
  }

  _syncCameraViewOffset() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;

    if (this._viewOffsetCurrentY > 0.25) {
      const clampedOffsetY = Math.min(this._viewOffsetCurrentY, h * 0.34);
      this.camera.setViewOffset(w, h, 0, clampedOffsetY, w, h);
    } else {
      this.camera.clearViewOffset();
    }
    this.camera.updateProjectionMatrix();
  }

  setGuidedViewportObstruction(bottomPx = 0, { expanded = false, adjustZoom = false } = {}) {
    const effectiveBottom = expanded ? Math.max(0, bottomPx) : 0;
    this._bottomCardObstructionPx = effectiveBottom;
    this._viewOffsetTargetY = effectiveBottom * 0.5;

    const prevScale = this._guidedZoomScale;
    const nextScale = expanded ? 1.18 : 1.0;
    this._guidedZoomScale = nextScale;

    if (adjustZoom && Math.abs(nextScale - prevScale) > 0.01) {
      const ratio = nextScale / prevScale;
      const target = this.controls.target.clone();
      const nextPos = new THREE.Vector3()
        .subVectors(this.camera.position, target)
        .multiplyScalar(ratio)
        .add(target);
      this._tweenTo([nextPos.x, nextPos.y, nextPos.z], [target.x, target.y, target.z], 420);
    }
  }

  _scaleCameraPos(posArr, targetArr, scale = 1.0) {
    if (!scale || Math.abs(scale - 1.0) < 1e-3) return posArr;
    const targetVec = new THREE.Vector3(...targetArr);
    const scaled = new THREE.Vector3(...posArr)
      .sub(targetVec)
      .multiplyScalar(scale)
      .add(targetVec);
    return [scaled.x, scaled.y, scaled.z];
  }

  setCameraPreset(presetKey, animate = true) {
    const normalized = presetKey === 'lateral' ? 'left' : presetKey;
    const preset = CAMERA_PRESETS[normalized];
    if (!preset) return;
    const posArr = this._scaleCameraPos(preset.pos, preset.target, this._guidedZoomScale);
    if (animate) {
      this._tweenTo(posArr, preset.target, 620);
    } else {
      this.cameraTween = null;
      this.camera.position.set(...posArr);
      this.controls.target.set(...preset.target);
      this.controls.update();
    }
  }

  _tweenTo(posArr, targetArr, durationMs = 600) {
    this.cameraTween = {
      startPos: this.camera.position.clone(),
      endPos: new THREE.Vector3(...posArr),
      startTarget: this.controls.target.clone(),
      endTarget: new THREE.Vector3(...targetArr),
      elapsed: 0,
      duration: durationMs / 1000,
    };
  }

  _getCandidateMeshesForId(sid) {
    const structList = this.meshesById.get(sid) || [];
    const vascList = this.vascularRenderer?.meshesById?.get(sid) || [];
    const tractList = this.fiberTractRenderer?.meshesById?.get(sid) || [];
    return [...structList, ...vascList, ...tractList];
  }

  focusStructureById(sid, { hemi = null, select = true, animate = true } = {}) {
    const allForSid = this._getCandidateMeshesForId(sid);
    const candidates = allForSid.filter((m) => m.visible);
    const allCandidates = candidates.length > 0 ? candidates : allForSid;
    const preferredHemi = hemi || (this.hemiFilter !== 'both' ? this.hemiFilter : 'right');
    const targetMesh =
      allCandidates.find((m) => m.userData.hemisphere === preferredHemi) || allCandidates[0];
    if (!targetMesh) return;

    if (select) {
      this.selectedObject = targetMesh;
      this.onSelect?.(targetMesh.userData);
      this._refreshCrossHighlight();
    }

    const centroidsMap = this.allCentroids || this.centroids;
    if (animate && centroidsMap[sid]) {
      const entry = centroidsMap[sid];
      const anchor =
        preferredHemi === 'left'
          ? entry.left
          : preferredHemi === 'right'
          ? entry.right
          : entry.center || entry.right;
      if (anchor) {
        this.brainRootGroup.updateMatrixWorld(true);
        const worldTarget = new THREE.Vector3(anchor.x, anchor.y, anchor.z).applyMatrix4(
          this.brainRootGroup.matrixWorld
        );
        const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
        if (dir.lengthSq() < 1e-4) dir.set(-1, 0.4, -1);
        dir.normalize();
        const isCavSubmode =
          this.morphoConfig.active &&
          this.morphoConfig.submoduleId === 'r1_especifico' &&
          this.morphoConfig.submode === 'cavernous';
        const zoomDist = isCavSubmode
          ? 88 * this._guidedZoomScale
          : (SMALL_FOCUS_IDS.has(sid) ? 102 : 155) * this._guidedZoomScale;
        const nextPos = new THREE.Vector3().addVectors(worldTarget, dir.multiplyScalar(zoomDist));
        this._tweenTo([nextPos.x, nextPos.y, nextPos.z], [worldTarget.x, worldTarget.y, worldTarget.z], 600);
      }
    }
  }

  selectStructureById(sid, hemi = null) {
    this.focusStructureById(sid, { hemi, select: true, animate: true });
  }

  /**
   * Smoothly frame a group of structures (e.g. from an exam question's 3D focus).
   */
  focusStructuresGroup(structureIds = [], { animate = true } = {}) {
    const centroidsMap = this.allCentroids || this.centroids;
    const validIds = Array.from(new Set(structureIds || [])).filter((sid) => centroidsMap[sid]);
    if (validIds.length === 0) {
      if (this.activeSubmodule) {
        this._frameSubmoduleGently();
      }
      return;
    }
    if (validIds.length === 1) {
      this.focusStructureById(validIds[0], { select: false, animate });
      return;
    }

    const preferredHemi = this.hemiFilter !== 'both' ? this.hemiFilter : 'right';
    this.brainRootGroup.updateMatrixWorld(true);
    const pts = [];
    for (const sid of validIds) {
      const entry = centroidsMap[sid];
      const anchor =
        preferredHemi === 'left'
          ? entry.left
          : preferredHemi === 'right'
          ? entry.right
          : entry.center || entry.right;
      if (anchor) {
        pts.push(new THREE.Vector3(anchor.x, anchor.y, anchor.z).applyMatrix4(this.brainRootGroup.matrixWorld));
      }
    }
    if (pts.length === 0) return;

    const centerWorld = pts
      .reduce((acc, p) => acc.add(p), new THREE.Vector3())
      .divideScalar(pts.length);
    let maxRadius = 0;
    for (const p of pts) {
      maxRadius = Math.max(maxRadius, p.distanceTo(centerWorld));
    }

    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    if (dir.lengthSq() < 1e-4) dir.set(-0.85, 0.35, -0.85);
    dir.normalize();

    const dist = THREE.MathUtils.clamp(maxRadius * 2.8 + 108, 128, 225) * this._guidedZoomScale;
    const nextPos = new THREE.Vector3().addVectors(centerWorld, dir.multiplyScalar(dist));
    const targetArr = [centerWorld.x, centerWorld.y, centerWorld.z];
    const posArr = [nextPos.x, nextPos.y, nextPos.z];

    if (animate) {
      this._tweenTo(posArr, targetArr, 650);
    } else {
      this.cameraTween = null;
      this.camera.position.set(...posArr);
      this.controls.target.set(...targetArr);
      this.controls.update();
    }
  }

  selectPathwayByIndex(pathwayIndex) {
    const match = this.pathwayRenderer.tubeMeshes.find(
      (m) => m.userData.pathwayIndex === pathwayIndex && m.visible
    ) || this.pathwayRenderer.tubeMeshes.find((m) => m.userData.pathwayIndex === pathwayIndex);
    if (!match) return;
    this.selectedObject = match;
    this.onSelect?.(match.userData);
    this._refreshCrossHighlight();
  }

  clearSelection() {
    this.selectedObject = null;
    this._refreshCrossHighlight();
  }

  _getSelectedPathwayNodeSet() {
    if (this.selectedObject?.userData?.kind !== 'pathway') return null;
    const pw = this.activeSubmodule?.pathways?.[this.selectedObject.userData.pathwayIndex];
    const nodes = this.selectedObject.userData.nodes || pw?.nodes || [];
    return nodes.length > 0 ? new Set(nodes) : null;
  }

  setExternalFocus(focusSpec) {
    this.externalFocus = focusSpec;
    this._refreshCrossHighlight();
  }

  flyToCameraSpec(cameraSpec, animate = true) {
    if (!cameraSpec) return;
    if (typeof cameraSpec === 'string') {
      this.setCameraPreset(cameraSpec, animate);
      return;
    }
    if (Array.isArray(cameraSpec.pos) && Array.isArray(cameraSpec.target)) {
      const posArr = this._scaleCameraPos(cameraSpec.pos, cameraSpec.target, this._guidedZoomScale);
      if (animate) {
        this._tweenTo(posArr, cameraSpec.target, 680);
      } else {
        this.cameraTween = null;
        this.camera.position.set(...posArr);
        this.controls.target.set(...cameraSpec.target);
        this.controls.update();
      }
    }
  }

  setGuidedStepFocus({ structureIds = [], pathwayNames = [], cameraPreset = null, animateCamera = true } = {}) {
    const baseIds = new Set(this.activeSubmodule?.structures || []);
    for (const sid of structureIds) baseIds.add(sid);
    this.activeStructureIds = baseIds;
    this._applyVisibility();

    const pathwayIndices = new Set();
    if (this.activeSubmodule?.pathways && Array.isArray(pathwayNames)) {
      this.activeSubmodule.pathways.forEach((pw, idx) => {
        if (pathwayNames.includes(pw.name)) {
          pathwayIndices.add(idx);
        }
      });
    }

    this.guidedFocus = {
      structureIds: new Set(structureIds),
      pathwayIndices,
    };
    this.selectedObject = null;
    this.pulsingStructureId = null;
    this._refreshCrossHighlight();

    if (cameraPreset) {
      this.flyToCameraSpec(cameraPreset, animateCamera);
    }
  }

  clearGuidedStepFocus() {
    this.guidedFocus = null;
    if (this.activeSubmodule) {
      this.activeStructureIds = new Set(this.activeSubmodule.structures || []);
      this._applyVisibility();
    }
    this._refreshCrossHighlight();
  }

  setStudyTarget(
    sid,
    {
      revealed = false,
      pulse = false,
      animateCamera = false,
      anatomicalName = null,
      hideAllLabels = false,
      selectMesh = true,
    } = {}
  ) {
    this.studyBlindHover = Boolean(hideAllLabels);
    if (this.studyBlindHover && this.hoveredObject) {
      this.hoveredObject = null;
      this.renderer.domElement.style.cursor = 'grab';
      this.onHover?.(null);
    }

    if (!sid) {
      this.pulsingStructureId = null;
      this.selectedObject = null;
      this.studyTargetSelected = false;
      this.labelOverlay.setStudyState({ active: true, targetId: null, revealedName: null, hideAllLabels });
      this._refreshCrossHighlight();
      return;
    }

    const allForSid = this._getCandidateMeshesForId(sid);
    const candidates = allForSid.filter((m) => m.visible);
    const allCandidates = candidates.length > 0 ? candidates : allForSid;
    const preferredHemi = this.hemiFilter !== 'both' ? this.hemiFilter : 'right';
    const targetMesh = allCandidates.find((m) => m.userData.hemisphere === preferredHemi) || allCandidates[0];

    this.studyTargetSelected = Boolean(selectMesh);
    this.selectedObject = selectMesh ? targetMesh || null : null;
    this.pulsingStructureId = pulse ? sid : null;
    this._pulseElapsed = 0;

    this.labelOverlay.setStudyState({
      active: true,
      targetId: sid,
      revealedName: revealed ? anatomicalName || targetMesh?.userData?.name || sid : null,
      hideAllLabels,
    });
    this._refreshCrossHighlight();

    if (animateCamera) {
      this.focusStructureById(sid, { select: false, animate: true });
    }
  }

  setStudyMaskActive(active, { hideAllLabels = false } = {}) {
    this.studyBlindHover = Boolean(active && hideAllLabels);
    this.studyTargetSelected = false;
    if (!active) {
      this.pulsingStructureId = null;
      this.selectedObject = null;
      this.labelOverlay.setStudyState({ active: false, hideAllLabels: false });
      this._refreshCrossHighlight();
      return;
    }

    this.guidedFocus = null;
    this.activeIntervention = null;
    this.isComparingBasal = false;
    this._alertMap.clear();
    this._rebuildAlertHalos();
    this.labelOverlay.setInterventionAlerts(null);
    this.selectedObject = null;
    this.hoveredObject = null;
    this.externalFocus = null;
    this.pulsingStructureId = null;
    this.renderer.domElement.style.cursor = 'grab';
    this.onHover?.(null);
    this.labelOverlay.setStudyState({ active: true, targetId: null, revealedName: null, hideAllLabels });
    this._refreshCrossHighlight();
  }

  _isMeshHemiVisible(mesh) {
    if (this.hemiFilter === 'both') return true;
    return mesh.userData.hemisphere === this.hemiFilter;
  }

  _applyVisibility() {
    const isolatedPwNodes = this._getSelectedPathwayNodeSet();
    const isR1Specific =
      this.morphoConfig.active && this.morphoConfig.submoduleId === 'r1_especifico';
    const isR2Specific =
      this.morphoConfig.active && this.morphoConfig.submoduleId === 'r2_especifico';
    const isR3Specific =
      this.morphoConfig.active && this.morphoConfig.submoduleId === 'r3_especifico';
    const isR4Specific =
      this.morphoConfig.active && this.morphoConfig.submoduleId === 'r4_especifico';
    const isR5Specific =
      this.morphoConfig.active && this.morphoConfig.submoduleId === 'r5_especifico';
    const isR5Tracts = isR5Specific && this.morphoConfig.submode === 'conectividade_hcp1065';
    const isMultiMorpho = isR2Specific || isR3Specific || isR4Specific || isR5Specific;
    const visibleMorphoIds = this._getVisibleMorphoTerritoryIds();
    const multiActiveSet = this._getActiveMultiSubmodeIds();
    const hasCerebralTerr =
      visibleMorphoIds.has('terr_aca') ||
      visibleMorphoIds.has('terr_acm') ||
      visibleMorphoIds.has('terr_acp');
    const hasBrainstemTerr =
      visibleMorphoIds.has('terr_mesencefalo') ||
      visibleMorphoIds.has('terr_ponte') ||
      visibleMorphoIds.has('terr_bulbo');

    for (const mesh of this.cortexMeshes) {
      mesh.visible =
        this.layers.cortex &&
        !(isR1Specific && this.morphoConfig.submode === 'territories' && hasCerebralTerr) &&
        !(isR2Specific && this.morphoConfig.submode === 'macroscopia') &&
        !(isR3Specific && this.morphoConfig.submode === 'giros_ft') &&
        this._isMeshHemiVisible(mesh);
    }
    for (const mesh of this.brainstemRefMeshes) {
      mesh.visible =
        !isolatedPwNodes &&
        !(isR1Specific && this.morphoConfig.submode === 'territories' && hasBrainstemTerr) &&
        !(isR1Specific && this.morphoConfig.submode === 'cavernous') &&
        !(isR2Specific && this.morphoConfig.submode === 'macroscopia') &&
        (this.layers.cortex || this.layers.structures) &&
        this._isMeshHemiVisible(mesh);
    }
    for (const mesh of this.structureMeshes) {
      const sid = mesh.userData.id;
      let inScope = false;
      if (isR1Specific) {
        inScope = this.morphoConfig.submode === 'cavernous' && sid === 'pituitary';
      } else if (isMultiMorpho) {
        inScope = isolatedPwNodes
          ? isolatedPwNodes.has(sid) && multiActiveSet.has(sid)
          : multiActiveSet.has(sid);
      } else {
        inScope = isolatedPwNodes ? isolatedPwNodes.has(sid) : this.activeStructureIds.has(sid);
      }
      mesh.visible = this.layers.structures && inScope && this._isMeshHemiVisible(mesh);
    }
    for (const mesh of this.morphoTerritoryMeshes) {
      const sid = mesh.userData.id;
      let inScope = false;
      if (isR1Specific) {
        inScope = visibleMorphoIds.has(sid);
      } else if (isMultiMorpho) {
        inScope = isolatedPwNodes
          ? isolatedPwNodes.has(sid) && multiActiveSet.has(sid)
          : multiActiveSet.has(sid);
      } else if (this.morphoConfig.active && !MORPHO_TERRITORY_IDS.has(sid)) {
        inScope = isolatedPwNodes ? isolatedPwNodes.has(sid) : this.activeStructureIds.has(sid);
      }
      mesh.visible = this.layers.structures && inScope && this._isMeshHemiVisible(mesh);
    }

    const showVascular = isR1Specific || (isR3Specific && this.morphoConfig.submode === 'lcr');
    this.vascularRenderer.setState({
      visible: this.layers.structures && showVascular,
      submode: showVascular ? this.morphoConfig.submode : null,
      overlayArteries: isR1Specific && Boolean(this.morphoConfig.overlayArteries),
      hemiFilter: this.hemiFilter,
    });

    this.fiberTractRenderer.setState({
      visible: this.layers.structures && isR5Tracts,
      hemiFilter: this.hemiFilter,
    });

    this.pathwayRenderer.setVisible(
      this.layers.pathways &&
        Boolean(this.activeSubmodule) &&
        !isR1Specific &&
        (!isMultiMorpho ||
          (isR2Specific && this.morphoConfig.submode === 'papez') ||
          (isR3Specific && this.morphoConfig.submode === 'lcr') ||
          (isR4Specific &&
            (this.morphoConfig.submode === 'circuito_cpf_amigdala' ||
              this.morphoConfig.submode === 'vias_5ht_da')) ||
          (isR5Specific && this.morphoConfig.submode === 'eixo_hpa'))
    );
  }

  _computeHighlightSets() {
    // Priority: externalFocus > hoveredObject > selectedObject > guidedFocus
    const activeTarget = this.externalFocus || this.hoveredObject?.userData || this.selectedObject?.userData || null;
    if (!activeTarget) {
      if (this.guidedFocus) {
        return {
          active: true,
          structureIds: this.guidedFocus.structureIds,
          pathwayIndices: this.guidedFocus.pathwayIndices,
        };
      }
      return { active: false, structureIds: null, pathwayIndices: null };
    }

    const structureIds = new Set();
    const pathwayIndices = new Set();

    if (activeTarget.kind === 'structure' || activeTarget.kind === 'vascular' || activeTarget.kind === 'tract') {
      const sid = activeTarget.id;
      structureIds.add(sid);
      if (this.activeSubmodule?.pathways) {
        this.activeSubmodule.pathways.forEach((pw, idx) => {
          if (pw.nodes.includes(sid)) {
            pathwayIndices.add(idx);
          }
        });
      }
    } else if (activeTarget.kind === 'pathway') {
      pathwayIndices.add(activeTarget.pathwayIndex);
      const pw = this.activeSubmodule?.pathways?.[activeTarget.pathwayIndex];
      const nodes = activeTarget.nodes || pw?.nodes || [];
      for (const nid of nodes) {
        structureIds.add(nid);
      }
    }

    return { active: true, structureIds, pathwayIndices };
  }

  _syncLcrVentricularOpacity(mesh, sid, isR3Lcr, isFocused = false) {
    if (!LCR_VENTRICLE_IDS.has(sid) || !mesh?.material || mesh.material.userData?.isFrostedShader) {
      return;
    }
    const mat = mesh.material;
    if (isR3Lcr) {
      const targetOp = isFocused ? 0.56 : 0.34;
      if (!mat.transparent || Math.abs(mat.opacity - targetOp) > 0.01) {
        mat.transparent = true;
        mat.opacity = targetOp;
        mat.depthWrite = false;
        mat.needsUpdate = true;
      }
      mesh.renderOrder = 0.45;
    } else {
      const baseTransparent = mat.userData.baseTransparent ?? false;
      const baseOpacity = mat.userData.baseOpacity ?? 1.0;
      const baseDepthWrite = mat.userData.baseDepthWrite ?? true;
      if (mat.transparent !== baseTransparent || Math.abs(mat.opacity - baseOpacity) > 0.01) {
        mat.transparent = baseTransparent;
        mat.opacity = baseOpacity;
        mat.depthWrite = baseDepthWrite;
        mat.needsUpdate = true;
      }
    }
  }

  _refreshCrossHighlight() {
    this._applyVisibility();

    const isR3Lcr =
      this.morphoConfig.active &&
      this.morphoConfig.submoduleId === 'r3_especifico' &&
      this.morphoConfig.submode === 'lcr';
    const isolatedPwNodes = this._getSelectedPathwayNodeSet();
    const { active, structureIds, pathwayIndices } = this._computeHighlightSets();
    const selData = this.selectedObject?.userData;
    const hovData = this.hoveredObject?.userData;
    const hasActiveDrug = Boolean(
      this.activeIntervention && !this.isComparingBasal && !this.labelOverlay.studyState.active
    );
    const drugTargetIds = hasActiveDrug
      ? new Set([
          ...(this.activeIntervention.primaryTargets || []),
          ...(this.activeIntervention.adverseAlerts || []).map((a) => a.structureId),
        ])
      : null;

    for (const mesh of this.structureMeshes) {
      const sid = mesh.userData.id;
      const isSelectedMesh = this.selectedObject === mesh || (selData?.kind === 'structure' && selData.id === sid && !this.selectedObject);
      const isHoveredMesh = this.hoveredObject === mesh;

      if (isolatedPwNodes) {
        if (isolatedPwNodes.has(sid)) {
          mesh.renderOrder = 0;
          setMaterialVisualState(mesh.material, 'opaque_focus');
        } else {
          mesh.renderOrder = FROSTED_CORTICAL_IDS.has(sid) ? 0.5 : 0;
          setMaterialVisualState(mesh.material, 'default');
        }
        this._syncLcrVentricularOpacity(mesh, sid, isR3Lcr, isolatedPwNodes.has(sid));
        applyMaterialAlertPulse(mesh.material, null);
        continue;
      }

      mesh.renderOrder = FROSTED_CORTICAL_IDS.has(sid) ? 0.5 : 0;
      const isFocused =
        isSelectedMesh ||
        isHoveredMesh ||
        (this.externalFocus?.kind === 'structure' && this.externalFocus.id === sid) ||
        Boolean(active && structureIds.has(sid));
      if (isSelectedMesh) {
        setMaterialVisualState(mesh.material, 'selected');
      } else if (isHoveredMesh || (this.externalFocus?.kind === 'structure' && this.externalFocus.id === sid)) {
        setMaterialVisualState(mesh.material, 'hovered');
      } else if (active && structureIds.has(sid)) {
        setMaterialVisualState(mesh.material, 'hovered');
      } else if (active) {
        setMaterialVisualState(mesh.material, 'ghost');
      } else if (hasActiveDrug && drugTargetIds.has(sid)) {
        setMaterialVisualState(mesh.material, 'target');
      } else {
        setMaterialVisualState(mesh.material, 'default');
      }
      this._syncLcrVentricularOpacity(mesh, sid, isR3Lcr, isFocused);
      applyMaterialAlertPulse(mesh.material, null);
    }

    for (const mesh of this.morphoTerritoryMeshes) {
      if (!mesh.visible) continue;
      const sid = mesh.userData.id;
      const isTerritory = MORPHO_TERRITORY_IDS.has(sid);
      if (isTerritory) {
        const baseOp = this.morphoConfig.overlayArteries ? 0.42 : 0.66;
        mesh.material.userData.baseOpacity = baseOp;
        mesh.material.userData.baseDepthWrite = !this.morphoConfig.overlayArteries;
      }

      if (isolatedPwNodes) {
        if (isolatedPwNodes.has(sid)) {
          if (sid === 'r2_cingulate_full') {
            mesh.renderOrder = 0.5;
            setMaterialVisualState(mesh.material, 'hovered');
          } else {
            mesh.renderOrder = isTerritory ? 0.35 : 0;
            setMaterialVisualState(mesh.material, 'opaque_focus');
          }
        } else {
          mesh.renderOrder = FROSTED_CORTICAL_IDS.has(sid) ? 0.5 : isTerritory ? 0.35 : 0;
          setMaterialVisualState(mesh.material, 'default');
        }
        this._syncLcrVentricularOpacity(mesh, sid, isR3Lcr, isolatedPwNodes.has(sid));
        continue;
      }

      const isCavChiasm =
        this.morphoConfig.active &&
        this.morphoConfig.submoduleId === 'r1_especifico' &&
        this.morphoConfig.submode === 'cavernous' &&
        sid === 'optic_chiasm';

      mesh.renderOrder = FROSTED_CORTICAL_IDS.has(sid) ? 0.5 : isTerritory ? 0.35 : 0;
      const isSelectedMesh =
        this.selectedObject === mesh || (selData?.id === sid && (selData?.kind === 'structure' || selData?.kind === 'vascular'));
      const isHoveredMesh = this.hoveredObject === mesh;
      const isFocused =
        isSelectedMesh ||
        isHoveredMesh ||
        (this.externalFocus?.kind === 'structure' && this.externalFocus.id === sid) ||
        Boolean(active && structureIds.has(sid));
      if (isSelectedMesh) {
        setMaterialVisualState(mesh.material, 'selected');
      } else if (
        isHoveredMesh ||
        (this.externalFocus?.kind === 'structure' && this.externalFocus.id === sid)
      ) {
        setMaterialVisualState(mesh.material, 'hovered');
      } else if (active && structureIds.has(sid)) {
        setMaterialVisualState(mesh.material, 'hovered');
      } else if (active) {
        setMaterialVisualState(mesh.material, 'ghost');
      } else {
        setMaterialVisualState(mesh.material, 'default');
      }
      if (isCavChiasm && !isFocused) {
        mesh.material.transparent = true;
        mesh.material.opacity = active ? 0.25 : 0.72;
        mesh.material.depthWrite = false;
        mesh.renderOrder = 0.36;
      } else if (sid === 'optic_chiasm' && !isTerritory && !isR3Lcr) {
        mesh.material.transparent = mesh.material.userData?.baseTransparent ?? false;
        mesh.material.opacity = isFocused || !active ? (mesh.material.userData?.baseOpacity ?? 1.0) : mesh.material.opacity;
        mesh.material.depthWrite = !mesh.material.transparent;
      }
      this._syncLcrVentricularOpacity(mesh, sid, isR3Lcr, isFocused);
    }

    const vascHoveredId =
      this.externalFocus?.kind === 'structure' ||
      this.externalFocus?.kind === 'vascular' ||
      this.externalFocus?.kind === 'tract'
        ? this.externalFocus.id
        : hovData?.kind === 'vascular' || hovData?.kind === 'structure' || hovData?.kind === 'tract'
        ? hovData.id
        : null;
    const vascSelectedId =
      selData?.kind === 'vascular' || selData?.kind === 'structure' || selData?.kind === 'tract'
        ? selData.id
        : null;
    const activeStudyTargetId =
      this.labelOverlay.studyState.active && this.studyTargetSelected
        ? this.labelOverlay.studyState.targetId
        : null;
    this.vascularRenderer.applyHighlight({
      selectedId: vascSelectedId,
      hoveredId: vascHoveredId,
      highlightedIds: active ? structureIds : null,
      studyTargetId: activeStudyTargetId,
    });
    this.fiberTractRenderer.applyHighlight({
      selectedId: vascSelectedId,
      hoveredId: vascHoveredId,
      highlightedIds: active ? structureIds : null,
      studyTargetId: activeStudyTargetId,
    });

    const selectedPwIdx = selData?.kind === 'pathway' ? selData.pathwayIndex : null;
    const hoveredPwIdx =
      this.externalFocus?.kind === 'pathway'
        ? this.externalFocus.pathwayIndex
        : hovData?.kind === 'pathway'
        ? hovData.pathwayIndex
        : null;

    this.pathwayRenderer.applyCrossHighlight(
      active ? pathwayIndices : null,
      selectedPwIdx,
      hoveredPwIdx
    );
  }

  _getPickables() {
    const pickables = [];
    if (this.layers.structures) {
      for (const m of this.structureMeshes) {
        if (m.visible) pickables.push(m);
      }
      for (const m of this.morphoTerritoryMeshes) {
        if (m.visible) pickables.push(m);
      }
      pickables.push(...this.vascularRenderer.getPickables());
      pickables.push(...this.fiberTractRenderer.getPickables());
    }
    pickables.push(...this.pathwayRenderer.getPickables());
    return pickables;
  }

  _raycastAt(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this._getPickables(), false);
    if (hits.length === 0) return null;
    if (hits.length > 1 && hits[0].object.userData?.id === 'ven_cavernoso') {
      const innerHit = hits.find(
        (h, idx) =>
          idx > 0 &&
          h.distance - hits[0].distance < 24 &&
          CAVERNOUS_INNER_PRIORITY_IDS.has(h.object.userData?.id)
      );
      if (innerHit) return innerHit.object;
    }
    return hits[0].object;
  }

  _setHoveredObject(obj) {
    if (this.studyBlindHover) obj = null;
    if (this.hoveredObject === obj) return;
    this.hoveredObject = obj;
    this.renderer.domElement.style.cursor = obj ? 'pointer' : 'grab';
    this._refreshCrossHighlight();
    this.onHover?.(obj ? obj.userData : null);
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    this._onPointerDown = (e) => {
      this.pointerDownPos.set(e.clientX, e.clientY);
    };

    this._onPointerMove = (e) => {
      const hit = this._raycastAt(e.clientX, e.clientY);
      this._setHoveredObject(hit);
    };

    this._onPointerLeave = () => {
      this._setHoveredObject(null);
    };

    this._onPointerUp = (e) => {
      const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (moved > 5) return;
      const hit = this._raycastAt(e.clientX, e.clientY);
      if (hit) {
        this.selectedObject = hit;
        this._refreshCrossHighlight();
        this.onSelect?.(hit.userData);
        if (
          this.selectedObject === hit &&
          (hit.userData.kind === 'structure' ||
            hit.userData.kind === 'vascular' ||
            hit.userData.kind === 'tract') &&
          SMALL_FOCUS_IDS.has(hit.userData.id)
        ) {
          this.focusStructureById(hit.userData.id, {
            hemi: hit.userData.hemisphere,
            select: false,
            animate: true,
          });
        }
      } else {
        this.selectedObject = null;
        this._refreshCrossHighlight();
        this.onSelect?.(null);
      }
    };

    this._onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      if (w <= 0 || h <= 0) return;
      this.camera.aspect = w / h;
      this._syncCameraViewOffset();
      this.renderer.setSize(w, h);
    };

    this._resizeObserver = new ResizeObserver(() => this._onResize());
    this._resizeObserver.observe(this.container);

    dom.addEventListener('pointerdown', this._onPointerDown);
    dom.addEventListener('pointermove', this._onPointerMove);
    dom.addEventListener('pointerleave', this._onPointerLeave);
    dom.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('resize', this._onResize);
  }

  _animate = () => {
    this._rafId = requestAnimationFrame(this._animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);

    const offsetDiff = this._viewOffsetTargetY - this._viewOffsetCurrentY;
    if (Math.abs(offsetDiff) > 0.25) {
      const alpha = 1 - Math.exp(-dt * 12);
      this._viewOffsetCurrentY += offsetDiff * alpha;
      this._syncCameraViewOffset();
    } else if (this._viewOffsetCurrentY !== this._viewOffsetTargetY) {
      this._viewOffsetCurrentY = this._viewOffsetTargetY;
      this._syncCameraViewOffset();
    }

    if (this.customRenderHook) {
      this.customRenderHook(dt);
      return;
    }

    if (this.cameraTween) {
      this.cameraTween.elapsed += dt;
      const rawT = Math.min(1, this.cameraTween.elapsed / this.cameraTween.duration);
      const t = easeInOutCubic(rawT);
      this.camera.position.lerpVectors(this.cameraTween.startPos, this.cameraTween.endPos, t);
      this.controls.target.lerpVectors(this.cameraTween.startTarget, this.cameraTween.endTarget, t);
      if (rawT >= 1) {
        this.cameraTween = null;
      }
    }

    this.pathwayRenderer.update(dt);
    this.vascularRenderer.update(dt, this.pulsingStructureId);
    const isolatedPwNodes = this._getSelectedPathwayNodeSet();
    const hasAlertAnimation = Boolean(
      this.activeIntervention &&
        !this.isComparingBasal &&
        !this.labelOverlay.studyState.active &&
        this._alertMap.size > 0 &&
        this.layers.structures
    );
    this.alertHalosGroup.visible = hasAlertAnimation;

    if (hasAlertAnimation) {
      this._alertPulseElapsed += dt;
      const pulse01 = 0.5 + 0.5 * Math.sin(this._alertPulseElapsed * 4.8);
      for (const mesh of this.structureMeshes) {
        if (!mesh.visible) continue;
        const alertInfo = this._alertMap.get(mesh.userData.id);
        if (alertInfo) {
          applyMaterialAlertPulse(mesh.material, alertInfo.severity, pulse01);
        }
      }
      for (const item of this._alertSprites) {
        item.sprite.visible = !isolatedPwNodes || isolatedPwNodes.has(item.sid);
        const s = item.baseScale * (0.9 + 0.24 * pulse01);
        item.sprite.scale.set(s, s, 1);
        item.sprite.material.opacity = 0.42 + 0.44 * pulse01;
      }
    }

    if (this.pulsingStructureId) {
      this._pulseElapsed += dt;
      const pulseIntensity = 0.42 + 0.55 * (0.5 + 0.5 * Math.sin(this._pulseElapsed * 5.2));
      for (const mesh of this.structureMeshes) {
        if (mesh.userData.id === this.pulsingStructureId && mesh.visible) {
          mesh.material.emissiveIntensity = pulseIntensity;
        }
      }
      for (const mesh of this.morphoTerritoryMeshes) {
        if (mesh.userData.id === this.pulsingStructureId && mesh.visible) {
          mesh.material.emissiveIntensity = pulseIntensity;
        }
      }
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    const { structureIds } = this._computeHighlightSets();
    const selKind = this.selectedObject?.userData?.kind;
    const selectedId =
      selKind === 'structure' || selKind === 'vascular' || selKind === 'tract'
        ? this.selectedObject.userData.id
        : null;
    const hovKind = this.hoveredObject?.userData?.kind;
    const hoveredId =
      this.externalFocus?.kind === 'structure' ||
      this.externalFocus?.kind === 'vascular' ||
      this.externalFocus?.kind === 'tract'
        ? this.externalFocus.id
        : hovKind === 'structure' || hovKind === 'vascular' || hovKind === 'tract'
        ? this.hoveredObject.userData.id
        : null;

    let activeLabelIds = isolatedPwNodes || this.activeStructureIds;
    if (this.morphoConfig.active && this.morphoConfig.submoduleId === 'r1_especifico') {
      const merged = new Set(this._getVisibleMorphoTerritoryIds());
      for (const vid of this.vascularRenderer.getActiveIdsForSubmode(
        this.morphoConfig.submode,
        this.morphoConfig.overlayArteries
      )) {
        merged.add(vid);
      }
      if (this.morphoConfig.submode === 'cavernous') {
        merged.add('pituitary');
      }
      activeLabelIds = merged;
    } else if (
      this.morphoConfig.active &&
      (this.morphoConfig.submoduleId === 'r2_especifico' ||
        this.morphoConfig.submoduleId === 'r3_especifico' ||
        this.morphoConfig.submoduleId === 'r4_especifico' ||
        this.morphoConfig.submoduleId === 'r5_especifico')
    ) {
      activeLabelIds = isolatedPwNodes || this._getActiveMultiSubmodeIds();
    }

    let mriClipTest = null;
    if (this._mriOverlayClip) {
      const { plane, sliceMm, flip } = this._mriOverlayClip;
      mriClipTest = (ras) => {
        const coord = plane === 'axial' ? ras.z : plane === 'coronal' ? ras.y : ras.x;
        return flip ? coord >= sliceMm - 0.5 : coord <= sliceMm + 0.5;
      };
    }

    this.labelOverlay.update({
      camera: this.camera,
      brainRootGroup: this.brainRootGroup,
      activeStructureIds: activeLabelIds,
      structuresVisible: this.layers.structures,
      hemiFilter: this.hemiFilter,
      selectedId,
      hoveredId,
      highlightedIds: structureIds,
      mriClipTest,
      bottomObstructionPx: this._bottomCardObstructionPx,
    });
  };

  dispose() {
    cancelAnimationFrame(this._rafId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this._onPointerDown);
    dom.removeEventListener('pointermove', this._onPointerMove);
    dom.removeEventListener('pointerleave', this._onPointerLeave);
    dom.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('resize', this._onResize);
    this.controls.removeEventListener('start', this._onControlsStart);
    this._resizeObserver?.disconnect();
    this._clearAlertHalos();
    this._alertHaloTexture?.dispose();
    this.pathwayRenderer?.clear();
    this.vascularRenderer?.dispose();
    this.fiberTractRenderer?.dispose();
    this.mriSlice3D?.dispose();

    const disposedGeos = new Set();
    const disposedMats = new Set();
    this.brainRootGroup?.traverse((obj) => {
      if (obj.geometry && !disposedGeos.has(obj.geometry)) {
        obj.geometry.dispose();
        disposedGeos.add(obj.geometry);
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (mat && !disposedMats.has(mat)) {
            mat.dispose();
            disposedMats.add(mat);
          }
        }
      }
    });
    this.cortexMaterial?.dispose();
    this.brainstemRefMaterial?.dispose();
    this.scene?.environment?.dispose();
    this.labelOverlay?.clear();
    this.labelOverlay?.root?.remove();
    dom?.remove();

    this.controls.dispose();
    this.renderer.dispose();
  }
}
