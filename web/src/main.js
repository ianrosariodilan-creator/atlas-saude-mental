import './styles.css';
import { AtlasViewer } from './viewer/AtlasViewer.js';
import { Sidebar } from './ui/Sidebar.js';
import { InspectorPanel } from './ui/InspectorPanel.js';
import { GuidedTourBar } from './ui/GuidedTourBar.js';
import { ExamOverlay } from './ui/ExamOverlay.js';
import { LoginView } from './ui/LoginView.js';
import { ACTIVITY_META } from './data/clinicalKnowledge.js';
import { VENTRICULAR_IDS } from './viewer/materials.js';
import { parseHashState, writeHashState } from './utils/urlState.js';
import {
  clearUserProgressSession,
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
  const toggleLeftPanelBtn = document.getElementById('btn-toggle-left-panel');
  const toggleRightPanelBtn = document.getElementById('btn-toggle-right-panel');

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
  let mriUpdateSeq = 0;

  const guidedState = {
    active: false,
  };

  const panelState = {
    leftCollapsed: false,
    rightCollapsed: false,
    savedBeforeGuided: null,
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
  };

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
    if (activeSubmodule) return activeSubmodule.structures;
    if (appState.ventriclesOnly) return [...VENTRICULAR_IDS];
    return Object.keys(loadedCentroids || {}).filter((k) => k !== 'cortex_glass' && k !== 'brainstem_ref');
  }

  function syncOverviewBottomBar() {
    const showBar = appState.sub === 'free';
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
      viewer.setStudyTarget(null);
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
    if (!subId || !loadedPharmacology?.submodules?.[subId]) return [];
    return loadedPharmacology.submodules[subId].interventions || [];
  }

  function getSubmoduleDysregulation(subId = activeSubmodule?.id) {
    if (!subId || !loadedPharmacology?.submodules?.[subId]) return [];
    return loadedPharmacology.submodules[subId].neurotransmitterDysregulation || [];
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

  function renderInspector(selectionUserData = null) {
    if (studyState.active) {
      inspector.showActiveStudy({
        activeProblem,
        activeSubmodule,
        centroids: loadedCentroids,
        guidedStudy: loadedGuidedStudy,
        targetSid: studyState.targetSid,
        revealed: studyState.revealed,
        ventriclesOnly: appState.ventriclesOnly,
      });
      return;
    }
    inspector.showSelection(selectionUserData, activeProblem, activeSubmodule, loadedCentroids, {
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
    });
  }

  function enterStudyMode() {
    if (studyState.active) return;
    if (guidedState.active) {
      exitGuidedMode();
    }
    if (tusState.selectedSubstanceId || clusterState.selectedTpId) {
      tusState.selectedSubstanceId = null;
      clusterState.selectedTpId = null;
      viewer.clearGuidedStepFocus();
    }
    clearInterventionForExclusiveMode('Estudo Ativo (Sem Spoiler)');

    studyState.savedLabelMode = appState.labels;
    studyState.active = true;
    studyState.targetSid = null;
    studyState.revealed = false;

    clearHoverTooltip();
    sidebar?.setSpoilerMask(true);
    mriSplitView.setSpoilerMask(true);
    viewer.setStudyMaskActive(true);
    renderInspector();
  }

  function exitStudyMode() {
    if (!studyState.active) return;
    studyState.active = false;
    studyState.targetSid = null;
    studyState.revealed = false;

    clearHoverTooltip();
    sidebar?.setSpoilerMask(false);
    mriSplitView.setSpoilerMask(false);
    viewer.setStudyMaskActive(false);

    const restoredMode = studyState.savedLabelMode || appState.labels || 'hover';
    appState.labels = restoredMode;
    viewer.setLabelMode(restoredMode);
    sidebar?.setLabelModeUI(restoredMode);
    renderInspector(null);
  }

  const guidedTourBar = new GuidedTourBar(guidedBarEl, {
    onStepChange: (step) => {
      viewer.setGuidedStepFocus({
        structureIds: step.highlightStructures,
        pathwayNames: step.highlightPathways,
        cameraPreset: step.cameraPreset,
        animateCamera: true,
      });
    },
    onSubstanceHighlight: (sub) => {
      if (!sub) return;
      viewer.setGuidedStepFocus({
        structureIds: sub.highlightStructures || [],
        pathwayNames: sub.highlightPathways || [],
        cameraPreset: null,
        animateCamera: false,
      });
    },
    onClusterTpHighlight: (tp) => {
      if (!tp) return;
      viewer.setGuidedStepFocus({
        structureIds: tp.highlightStructures || [],
        pathwayNames: tp.highlightPathways || [],
        cameraPreset: null,
        animateCamera: false,
      });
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

    const subGuide = loadedGuidedStudy?.submodules?.[activeSubmodule.id] || {
      guidedSteps: [],
      preparationNotice: 'Roteiro guiado em preparação.',
    };

    tusState.selectedSubstanceId = null;
    clusterState.selectedTpId = null;
    guidedState.active = true;
    renderInspector(null);
    guidedTourBar.open({
      submoduleId: activeSubmodule.id,
      submoduleLabel: activeSubmodule.label,
      steps: subGuide.guidedSteps || [],
      preparationNotice: subGuide.preparationNotice,
      substanceComparison: subGuide.substanceComparison || null,
      clusterComparison: subGuide.clusterComparison || null,
    });
  }

  function exitGuidedMode() {
    if (!guidedState.active) return;
    guidedState.active = false;
    restorePanelsAfterGuided();
    guidedTourBar.close(false);
    viewer.clearGuidedStepFocus();
    renderInspector(viewer.selectedObject?.userData || null);
  }

  const inspector = new InspectorPanel(inspectorEl, {
    onInspectStructure: (sid) => {
      if (studyState.active) return;
      appState.struct = sid;
      syncUrl();
      viewer.selectStructureById(sid);
    },
    onInspectPathway: (idx) => {
      if (studyState.active) return;
      appState.struct = null;
      syncUrl();
      viewer.selectPathwayByIndex(idx);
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
      viewer.setStudyTarget(nextSid, { revealed: false, pulse: true, animateCamera: true });
      renderInspector();
    },
    onStudyPickChip: (sid) => {
      if (!studyState.active || !sid) return;
      studyState.targetSid = sid;
      studyState.revealed = false;
      viewer.setStudyTarget(sid, { revealed: false, pulse: false, animateCamera: true });
      renderInspector();
    },
    onStudyReveal: () => {
      if (!studyState.active || !studyState.targetSid) return;
      studyState.revealed = true;
      const subId = activeSubmodule?.id || 'free';
      const anatomicalName =
        loadedGuidedStudy?.submodules?.[subId]?.activeStudyCards?.[studyState.targetSid]?.anatomicalName ||
        loadedCentroids?.[studyState.targetSid]?.name;
      viewer.setStudyTarget(studyState.targetSid, {
        revealed: true,
        pulse: false,
        animateCamera: false,
        anatomicalName,
      });
      renderInspector();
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
      viewer.setStudyTarget(null);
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
  });

  function syncExamsBadge() {
    sidebar?.updateExamsBadge({
      wrongCount: getWrongQuestionIds().length,
      totalExams: loadedExamsBank?.exams?.length || 19,
    });
  }

  const examOverlay = new ExamOverlay(examOverlayEl, {
    onViewIn3D: (question) => {
      if (!question) return;
      if (studyState.active) exitStudyMode();
      if (guidedState.active) exitGuidedMode();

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

  function openExamsHub() {
    if (studyState.active) exitStudyMode();
    if (guidedState.active) exitGuidedMode();
    examOverlay.openHub({ activeProblemId: activeProblem?.id || null });
  }

  const viewer = new AtlasViewer(viewportEl, {
    onSelect: (userData) => {
      if (studyState.active) {
        if (!userData || userData.kind !== 'structure') {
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
        viewer.setStudyTarget(userData.id, { revealed: false, pulse: false, animateCamera: false });
        renderInspector();
        return;
      }

      if (
        (tusState.selectedSubstanceId || clusterState.selectedTpId) &&
        (!userData || userData.kind === 'pathway')
      ) {
        tusState.selectedSubstanceId = null;
        clusterState.selectedTpId = null;
        viewer.clearGuidedStepFocus();
      }
      if (userData?.kind === 'structure') {
        appState.struct = userData.id;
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
          hoverTooltipEl.textContent = userData.name;
        } else {
          hoverTooltipEl.textContent = 'Estrutura ??? · Clique para testar';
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
        const hemi = userData.hemisphere === 'left' ? 'Esquerdo' : 'Direito';
        hoverTooltipEl.textContent = `${userData.name} · ${hemi}`;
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
      if (studyState.active) {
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

    const [sheetImage, texture, segData] = await Promise.all([
      isSplit ? mriDataLoader.getSheetImage(appState.mri, appState.mriPlane, pageIndex) : Promise.resolve(null),
      !isSplit ? mriDataLoader.getTexture(appState.mri, appState.mriPlane, pageIndex) : Promise.resolve(null),
      isSplit ? mriDataLoader.getSegmentationData(appState.mriPlane) : Promise.resolve(null),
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
        segData,
        segIds: meta.seg_ids,
        activeStructureIds: viewer._getSelectedPathwayNodeSet() || viewer.activeStructureIds,
        centroids: loadedCentroids,
        brightness: appState.mriBrightness,
        contrast: appState.mriContrast,
      });
    }
  }

  function applyStateFromHash({ animateCamera = false } = {}) {
    const parsed = parseHashState();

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
    if (studyState.active) {
      viewer.setStudyTarget(null);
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
        if (studyState.active) viewer.setStudyTarget(null);
        renderInspector(null);
        if (appState.mri !== 'off' && appState.mriMode === 'split') refreshMri();
        syncUrl();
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
        if (studyState.active) viewer.setStudyTarget(null);
        renderInspector(null);
        if (appState.mri !== 'off' && appState.mriMode === 'split') refreshMri();
        syncUrl();
      },
      onSearchStructure: (sid) => {
        if (studyState.active) return;
        if (guidedState.active) exitGuidedMode();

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

      applyStateFromHash({ animateCamera: false });
      syncExamsBadge();

      window.addEventListener(
        'hashchange',
        () => {
          applyStateFromHash({ animateCamera: true });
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
    examOverlay.dispose();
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
