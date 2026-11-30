import * as THREE from 'three';
import { AtlasViewer } from '../../web/src/viewer/AtlasViewer.js';
import { mriDataLoader } from '../../web/src/viewer/MriDataLoader.js';
import { MriSplitView } from '../../web/src/ui/MriSplitView.js';
import { STRUCTURE_COLORS, applyMaterialAlertPulse } from '../../web/src/viewer/materials.js';

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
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

  _applySceneConfig(scene) {
    const isMri = scene.layout === '3d-mri';
    this.dom.reelFrame.classList.toggle('mode-3d-mri', isMri);
    this.dom.reelFrame.classList.toggle('mode-3d-clean', !isMri);

    this.dom.mriDeckWrap.hidden = !isMri;
    this.mriSplitView.setVisible(isMri);

    // Resize Three.js canvas immediately to match new stage height
    this.viewer._onResize();

    // Update clean header
    this.dom.sceneBadge.textContent = scene.badge || `CENA ${this.activeSceneIndex + 1}`;
    this.dom.sceneBadge.className = 'scene-kicker';
    if (scene.badgeTone) {
      this.dom.sceneBadge.classList.add(`tone-${scene.badgeTone}`);
    }
    this.dom.sceneTitle.textContent = scene.title || '';

    // Strict isolation: build a lean submodule containing ONLY the structures and pathways of this scene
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
    this.viewer.setLayerVisible('cortex', scene.showCortex ?? true);
    this.viewer.setLayerVisible('structures', scene.showStructures ?? true);
    this.viewer.setLayerVisible('pathways', sceneSubmodule.pathways.length > 0);
    this.viewer.setCortexOpacity(scene.cortexOpacity ?? 0.36);
    this.viewer.setLabelMode(scene.labelMode || 'all');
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

    if (isMri) {
      this._renderMriStructureChips(scene.mri?.highlightStructures || visibleStructs);
    } else {
      this.dom.mriStructuresBar.innerHTML = '';
    }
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

    const fromPos = new THREE.Vector3(...(scene.camera?.fromPos || [-175, 58, -170]));
    const toPos = new THREE.Vector3(...(scene.camera?.toPos || scene.camera?.fromPos || [-175, 58, -170]));
    const fromTarget = new THREE.Vector3(...(scene.camera?.fromTarget || [0, -6, -8]));
    const toTarget = new THREE.Vector3(...(scene.camera?.toTarget || scene.camera?.fromTarget || [0, -6, -8]));

    const pos = new THREE.Vector3().lerpVectors(fromPos, toPos, easedU);
    if (scene.camera?.arcHeight) {
      pos.y += Math.sin(u * Math.PI) * scene.camera.arcHeight;
    }
    const target = new THREE.Vector3().lerpVectors(fromTarget, toTarget, easedU);

    this.viewer.camera.position.copy(pos);
    this.viewer.controls.target.copy(target);
    this.viewer.controls.update();

    this._updateMriAtProgress(scene, easedU);
    this._applyBrainstemVisibility();

    this.viewer.pathwayRenderer.elapsed = t;
    this.viewer.pathwayRenderer.update(0);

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
      highlightedIds: structureIds,
      mriClipTest: null,
    });

    this._updateSubtitles(scene, t);
  }
}
