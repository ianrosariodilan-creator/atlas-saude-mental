import './styles.css';
import { AtlasViewer } from './viewer/AtlasViewer.js';
import { Sidebar } from './ui/Sidebar.js';
import { InspectorPanel } from './ui/InspectorPanel.js';
import { GuidedTourBar } from './ui/GuidedTourBar.js';
import { InteractiveVideoPlayer } from './ui/InteractiveVideoPlayer.js';
import { ExamOverlay } from './ui/ExamOverlay.js';
import { MorphoPracticeOverlay } from './ui/MorphoPracticeOverlay.js';
import { LoginView } from './ui/LoginView.js';
import { ACTIVITY_META } from './data/clinicalKnowledge.js';
import { VENTRICULAR_IDS } from './viewer/materials.js';
import { parseHashState, writeHashState } from './utils/urlState.js';
import { resolveAsset } from './utils/assets.js';
import {
  clearUserProgressSession,
  getMorphoWrongQuestionIds,
  getWrongQuestionIds,
  initUserProgress,
  pickNextUnmasteredStructure,
  resetSubmoduleStudy,
  setStructureStudyStatus,
} from './utils/studyProgress.js';
import { mriDataLoader } from './viewer/MriDataLoader.js';
import { MriSplitView } from './ui/MriSplitView.js';
import {
  formatAuthError,
  initAuthController,
  loginWithSingleSession,
} from './authSession.js';

const DEFAULT_LOADING_HTML = `
  <div class="loading-box">
    <div class="spinner"></div>
    <h2>Carregando Atlas Neuroanatômico 3D</h2>
    <p>Decodificando malhas MNI152 2009c (Draco) e circuitos neurais...</p>
  </div>
`;

function mountAtlasApp({ user, onLogout }) {
  const appShellEl = document.getElementById('app-shell');
  const viewportWrapEl = document.getElementById('viewport-wrap');
  const viewportEl = document.getElementById('viewport');
  const guidedBarEl = document.getElementById('guided-tour-bar');
  const videoSceneHudEl = document.getElementById('video-scene-hud');
  const videoPlayerDockEl = document.getElementById('video-player-dock');
  const videoEndOverlayEl = document.getElementById('video-end-overlay');
  const mriSplitPaneEl = document.getElementById('mri-split-pane');
  const sidebarEl = document.getElementById('sidebar');
  const inspectorEl = document.getElementById('inspector');
  const loadingEl = document.getElementById('loading-overlay');
  const hoverTooltipEl = document.getElementById('hover-tooltip');
  const overviewBottomBarEl = document.getElementById('overview-bottom-bar');
  const ventriclesOnlyBtnEl = document.getElementById('btn-ventricles-only');
  const ventriclesOnlyLabelEl = document.getElementById('btn-ventricles-only-label');
  const creditsModalEl = document.getElementById('credits-modal');
  const closeCreditsBtn = document.getElementById('btn-close-credits');
  const examOverlayEl = document.getElementById('exam-overlay');
  const morphoPracticeOverlayEl = document.getElementById('morpho-practice-overlay');
  const toggleLeftPanelBtn = document.getElementById('btn-toggle-left-panel');
  const toggleRightPanelBtn = document.getElementById('btn-toggle-right-panel');
  const topModeBarEl = document.getElementById('top-mode-bar');
  const morphoSubmodeBarEl = document.getElementById('morpho-submode-bar');
  const morphoSubmodePillsEl = document.getElementById('morpho-submode-pills');
  const morphoTerritoryFiltersEl = document.getElementById('morpho-territory-filters');
  const morphoOverlayArteriesEl = document.getElementById('check-morpho-overlay-arteries');

  const uiAbort = new AbortController();
  const { signal } = uiAbort;
  let disposed = false;
  let fadeOutTimer = null;

  appShellEl.hidden = false;
  loadingEl.innerHTML = DEFAULT_LOADING_HTML;
  loadingEl.classList.remove('fade-out');
  loadingEl.hidden = false;

  let activeProblem = null;
  let activeSubmodule = null;
  let loadedProblemsMap = null;
  let loadedCentroids = null;
  let loadedGuidedStudy = null;
  let loadedPharmacology = null;
  let loadedExamsBank = null;
  let sidebar = null;
  let videoPlayer = null;
  let mriUpdateSeq = 0;

  const guidedState = {
    active: false,
  };

  const panelState = {
    leftCollapsed: false,
    rightCollapsed: false,
    savedBeforeGuided: null,
    savedBeforeVideo: null,
  };

  function applyPanelCollapseUI() {
    appShellEl.classList.toggle('is-left-collapsed', panelState.leftCollapsed);
    appShellEl.classList.toggle('is-right-collapsed', panelState.rightCollapsed);

    if (toggleLeftPanelBtn) {
      toggleLeftPanelBtn.textContent = panelState.leftCollapsed ? '▶' : '◀';
      toggleLeftPanelBtn.classList.toggle('is-collapsed', panelState.leftCollapsed);
      toggleLeftPanelBtn.setAttribute('aria-expanded', String(!panelState.leftCollapsed));
      toggleLeftPanelBtn.title = panelState.leftCollapsed
        ? 'Abrir aba esquerda'
        : 'Retrair aba esquerda';
    }
    if (toggleRightPanelBtn) {
      toggleRightPanelBtn.textContent = panelState.rightCollapsed ? '◀' : '▶';
      toggleRightPanelBtn.classList.toggle('is-collapsed', panelState.rightCollapsed);
      toggleRightPanelBtn.setAttribute('aria-expanded', String(!panelState.rightCollapsed));
      toggleRightPanelBtn.title = panelState.rightCollapsed
        ? 'Abrir aba direita'
        : 'Retrair aba direita';
    }
  }

  function restorePanelsAfterGuided() {
    if (!panelState.savedBeforeGuided) return;
    panelState.leftCollapsed = panelState.savedBeforeGuided.leftCollapsed;
    panelState.rightCollapsed = panelState.savedBeforeGuided.rightCollapsed;
    panelState.savedBeforeGuided = null;
    applyPanelCollapseUI();
  }

  function restorePanelsAfterVideo() {
    if (!panelState.savedBeforeVideo) return;
    panelState.leftCollapsed = panelState.savedBeforeVideo.leftCollapsed;
    panelState.rightCollapsed = panelState.savedBeforeVideo.rightCollapsed;
    panelState.savedBeforeVideo = null;
    applyPanelCollapseUI();
  }

  applyPanelCollapseUI();

  toggleLeftPanelBtn?.addEventListener(
    'click',
    () => {
      panelState.leftCollapsed = !panelState.leftCollapsed;
      applyPanelCollapseUI();
    },
    { signal }
  );

  toggleRightPanelBtn?.addEventListener(
    'click',
    () => {
      panelState.rightCollapsed = !panelState.rightCollapsed;
      applyPanelCollapseUI();
    },
    { signal }
  );

  const studyState = {
    active: false,
    savedLabelMode: 'hover',
    targetSid: null,
    revealed: false,
    studySubmode: 'recognize', // 'recognize' | 'click3d'
    click3dResult: null,
  };

  const morphoState = {
    loaded: false,
    roteirosData: null,
    activeRoteiro: null,
    territoryRegion: 'all',
    overlayArteries: false,
    selectedCavernousId: 'cav_cn6',
    selectedAnxietySyndromeId: null,
    selectedMonoamineId: null,
    selectedMouseDrugId: null,
    selectedNuggetsStageId: null,
    selectedSchizoPathwayId: null,
    selectedSchizoNtId: null,
    selectedAggressionTypeId: null,
    selectedTpMirrorId: null,
    selectedBpdDomainId: null,
    selectedHpaPathologyId: null,
    renderedSubmodeKey: '',
  };

  const SID_3D_TO_CAV_ID = {
    ven_cavernoso: 'cav_lumen',
    art_aci: 'cav_ica',
    cn_iii: 'cav_cn3',
    cn_iv: 'cav_cn4',
    cn_v1: 'cav_cn5_1',
    cn_v2: 'cav_cn5_2',
    cn_vi: 'cav_cn6',
    pituitary: 'cav_pituitary',
    optic_chiasm: 'cav_chiasm',
    sphenoid_sinus: 'cav_sphenoid',
  };

  function syncCavernousSelectionFrom3d(sid) {
    if (!sid) return;
    if (
      appState.mode === 'morpho' &&
      activeSubmodule?.id === 'r1_especifico' &&
      appState.mlayer === 'cavernous' &&
      SID_3D_TO_CAV_ID[sid]
    ) {
      morphoState.selectedCavernousId = SID_3D_TO_CAV_ID[sid];
    }
  }

  const interventionState = {
    compareBasal: false,
    resetNotice: null,
  };

  const tusState = {
    selectedSubstanceId: null,
  };

  const clusterState = {
    selectedTpId: null,
  };

  const appState = {
    mode: 'tutoria', // 'tutoria' | 'morpho' | 'videos'
    msub: 'r1_especifico',
    mlayer: 'willis',
    video: 'tag',
    sub: 'free',
    ventriclesOnly: false,
    view: 'anterolateral',
    hemi: 'both',
    labels: 'hover',
    struct: null,
    drug: null,
    mri: 'off',
    mriPlane: 'axial',
    mriMode: 'split',
    mriSlice: null,
    mriOpacity: 0.85,
    mriBrightness: 1.0,
    mriContrast: 1.0,
    mriCutStructures: true,
    mriFlipCut: false,
  };

  function getEffectiveCentroids() {
    if ((appState.mode === 'morpho' || appState.mode === 'videos') && viewer.allCentroids) {
      return viewer.allCentroids;
    }
    return loadedCentroids;
  }

  function getMorphoAnatomicalName(sid) {
    const centroidsMap = getEffectiveCentroids();
    return (
      activeSubmodule?.activeStudyCards?.[sid]?.anatomicalName ||
      activeSubmodule?.structureNameOverrides?.[sid] ||
      loadedGuidedStudy?.submodules?.[activeSubmodule?.pharmacologySubmoduleId || activeSubmodule?.id]?.activeStudyCards?.[sid]?.anatomicalName ||
      centroidsMap?.[sid]?.name ||
      sid
    );
  }

  function findMorphoSubmoduleById(subId) {
    const rots = morphoState.roteirosData?.roteiros || [];
    for (const rot of rots) {
      const sub = (rot.submodules || []).find((s) => s.id === subId);
      if (sub) return { roteiro: rot, submodule: sub };
    }
    return null;
  }

  function syncTopModeUI() {
    if (topModeBarEl) {
      topModeBarEl.querySelectorAll('.top-mode-btn').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.appMode === appState.mode);
      });
    }
    const submodes = Array.isArray(activeSubmodule?.submodes) ? activeSubmodule.submodes : [];
    const showSubmodeBar = appState.mode === 'morpho' && submodes.length > 0;
    if (morphoSubmodeBarEl) {
      morphoSubmodeBarEl.hidden = !showSubmodeBar;
      if (showSubmodeBar && morphoSubmodePillsEl) {
        const subKey = `${activeSubmodule.id}:${submodes.map((s) => s.id).join(',')}`;
        if (morphoState.renderedSubmodeKey !== subKey) {
          morphoState.renderedSubmodeKey = subKey;
          morphoSubmodePillsEl.innerHTML = submodes
            .map(
              (s) =>
                `<button type="button" class="morpho-sub-btn" data-mlayer="${s.id}">${s.label}</button>`
            )
            .join('');
        }
      }
      morphoSubmodeBarEl.querySelectorAll('.morpho-sub-btn').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.mlayer === appState.mlayer);
      });
    }
    if (morphoTerritoryFiltersEl) {
      morphoTerritoryFiltersEl.hidden = !(
        showSubmodeBar &&
        activeSubmodule?.id === 'r1_especifico' &&
        appState.mlayer === 'territories'
      );
      morphoTerritoryFiltersEl.querySelectorAll('.morpho-region-btn').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.mregion === morphoState.territoryRegion);
      });
    }
    if (morphoOverlayArteriesEl) {
      morphoOverlayArteriesEl.checked = Boolean(morphoState.overlayArteries);
    }
  }

  function syncUrl() {
    writeHashState(appState);
  }

  function clearHoverTooltip() {
    hoverTooltipEl.hidden = true;
    hoverTooltipEl.textContent = '';
  }

  function findSubmoduleById(subId) {
    if (!loadedProblemsMap || !subId || subId === 'free') return null;
    for (const problem of loadedProblemsMap.problems) {
      const sub = problem.submodules.find((s) => s.id === subId);
      if (sub) return { problem, submodule: sub };
    }
    return null;
  }

  function getActiveStudyStructureIds() {
    if (activeSubmodule?.id === 'r1_especifico') {
      const submode = appState.mlayer || 'willis';
      if (submode === 'willis') {
        return (activeSubmodule.arterialVessels || []).map((v) => v.id);
      }
      if (submode === 'territories') {
        const reg = morphoState.territoryRegion || 'all';
        return (activeSubmodule.vascularTerritories || [])
          .filter(
            (t) =>
              reg === 'all' ||
              t.territoryRegion === reg ||
              (reg === 'tronco_cerebelo' &&
                (t.territoryRegion === 'tronco' || t.territoryRegion === 'cerebelo'))
          )
          .map((t) => t.id);
      }
      if (submode === 'venous') {
        return (activeSubmodule.venousStructures || []).map((v) => v.id);
      }
      if (submode === 'cavernous') {
        return (
          activeSubmodule.cavernousStructureIds || [
            'ven_cavernoso',
            'art_aci',
            'cn_vi',
            'cn_iii',
            'cn_iv',
            'cn_v1',
            'cn_v2',
            'pituitary',
            'optic_chiasm',
            'sphenoid_sinus',
            'ven_petrosos',
          ]
        );
      }
    }
    if (
      activeSubmodule?.id === 'r2_especifico' ||
      activeSubmodule?.id === 'r3_especifico' ||
      activeSubmodule?.id === 'r4_especifico' ||
      activeSubmodule?.id === 'r5_especifico'
    ) {
      const submode =
        appState.mlayer ||
        (activeSubmodule.id === 'r3_especifico'
          ? 'giros_ft'
          : activeSubmodule.id === 'r4_especifico'
          ? 'cpf_controle'
          : activeSubmodule.id === 'r5_especifico'
          ? 'substratos_tp'
          : 'macroscopia');
      return activeSubmodule.submodeStructures?.[submode] || activeSubmodule.structures;
    }
    if (activeSubmodule) return activeSubmodule.studyPriorityIds || activeSubmodule.structures;
    if (appState.ventriclesOnly) return [...VENTRICULAR_IDS];
    return Object.keys(loadedCentroids || {}).filter((k) => k !== 'cortex_glass' && k !== 'brainstem_ref');
  }

  function syncOverviewBottomBar() {
    const showBar = appState.mode === 'tutoria' && appState.sub === 'free';
    if (overviewBottomBarEl) {
      overviewBottomBarEl.hidden = !showBar;
    }
    viewportWrapEl.classList.toggle('has-overview-bar', showBar);
    if (ventriclesOnlyBtnEl) {
      ventriclesOnlyBtnEl.classList.toggle('is-active', Boolean(appState.ventriclesOnly));
    }
    if (ventriclesOnlyLabelEl) {
      ventriclesOnlyLabelEl.textContent = appState.ventriclesOnly
        ? '↺ Mostrar Todas as Estruturas'
        : 'Ver Apenas Sistema Ventricular';
    }
  }

  function toggleVentriclesOnly() {
    if (activeSubmodule) return;
    const toggleStruct = sidebarEl.querySelector('#toggle-structures');
    if (toggleStruct && !toggleStruct.checked) {
      toggleStruct.checked = true;
      viewer.setLayerVisible('structures', true);
    }

    appState.ventriclesOnly = !appState.ventriclesOnly;
    appState.struct = null;
    clearHoverTooltip();

    if (studyState.active) {
      studyState.targetSid = null;
      studyState.revealed = false;
      studyState.click3dResult = null;
      viewer.setStudyTarget(null, {
        hideAllLabels: appState.mode === 'morpho' && studyState.studySubmode === 'click3d',
      });
    }

    viewer.setFreeOverview({
      animateCamera: true,
      ventriclesOnly: appState.ventriclesOnly,
    });
    syncOverviewBottomBar();
    renderInspector(null);
    if (appState.mri !== 'off' && appState.mriMode === 'split') {
      refreshMri();
    }
    syncUrl();
  }

  ventriclesOnlyBtnEl?.addEventListener(
    'click',
    () => {
      toggleVentriclesOnly();
    },
    { signal }
  );

  function getSubmoduleInterventions(subId = activeSubmodule?.id) {
    const pharmaKey = activeSubmodule?.pharmacologySubmoduleId || subId;
    if (!pharmaKey || !loadedPharmacology?.submodules?.[pharmaKey]) return [];
    return loadedPharmacology.submodules[pharmaKey].interventions || [];
  }

  function getSubmoduleDysregulation(subId = activeSubmodule?.id) {
    const pharmaKey = activeSubmodule?.pharmacologySubmoduleId || subId;
    if (!pharmaKey || !loadedPharmacology?.submodules?.[pharmaKey]) return [];
    return loadedPharmacology.submodules[pharmaKey].neurotransmitterDysregulation || [];
  }

  function getActiveIntervention() {
    if (!activeSubmodule || !appState.drug) return null;
    return getSubmoduleInterventions(activeSubmodule.id).find((item) => item.id === appState.drug) || null;
  }

  function applyInterventionState() {
    const activeDrug = getActiveIntervention();
    if (!activeDrug) {
      appState.drug = null;
      interventionState.compareBasal = false;
    }
    viewer.setIntervention(activeDrug, { compareBasal: interventionState.compareBasal });
    sidebar?.updateLegend(activeSubmodule, activeDrug, interventionState.compareBasal);
  }

  function clearInterventionForExclusiveMode(modeLabel) {
    if (!appState.drug) return;
    appState.drug = null;
    interventionState.compareBasal = false;
    interventionState.resetNotice = `Simulador retornado para Basal ao ativar ${modeLabel}.`;
    applyInterventionState();
    syncUrl();
  }

  function resolveVideoContextSubmodule() {
    const subId = videoPlayer?.getCurrentContextSubmoduleId?.();
    if (!subId) return { problem: null, submodule: null };
    const found = findSubmoduleById(subId);
    if (found) return found;
    const rots = viewer.morphoRoteiros || morphoState.roteirosData;
    if (rots && !morphoState.roteirosData) {
      morphoState.roteirosData = rots;
    }
    const morphoFound = findMorphoSubmoduleById(subId);
    if (morphoFound) {
      return { problem: morphoFound.roteiro, submodule: morphoFound.submodule };
    }
    return { problem: null, submodule: null };
  }

  function renderInspector(selectionUserData = null) {
    const centroidsMap = getEffectiveCentroids();
    if (appState.mode === 'videos' && videoPlayer) {
      const ctx = resolveVideoContextSubmodule();
      const ctxSub = ctx.submodule || activeSubmodule;
      const ctxProb = ctx.problem || activeProblem;
      const rots = viewer.morphoRoteiros || morphoState.roteirosData;
      inspector.showSelection(selectionUserData, ctxProb, ctxSub, centroidsMap, {
        isGuidedActive: false,
        isStudyActive: false,
        ventriclesOnly: false,
        guidedStudy: loadedGuidedStudy,
        interventions: ctxSub ? getSubmoduleInterventions(ctxSub.id) : [],
        neurotransmitterDysregulation: ctxSub ? getSubmoduleDysregulation(ctxSub.id) : [],
        hcpProvenance: viewer.fiberTractRenderer?.getProvenance?.() || null,
        isVideoMode: true,
        morphoRoteiros: rots,
      });
      return;
    }
    if (studyState.active) {
      inspector.showActiveStudy({
        activeProblem,
        activeSubmodule,
        centroids: centroidsMap,
        guidedStudy: loadedGuidedStudy,
        targetSid: studyState.targetSid,
        revealed: studyState.revealed,
        ventriclesOnly: appState.ventriclesOnly,
        appMode: appState.mode,
        studySubmode: studyState.studySubmode,
        click3dResult: studyState.click3dResult,
        morphoSubmode: appState.mlayer,
        selectedCavernousId: morphoState.selectedCavernousId,
        overrideStructureIds:
          activeSubmodule?.id === 'r1_especifico' ||
          activeSubmodule?.id === 'r2_especifico' ||
          activeSubmodule?.id === 'r3_especifico' ||
          activeSubmodule?.id === 'r4_especifico' ||
          activeSubmodule?.id === 'r5_especifico'
            ? getActiveStudyStructureIds()
            : null,
      });
      return;
    }
    inspector.showSelection(selectionUserData, activeProblem, activeSubmodule, centroidsMap, {
      isGuidedActive: guidedState.active,
      isStudyActive: false,
      ventriclesOnly: appState.ventriclesOnly,
      guidedStudy: loadedGuidedStudy,
      selectedSubstanceId: tusState.selectedSubstanceId,
      selectedTpId: clusterState.selectedTpId,
      interventions: activeSubmodule ? getSubmoduleInterventions(activeSubmodule.id) : [],
      neurotransmitterDysregulation: activeSubmodule
        ? getSubmoduleDysregulation(activeSubmodule.id)
        : [],
      activeIntervention: getActiveIntervention(),
      isComparingBasal: interventionState.compareBasal,
      resetNotice: interventionState.resetNotice,
      morphoSubmode: appState.mlayer,
      morphoTerritoryRegion: morphoState.territoryRegion,
      selectedCavernousId: morphoState.selectedCavernousId,
      activeCameraPreset: appState.view,
      selectedAnxietySyndromeId: morphoState.selectedAnxietySyndromeId,
      selectedMonoamineId: morphoState.selectedMonoamineId,
      selectedMouseDrugId: morphoState.selectedMouseDrugId,
      selectedNuggetsStageId: morphoState.selectedNuggetsStageId,
      selectedSchizoPathwayId: morphoState.selectedSchizoPathwayId,
      selectedSchizoNtId: morphoState.selectedSchizoNtId,
      selectedAggressionTypeId: morphoState.selectedAggressionTypeId,
      selectedTpMirrorId: morphoState.selectedTpMirrorId,
      selectedBpdDomainId: morphoState.selectedBpdDomainId,
      selectedHpaPathologyId: morphoState.selectedHpaPathologyId,
      hcpProvenance: viewer.fiberTractRenderer?.getProvenance?.() || null,
    });
  }

  function clearMorphoInteractiveSelectors() {
    morphoState.selectedAnxietySyndromeId = null;
    morphoState.selectedMonoamineId = null;
    morphoState.selectedMouseDrugId = null;
    morphoState.selectedNuggetsStageId = null;
    morphoState.selectedSchizoPathwayId = null;
    morphoState.selectedSchizoNtId = null;
    morphoState.selectedAggressionTypeId = null;
    morphoState.selectedTpMirrorId = null;
    morphoState.selectedBpdDomainId = null;
    morphoState.selectedHpaPathologyId = null;
  }

  function applyMorphoSelectorFocus(stateField, itemOrNull) {
    if (!activeSubmodule || studyState.active) return;
    if (guidedState.active) exitGuidedMode();
    if (appState.drug) {
      appState.drug = null;
      interventionState.compareBasal = false;
      interventionState.resetNotice = null;
      applyInterventionState();
      syncUrl();
    }
    clearMorphoInteractiveSelectors();
    if (itemOrNull) {
      if (!viewer.layers.structures) {
        viewer.setLayerVisible('structures', true);
        const cb = sidebarEl.querySelector('#toggle-structures');
        if (cb) cb.checked = true;
      }
      if (!viewer.layers.pathways) {
        viewer.setLayerVisible('pathways', true);
        const cb = sidebarEl.querySelector('#toggle-pathways');
        if (cb) cb.checked = true;
      }
      morphoState[stateField] = itemOrNull.id;
      appState.struct = null;
      viewer.selectedObject = null;
      sidebar?.setSelectedPathwayUI(null);
      viewer.setGuidedStepFocus({
        structureIds: itemOrNull.highlightStructures || [],
        pathwayNames: itemOrNull.highlightPathways || [],
        cameraPreset: null,
        animateCamera: false,
      });
    } else {
      viewer.clearGuidedStepFocus();
    }
    renderInspector(null);
    refreshMriIfSplit();
  }

  function enterStudyMode() {
    if (studyState.active) return;
    if (guidedState.active) {
      exitGuidedMode();
    }
    if (
      tusState.selectedSubstanceId ||
      clusterState.selectedTpId ||
      morphoState.selectedAnxietySyndromeId ||
      morphoState.selectedMonoamineId ||
      morphoState.selectedMouseDrugId ||
      morphoState.selectedNuggetsStageId ||
      morphoState.selectedSchizoPathwayId ||
      morphoState.selectedSchizoNtId ||
      morphoState.selectedAggressionTypeId ||
      morphoState.selectedTpMirrorId ||
      morphoState.selectedBpdDomainId ||
      morphoState.selectedHpaPathologyId
    ) {
      tusState.selectedSubstanceId = null;
      clusterState.selectedTpId = null;
      clearMorphoInteractiveSelectors();
      viewer.clearGuidedStepFocus();
    }
    clearInterventionForExclusiveMode('Estudo Ativo (Sem Spoiler)');

    studyState.savedLabelMode = appState.labels;
    studyState.active = true;
    studyState.targetSid = null;
    studyState.revealed = false;
    studyState.click3dResult = null;
    if (appState.mode !== 'morpho') {
      studyState.studySubmode = 'recognize';
    }

    const isClick3d = appState.mode === 'morpho' && studyState.studySubmode === 'click3d';
    clearHoverTooltip();
    sidebar?.setSpoilerMask(true);
    mriSplitView.setSpoilerMask(true);
    viewer.setStudyMaskActive(true, { hideAllLabels: isClick3d });
    renderInspector();
    refreshMriIfSplit();
  }

  function exitStudyMode() {
    if (!studyState.active) return;
    studyState.active = false;
    studyState.targetSid = null;
    studyState.revealed = false;
    studyState.click3dResult = null;

    clearHoverTooltip();
    sidebar?.setSpoilerMask(false);
    mriSplitView.setSpoilerMask(false);
    viewer.setStudyMaskActive(false);

    const restoredMode = studyState.savedLabelMode || appState.labels || 'hover';
    appState.labels = restoredMode;
    viewer.setLabelMode(restoredMode);
    sidebar?.setLabelModeUI(restoredMode);
    renderInspector(null);
    refreshMriIfSplit();
  }

  const guidedTourBar = new GuidedTourBar(guidedBarEl, {
    onStepChange: (step) => {
      if (
        appState.mode === 'morpho' &&
        Array.isArray(activeSubmodule?.submodes) &&
        activeSubmodule.submodes.length > 0 &&
        step.submode
      ) {
        if (activeSubmodule.id === 'r1_especifico') {
          morphoState.territoryRegion = step.territoryRegion || 'all';
        }
        applyMorphoLayer(step.submode, { animateCamera: false, clearSelection: true });
      }
      viewer.setGuidedStepFocus({
        structureIds: step.highlightStructures || step.structureIds || [],
        pathwayNames: step.highlightPathways || step.pathwayNames || [],
        cameraPreset: step.cameraPreset,
        animateCamera: true,
      });
      refreshMriIfSplit();
    },
    onSubstanceHighlight: (sub) => {
      if (!sub) return;
      viewer.setGuidedStepFocus({
        structureIds: sub.highlightStructures || [],
        pathwayNames: sub.highlightPathways || [],
        cameraPreset: null,
        animateCamera: false,
      });
      refreshMriIfSplit();
    },
    onClusterTpHighlight: (tp) => {
      if (!tp) return;
      viewer.setGuidedStepFocus({
        structureIds: tp.highlightStructures || [],
        pathwayNames: tp.highlightPathways || [],
        cameraPreset: null,
        animateCamera: false,
      });
      refreshMriIfSplit();
    },
    onLayoutChange: ({ active, expanded, heightPx, adjustZoom }) => {
      viewportWrapEl.classList.toggle('has-guided-card', Boolean(active && expanded));
      viewer.setGuidedViewportObstruction(heightPx, {
        expanded: Boolean(active && expanded),
        adjustZoom: Boolean(adjustZoom),
      });
    },
    onExit: () => {
      guidedState.active = false;
      restorePanelsAfterGuided();
      viewportWrapEl.classList.remove('has-guided-card');
      viewer.setGuidedViewportObstruction(0, { expanded: false, adjustZoom: true });
      viewer.clearGuidedStepFocus();
      renderInspector(viewer.selectedObject?.userData || null);
      refreshMriIfSplit();
    },
  });

  function startGuidedMode() {
    if (!activeSubmodule) return;
    if (studyState.active) {
      exitStudyMode();
    }
    clearInterventionForExclusiveMode('Aula Guiada');

    if (!panelState.savedBeforeGuided) {
      panelState.savedBeforeGuided = {
        leftCollapsed: panelState.leftCollapsed,
        rightCollapsed: panelState.rightCollapsed,
      };
    }
    panelState.leftCollapsed = true;
    panelState.rightCollapsed = true;
    applyPanelCollapseUI();

    // Ensure structures & pathways layers are enabled during guided lesson
    if (!viewer.layers.structures) {
      viewer.setLayerVisible('structures', true);
      const cb = sidebarEl.querySelector('#toggle-structures');
      if (cb) cb.checked = true;
    }
    if (!viewer.layers.pathways) {
      viewer.setLayerVisible('pathways', true);
      const cb = sidebarEl.querySelector('#toggle-pathways');
      if (cb) cb.checked = true;
    }

    const isMorphoSub = Boolean(appState.mode === 'morpho' && activeSubmodule?.guidedSteps);
    const subGuide = isMorphoSub
      ? {
          guidedSteps: activeSubmodule.guidedSteps || [],
          preparationNotice: null,
        }
      : loadedGuidedStudy?.submodules?.[activeSubmodule.id] || {
          guidedSteps: [],
          preparationNotice: 'Roteiro guiado em preparação.',
        };

    tusState.selectedSubstanceId = null;
    clusterState.selectedTpId = null;
    clearMorphoInteractiveSelectors();
    guidedState.active = true;
    renderInspector(null);
    guidedTourBar.open({
      submoduleId: activeSubmodule.id,
      submoduleLabel: activeSubmodule.label,
      steps: subGuide.guidedSteps || [],
      preparationNotice: subGuide.preparationNotice,
      substanceComparison: subGuide.substanceComparison || null,
      clusterComparison:
        subGuide.clusterComparison ||
        (activeSubmodule.enableClusterTpSelector
          ? loadedGuidedStudy?.submodules?.outros_tp?.clusterComparison
          : null) ||
        null,
    });
  }

  function exitGuidedMode() {
    if (!guidedState.active) return;
    guidedState.active = false;
    restorePanelsAfterGuided();
    guidedTourBar.close(false);
    viewer.clearGuidedStepFocus();
    renderInspector(viewer.selectedObject?.userData || null);
    refreshMriIfSplit();
  }

  const inspector = new InspectorPanel(inspectorEl, {
    onInspectStructure: (sid) => {
      if (appState.mode === 'videos' && videoPlayer) {
        videoPlayer.focusItemFromChip('structure', sid);
        return;
      }
      if (studyState.active) return;
      syncCavernousSelectionFrom3d(sid);
      appState.struct = sid;
      syncUrl();
      viewer.selectStructureById(sid);
      refreshMriIfSplit();
    },
    onInspectPathway: (idx) => {
      if (studyState.active) return;
      appState.struct = null;
      syncUrl();
      viewer.selectPathwayByIndex(idx);
      refreshMriIfSplit();
    },
    onHoverFocus: (focusSpec) => {
      if (studyState.active) return;
      viewer.setExternalFocus(focusSpec);
    },
    onStartGuided: () => {
      if (guidedState.active) {
        exitGuidedMode();
      } else {
        startGuidedMode();
      }
    },
    onToggleStudy: () => {
      if (studyState.active) {
        exitStudyMode();
      } else {
        enterStudyMode();
      }
    },
    onStudyDrawNext: () => {
      if (!studyState.active) return;
      if (!viewer.layers.structures) {
        viewer.setLayerVisible('structures', true);
        const cb = sidebarEl.querySelector('#toggle-structures');
        if (cb) cb.checked = true;
      }
      const subId = activeSubmodule?.id || 'free';
      const ids = getActiveStudyStructureIds();
      const nextSid = pickNextUnmasteredStructure(subId, ids, studyState.targetSid);
      if (!nextSid) return;
      studyState.targetSid = nextSid;
      studyState.revealed = false;
      studyState.click3dResult = null;
      const isClick3d = appState.mode === 'morpho' && studyState.studySubmode === 'click3d';
      if (!isClick3d) {
        syncCavernousSelectionFrom3d(nextSid);
      }
      viewer.setStudyTarget(nextSid, {
        revealed: false,
        pulse: !isClick3d,
        animateCamera: !isClick3d,
        hideAllLabels: isClick3d,
        selectMesh: !isClick3d,
      });
      renderInspector();
      refreshMriIfSplit();
    },
    onStudyPickChip: (sid) => {
      if (!studyState.active || !sid) return;
      const isClick3d = appState.mode === 'morpho' && studyState.studySubmode === 'click3d';
      if (isClick3d) return;
      studyState.targetSid = sid;
      studyState.revealed = false;
      studyState.click3dResult = null;
      syncCavernousSelectionFrom3d(sid);
      viewer.setStudyTarget(sid, { revealed: false, pulse: false, animateCamera: true });
      renderInspector();
      refreshMriIfSplit();
    },
    onStudyReveal: () => {
      if (!studyState.active || !studyState.targetSid) return;
      studyState.revealed = true;
      const anatomicalName = getMorphoAnatomicalName(studyState.targetSid);
      viewer.setStudyTarget(studyState.targetSid, {
        revealed: true,
        pulse: false,
        animateCamera: false,
        anatomicalName,
      });
      renderInspector();
      refreshMriIfSplit();
    },
    onStudyChangeMode: (nextMode) => {
      if (!studyState.active || appState.mode !== 'morpho') return;
      studyState.studySubmode = nextMode === 'click3d' ? 'click3d' : 'recognize';
      studyState.targetSid = null;
      studyState.revealed = false;
      studyState.click3dResult = null;
      const isClick3d = studyState.studySubmode === 'click3d';
      viewer.setStudyMaskActive(true, { hideAllLabels: isClick3d });
      renderInspector();
      refreshMriIfSplit();
    },
    onStudyClick3dReveal: () => {
      if (!studyState.active || !studyState.targetSid) return;
      studyState.revealed = true;
      studyState.click3dResult = { status: 'revealed' };
      syncCavernousSelectionFrom3d(studyState.targetSid);
      const anatomicalName = getMorphoAnatomicalName(studyState.targetSid);
      viewer.setStudyTarget(studyState.targetSid, {
        revealed: true,
        pulse: true,
        animateCamera: true,
        anatomicalName,
        hideAllLabels: true,
        selectMesh: true,
      });
      renderInspector();
      refreshMriIfSplit();
    },
    onStudyMarkStatus: (status) => {
      if (!studyState.active || !studyState.targetSid) return;
      const subId = activeSubmodule?.id || 'free';
      setStructureStudyStatus(subId, studyState.targetSid, status);
      renderInspector();
    },
    onStudyReset: () => {
      if (!studyState.active) return;
      const subId = activeSubmodule?.id || 'free';
      resetSubmoduleStudy(subId);
      studyState.targetSid = null;
      studyState.revealed = false;
      studyState.click3dResult = null;
      viewer.setStudyTarget(null, {
        hideAllLabels: appState.mode === 'morpho' && studyState.studySubmode === 'click3d',
      });
      renderInspector();
    },
    onToggleVentriclesOnly: () => {
      toggleVentriclesOnly();
    },
    onSelectIntervention: (drugIdOrNull) => {
      if (!activeSubmodule || studyState.active) return;
      if (guidedState.active) {
        exitGuidedMode();
      }
      if (!viewer.layers.structures) {
        viewer.setLayerVisible('structures', true);
        const cb = sidebarEl.querySelector('#toggle-structures');
        if (cb) cb.checked = true;
      }
      if (!viewer.layers.pathways) {
        viewer.setLayerVisible('pathways', true);
        const cb = sidebarEl.querySelector('#toggle-pathways');
        if (cb) cb.checked = true;
      }

      tusState.selectedSubstanceId = null;
      clusterState.selectedTpId = null;
      clearMorphoInteractiveSelectors();
      viewer.clearGuidedStepFocus();
      appState.drug = drugIdOrNull || null;
      appState.struct = null;
      interventionState.compareBasal = false;
      interventionState.resetNotice = null;
      viewer.selectedObject = null;
      applyInterventionState();
      renderInspector(null);
      syncUrl();
    },
    onSelectSubstanceCompare: (subOrNull) => {
      if (!activeSubmodule || studyState.active) return;
      if (guidedState.active) {
        exitGuidedMode();
      }
      if (appState.drug) {
        appState.drug = null;
        interventionState.compareBasal = false;
        interventionState.resetNotice = null;
        applyInterventionState();
        syncUrl();
      }
      if (subOrNull) {
        if (!viewer.layers.structures) {
          viewer.setLayerVisible('structures', true);
          const cb = sidebarEl.querySelector('#toggle-structures');
          if (cb) cb.checked = true;
        }
        if (!viewer.layers.pathways) {
          viewer.setLayerVisible('pathways', true);
          const cb = sidebarEl.querySelector('#toggle-pathways');
          if (cb) cb.checked = true;
        }
        tusState.selectedSubstanceId = subOrNull.id;
        clusterState.selectedTpId = null;
        appState.struct = null;
        viewer.selectedObject = null;
        sidebar?.setSelectedPathwayUI(null);
        viewer.setGuidedStepFocus({
          structureIds: subOrNull.highlightStructures || [],
          pathwayNames: subOrNull.highlightPathways || [],
          cameraPreset: null,
          animateCamera: false,
        });
      } else {
        tusState.selectedSubstanceId = null;
        viewer.clearGuidedStepFocus();
      }
      renderInspector(null);
      refreshMriIfSplit();
    },
    onSelectClusterTp: (tpOrNull) => {
      if (!activeSubmodule || studyState.active) return;
      if (guidedState.active) {
        exitGuidedMode();
      }
      if (appState.drug) {
        appState.drug = null;
        interventionState.compareBasal = false;
        interventionState.resetNotice = null;
        applyInterventionState();
        syncUrl();
      }
      if (tpOrNull) {
        if (!viewer.layers.structures) {
          viewer.setLayerVisible('structures', true);
          const cb = sidebarEl.querySelector('#toggle-structures');
          if (cb) cb.checked = true;
        }
        if (!viewer.layers.pathways) {
          viewer.setLayerVisible('pathways', true);
          const cb = sidebarEl.querySelector('#toggle-pathways');
          if (cb) cb.checked = true;
        }
        clusterState.selectedTpId = tpOrNull.id;
        tusState.selectedSubstanceId = null;
        appState.struct = null;
        viewer.selectedObject = null;
        sidebar?.setSelectedPathwayUI(null);
        viewer.setGuidedStepFocus({
          structureIds: tpOrNull.highlightStructures || [],
          pathwayNames: tpOrNull.highlightPathways || [],
          cameraPreset: null,
          animateCamera: false,
        });
      } else {
        clusterState.selectedTpId = null;
        viewer.clearGuidedStepFocus();
      }
      renderInspector(null);
      refreshMriIfSplit();
    },
    onToggleCompareBasal: (nextCompareBool) => {
      if (!activeSubmodule || !appState.drug || studyState.active) return;
      interventionState.compareBasal = Boolean(nextCompareBool);
      applyInterventionState();
      renderInspector(null);
    },
    onFocusAlertStructure: (sid) => {
      if (!sid || studyState.active) return;
      if (!viewer.layers.structures) {
        viewer.setLayerVisible('structures', true);
        const cb = sidebarEl.querySelector('#toggle-structures');
        if (cb) cb.checked = true;
      }
      viewer.focusStructureById(sid, { select: false, animate: true });
    },
    onBackToDrugCard: () => {
      appState.struct = null;
      viewer.clearSelection();
      sidebar?.setSelectedPathwayUI(null);
      renderInspector(null);
      if (appState.mri !== 'off' && appState.mriMode === 'split') refreshMri();
      syncUrl();
    },
    onClearPathwaySelection: () => {
      appState.struct = null;
      viewer.clearSelection();
      sidebar?.setSelectedPathwayUI(null);
      renderInspector(null);
      if (appState.mri !== 'off' && appState.mriMode === 'split') refreshMri();
      syncUrl();
    },
    onOpenExams: () => {
      openExamsHub();
    },
    onJumpToMriPreset: (preset) => {
      if (!preset) return;
      appState.mri = preset.modality || 't1';
      appState.mriPlane = preset.plane || 'axial';
      appState.mriMode = preset.mode || 'split';
      appState.mriSlice = typeof preset.sliceMm === 'number' ? preset.sliceMm : null;
      if (Array.isArray(preset.highlightStructures) && preset.highlightStructures.length > 0) {
        viewer.setGuidedStepFocus({
          structureIds: preset.highlightStructures,
          pathwayNames: [],
          cameraPreset: null,
          animateCamera: false,
        });
      }
      refreshMri().then(syncUrl);
    },
    onSelectAnxietySyndrome: (synOrNull) => {
      if (!activeSubmodule || studyState.active) return;
      if (guidedState.active) exitGuidedMode();
      if (appState.drug) {
        appState.drug = null;
        interventionState.compareBasal = false;
        interventionState.resetNotice = null;
        applyInterventionState();
        syncUrl();
      }
      clearMorphoInteractiveSelectors();
      if (synOrNull) {
        morphoState.selectedAnxietySyndromeId = synOrNull.id;
        appState.struct = null;
        viewer.selectedObject = null;
        sidebar?.setSelectedPathwayUI(null);
        viewer.setGuidedStepFocus({
          structureIds: synOrNull.highlightStructures || [],
          pathwayNames: synOrNull.highlightPathways || [],
          cameraPreset: null,
          animateCamera: false,
        });
      } else {
        viewer.clearGuidedStepFocus();
      }
      renderInspector(null);
      refreshMriIfSplit();
    },
    onSelectMonoamine: (itemOrNull) => {
      if (!activeSubmodule || studyState.active) return;
      if (guidedState.active) exitGuidedMode();
      if (appState.drug) {
        appState.drug = null;
        interventionState.compareBasal = false;
        interventionState.resetNotice = null;
        applyInterventionState();
        syncUrl();
      }
      clearMorphoInteractiveSelectors();
      if (itemOrNull) {
        if (!viewer.layers.structures) {
          viewer.setLayerVisible('structures', true);
          const cb = sidebarEl.querySelector('#toggle-structures');
          if (cb) cb.checked = true;
        }
        if (!viewer.layers.pathways) {
          viewer.setLayerVisible('pathways', true);
          const cb = sidebarEl.querySelector('#toggle-pathways');
          if (cb) cb.checked = true;
        }
        morphoState.selectedMonoamineId = itemOrNull.id;
        appState.struct = null;
        viewer.selectedObject = null;
        sidebar?.setSelectedPathwayUI(null);
        viewer.setGuidedStepFocus({
          structureIds: itemOrNull.highlightStructures || [],
          pathwayNames: itemOrNull.highlightPathways || [],
          cameraPreset: null,
          animateCamera: false,
        });
      } else {
        viewer.clearGuidedStepFocus();
      }
      renderInspector(null);
      refreshMriIfSplit();
    },
    onSelectMousePartyDrug: (drugOrNull) => {
      if (!activeSubmodule || studyState.active) return;
      if (guidedState.active) exitGuidedMode();
      if (appState.drug) {
        appState.drug = null;
        interventionState.compareBasal = false;
        interventionState.resetNotice = null;
        applyInterventionState();
        syncUrl();
      }
      clearMorphoInteractiveSelectors();
      if (drugOrNull) {
        if (!viewer.layers.structures) {
          viewer.setLayerVisible('structures', true);
          const cb = sidebarEl.querySelector('#toggle-structures');
          if (cb) cb.checked = true;
        }
        if (!viewer.layers.pathways) {
          viewer.setLayerVisible('pathways', true);
          const cb = sidebarEl.querySelector('#toggle-pathways');
          if (cb) cb.checked = true;
        }
        morphoState.selectedMouseDrugId = drugOrNull.id;
        appState.struct = null;
        viewer.selectedObject = null;
        sidebar?.setSelectedPathwayUI(null);
        viewer.setGuidedStepFocus({
          structureIds: drugOrNull.highlightStructures || [],
          pathwayNames: drugOrNull.highlightPathways || [],
          cameraPreset: null,
          animateCamera: false,
        });
      } else {
        viewer.clearGuidedStepFocus();
      }
      renderInspector(null);
      refreshMriIfSplit();
    },
    onSelectNuggetsStage: (stageOrNull) => {
      applyMorphoSelectorFocus('selectedNuggetsStageId', stageOrNull);
    },
    onSelectSchizoPathway: (itemOrNull) => {
      applyMorphoSelectorFocus('selectedSchizoPathwayId', itemOrNull);
    },
    onSelectSchizoNeurotransmitter: (itemOrNull) => {
      applyMorphoSelectorFocus('selectedSchizoNtId', itemOrNull);
    },
    onSelectAggressionType: (itemOrNull) => {
      applyMorphoSelectorFocus('selectedAggressionTypeId', itemOrNull);
    },
    onSelectTpMirror: (itemOrNull) => {
      applyMorphoSelectorFocus('selectedTpMirrorId', itemOrNull);
    },
    onSelectBpdDomain: (itemOrNull) => {
      applyMorphoSelectorFocus('selectedBpdDomainId', itemOrNull);
    },
    onSelectHpaPathology: (itemOrNull) => {
      applyMorphoSelectorFocus('selectedHpaPathologyId', itemOrNull);
    },
    onSelectCavernousItem: (cavId) => {
      morphoState.selectedCavernousId = cavId;
      const schemaItem = activeSubmodule?.cavernousCoronalSchema?.items?.find((i) => i.id === cavId);
      if (studyState.active) {
        if (schemaItem?.focus3dId && studyState.studySubmode !== 'click3d') {
          studyState.targetSid = schemaItem.focus3dId;
          studyState.revealed = false;
          viewer.setStudyTarget(schemaItem.focus3dId, {
            revealed: false,
            pulse: true,
            animateCamera: false,
          });
        }
        renderInspector();
        refreshMriIfSplit();
        return;
      }
      if (schemaItem?.focus3dId) {
        appState.struct = schemaItem.focus3dId;
        syncUrl();
        viewer.selectStructureById(schemaItem.focus3dId);
        refreshMriIfSplit();
        return;
      }
      renderInspector(viewer.selectedObject?.userData || null);
    },
    onSelectCavernousCamera: (camKey) => {
      if (!camKey) return;
      appState.view = camKey;
      viewer.setCameraPreset(camKey, true);
      sidebar?.setCameraPresetUI(camKey);
      syncUrl();
      renderInspector(viewer.selectedObject?.userData || null);
    },
    onResumeVideo: () => {
      if (appState.mode === 'videos') {
        void videoPlayer?.play();
      }
    },
  });

  function syncExamsBadge() {
    if (appState.mode === 'morpho') {
      sidebar?.updateExamsBadge({
        wrongCount: getMorphoWrongQuestionIds().length,
        totalExams: 5,
        unitLabel: 'roteiros',
        buttonLabel: 'Prática / Simulados Morfo',
      });
    } else {
      sidebar?.updateExamsBadge({
        wrongCount: getWrongQuestionIds().length,
        totalExams: loadedExamsBank?.exams?.length || 19,
        unitLabel: 'provas',
        buttonLabel: 'Provas / Simulados',
      });
    }
  }

  let morphoPracticeLoaded = false;
  let morphoPracticeLoadPromise = null;

  async function ensureMorphoPracticeDataLoaded() {
    if (morphoPracticeLoaded) return;
    if (!morphoPracticeLoadPromise) {
      morphoPracticeLoadPromise = (async () => {
        const [atlasRes, simRes] = await Promise.all([
          fetch(resolveAsset('data/morpho_slices_atlas.json')),
          fetch(resolveAsset('data/morpho_simulados.json')),
        ]);
        if (!atlasRes.ok || !simRes.ok) {
          throw new Error('Falha ao carregar os dados de simulados e flashcards do Modo Morfo.');
        }
        const [slicesAtlas, simuladosBank] = await Promise.all([
          atlasRes.json(),
          simRes.json(),
        ]);
        if (disposed) return;
        morphoPracticeLoaded = true;
        morphoPracticeOverlay.setData({ slicesAtlas, simuladosBank });
        syncExamsBadge();
      })().catch((err) => {
        morphoPracticeLoadPromise = null;
        throw err;
      });
    }
    await morphoPracticeLoadPromise;
  }

  const morphoPracticeOverlay = new MorphoPracticeOverlay(morphoPracticeOverlayEl, {
    onProgressChanged: () => {
      syncExamsBadge();
    },
  });

  const examOverlay = new ExamOverlay(examOverlayEl, {
    onViewIn3D: async (question) => {
      if (!question) return;
      if (studyState.active) exitStudyMode();
      if (guidedState.active) exitGuidedMode();
      if (appState.mode === 'videos') exitVideosMode();
      if (appState.mode === 'morpho') {
        await switchToTutoriaMode({ targetSub: question.focusSubmoduleId || 'free', animateCamera: false });
      }

      if (appState.drug) {
        appState.drug = null;
        interventionState.compareBasal = false;
        interventionState.resetNotice = null;
        applyInterventionState();
      }
      if (!viewer.layers.structures) {
        viewer.setLayerVisible('structures', true);
        const cb = sidebarEl.querySelector('#toggle-structures');
        if (cb) cb.checked = true;
      }
      if (!viewer.layers.pathways) {
        viewer.setLayerVisible('pathways', true);
        const cb = sidebarEl.querySelector('#toggle-pathways');
        if (cb) cb.checked = true;
      }

      const found = findSubmoduleById(question.focusSubmoduleId);
      if (found) {
        activeProblem = found.problem;
        activeSubmodule = found.submodule;
        appState.sub = found.submodule.id;
        appState.ventriclesOnly = false;
        appState.struct = null;
        clearHoverTooltip();
        viewer.setSubmodule(found.submodule, { animateCamera: false });
        sidebar?.setActiveSubmoduleUI(found.problem.id, found.submodule);
        syncOverviewBottomBar();
        renderInspector(null);
        if (appState.mri !== 'off' && appState.mriMode === 'split') refreshMri();
      }

      let sids = Array.isArray(question.focusStructureIds) ? [...question.focusStructureIds] : [];
      const pws = question.focusPathwayName ? [question.focusPathwayName] : [];
      if (sids.length === 0 && question.focusPathwayName && found?.submodule?.pathways) {
        const matchedPw = found.submodule.pathways.find(
          (pw) => pw.name === question.focusPathwayName
        );
        if (matchedPw?.nodes?.length) {
          sids = [...matchedPw.nodes];
        }
      }
      viewer.setGuidedStepFocus({
        structureIds: sids,
        pathwayNames: pws,
        cameraPreset: null,
        animateCamera: false,
      });
      viewer.focusStructuresGroup(sids, { animate: true });
      syncUrl();
    },
    onFocusSingleStructure: (sid) => {
      if (!sid) return;
      viewer.focusStructureById(sid, { select: false, animate: true });
    },
    onProgressChanged: () => {
      syncExamsBadge();
    },
  });

  async function openExamsHub() {
    if (studyState.active) exitStudyMode();
    if (guidedState.active) exitGuidedMode();
    if (appState.mode === 'videos') {
      if (videoPlayer?.state === 'playing') {
        videoPlayer.pause({ reason: 'exams' });
      }
      morphoPracticeOverlay.close();
      examOverlay.openHub({
        activeProblemId: videoPlayer?.currentMeta?.problemId || activeProblem?.id || null,
      });
      return;
    }
    if (appState.mode === 'morpho') {
      examOverlay.close();
      try {
        await ensureMorphoPracticeDataLoaded();
      } catch (err) {
        console.error(err);
      }
      if (disposed) return;
      morphoPracticeOverlay.open({
        activeRoteiroId: morphoState.activeRoteiro?.id || null,
      });
      return;
    }
    morphoPracticeOverlay.close();
    examOverlay.openHub({ activeProblemId: activeProblem?.id || null });
  }

  const viewer = new AtlasViewer(viewportEl, {
    onSelect: (userData) => {
      if (appState.mode === 'videos' && videoPlayer) {
        if (videoPlayer.state === 'playing') {
          videoPlayer.pause({ reason: 'select' });
        }
        if (userData) {
          panelState.rightCollapsed = false;
          applyPanelCollapseUI();
        }
        renderInspector(userData);
        return;
      }
      if (studyState.active) {
        const isPickableHit =
          userData &&
          (userData.kind === 'structure' || userData.kind === 'vascular' || userData.kind === 'tract');
        const isClick3d = appState.mode === 'morpho' && studyState.studySubmode === 'click3d';

        if (isClick3d) {
          if (!studyState.targetSid) {
            viewer.clearSelection();
            return;
          }
          if (studyState.revealed) {
            viewer.setStudyTarget(studyState.targetSid, {
              revealed: true,
              pulse: false,
              animateCamera: false,
              anatomicalName: getMorphoAnatomicalName(studyState.targetSid),
              hideAllLabels: true,
              selectMesh: true,
            });
            return;
          }
          if (!isPickableHit) {
            viewer.clearSelection();
            return;
          }
          if (userData.id === studyState.targetSid) {
            studyState.revealed = true;
            studyState.click3dResult = { status: 'correct' };
            syncCavernousSelectionFrom3d(studyState.targetSid);
            const subId = activeSubmodule?.id || 'free';
            setStructureStudyStatus(subId, studyState.targetSid, 'dominei');
            viewer.setStudyTarget(studyState.targetSid, {
              revealed: true,
              pulse: true,
              animateCamera: false,
              anatomicalName: getMorphoAnatomicalName(studyState.targetSid),
              hideAllLabels: true,
              selectMesh: true,
            });
          } else {
            const clickedName = getEffectiveCentroids()?.[userData.id]?.name || userData.name || userData.id;
            studyState.click3dResult = {
              status: 'wrong',
              clickedId: userData.id,
              clickedName,
            };
            viewer.clearSelection();
          }
          renderInspector();
          return;
        }

        if (!isPickableHit) {
          if (studyState.targetSid) {
            viewer.setStudyTarget(studyState.targetSid, {
              revealed: studyState.revealed,
              pulse: false,
              animateCamera: false,
            });
          }
          return;
        }
        studyState.targetSid = userData.id;
        studyState.revealed = false;
        syncCavernousSelectionFrom3d(userData.id);
        viewer.setStudyTarget(userData.id, { revealed: false, pulse: false, animateCamera: false });
        renderInspector();
        return;
      }

      if (
        (tusState.selectedSubstanceId || clusterState.selectedTpId || morphoState.selectedAnxietySyndromeId) &&
        (!userData || userData.kind === 'pathway')
      ) {
        tusState.selectedSubstanceId = null;
        clusterState.selectedTpId = null;
        morphoState.selectedAnxietySyndromeId = null;
        viewer.clearGuidedStepFocus();
      }
      if (
        userData?.kind === 'structure' ||
        userData?.kind === 'vascular' ||
        userData?.kind === 'tract'
      ) {
        appState.struct = userData.id;
        syncCavernousSelectionFrom3d(userData.id);
      } else {
        appState.struct = null;
      }
      sidebar?.setSelectedPathwayUI(
        userData?.kind === 'pathway' ? userData.pathwayIndex : null
      );
      if (appState.mri !== 'off' && appState.mriMode === 'split') refreshMri();
      syncUrl();
      renderInspector(userData);
    },
    onHover: (userData) => {
      if (!userData) {
        clearHoverTooltip();
        return;
      }
      hoverTooltipEl.hidden = false;
      if (studyState.active) {
        if (userData.kind === 'pathway') {
          hoverTooltipEl.textContent = 'Via Neural ••••••••';
        } else if (userData.id === studyState.targetSid && studyState.revealed) {
          hoverTooltipEl.textContent = getMorphoAnatomicalName(userData.id);
        } else {
          hoverTooltipEl.textContent =
            appState.mode === 'morpho' && studyState.studySubmode === 'click3d'
              ? 'Estrutura ??? · Clique para responder'
              : 'Estrutura ??? · Clique para testar';
        }
        return;
      }
      if (userData.kind === 'pathway') {
        const act = ACTIVITY_META[userData.activity || 'normal']?.short || '';
        const hemi =
          userData.hemisphere === 'left' ? 'Esq.' : userData.hemisphere === 'right' ? 'Dir.' : 'Bilateral';
        const modSuffix = userData.effectLabel ? ` · ${userData.effectLabel}` : '';
        hoverTooltipEl.textContent = `${userData.name} (${hemi})${act ? ' · ' + act : ''}${modSuffix}`;
      } else {
        const displayName = getMorphoAnatomicalName(userData.id) || userData.name;
        const hemi =
          userData.hemisphere === 'left'
            ? 'Esquerdo'
            : userData.hemisphere === 'right'
            ? 'Direito'
            : 'Mediano / Bilateral';
        hoverTooltipEl.textContent = `${displayName} · ${hemi}`;
      }
    },
  });

  const mriSplitView = new MriSplitView(mriSplitPaneEl, {
    onWheelSlice: (delta) => {
      if (appState.mri === 'off' || appState.mriSlice === null) return;
      appState.mriSlice += delta;
      refreshMri().then(syncUrl);
    },
    onSelectStructure: (sid) => {
      if (appState.mode === 'videos' && videoPlayer) {
        videoPlayer.focusItemFromChip('structure', sid);
        return;
      }
      if (studyState.active) {
        if (appState.mode === 'morpho' && studyState.studySubmode === 'click3d') {
          return;
        }
        studyState.targetSid = sid;
        studyState.revealed = false;
        viewer.setStudyTarget(sid, { revealed: false, pulse: false, animateCamera: true });
        renderInspector();
        return;
      }
      appState.struct = sid;
      syncUrl();
      viewer.selectStructureById(sid);
    },
  });

  videoPlayer = new InteractiveVideoPlayer({
    viewer,
    mriSplitView,
    viewportWrapEl,
    mriSplitPaneEl,
    sceneHudEl: videoSceneHudEl,
    playerDockEl: videoPlayerDockEl,
    endOverlayEl: videoEndOverlayEl,
    callbacks: {
      isModalOpen: () =>
        examOverlay.isOpen ||
        morphoPracticeOverlay.isOpen ||
        !creditsModalEl.hidden,
      onEpisodeLoaded: (meta) => {
        appState.video = meta.id;
        sidebar?.setActiveVideoUI(meta.id, videoPlayer.watchedSet);
        renderInspector(null);
        syncUrl();
      },
      onPlayStateChange: (nextState) => {
        if (nextState === 'playing') {
          if (!panelState.savedBeforeVideo) {
            panelState.savedBeforeVideo = {
              leftCollapsed: panelState.leftCollapsed,
              rightCollapsed: panelState.rightCollapsed,
            };
          }
          panelState.leftCollapsed = true;
          panelState.rightCollapsed = true;
          applyPanelCollapseUI();
        }
      },
      onInspectItem: (userData) => {
        panelState.rightCollapsed = false;
        applyPanelCollapseUI();
        renderInspector(userData);
      },
      onWatchedChanged: (watchedSet) => {
        sidebar?.setActiveVideoUI(appState.video, watchedSet);
      },
      onOpenInTutoria: (meta) => {
        if (!meta) return;
        void switchToTutoriaMode({
          targetSub: meta.primarySubmoduleId || 'free',
          animateCamera: true,
        });
      },
      onOpenProblemExams: (meta) => {
        if (!meta) return;
        morphoPracticeOverlay.close();
        examOverlay.openHub({ activeProblemId: meta.problemId || null });
      },
    },
  });

  function refreshMriIfSplit() {
    if (appState.mri !== 'off' && appState.mriMode === 'split') {
      void refreshMri();
    }
  }

  async function refreshMri() {
    const seq = ++mriUpdateSeq;

    if (appState.mri === 'off') {
      viewportWrapEl.classList.remove('is-mri-split');
      mriSplitView.setVisible(false);
      viewer.setMriState({ modality: 'off' });
      sidebar?.setMriUI({
        modality: 'off',
        plane: appState.mriPlane,
        mode: appState.mriMode,
        cutStructures: appState.mriCutStructures,
        flipCut: appState.mriFlipCut,
      });
      return;
    }

    const meta = await mriDataLoader.getMeta();
    if (seq !== mriUpdateSeq) return;

    const planeMeta = meta.planes[appState.mriPlane];
    if (!planeMeta) return;

    if (appState.mriSlice === null || appState.mriSlice < planeMeta.min_mm || appState.mriSlice > planeMeta.max_mm) {
      appState.mriSlice = planeMeta.default_mm;
    }
    const clampedMm = Math.min(planeMeta.max_mm, Math.max(planeMeta.min_mm, Math.round(appState.mriSlice)));
    appState.mriSlice = clampedMm;
    const sliceIndex = clampedMm - planeMeta.min_mm;
    const { pageIndex, localIndex } = mriDataLoader.getPageAndLocalIndex(planeMeta, sliceIndex);

    sidebar?.setMriUI({
      modality: appState.mri,
      plane: appState.mriPlane,
      mode: appState.mriMode,
      sliceMm: clampedMm,
      minMm: planeMeta.min_mm,
      maxMm: planeMeta.max_mm,
      cutStructures: appState.mriCutStructures,
      flipCut: appState.mriFlipCut,
    });

    const isSplit = appState.mriMode === 'split';
    viewportWrapEl.classList.toggle('is-mri-split', isSplit);
    mriSplitView.setVisible(isSplit);

    const [sheetImage, texture, segSheets] = await Promise.all([
      isSplit ? mriDataLoader.getSheetImage(appState.mri, appState.mriPlane, pageIndex) : Promise.resolve(null),
      !isSplit ? mriDataLoader.getTexture(appState.mri, appState.mriPlane, pageIndex) : Promise.resolve(null),
      isSplit ? mriDataLoader.getSegmentationSheets(appState.mriPlane) : Promise.resolve(null),
    ]);
    if (seq !== mriUpdateSeq) return;

    viewer.setMriState({
      modality: appState.mri,
      plane: appState.mriPlane,
      mode: appState.mriMode,
      planeMeta,
      sliceIndex,
      localIndex,
      sliceMm: clampedMm,
      texture,
      sliceOpacity: appState.mriOpacity,
      brightness: appState.mriBrightness,
      contrast: appState.mriContrast,
      cutStructures: appState.mriCutStructures,
      flipCut: appState.mriFlipCut,
    });

    if (isSplit) {
      mriSplitView.render({
        modality: appState.mri,
        plane: appState.mriPlane,
        planeMeta,
        sliceIndex,
        localIndex,
        sliceMm: clampedMm,
        sheetImage,
        segData: segSheets?.seg || null,
        segIds: meta.seg_ids,
        segSheets,
        segLayers: meta.seg_layers || null,
        activeStructureIds: viewer.getMriActiveStructureIds(),
        focusedStructureIds: viewer.getMriFocusedStructureIds(),
        structureNameOverrides: activeSubmodule?.structureNameOverrides || null,
        centroids: getEffectiveCentroids(),
        brightness: appState.mriBrightness,
        contrast: appState.mriContrast,
      });
    }
  }

  function applyMorphoLayer(mlayer, { animateCamera = true, clearSelection = true } = {}) {
    const submodes = Array.isArray(activeSubmodule?.submodes) ? activeSubmodule.submodes : [];
    const valid = new Set(submodes.map((s) => s.id));
    const fallbackLayer = submodes[0]?.id || 'willis';
    const nextLayer = valid.has(mlayer) ? mlayer : fallbackLayer;
    appState.mlayer = nextLayer;

    if (clearSelection) {
      appState.struct = null;
      viewer.clearSelection();
    }

    if (activeSubmodule?.id === 'r2_especifico') {
      activeSubmodule.pathways =
        nextLayer === 'papez' ? activeSubmodule.papezPathways || [] : [];
      viewer.pathwayRenderer.setSubmodule(
        activeSubmodule,
        viewer.allCentroids || loadedCentroids,
        loadedProblemsMap?.pathwayPalette
      );
      viewer.pathwayRenderer.setHemisphereFilter(appState.hemi);
      sidebar?.updateLegend(activeSubmodule, null, false);
    } else if (activeSubmodule?.id === 'r3_especifico') {
      activeSubmodule.pathways =
        nextLayer === 'lcr' ? activeSubmodule.csfPathways || [] : [];
      viewer.pathwayRenderer.setSubmodule(
        activeSubmodule,
        viewer.allCentroids || loadedCentroids,
        loadedProblemsMap?.pathwayPalette
      );
      viewer.pathwayRenderer.setHemisphereFilter(appState.hemi);
      sidebar?.updateLegend(activeSubmodule, null, false);
    } else if (activeSubmodule?.id === 'r4_especifico') {
      activeSubmodule.pathways =
        nextLayer === 'circuito_cpf_amigdala'
          ? activeSubmodule.cpfAmygdalaPathways || []
          : nextLayer === 'vias_5ht_da'
          ? activeSubmodule.monoamineR4Pathways || []
          : [];
      viewer.pathwayRenderer.setSubmodule(
        activeSubmodule,
        viewer.allCentroids || loadedCentroids,
        loadedProblemsMap?.pathwayPalette
      );
      viewer.pathwayRenderer.setHemisphereFilter(appState.hemi);
      sidebar?.updateLegend(activeSubmodule, null, false);
    } else if (activeSubmodule?.id === 'r5_especifico') {
      activeSubmodule.pathways =
        nextLayer === 'eixo_hpa' ? activeSubmodule.hpaPathways || [] : [];
      viewer.pathwayRenderer.setSubmodule(
        activeSubmodule,
        viewer.allCentroids || loadedCentroids,
        loadedProblemsMap?.pathwayPalette
      );
      viewer.pathwayRenderer.setHemisphereFilter(appState.hemi);
      sidebar?.updateLegend(activeSubmodule, null, false);
    }

    viewer.setMorphoConfig({
      active: true,
      submoduleId: activeSubmodule?.id || 'r1_especifico',
      submode: nextLayer,
      submodeStructures: activeSubmodule?.submodeStructures?.[nextLayer] || null,
      territoryRegion: morphoState.territoryRegion,
      overlayArteries: morphoState.overlayArteries,
    });
    syncTopModeUI();

    if (animateCamera) {
      const camPreset =
        nextLayer === 'willis'
          ? 'inferior_willis'
          : nextLayer === 'cavernous'
          ? 'cavernous_coronal'
          : nextLayer === 'giros_ft'
          ? 'left'
          : nextLayer === 'limbico' ||
            nextLayer === 'papez' ||
            nextLayer === 'ventriculos' ||
            nextLayer === 'lcr' ||
            nextLayer === 'temporal_limbico' ||
            nextLayer === 'circuito_cpf_amigdala' ||
            nextLayer === 'vias_5ht_da' ||
            nextLayer === 'eixo_hpa'
          ? 'deep'
          : 'anterolateral';
      appState.view = camPreset;
      viewer.setCameraPreset(camPreset, true);
      sidebar?.setCameraPresetUI(camPreset);
    }

    if (studyState.active) {
      studyState.targetSid = null;
      studyState.revealed = false;
      studyState.click3dResult = null;
      const isClick3d = studyState.studySubmode === 'click3d';
      viewer.setStudyTarget(null, { hideAllLabels: isClick3d });
    }
    renderInspector(null);
    refreshMriIfSplit();
    syncUrl();
  }

  function selectMorphoSubmodule(roteiro, submodule, { mlayer = null, animateCamera = true } = {}) {
    if (guidedState.active) {
      guidedState.active = false;
      restorePanelsAfterGuided();
      guidedTourBar.close(false);
    }
    if (
      tusState.selectedSubstanceId ||
      clusterState.selectedTpId ||
      morphoState.selectedAnxietySyndromeId ||
      morphoState.selectedMonoamineId ||
      morphoState.selectedMouseDrugId ||
      morphoState.selectedNuggetsStageId ||
      morphoState.selectedSchizoPathwayId ||
      morphoState.selectedSchizoNtId ||
      morphoState.selectedAggressionTypeId ||
      morphoState.selectedTpMirrorId ||
      morphoState.selectedBpdDomainId ||
      morphoState.selectedHpaPathologyId
    ) {
      tusState.selectedSubstanceId = null;
      clusterState.selectedTpId = null;
      clearMorphoInteractiveSelectors();
      viewer.clearGuidedStepFocus();
    }

    morphoState.activeRoteiro = roteiro;
    activeProblem = roteiro;
    activeSubmodule = submodule;
    appState.mode = 'morpho';
    appState.msub = submodule ? submodule.id : 'free';
    appState.sub = 'free';
    appState.drug = null;
    interventionState.compareBasal = false;
    interventionState.resetNotice = null;
    appState.ventriclesOnly = false;
    appState.struct = null;
    clearHoverTooltip();

    if (!submodule) {
      viewer.setMorphoConfig({ active: true, submoduleId: 'free' });
      viewer.setFreeOverview({ animateCamera, ventriclesOnly: false });
      sidebar?.setActiveSubmoduleUI(null, null);
      syncTopModeUI();
      syncOverviewBottomBar();
      renderInspector(null);
      refreshMriIfSplit();
      syncUrl();
      return;
    }

    sidebar?.setActiveSubmoduleUI(roteiro?.id || null, submodule);

    if (Array.isArray(submodule.submodes) && submodule.submodes.length > 0) {
      viewer.setSubmodule(submodule, { animateCamera: false });
      applyMorphoLayer(mlayer || appState.mlayer || submodule.submodes[0].id, {
        animateCamera,
        clearSelection: true,
      });
    } else {
      viewer.setMorphoConfig({ active: true, submoduleId: submodule.id });
      viewer.setSubmodule(submodule, { animateCamera });
      syncTopModeUI();
      if (studyState.active) {
        studyState.targetSid = null;
        studyState.revealed = false;
        studyState.click3dResult = null;
        viewer.setStudyTarget(null, { hideAllLabels: studyState.studySubmode === 'click3d' });
      }
      renderInspector(null);
      if (appState.mri !== 'off' && appState.mriMode === 'split') refreshMri();
      syncUrl();
    }
    syncOverviewBottomBar();
  }

  function exitVideosMode() {
    if (!videoPlayer?.active) return;
    videoPlayer.deactivate();
    restorePanelsAfterVideo();
  }

  async function switchToVideosMode({ targetVideoId = null, autoPlay = false } = {}) {
    if (studyState.active) exitStudyMode();
    if (guidedState.active) exitGuidedMode();

    clearMorphoInteractiveSelectors();
    viewer.setMorphoConfig({ active: false, submoduleId: null });
    appState.mode = 'videos';
    appState.drug = null;
    appState.mri = 'off';
    syncTopModeUI();
    syncOverviewBottomBar();
    syncExamsBadge();

    const manifest = await videoPlayer.loadManifest();
    if (disposed) return;

    const desiredId = targetVideoId || appState.video || manifest[0]?.id || 'tag';
    appState.video = desiredId;

    sidebar?.setAppMode('videos', null, loadedCentroids);
    sidebar?.setVideosCatalog(manifest, videoPlayer.watchedSet, desiredId);

    await videoPlayer.loadEpisode(desiredId, { autoPlay });
  }

  async function switchToMorphoMode({
    targetMsub = null,
    targetMlayer = null,
    animateCamera = true,
  } = {}) {
    if (studyState.active) exitStudyMode();
    if (guidedState.active) exitGuidedMode();
    if (appState.mode === 'videos') exitVideosMode();

    const { morphoRoteiros, allCentroids } = await viewer.ensureMorphoLoaded();
    if (disposed) return;

    morphoState.loaded = true;
    morphoState.roteirosData = morphoRoteiros;
    appState.mode = 'morpho';
    sidebar?.setAppMode('morpho', morphoRoteiros, allCentroids);
    syncExamsBadge();
    void ensureMorphoPracticeDataLoaded().catch(() => {});

    const desiredMsub = targetMsub || appState.msub || 'r1_especifico';
    if (desiredMsub === 'free') {
      selectMorphoSubmodule(null, null, { animateCamera });
      return;
    }
    const found = findMorphoSubmoduleById(desiredMsub) || findMorphoSubmoduleById('r1_especifico');
    if (found) {
      selectMorphoSubmodule(found.roteiro, found.submodule, {
        mlayer: targetMlayer || appState.mlayer || 'willis',
        animateCamera,
      });
    }
  }

  async function switchToTutoriaMode({ targetSub = null, animateCamera = true } = {}) {
    if (studyState.active) exitStudyMode();
    if (guidedState.active) exitGuidedMode();
    if (appState.mode === 'videos') exitVideosMode();

    appState.mode = 'tutoria';
    clearMorphoInteractiveSelectors();
    viewer.setMorphoConfig({ active: false, submoduleId: null });
    sidebar?.setAppMode('tutoria', null, loadedCentroids);
    syncTopModeUI();
    syncExamsBadge();

    const desiredSub = targetSub !== null ? targetSub : appState.sub;
    const found = findSubmoduleById(desiredSub);
    if (found) {
      activeProblem = found.problem;
      activeSubmodule = found.submodule;
      appState.sub = found.submodule.id;
      appState.ventriclesOnly = false;
      viewer.setSubmodule(found.submodule, { animateCamera });
      sidebar?.setActiveSubmoduleUI(found.problem.id, found.submodule);
    } else {
      activeProblem = null;
      activeSubmodule = null;
      appState.sub = 'free';
      viewer.setFreeOverview({ animateCamera, ventriclesOnly: appState.ventriclesOnly });
      sidebar?.setActiveSubmoduleUI(null, null);
    }
    syncOverviewBottomBar();
    renderInspector(null);
    if (appState.mri !== 'off' && appState.mriMode === 'split') refreshMri();
    syncUrl();
  }

  // Top center Mode Switcher + Morpho Submode Bar listeners
  topModeBarEl?.querySelectorAll('.top-mode-btn[data-app-mode]').forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        const nextMode = btn.dataset.appMode;
        if (nextMode === appState.mode) return;
        if (nextMode === 'videos') {
          void switchToVideosMode({
            targetVideoId: appState.video || 'tag',
            autoPlay: false,
          });
        } else if (nextMode === 'morpho') {
          void switchToMorphoMode({
            targetMsub: appState.msub || 'r1_especifico',
            targetMlayer: appState.mlayer || 'willis',
            animateCamera: true,
          });
        } else {
          void switchToTutoriaMode({ targetSub: appState.sub || 'free', animateCamera: true });
        }
      },
      { signal }
    );
  });

  morphoSubmodePillsEl?.addEventListener(
    'click',
    (e) => {
      const btn = e.target.closest('.morpho-sub-btn[data-mlayer]');
      if (!btn) return;
      if (
        appState.mode !== 'morpho' ||
        !Array.isArray(activeSubmodule?.submodes) ||
        activeSubmodule.submodes.length === 0
      ) {
        return;
      }
      applyMorphoLayer(btn.dataset.mlayer, { animateCamera: true, clearSelection: true });
    },
    { signal }
  );

  morphoSubmodeBarEl?.querySelectorAll('.morpho-region-btn[data-mregion]').forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        if (appState.mode !== 'morpho' || activeSubmodule?.id !== 'r1_especifico') return;
        morphoState.territoryRegion = btn.dataset.mregion || 'all';
        viewer.setMorphoConfig({
          active: true,
          submoduleId: 'r1_especifico',
          submode: appState.mlayer,
          territoryRegion: morphoState.territoryRegion,
          overlayArteries: morphoState.overlayArteries,
        });
        syncTopModeUI();
        if (studyState.active) {
          studyState.targetSid = null;
          studyState.revealed = false;
          studyState.click3dResult = null;
          viewer.setStudyTarget(null, { hideAllLabels: studyState.studySubmode === 'click3d' });
        }
        renderInspector(null);
        refreshMriIfSplit();
      },
      { signal }
    );
  });

  morphoOverlayArteriesEl?.addEventListener(
    'change',
    (e) => {
      morphoState.overlayArteries = Boolean(e.target.checked);
      if (appState.mode !== 'morpho' || activeSubmodule?.id !== 'r1_especifico') return;
      viewer.setMorphoConfig({
        active: true,
        submoduleId: 'r1_especifico',
        submode: appState.mlayer,
        territoryRegion: morphoState.territoryRegion,
        overlayArteries: morphoState.overlayArteries,
      });
      renderInspector(viewer.selectedObject?.userData || null);
    },
    { signal }
  );

  async function applyStateFromHash({ animateCamera = false } = {}) {
    const parsed = parseHashState();

    if (guidedState.active) {
      guidedState.active = false;
      restorePanelsAfterGuided();
      guidedTourBar.close(false);
    }
    if (
      tusState.selectedSubstanceId ||
      clusterState.selectedTpId ||
      morphoState.selectedAnxietySyndromeId ||
      morphoState.selectedMonoamineId ||
      morphoState.selectedMouseDrugId ||
      morphoState.selectedNuggetsStageId ||
      morphoState.selectedSchizoPathwayId ||
      morphoState.selectedSchizoNtId ||
      morphoState.selectedAggressionTypeId ||
      morphoState.selectedTpMirrorId ||
      morphoState.selectedBpdDomainId ||
      morphoState.selectedHpaPathologyId
    ) {
      tusState.selectedSubstanceId = null;
      clusterState.selectedTpId = null;
      clearMorphoInteractiveSelectors();
      viewer.clearGuidedStepFocus();
    }

    const hemi = parsed.hemi || 'both';
    appState.hemi = hemi;
    viewer.setHemisphere(hemi);
    sidebar?.setHemisphereUI(hemi);

    const labelMode = parsed.labels || 'hover';
    appState.labels = labelMode;
    if (!studyState.active) {
      viewer.setLabelMode(labelMode);
      sidebar?.setLabelModeUI(labelMode);
    }

    if (parsed.mode === 'videos') {
      await switchToVideosMode({
        targetVideoId: parsed.video || 'tag',
        autoPlay: false,
      });
      return;
    }

    if (parsed.mode === 'morpho') {
      await switchToMorphoMode({
        targetMsub: parsed.msub || 'r1_especifico',
        targetMlayer: parsed.mlayer || 'willis',
        animateCamera,
      });
      if (parsed.drug && activeSubmodule?.pharmacologySubmoduleId) {
        const validDrug = getSubmoduleInterventions(activeSubmodule.id).some(
          (item) => item.id === parsed.drug
        )
          ? parsed.drug
          : null;
        appState.drug = validDrug;
        applyInterventionState();
        renderInspector(null);
      }
      if (parsed.view) {
        appState.view = parsed.view;
        viewer.setCameraPreset(parsed.view, animateCamera);
        sidebar?.setCameraPresetUI(parsed.view);
      }
      const normalizedStruct = parsed.struct === 'vmpfc_ofc' ? 'vmpfc' : parsed.struct;
      if (!studyState.active && normalizedStruct && getEffectiveCentroids()?.[normalizedStruct]) {
        appState.struct = normalizedStruct;
        viewer.focusStructureById(normalizedStruct, { select: true, animate: animateCamera });
      }
      appState.mri = parsed.mri || 'off';
      appState.mriPlane = parsed.mriPlane || 'axial';
      appState.mriMode = parsed.mriMode || 'split';
      appState.mriSlice = typeof parsed.mriSlice === 'number' ? parsed.mriSlice : null;
      refreshMri();
      syncUrl();
      return;
    }

    appState.mode = 'tutoria';
    viewer.setMorphoConfig({ active: false, submoduleId: null });
    sidebar?.setAppMode('tutoria', null, loadedCentroids);
    syncTopModeUI();
    syncExamsBadge();

    const found = findSubmoduleById(parsed.sub);
    if (found) {
      activeProblem = found.problem;
      activeSubmodule = found.submodule;
      appState.sub = found.submodule.id;
      appState.ventriclesOnly = false;
      interventionState.compareBasal = false;
      interventionState.resetNotice = null;
      clearHoverTooltip();
      viewer.setSubmodule(found.submodule, { animateCamera });
      const validDrug =
        !studyState.active &&
        !guidedState.active &&
        parsed.drug &&
        getSubmoduleInterventions(found.submodule.id).some((item) => item.id === parsed.drug)
          ? parsed.drug
          : null;
      appState.drug = validDrug;
      sidebar?.setActiveSubmoduleUI(found.problem.id, found.submodule);
      applyInterventionState();
      if (
        found.submodule.id === 'outros_tp' &&
        parsed.tp &&
        !studyState.active &&
        !guidedState.active &&
        !validDrug
      ) {
        const clusters = loadedGuidedStudy?.submodules?.outros_tp?.clusterComparison?.clusters || [];
        let matchedTp = null;
        for (const cl of clusters) {
          matchedTp = (cl.disorders || []).find((d) => d.id === parsed.tp) || null;
          if (matchedTp) break;
        }
        if (matchedTp) {
          clusterState.selectedTpId = matchedTp.id;
          viewer.setGuidedStepFocus({
            structureIds: matchedTp.highlightStructures || [],
            pathwayNames: matchedTp.highlightPathways || [],
            cameraPreset: null,
            animateCamera: false,
          });
        }
      }
    } else {
      activeProblem = null;
      activeSubmodule = null;
      appState.sub = 'free';
      appState.drug = null;
      interventionState.compareBasal = false;
      interventionState.resetNotice = null;
      appState.ventriclesOnly = Boolean(parsed.ventriclesOnly);
      clearHoverTooltip();
      viewer.setFreeOverview({ animateCamera, ventriclesOnly: appState.ventriclesOnly });
      sidebar?.setActiveSubmoduleUI(null, null);
    }
    syncOverviewBottomBar();

    studyState.targetSid = null;
    studyState.revealed = false;
    studyState.click3dResult = null;
    if (studyState.active) {
      viewer.setStudyTarget(null, {
        hideAllLabels: appState.mode === 'morpho' && studyState.studySubmode === 'click3d',
      });
    }
    renderInspector(null);

    const view = parsed.view || 'anterolateral';
    appState.view = view;
    if (!parsed.view && appState.sub === 'free' && appState.ventriclesOnly) {
      viewer.flyToCameraSpec({ pos: [-152, 38, -132], target: [0, -8, 10] }, animateCamera);
    } else {
      viewer.setCameraPreset(view, animateCamera);
    }
    sidebar?.setCameraPresetUI(view);

    const normalizedStruct = parsed.struct === 'vmpfc_ofc' ? 'vmpfc' : parsed.struct;
    if (!studyState.active && normalizedStruct && loadedCentroids?.[normalizedStruct]) {
      appState.struct = normalizedStruct;
      if (normalizedStruct !== 'cortex_glass' && normalizedStruct !== 'brainstem_ref') {
        viewer.focusStructureById(normalizedStruct, { select: true, animate: animateCamera });
      }
    } else {
      appState.struct = null;
    }

    appState.mri = parsed.mri || 'off';
    appState.mriPlane = parsed.mriPlane || 'axial';
    appState.mriMode = parsed.mriMode || 'split';
    appState.mriSlice = typeof parsed.mriSlice === 'number' ? parsed.mriSlice : null;
    refreshMri();

    syncUrl();
  }

  async function start() {
    try {
      const [{ problemsMap, centroids, guidedStudy, pharmacology, examsBank }] = await Promise.all([
        viewer.load(),
        initUserProgress(user.uid, {
          onRemoteUpdate: () => {
            if (!disposed) {
              if (studyState.active) renderInspector();
              syncExamsBadge();
              examOverlay.refreshIfOpen();
              morphoPracticeOverlay.refreshIfOpen();
            }
          },
        }),
      ]);
      if (disposed) return;

      loadedProblemsMap = problemsMap;
      loadedCentroids = centroids;
      loadedGuidedStudy = guidedStudy;
      loadedPharmacology = pharmacology;
      loadedExamsBank = examsBank;

      examOverlay.setData({ examsBank, problemsMap, centroids });

      sidebar = new Sidebar(sidebarEl, problemsMap, centroids, {
        userEmail: user.email || '',
        onLogout,
        onOpenExams: () => openExamsHub(),
        onSelectFreeOverview: () => {
          if (appState.mode === 'morpho') {
            selectMorphoSubmodule(null, null, { animateCamera: true });
            return;
          }
          if (guidedState.active) {
            guidedState.active = false;
            restorePanelsAfterGuided();
            guidedTourBar.close(false);
          }
          if (tusState.selectedSubstanceId || clusterState.selectedTpId) {
            tusState.selectedSubstanceId = null;
            clusterState.selectedTpId = null;
            viewer.clearGuidedStepFocus();
          }
          activeProblem = null;
          activeSubmodule = null;
          appState.sub = 'free';
          appState.drug = null;
          interventionState.compareBasal = false;
          interventionState.resetNotice = null;
          appState.ventriclesOnly = false;
          appState.struct = null;
          clearHoverTooltip();
          viewer.setFreeOverview({ animateCamera: true, ventriclesOnly: false });
          syncOverviewBottomBar();
          studyState.targetSid = null;
          studyState.revealed = false;
          studyState.click3dResult = null;
          if (studyState.active) {
            viewer.setStudyTarget(null, {
              hideAllLabels: appState.mode === 'morpho' && studyState.studySubmode === 'click3d',
            });
          }
          renderInspector(null);
          if (appState.mri !== 'off' && appState.mriMode === 'split') refreshMri();
          syncUrl();
        },
        onSelectMorphoSubmodule: (roteiro, submodule) => {
          selectMorphoSubmodule(roteiro, submodule, { animateCamera: true });
        },
        onSelectVideo: (videoId) => {
          void switchToVideosMode({ targetVideoId: videoId, autoPlay: true });
        },
      onSelectSubmodule: (problem, submodule) => {
        if (guidedState.active) {
          guidedState.active = false;
          restorePanelsAfterGuided();
          guidedTourBar.close(false);
        }
        if (tusState.selectedSubstanceId || clusterState.selectedTpId) {
          tusState.selectedSubstanceId = null;
          clusterState.selectedTpId = null;
          viewer.clearGuidedStepFocus();
        }
        activeProblem = problem;
        activeSubmodule = submodule;
        appState.sub = submodule.id;
        appState.drug = null;
        interventionState.compareBasal = false;
        interventionState.resetNotice = null;
        appState.ventriclesOnly = false;
        appState.struct = null;
        clearHoverTooltip();
        viewer.setSubmodule(submodule, { animateCamera: true });
        syncOverviewBottomBar();
        studyState.targetSid = null;
        studyState.revealed = false;
        studyState.click3dResult = null;
        if (studyState.active) {
          viewer.setStudyTarget(null, {
            hideAllLabels: appState.mode === 'morpho' && studyState.studySubmode === 'click3d',
          });
        }
        renderInspector(null);
        if (appState.mri !== 'off' && appState.mriMode === 'split') refreshMri();
        syncUrl();
      },
      onSearchStructure: (sid) => {
        if (appState.mode === 'videos' && videoPlayer) {
          videoPlayer.focusItemFromChip('structure', sid);
          return;
        }
        if (studyState.active) return;
        if (guidedState.active) exitGuidedMode();

        if (appState.mode === 'morpho') {
          const isArtery = sid.startsWith('art_');
          const isVein = sid.startsWith('ven_');
          const isTerr = sid.startsWith('terr_');
          const isParasellar = sid === 'optic_chiasm';
          const isR2Only = sid.startsWith('r2_');
          const isR3Only =
            sid.startsWith('r3_') || sid === 'third_ventricle' || sid === 'fourth_ventricle';
          const isR4Only = sid.startsWith('r4_');
          const isR5Only = sid.startsWith('r5_') || sid.startsWith('hcp_');
          const inR4Sub =
            (activeSubmodule?.id === 'r4_tod_tei' || activeSubmodule?.id === 'r4_tc') &&
            activeSubmodule.structures.includes(sid);
          const inR5Sub =
            (activeSubmodule?.id === 'r5_borderline' ||
              activeSubmodule?.id === 'r5_antissocial' ||
              activeSubmodule?.id === 'r5_clusters') &&
            activeSubmodule.structures.includes(sid);
          if (isVein && sid === 'ven_sss' && activeSubmodule?.id === 'r3_especifico') {
            if (appState.mlayer !== 'lcr') {
              applyMorphoLayer('lcr', { animateCamera: false, clearSelection: true });
            }
          } else if (isArtery || isVein || isTerr || isParasellar) {
            const foundR1 = findMorphoSubmoduleById('r1_especifico');
            const targetLayer = isArtery
              ? 'willis'
              : isVein
              ? 'venous'
              : isTerr
              ? 'territories'
              : 'cavernous';
            if (foundR1) {
              if (activeSubmodule?.id !== 'r1_especifico') {
                selectMorphoSubmodule(foundR1.roteiro, foundR1.submodule, {
                  mlayer: targetLayer,
                  animateCamera: false,
                });
              } else if (appState.mlayer !== targetLayer) {
                if (isTerr) morphoState.territoryRegion = 'all';
                applyMorphoLayer(targetLayer, { animateCamera: false, clearSelection: true });
              }
            }
          } else if (
            (isR5Only || activeSubmodule?.id === 'r5_especifico') &&
            !inR5Sub
          ) {
            const foundR5 = findMorphoSubmoduleById('r5_especifico');
            const r5Sub = foundR5?.submodule;
            const subMap = r5Sub?.submodeStructures || {};
            const targetLayer =
              Object.entries(subMap).find(([, list]) => Array.isArray(list) && list.includes(sid))?.[0] ||
              null;
            if (targetLayer && foundR5) {
              if (activeSubmodule?.id !== 'r5_especifico') {
                selectMorphoSubmodule(foundR5.roteiro, foundR5.submodule, {
                  mlayer: targetLayer,
                  animateCamera: false,
                });
              } else if (appState.mlayer !== targetLayer) {
                applyMorphoLayer(targetLayer, { animateCamera: false, clearSelection: true });
              }
            } else if (activeSubmodule && !activeSubmodule.structures.includes(sid)) {
              selectMorphoSubmodule(null, null, { animateCamera: false });
            }
          } else if (
            (isR4Only || activeSubmodule?.id === 'r4_especifico') &&
            !inR4Sub &&
            !inR5Sub &&
            !(activeSubmodule?.id === 'r3_especifico' && sid === 'r3_sfg')
          ) {
            const foundR4 = findMorphoSubmoduleById('r4_especifico');
            const r4Sub = foundR4?.submodule;
            const subMap = r4Sub?.submodeStructures || {};
            const targetLayer =
              Object.entries(subMap).find(([, list]) => Array.isArray(list) && list.includes(sid))?.[0] ||
              null;
            if (targetLayer && foundR4) {
              if (activeSubmodule?.id !== 'r4_especifico') {
                selectMorphoSubmodule(foundR4.roteiro, foundR4.submodule, {
                  mlayer: targetLayer,
                  animateCamera: false,
                });
              } else if (appState.mlayer !== targetLayer) {
                applyMorphoLayer(targetLayer, { animateCamera: false, clearSelection: true });
              }
            } else if (activeSubmodule && !activeSubmodule.structures.includes(sid)) {
              selectMorphoSubmodule(null, null, { animateCamera: false });
            }
          } else if (
            (isR3Only || activeSubmodule?.id === 'r3_especifico') &&
            !(activeSubmodule?.id === 'r3_esquizofrenia' && activeSubmodule.structures.includes(sid)) &&
            !inR4Sub &&
            !inR5Sub
          ) {
            const foundR3 = findMorphoSubmoduleById('r3_especifico');
            const r3Sub = foundR3?.submodule;
            const subMap = r3Sub?.submodeStructures || {};
            const targetLayer =
              Object.entries(subMap).find(([, list]) => Array.isArray(list) && list.includes(sid))?.[0] ||
              null;
            if (targetLayer && foundR3) {
              if (activeSubmodule?.id !== 'r3_especifico') {
                selectMorphoSubmodule(foundR3.roteiro, foundR3.submodule, {
                  mlayer: targetLayer,
                  animateCamera: false,
                });
              } else if (appState.mlayer !== targetLayer) {
                applyMorphoLayer(targetLayer, { animateCamera: false, clearSelection: true });
              }
            } else if (activeSubmodule && !activeSubmodule.structures.includes(sid)) {
              selectMorphoSubmodule(null, null, { animateCamera: false });
            }
          } else if (
            (isR2Only || activeSubmodule?.id === 'r2_especifico') &&
            !(activeSubmodule?.id === 'r3_especifico' && activeSubmodule.structures.includes(sid)) &&
            !inR4Sub &&
            !inR5Sub
          ) {
            const foundR2 = findMorphoSubmoduleById('r2_especifico');
            const r2Sub = foundR2?.submodule;
            const subMap = r2Sub?.submodeStructures || {};
            const targetLayer =
              Object.entries(subMap).find(([, list]) => Array.isArray(list) && list.includes(sid))?.[0] ||
              null;
            if (targetLayer && foundR2) {
              if (activeSubmodule?.id !== 'r2_especifico') {
                selectMorphoSubmodule(foundR2.roteiro, foundR2.submodule, {
                  mlayer: targetLayer,
                  animateCamera: false,
                });
              } else if (appState.mlayer !== targetLayer) {
                applyMorphoLayer(targetLayer, { animateCamera: false, clearSelection: true });
              }
            } else if (activeSubmodule && !activeSubmodule.structures.includes(sid)) {
              selectMorphoSubmodule(null, null, { animateCamera: false });
            }
          } else if (activeSubmodule && !activeSubmodule.structures.includes(sid)) {
            selectMorphoSubmodule(null, null, { animateCamera: false });
          }
          appState.struct = sid;
          viewer.focusStructureById(sid, { select: true, animate: true });
          syncUrl();
          return;
        }

        if (sid === 'cortex_glass' || sid === 'brainstem_ref') {
          viewer.setLayerVisible('cortex', true);
          const toggleCortex = sidebarEl.querySelector('#toggle-cortex');
          if (toggleCortex) toggleCortex.checked = true;
          viewer.setCameraPreset('anterolateral', true);
          appState.struct = sid;
          renderInspector({
            kind: 'structure',
            id: sid,
            name: centroids[sid]?.name || sid,
            atlas: centroids[sid]?.atlas || 'CerebrA',
            hemisphere: 'bilateral',
          });
          syncUrl();
          return;
        }

        if (activeSubmodule && !activeSubmodule.structures.includes(sid)) {
          activeProblem = null;
          activeSubmodule = null;
          appState.sub = 'free';
          appState.drug = null;
          interventionState.compareBasal = false;
          interventionState.resetNotice = null;
          appState.ventriclesOnly = false;
          sidebar.setActiveSubmoduleUI(null, null);
          viewer.setFreeOverview({ animateCamera: false, ventriclesOnly: false });
          syncOverviewBottomBar();
          if (appState.mri !== 'off' && appState.mriMode === 'split') refreshMri();
        } else if (!activeSubmodule && appState.ventriclesOnly && !VENTRICULAR_IDS.includes(sid)) {
          appState.ventriclesOnly = false;
          viewer.setFreeOverview({ animateCamera: false, ventriclesOnly: false });
          syncOverviewBottomBar();
          if (appState.mri !== 'off' && appState.mriMode === 'split') refreshMri();
        }
        const toggleStruct = sidebarEl.querySelector('#toggle-structures');
        if (toggleStruct && !toggleStruct.checked) {
          toggleStruct.checked = true;
          viewer.setLayerVisible('structures', true);
        }

        appState.struct = sid;
        viewer.focusStructureById(sid, { select: true, animate: true });
        syncUrl();
      },
      onHemisphereChange: (hemi) => {
        appState.hemi = hemi;
        clearHoverTooltip();
        viewer.setHemisphere(hemi);
        syncUrl();
      },
      onLabelModeChange: (mode) => {
        if (studyState.active) return;
        appState.labels = mode;
        viewer.setLabelMode(mode);
        syncUrl();
      },
      onToggleLayer: (layerName, visible) => {
        viewer.setLayerVisible(layerName, visible);
      },
      onCortexOpacity: (opacity01) => {
        viewer.setCortexOpacity(opacity01);
      },
      onClippingChange: (axis, config) => {
        viewer.setClippingPlane(axis, config);
      },
      onResetClips: () => {
        viewer.resetClippingPlanes();
      },
      onCameraPreset: (presetKey) => {
        appState.view = presetKey;
        viewer.setCameraPreset(presetKey, true);
        syncUrl();
      },
      onSelectPathway: (idx) => {
        if (studyState.active) return;
        appState.struct = null;
        if (
          viewer.selectedObject?.userData?.kind === 'pathway' &&
          viewer.selectedObject.userData.pathwayIndex === idx
        ) {
          viewer.clearSelection();
          sidebar.setSelectedPathwayUI(null);
          renderInspector(null);
          if (appState.mri !== 'off' && appState.mriMode === 'split') refreshMri();
        } else {
          viewer.selectPathwayByIndex(idx);
          sidebar.setSelectedPathwayUI(idx);
        }
        syncUrl();
      },
      onHoverFocus: (focusSpec) => {
        if (studyState.active) return;
        viewer.setExternalFocus(focusSpec);
      },
      onOpenCredits: () => {
        creditsModalEl.hidden = false;
      },
      // MRI Callbacks
      onMriModalityChange: (mod) => {
        appState.mri = mod;
        refreshMri().then(syncUrl);
      },
      onMriPlaneChange: (plane) => {
        appState.mriPlane = plane;
        appState.mriSlice = null;
        refreshMri().then(syncUrl);
      },
      onMriModeChange: (mode) => {
        appState.mriMode = mode;
        refreshMri().then(syncUrl);
      },
      onMriSliceChange: (sliceMm) => {
        appState.mriSlice = sliceMm;
        refreshMri().then(syncUrl);
      },
      onMriCutChange: (cutStructures) => {
        appState.mriCutStructures = cutStructures;
        refreshMri();
      },
      onMriFlipChange: (flipCut) => {
        appState.mriFlipCut = flipCut;
        refreshMri();
      },
      onMriOpacityChange: (opacity01) => {
        appState.mriOpacity = opacity01;
        refreshMri();
      },
      onMriBrightnessChange: (b) => {
        appState.mriBrightness = b;
        refreshMri();
      },
        onMriContrastChange: (c) => {
          appState.mriContrast = c;
          refreshMri();
        },
      });

      void applyStateFromHash({ animateCamera: false });
      syncExamsBadge();

      window.addEventListener(
        'hashchange',
        () => {
          void applyStateFromHash({ animateCamera: true });
        },
        { signal }
      );

      loadingEl.classList.add('fade-out');
      fadeOutTimer = window.setTimeout(() => {
        if (!disposed) loadingEl.hidden = true;
      }, 350);
    } catch (err) {
      if (disposed) return;
      console.error('Erro ao inicializar o Atlas 3D:', err);
      loadingEl.innerHTML = `
        <div class="loading-box">
          <h2>Falha ao carregar o Atlas 3D</h2>
          <p>${err.message}</p>
        </div>
      `;
    }
  }

  closeCreditsBtn?.addEventListener(
    'click',
    () => {
      creditsModalEl.hidden = true;
    },
    { signal }
  );
  creditsModalEl?.addEventListener(
    'click',
    (e) => {
      if (e.target === creditsModalEl) creditsModalEl.hidden = true;
    },
    { signal }
  );

  void start();

  return function unmountAtlasApp() {
    if (disposed) return;
    disposed = true;
    if (fadeOutTimer !== null) {
      window.clearTimeout(fadeOutTimer);
      fadeOutTimer = null;
    }
    uiAbort.abort();
    videoPlayer?.deactivate();
    examOverlay.dispose();
    morphoPracticeOverlay.dispose();
    guidedTourBar.dispose();
    mriSplitView.dispose();
    sidebar?.dispose();
    viewer.dispose();
    mriDataLoader.disposeTextures();

    inspectorEl.innerHTML = '';
    if (examOverlayEl) {
      examOverlayEl.innerHTML = '';
      examOverlayEl.hidden = true;
      examOverlayEl.classList.remove('is-3d-peek');
    }
    if (morphoPracticeOverlayEl) {
      morphoPracticeOverlayEl.innerHTML = '';
      morphoPracticeOverlayEl.hidden = true;
    }
    guidedBarEl.innerHTML = '';
    guidedBarEl.hidden = true;
    mriSplitPaneEl.innerHTML = '';
    mriSplitPaneEl.hidden = true;
    hoverTooltipEl.hidden = true;
    hoverTooltipEl.textContent = '';
    creditsModalEl.hidden = true;
    viewportWrapEl.classList.remove('is-mri-split', 'has-guided-card', 'has-overview-bar');
    appShellEl.classList.remove('is-left-collapsed', 'is-right-collapsed');
    loadingEl.classList.remove('fade-out');
    loadingEl.hidden = true;
    appShellEl.hidden = true;
  };
}

function initApp() {
  const authScreenEl = document.getElementById('auth-screen');
  let unmountCurrent = null;
  let authController = null;

  const loginView = new LoginView(authScreenEl, {
    onSubmit: async (email, password) => {
      try {
        await loginWithSingleSession(email, password);
      } catch (err) {
        err.friendlyMessage = formatAuthError(err);
        throw err;
      }
    },
  });

  authController = initAuthController({
    onCheckingChange: (checking) => {
      loginView.setCheckingSession(checking);
    },
    onAuthenticated: (user) => {
      loginView.hide();
      if (unmountCurrent) {
        unmountCurrent();
        unmountCurrent = null;
      }
      unmountCurrent = mountAtlasApp({
        user,
        onLogout: () => authController?.logout(),
      });
    },
    onUnauthenticated: ({ notice }) => {
      if (unmountCurrent) {
        unmountCurrent();
        unmountCurrent = null;
      }
      clearUserProgressSession();
      loginView.show({ notice });
    },
  });
}

initApp();
