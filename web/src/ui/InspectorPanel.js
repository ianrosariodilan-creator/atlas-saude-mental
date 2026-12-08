import {
  ACTIVITY_META,
  SUBMODULE_KNOWLEDGE,
  getPathwayInspectionData,
  getStructureInspectionData,
} from '../data/clinicalKnowledge.js';
import {
  getStructureStudyStatus,
  getSubmoduleStudyStats,
} from '../utils/studyProgress.js';
import { VENTRICULAR_IDS } from '../viewer/materials.js';
import {
  bindSubstanceComparisonEvents,
  renderMousePartyCompactBtn,
  renderSubstanceComparisonHtml,
} from './substanceCompareWidget.js';
import {
  bindClusterTpEvents,
  findClusterTpById,
  renderClusterTpSelectorHtml,
} from './clusterTpWidget.js';
import {
  bindCavernousSinusEvents,
  renderCavernousSinusWidgetHtml,
} from './cavernousSinusWidget.js';

const VENTRICULAR_FALLBACK_NAMES = {
  lateral_ventricles: 'Ventrículos Laterais',
  third_ventricle: 'Terceiro Ventrículo',
  fourth_ventricle: 'Quarto Ventrículo e Aqueduto',
};

const STATUS_TYPE_LABELS = {
  first_line: '1ª Linha',
  second_line: '2ª Linha',
  adjunct: 'Adjuvante',
  emergency: 'Emergência',
  caution_avoid: 'Evitar / Risco',
};

const SHORT_DISORDER_TITLE = {
  tag: 'TAG',
  toc: 'TOC',
  tdm: 'TDM',
  tab: 'TAB',
  recompensa_craving: 'TUS (Adicção)',
  esquizofrenia: 'Esquizofrenia',
  catatonia: 'Catatonia',
  tei_tod: 'TOD e TEI',
  tc: 'Transtorno de Conduta',
  borderline: 'TP Borderline',
  outros_tp: 'Demais TP (Clusters A, B e C)',
  r1_especifico: 'Específico do Roteiro 1',
  r1_toc: 'TOC (Roteiro 1)',
  r1_tag: 'TAG (Roteiro 1)',
  r2_especifico: 'Específico do Roteiro 2',
  r2_tdm: 'Depressão (Roteiro 2)',
  r2_adiccao: 'Adicção (Roteiro 2)',
  r3_especifico: 'Específico do Roteiro 3',
  r3_esquizofrenia: 'Esquizofrenia (Roteiro 3)',
  r4_especifico: 'Específico do Roteiro 4',
  r4_tod_tei: 'TOD e TEI (Roteiro 4)',
  r4_tc: 'Transtorno de Conduta (Roteiro 4)',
  r5_especifico: 'Específico do Roteiro 5',
  r5_borderline: 'TP Borderline (Roteiro 5)',
  r5_antissocial: 'TP Antissocial (Roteiro 5)',
  r5_clusters: 'Clusters A, B e C (Roteiro 5)',
};

const DISORDER_ROLE_HEADING = {
  tag: 'Papel no TAG',
  toc: 'Papel no TOC',
  tdm: 'Papel no TDM',
  tab: 'Papel no TAB',
  recompensa_craving: 'Papel no TUS (Adicção)',
  esquizofrenia: 'Papel na Esquizofrenia',
  catatonia: 'Papel na Catatonia',
  tei_tod: 'Papel no TOD e TEI',
  tc: 'Papel no Transtorno de Conduta',
  borderline: 'Papel no TP Borderline',
  outros_tp: 'Papel Compartilhado entre os Demais TP',
  r1_toc: 'Papel no TOC (Roteiro 1)',
  r1_tag: 'Papel no TAG (Roteiro 1)',
  r2_tdm: 'Papel na Depressão (Roteiro 2)',
  r2_adiccao: 'Papel na Adicção (Roteiro 2)',
  r3_esquizofrenia: 'Papel na Esquizofrenia (Roteiro 3)',
  r4_tod_tei: 'Papel no TOD e TEI (Roteiro 4)',
  r4_tc: 'Papel no Transtorno de Conduta (Roteiro 4)',
  r5_borderline: 'Papel no TP Borderline (Roteiro 5)',
  r5_antissocial: 'Papel no TP Antissocial (Roteiro 5)',
  r5_clusters: 'Papel nos Clusters A, B e C (Roteiro 5)',
};

const DISORDER_EXAMPLE_SUBLABEL = {
  tag: 'Normal vs. no TAG (Exemplo)',
  toc: 'Normal vs. no TOC (Exemplo)',
  tdm: 'Normal vs. no TDM (Exemplo)',
  tab: 'Normal vs. no TAB (Exemplo)',
  recompensa_craving: 'Normal vs. no TUS (Exemplo)',
  esquizofrenia: 'Normal vs. na Esquizofrenia (Exemplo)',
  catatonia: 'Normal vs. na Catatonia (Exemplo)',
  tei_tod: 'Normal vs. no TOD/TEI (Exemplo)',
  tc: 'Normal vs. no TC (Exemplo)',
  borderline: 'Normal vs. no TPB (Exemplo)',
  outros_tp: 'Como Varia por Cluster (Exemplo Comparativo)',
  r1_toc: 'Normal vs. no TOC (Exemplo)',
  r1_tag: 'Normal vs. no TAG (Exemplo)',
  r2_tdm: 'Normal vs. no TDM (Exemplo)',
  r2_adiccao: 'Normal vs. na Adicção (Exemplo)',
  r3_esquizofrenia: 'Normal vs. na Esquizofrenia (Exemplo)',
  r4_tod_tei: 'Normal vs. no TOD/TEI (Exemplo)',
  r4_tc: 'Normal vs. no TC (Exemplo)',
  r5_borderline: 'Normal vs. no TP Borderline (Exemplo)',
  r5_antissocial: 'Normal vs. no TP Antissocial (Exemplo)',
  r5_clusters: 'Normal vs. nos TPs (Exemplo)',
};

function getShortDisorderTitle(submodule) {
  if (!submodule) return 'Transtorno';
  return SHORT_DISORDER_TITLE[submodule.id] || submodule.label;
}

function getDisorderRoleHeading(submodule) {
  if (!submodule) return 'Papel no Transtorno';
  return DISORDER_ROLE_HEADING[submodule.id] || `Papel em ${getShortDisorderTitle(submodule)}`;
}

function getDisorderExampleSublabel(submodule) {
  if (!submodule) return 'Normal vs. no Transtorno (Exemplo)';
  return DISORDER_EXAMPLE_SUBLABEL[submodule.id] || 'Normal vs. no Transtorno (Exemplo)';
}

export class InspectorPanel {
  constructor(
    rootEl,
    {
      onInspectStructure,
      onInspectPathway,
      onHoverFocus,
      onStartGuided,
      onToggleStudy,
      onStudyDrawNext,
      onStudyReveal,
      onStudyMarkStatus,
      onStudyReset,
      onStudyPickChip,
      onToggleVentriclesOnly,
      onSelectIntervention,
      onToggleCompareBasal,
      onFocusAlertStructure,
      onBackToDrugCard,
      onClearPathwaySelection,
      onSelectSubstanceCompare,
      onSelectClusterTp,
      onOpenExams,
      onJumpToMriPreset,
      onSelectAnxietySyndrome,
      onSelectCavernousItem,
      onSelectCavernousCamera,
      onSelectMonoamine,
      onSelectMousePartyDrug,
      onSelectNuggetsStage,
      onSelectSchizoPathway,
      onSelectSchizoNeurotransmitter,
      onSelectAggressionType,
      onSelectTpMirror,
      onSelectBpdDomain,
      onSelectHpaPathology,
      onSetMorphoSubmode,
      onStudyChangeMode,
      onStudyClick3dReveal,
      onResumeVideo,
    } = {}
  ) {
    this.rootEl = rootEl;
    this.onInspectStructure = onInspectStructure;
    this.onInspectPathway = onInspectPathway;
    this.onHoverFocus = onHoverFocus;
    this.onStartGuided = onStartGuided;
    this.onToggleStudy = onToggleStudy;
    this.onStudyDrawNext = onStudyDrawNext;
    this.onStudyReveal = onStudyReveal;
    this.onStudyMarkStatus = onStudyMarkStatus;
    this.onStudyReset = onStudyReset;
    this.onStudyPickChip = onStudyPickChip;
    this.onToggleVentriclesOnly = onToggleVentriclesOnly;
    this.onSelectIntervention = onSelectIntervention;
    this.onToggleCompareBasal = onToggleCompareBasal;
    this.onFocusAlertStructure = onFocusAlertStructure;
    this.onBackToDrugCard = onBackToDrugCard;
    this.onClearPathwaySelection = onClearPathwaySelection;
    this.onSelectSubstanceCompare = onSelectSubstanceCompare;
    this.onSelectClusterTp = onSelectClusterTp;
    this.onOpenExams = onOpenExams;
    this.onJumpToMriPreset = onJumpToMriPreset;
    this.onSelectAnxietySyndrome = onSelectAnxietySyndrome;
    this.onSelectCavernousItem = onSelectCavernousItem;
    this.onSelectCavernousCamera = onSelectCavernousCamera;
    this.onSelectMonoamine = onSelectMonoamine;
    this.onSelectMousePartyDrug = onSelectMousePartyDrug;
    this.onSelectNuggetsStage = onSelectNuggetsStage;
    this.onSelectSchizoPathway = onSelectSchizoPathway;
    this.onSelectSchizoNeurotransmitter = onSelectSchizoNeurotransmitter;
    this.onSelectAggressionType = onSelectAggressionType;
    this.onSelectTpMirror = onSelectTpMirror;
    this.onSelectBpdDomain = onSelectBpdDomain;
    this.onSelectHpaPathology = onSelectHpaPathology;
    this.onResumeVideo = onResumeVideo;
    this._activeVideoMode = false;
    this.onSetMorphoSubmode = onSetMorphoSubmode;
    this.onStudyChangeMode = onStudyChangeMode;
    this.onStudyClick3dReveal = onStudyClick3dReveal;
    this._isDysregOpen = true;

    this.showFreeOverview(null);
  }

  _renderModeBar({ hasSubmodule = false, isGuidedActive = false, isStudyActive = false } = {}) {
    if (this._activeVideoMode) {
      return `
        <div class="inspector-video-banner">
          <div class="inspector-video-status">
            <strong>⏸ Vídeo pausado</strong>
            <span>Explore o 3D livremente ou clique em outro núcleo.</span>
          </div>
          <button type="button" id="btn-inspector-resume-video" class="mode-btn mode-btn-guided is-active">
            ▶ Retomar rota
          </button>
        </div>
      `;
    }
    return `
      <div class="inspector-mode-bar">
        <button
          type="button"
          id="btn-start-guided"
          class="mode-btn mode-btn-guided ${isGuidedActive ? 'is-active' : ''}"
          ${hasSubmodule ? '' : 'disabled title="Selecione um submódulo (P1–P6) para iniciar a Aula Guiada"'}
        >
          ${isGuidedActive ? '⏸ Em Aula Guiada' : '▶ Aula Guiada'}
        </button>
        <button
          type="button"
          id="btn-toggle-study"
          class="mode-btn mode-btn-study ${isStudyActive ? 'is-active' : ''}"
          title="${isStudyActive ? 'Voltar ao modo de leitura normal' : 'Ocultar rótulos e testar conhecimento sem spoilers'}"
        >
          ${isStudyActive ? 'Estudo Ativo: Ligado' : 'Estudo Ativo (Sem Spoiler)'}
        </button>
        <button
          type="button"
          id="btn-open-exams"
          class="mode-btn mode-btn-exams"
          title="Abrir Provas Objetivas e Simulados comentados deste problema ou de todos os problemas"
        >
          📝 Provas / Simulados
        </button>
      </div>
    `;
  }

  _bindModeBar() {
    this.rootEl.querySelector('#btn-inspector-resume-video')?.addEventListener('click', () => {
      this.onResumeVideo?.();
    });
    this.rootEl.querySelector('#btn-start-guided')?.addEventListener('click', () => {
      this.onStartGuided?.();
    });
    this.rootEl.querySelector('#btn-toggle-study')?.addEventListener('click', () => {
      this.onToggleStudy?.();
    });
    this.rootEl.querySelector('#btn-open-exams')?.addEventListener('click', () => {
      this.onOpenExams?.();
    });
  }

  _bindInteractiveChips() {
    this.rootEl.querySelectorAll('.chip-btn[data-sid]').forEach((btn) => {
      const sid = btn.dataset.sid;
      btn.addEventListener('click', () => {
        this.onInspectStructure?.(sid);
      });
      btn.addEventListener('mouseenter', () => {
        this.onHoverFocus?.({ kind: 'structure', id: sid });
      });
      btn.addEventListener('mouseleave', () => {
        this.onHoverFocus?.(null);
      });
    });

    this.rootEl.querySelectorAll('.chip-btn[data-pidx]').forEach((btn) => {
      const pidx = Number(btn.dataset.pidx);
      btn.addEventListener('click', () => {
        this.onInspectPathway?.(pidx);
      });
      btn.addEventListener('mouseenter', () => {
        this.onHoverFocus?.({ kind: 'pathway', pathwayIndex: pidx });
      });
      btn.addEventListener('mouseleave', () => {
        this.onHoverFocus?.(null);
      });
    });
  }

  _renderVentricularToggleBtn(ventriclesOnly = false) {
    return `
      <div class="inspector-footer-action">
        <button
          type="button"
          id="btn-inspector-ventricles"
          class="ventricles-inspector-btn ${ventriclesOnly ? 'is-active' : ''}"
        >
          <span class="ventricles-btn-dot"></span>
          <span>${ventriclesOnly ? '↺ Mostrar Todas as Estruturas' : 'Ver Apenas Sistema Ventricular'}</span>
        </button>
      </div>
    `;
  }

  _bindVentricularToggle() {
    this.rootEl.querySelector('#btn-inspector-ventricles')?.addEventListener('click', () => {
      this.onToggleVentriclesOnly?.();
    });
  }

  showFreeOverview(
    centroids,
    { isGuidedActive = false, isStudyActive = false, ventriclesOnly = false } = {}
  ) {
    this._activeVideoMode = false;
    const count = centroids ? Math.max(0, Object.keys(centroids).length - 2) : 28;
    const ventricularChips = VENTRICULAR_IDS.map((sid) => {
      const name = centroids?.[sid]?.name || VENTRICULAR_FALLBACK_NAMES[sid] || sid;
      return `<button type="button" class="chip-btn" data-sid="${sid}">${name}</button>`;
    }).join('');

    if (ventriclesOnly) {
      this.rootEl.innerHTML = `
        ${this._renderModeBar({ hasSubmodule: false, isGuidedActive, isStudyActive })}
        <div class="inspector-header">
          <div>
            <span class="pill pill-accent">Sistema Ventricular Isolado</span>
            <h2>Sistema Ventricular e Circulação Liquórica</h2>
          </div>
        </div>
        <div class="inspector-body">
          <p class="inspector-lead">
            Visualizando exclusivamente as <strong>3 divisões do Sistema Ventricular</strong> em espaço <strong>MNI152 2009c</strong> dentro da casca cortical em vidro e tronco translúcido.
          </p>
          <div class="info-block info-highlight">
            <h3>Circulação Liquórica (LCR)</h3>
            <p>
              <strong>Plexos Coroides</strong> → <strong>Ventrículos Laterais</strong> (cornos frontal, temporal e occipital) → <strong>Forames de Monro</strong> → <strong>3º Ventrículo</strong> → <strong>Aqueduto Cerebral</strong> → <strong>4º Ventrículo</strong> → <strong>Aberturas de Luschka/Magendie</strong> → Espaço Subaracnóideo.
            </p>
          </div>
          <div class="info-block">
            <h3>Relevância em Saúde Mental</h3>
            <p>
              A ventriculomegalia lateral e do terceiro ventrículo é um dos marcadores estruturais mais replicados pelo consórcio <strong>ENIGMA</strong> na esquizofrenia e em transtornos graves do humor, refletindo redução volumétrica periventricular e frontotemporal, além de sinal cardinal nas hidrocefalias.
            </p>
          </div>
          <div class="info-block">
            <h3>Câmaras Ventriculares (${VENTRICULAR_IDS.length})</h3>
            <div class="chip-list">${ventricularChips}</div>
          </div>
          ${this._renderVentricularToggleBtn(true)}
        </div>
      `;
      this._bindModeBar();
      this._bindInteractiveChips();
      this._bindVentricularToggle();
      return;
    }

    this.rootEl.innerHTML = `
      ${this._renderModeBar({ hasSubmodule: false, isGuidedActive, isStudyActive })}
      <div class="inspector-header">
        <div>
          <span class="pill pill-neutral">Exploração Livre</span>
          <h2>Visão Geral do Encéfalo</h2>
        </div>
      </div>
      <div class="inspector-body">
        <p class="inspector-lead">
          Visualizando <strong>${count} estruturas</strong> corticais, límbicas, subcorticais, do tronco encefálico e todo o <strong>Sistema Ventricular</strong> alinhadas no espaço estereotáxico <strong>MNI152 2009c</strong>.
        </p>
        <div class="info-block">
          <h3>Sistema Ventricular (LCR)</h3>
          <div class="chip-list">${ventricularChips}</div>
        </div>
        <div class="info-block">
          <h3>Como explorar</h3>
          <ul>
            <li><strong>Arrastar</strong> para orbitar, <strong>Scroll</strong> para zoom e <strong>Botão direito</strong> para mover.</li>
            <li>Use a <strong>Busca Rápida</strong> no topo esquerdo, clique em um chip acima ou diretamente nos núcleos e ventrículos no modelo 3D.</li>
            <li>Selecione um submódulo à esquerda para liberar o modo <strong>Aula Guiada</strong> ou ative o <strong>Estudo Ativo (Sem Spoiler)</strong> acima.</li>
          </ul>
        </div>
        ${this._renderVentricularToggleBtn(false)}
      </div>
    `;
    this._bindModeBar();
    this._bindInteractiveChips();
    this._bindVentricularToggle();
    this._bindSimulatorControls();
  }

  _renderNeurotransmitterDysregulation(dysregulationList = []) {
    if (!Array.isArray(dysregulationList) || dysregulationList.length === 0) return '';

    const dirMeta = {
      hyper: { arrow: '↑', cls: 'nt-dir-hyper' },
      hypo: { arrow: '↓', cls: 'nt-dir-hypo' },
      dysregulated: { arrow: '⇅', cls: 'nt-dir-dysregulated' },
    };

    const itemsHtml = dysregulationList
      .map((item) => {
        const meta = dirMeta[item.direction] || dirMeta.dysregulated;
        return `
          <div class="nt-dysreg-item ${meta.cls}">
            <div class="nt-dysreg-top">
              <span class="nt-code-badge">${item.code}</span>
              <strong class="nt-name">${item.nt}</strong>
              <span class="nt-dir-badge ${meta.cls}">${meta.arrow} ${item.directionLabel}</span>
            </div>
            <p class="nt-circuit-role"><strong>Circuito:</strong> ${item.circuitAndRole}</p>
            <p class="nt-clinical-manifest"><strong>Clínica:</strong> ${item.clinicalManifestation}</p>
          </div>
        `;
      })
      .join('');

    return `
      <details class="nt-dysreg-details" ${this._isDysregOpen ? 'open' : ''}>
        <summary class="nt-dysreg-summary">
          <span>Desregulação Neuroquímica no Transtorno</span>
          <span class="nt-dysreg-count">${dysregulationList.length} NT</span>
        </summary>
        <div class="nt-dysreg-list">${itemsHtml}</div>
      </details>
    `;
  }

  _renderInterventionSimulator({
    interventions = [],
    neurotransmitterDysregulation = [],
    activeIntervention = null,
    isComparingBasal = false,
    resetNotice = null,
    isStudyActive = false,
  }) {
    if (isStudyActive || !Array.isArray(interventions) || interventions.length === 0) return '';

    const dysregHtml = this._renderNeurotransmitterDysregulation(neurotransmitterDysregulation);

    const drugPills = interventions
      .map((item) => {
        const isActive = activeIntervention?.id === item.id;
        return `
          <button
            type="button"
            class="drug-pill status-${item.statusType} ${isActive ? 'is-active' : ''}"
            data-drug-id="${item.id}"
            title="${item.classLabel}"
          >
            ${item.name}
          </button>`;
      })
      .join('');

    const compareBar = activeIntervention
      ? `
        <div class="pharma-compare-row">
          <span class="pharma-compare-label">Comparar no 3D:</span>
          <div class="segmented-group pharma-compare-seg">
            <button
              type="button"
              id="btn-compare-drug"
              class="seg-btn ${!isComparingBasal ? 'active' : ''}"
            >
              Fármaco Ativo
            </button>
            <button
              type="button"
              id="btn-compare-basal"
              class="seg-btn ${isComparingBasal ? 'active' : ''}"
            >
              Ver Basal
            </button>
          </div>
        </div>`
      : '';

    const noticeHtml = resetNotice
      ? `<div class="pharma-reset-notice">${resetNotice}</div>`
      : '';

    return `
      <section class="pharma-simulator-box" aria-label="Simulador de Psicofármacos">
        <div class="pharma-header-row">
          <div>
            <span class="pharma-kicker">Modo Intervenção</span>
            <h3>Simulador de Psicofármacos</h3>
          </div>
          ${
            activeIntervention
              ? `<span class="pharma-status-tag status-${activeIntervention.statusType}">${STATUS_TYPE_LABELS[activeIntervention.statusType] || 'Fármaco'}</span>`
              : '<span class="pharma-status-tag status-basal">Estado Basal</span>'
          }
        </div>
        ${dysregHtml}
        <div class="drug-pill-list">
          <button
            type="button"
            id="btn-drug-basal"
            class="drug-pill status-basal ${!activeIntervention ? 'is-active' : ''}"
            data-drug-id=""
          >
            Basal (Sem Medicação)
          </button>
          ${drugPills}
        </div>
        ${compareBar}
        ${noticeHtml}
      </section>
    `;
  }

  _renderInterventionClinicalCard(
    intervention,
    submodule,
    centroids,
    isComparingBasal,
    { isStudyActive = false } = {}
  ) {
    if (!intervention || isStudyActive) return '';

    const pathwayEffectsHtml = (intervention.pathwayEffects || [])
      .map((pe) => {
        const idx = submodule.pathways.findIndex((p) => p.name === pe.pathwayName);
        const basalPw = idx >= 0 ? submodule.pathways[idx] : null;
        const basalMeta = ACTIVITY_META[basalPw?.activity || 'normal'] || ACTIVITY_META.normal;
        const newMeta = ACTIVITY_META[pe.newActivity || 'normal'] || ACTIVITY_META.normal;

        return `
          <button
            type="button"
            class="pathway-effect-item"
            ${idx >= 0 ? `data-pidx="${idx}"` : ''}
          >
            <div class="pathway-effect-top">
              <span class="pathway-effect-name">${pe.pathwayName}</span>
              <span class="pathway-transition-pill ${newMeta.cssClass}">
                ${basalMeta.short} → ${newMeta.short}
              </span>
            </div>
            <div class="pathway-effect-desc">${pe.effectLabel}</div>
          </button>`;
      })
      .join('');

    const targetChipsHtml = (intervention.primaryTargets || [])
      .map((sid) => {
        const name = centroids?.[sid]?.name || sid;
        return `<button type="button" class="chip-btn" data-sid="${sid}">${name}</button>`;
      })
      .join('');

    const alertsHtml = (intervention.adverseAlerts || [])
      .map((al) => {
        const structName = centroids?.[al.structureId]?.name || al.structureId;
        const sevCls = al.severity === 'danger' ? 'is-danger' : 'is-warning';
        return `
          <button
            type="button"
            class="adverse-alert-card ${sevCls}"
            data-alert-sid="${al.structureId}"
            title="Clique para focar em ${structName} no 3D"
          >
            <div class="adverse-alert-head">
              <span class="adverse-alert-icon">⚠</span>
              <span class="adverse-alert-struct">${structName}</span>
              <span class="adverse-alert-focus">Focar no 3D →</span>
            </div>
            <div class="adverse-alert-title">${al.title}</div>
            <div class="adverse-alert-detail">${al.detail}</div>
          </button>`;
      })
      .join('');

    return `
      <div class="pharma-card status-border-${intervention.statusType}">
        ${
          isComparingBasal
            ? '<div class="pharma-compare-banner">Comparação ativa: visualizando o circuito <strong>Basal</strong> sem medicação no 3D.</div>'
            : ''
        }
        <div class="pharma-card-header">
          <span class="pharma-class-badge status-${intervention.statusType}">${intervention.classLabel}</span>
          <h3>${intervention.name}</h3>
        </div>

        <div class="pharma-didactic-track" aria-label="Raciocínio Terapêutico em 4 Etapas">
          <div class="pharma-step-item">
            <div class="pharma-step-label">1 · Neurotransmissores Modulados</div>
            <div class="pharma-step-val">${intervention.neurotransmittersModulated || '—'}</div>
          </div>
          <div class="pharma-step-item">
            <div class="pharma-step-label">2 · Receptor / Transportador-Alvo</div>
            <div class="pharma-step-val">${intervention.targetReceptors || '—'}</div>
          </div>
          <div class="pharma-step-item ${
            intervention.statusType === 'caution_avoid'
              ? 'is-caution-function'
              : 'is-clinical-function'
          }">
            <div class="pharma-step-label">${
              intervention.statusType === 'caution_avoid'
                ? '3 · Por que Evitar neste Transtorno'
                : '3 · Função de Tomar neste Transtorno'
            }</div>
            <div class="pharma-step-val">${intervention.clinicalFunctionInDisorder || '—'}</div>
          </div>
          <div class="pharma-step-item">
            <div class="pharma-step-label">4 · Janela de Resposta e Remissão</div>
            <div class="pharma-step-val">${intervention.remissionWindow || '—'}</div>
          </div>
        </div>

        <div class="info-block">
          <h3>Mecanismo &amp; Ação nos Circuitos</h3>
          <p>${intervention.mechanism}</p>
          ${
            pathwayEffectsHtml
              ? `<div class="pathway-effects-list">${pathwayEffectsHtml}</div>`
              : ''
          }
        </div>

        ${
          targetChipsHtml
            ? `
          <div class="info-block">
            <h3>Alvos Terapêuticos Primários (${intervention.primaryTargets.length})</h3>
            <div class="chip-list">${targetChipsHtml}</div>
          </div>`
            : ''
        }

        <div class="info-block">
          <h3>Posologia, Janela &amp; Latência</h3>
          <p>${intervention.dosingAndLatency}</p>
        </div>

        <div class="info-block info-safety">
          <h3>Alertas de Segurança &amp; Monitorização</h3>
          ${alertsHtml ? `<div class="adverse-alerts-list">${alertsHtml}</div>` : ''}
          <p>${intervention.monitoringAndInteractions}</p>
        </div>

        ${
          intervention.susRenameNote
            ? `
          <div class="info-block info-sus">
            <h3>Nota SUS / RENAME 2024</h3>
            <p>${intervention.susRenameNote}</p>
          </div>`
            : ''
        }
      </div>
    `;
  }

  _bindSimulatorControls() {
    const dysregEl = this.rootEl.querySelector('.nt-dysreg-details');
    if (dysregEl) {
      dysregEl.addEventListener('toggle', () => {
        this._isDysregOpen = dysregEl.open;
      });
    }

    this.rootEl.querySelectorAll('.drug-pill[data-drug-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const drugId = btn.dataset.drugId || null;
        this.onSelectIntervention?.(drugId);
      });
    });

    this.rootEl.querySelector('#btn-compare-drug')?.addEventListener('click', () => {
      this.onToggleCompareBasal?.(false);
    });
    this.rootEl.querySelector('#btn-compare-basal')?.addEventListener('click', () => {
      this.onToggleCompareBasal?.(true);
    });

    this.rootEl.querySelector('#btn-back-to-drug')?.addEventListener('click', () => {
      this.onBackToDrugCard?.();
    });

    this.rootEl.querySelectorAll('.pathway-effect-item[data-pidx]').forEach((btn) => {
      const pidx = Number(btn.dataset.pidx);
      btn.addEventListener('click', () => {
        this.onInspectPathway?.(pidx);
      });
      btn.addEventListener('mouseenter', () => {
        this.onHoverFocus?.({ kind: 'pathway', pathwayIndex: pidx });
      });
      btn.addEventListener('mouseleave', () => {
        this.onHoverFocus?.(null);
      });
    });

    this.rootEl.querySelectorAll('.adverse-alert-card[data-alert-sid]').forEach((btn) => {
      const sid = btn.dataset.alertSid;
      btn.addEventListener('click', () => {
        this.onFocusAlertStructure?.(sid);
      });
      btn.addEventListener('mouseenter', () => {
        this.onHoverFocus?.({ kind: 'structure', id: sid });
      });
      btn.addEventListener('mouseleave', () => {
        this.onHoverFocus?.(null);
      });
    });
  }

  _getMorphoDisplayName(submodule, sid, centroids) {
    return (
      submodule?.structureNameOverrides?.[sid] ||
      centroids?.[sid]?.name ||
      sid
    );
  }

  _findMorphoCatalogItem(submodule, sid) {
    if (!submodule) return null;
    const lists = [
      submodule.parasellarStructures || [],
      submodule.arterialVessels || [],
      submodule.vascularTerritories || [],
      submodule.venousStructures || [],
      submodule.macroscopiaCatalog || [],
      submodule.limbicoCatalog || [],
      submodule.girosCatalog || [],
      submodule.ventriculosCatalog || [],
      submodule.r4Catalog || [],
      submodule.r5Catalog || [],
    ];
    for (const list of lists) {
      const hit = list.find((item) => item.id === sid);
      if (hit) return hit;
    }
    return null;
  }

  _renderMriPresetsBlock(mriPresets = []) {
    if (!Array.isArray(mriPresets) || mriPresets.length === 0) return '';
    const btnsHtml = mriPresets
      .map(
        (preset) => `
        <button type="button" class="morpho-mri-preset-btn" data-mri-preset-id="${preset.id}">
          <div class="morpho-mri-preset-title">🧠 ${preset.label}</div>
          <div class="morpho-mri-preset-desc">${preset.description}</div>
        </button>`
      )
      .join('');
    return `
      <div class="info-block morpho-mri-presets-box">
        <h3>Exames Neurorradiológicos (Atalhos de RM)</h3>
        <div class="morpho-mri-presets-list">${btnsHtml}</div>
      </div>
    `;
  }

  _bindMriPresetsEvents(mriPresets = []) {
    if (!Array.isArray(mriPresets) || mriPresets.length === 0) return;
    this.rootEl.querySelectorAll('.morpho-mri-preset-btn[data-mri-preset-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.mriPresetId;
        const preset = mriPresets.find((p) => p.id === pid);
        if (preset) this.onJumpToMriPreset?.(preset);
      });
    });
  }

  _renderAnxietyComparisonBlock(comparison, selectedSyndromeId = null) {
    if (!comparison || !Array.isArray(comparison.syndromes)) return '';
    const activeSyn =
      comparison.syndromes.find((s) => s.id === selectedSyndromeId) || null;
    const pillsHtml = comparison.syndromes
      .map(
        (s) => `
        <button
          type="button"
          class="morpho-syndrome-btn ${activeSyn?.id === s.id ? 'is-active' : ''}"
          data-syndrome-id="${s.id}"
        >
          ${s.label}
        </button>`
      )
      .join('');
    return `
      <div class="info-block morpho-anxiety-compare" id="inspector-anxiety-compare">
        <div class="morpho-compare-head">
          <h3>${comparison.title}</h3>
          ${
            activeSyn
              ? '<button type="button" id="btn-clear-anxiety-syn" class="mini-btn">Limpar</button>'
              : ''
          }
        </div>
        <div class="morpho-syndrome-pills">${pillsHtml}</div>
        ${
          activeSyn
            ? `
          <div class="morpho-syndrome-detail">
            <p><strong>Clínica:</strong> ${activeSyn.clinicalPattern}</p>
            <p><strong>Circuito:</strong> ${activeSyn.keyMechanism}</p>
          </div>`
            : '<p class="inspector-hint">Selecione um quadro acima para destacar no 3D o circuito específico (ex.: BNST no TAG vs. Amígdala/PAG/LC no Pânico).</p>'
        }
      </div>
    `;
  }

  _bindAnxietyComparisonEvents(comparison, selectedSyndromeId) {
    if (!comparison) return;
    this.rootEl.querySelectorAll('.morpho-syndrome-btn[data-syndrome-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const synId = btn.dataset.syndromeId;
        if (selectedSyndromeId === synId) {
          this.onSelectAnxietySyndrome?.(null);
          return;
        }
        const syn = comparison.syndromes.find((s) => s.id === synId) || null;
        this.onSelectAnxietySyndrome?.(syn);
      });
    });
    this.rootEl.querySelector('#btn-clear-anxiety-syn')?.addEventListener('click', () => {
      this.onSelectAnxietySyndrome?.(null);
    });
  }

  _renderMonoamineComparisonBlock(comparison, selectedMonoamineId = null) {
    if (!comparison || !Array.isArray(comparison.items)) return '';
    const activeItem =
      comparison.items.find((item) => item.id === selectedMonoamineId) || null;
    const pillsHtml = comparison.items
      .map(
        (item) => `
        <button
          type="button"
          class="morpho-syndrome-btn morpho-monoamine-btn ${activeItem?.id === item.id ? 'is-active' : ''}"
          data-monoamine-id="${item.id}"
        >
          ${item.label}
        </button>`
      )
      .join('');
    return `
      <div class="info-block morpho-monoamine-panel" id="inspector-monoamine-panel">
        <div class="morpho-compare-head">
          <h3>${comparison.title}</h3>
          ${
            activeItem
              ? '<button type="button" id="btn-clear-monoamine" class="mini-btn">Limpar</button>'
              : ''
          }
        </div>
        <div class="morpho-syndrome-pills morpho-monoamine-pills">${pillsHtml}</div>
        ${
          activeItem
            ? `
          <div class="morpho-syndrome-detail">
            <p><strong>Origem:</strong> ${activeItem.originNucleus}</p>
            <p><strong>Alvos Límbicos:</strong> ${activeItem.limbicTargets}</p>
            <p><strong>Quadro na Depressão:</strong> ${activeItem.clinicalDeficit}</p>
          </div>`
            : '<p class="inspector-hint">Selecione uma monoamina (5-HT, NA ou DA) para destacar o núcleo de origem, alvos límbicos e a via correspondente no 3D.</p>'
        }
      </div>
    `;
  }

  _bindMonoamineComparisonEvents(comparison, selectedMonoamineId) {
    if (!comparison) return;
    this.rootEl.querySelectorAll('.morpho-monoamine-btn[data-monoamine-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mid = btn.dataset.monoamineId;
        if (selectedMonoamineId === mid) {
          this.onSelectMonoamine?.(null);
          return;
        }
        const item = comparison.items.find((i) => i.id === mid) || null;
        this.onSelectMonoamine?.(item);
      });
    });
    this.rootEl.querySelector('#btn-clear-monoamine')?.addEventListener('click', () => {
      this.onSelectMonoamine?.(null);
    });
  }

  _renderRewardVsLimbicBlock(note) {
    if (!note) return '';
    return `
      <div class="info-block info-highlight morpho-reward-limbic-box">
        <h3>${note.title}</h3>
        <p><strong>Circuito de Recompensa:</strong> ${note.rewardSummary}</p>
        <p style="margin-top:6px;"><strong>Integração Límbica:</strong> ${note.limbicBridge}</p>
        <p style="margin-top:6px;"><strong>Mesolímbica vs. Mesocortical:</strong> ${note.mesolimbicVsMesocortical}</p>
      </div>
    `;
  }

  _renderMousePartyTableBlock(table, selectedMouseDrugId = null) {
    if (!table || !Array.isArray(table.drugs)) return '';
    const activeDrug = table.drugs.find((d) => d.id === selectedMouseDrugId) || null;
    const rowsHtml = table.drugs
      .map(
        (d) => `
        <button
          type="button"
          class="mouse-drug-row ${activeDrug?.id === d.id ? 'is-active' : ''}"
          data-mouse-drug-id="${d.id}"
        >
          <div class="mouse-drug-row-head">
            <span class="mouse-drug-name">${d.label}</span>
            <span class="mouse-drug-nt">${d.neurotransmitter}</span>
          </div>
          ${
            activeDrug?.id === d.id
              ? `<p class="mouse-drug-mech">${d.mechanism}</p>`
              : ''
          }
        </button>`
      )
      .join('');
    return `
      <div class="info-block morpho-mouse-party-box" id="inspector-mouse-party">
        <div class="morpho-compare-head">
          <h3>${table.title}</h3>
          ${
            activeDrug
              ? '<button type="button" id="btn-clear-mouse-drug" class="mini-btn">Limpar</button>'
              : ''
          }
        </div>
        <p class="inspector-hint" style="margin-bottom:8px;">${table.source}. Clique em uma das 7 substâncias para destacar seu alvo no 3D.</p>
        <div class="morpho-mouse-party-table">${rowsHtml}</div>
      </div>
    `;
  }

  _bindMousePartyTableEvents(table, selectedMouseDrugId) {
    if (!table) return;
    this.rootEl.querySelectorAll('.mouse-drug-row[data-mouse-drug-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const did = btn.dataset.mouseDrugId;
        if (selectedMouseDrugId === did) {
          this.onSelectMousePartyDrug?.(null);
          return;
        }
        const drug = table.drugs.find((d) => d.id === did) || null;
        this.onSelectMousePartyDrug?.(drug);
      });
    });
    this.rootEl.querySelector('#btn-clear-mouse-drug')?.addEventListener('click', () => {
      this.onSelectMousePartyDrug?.(null);
    });
  }

  _renderNuggetsTimelineBlock(timeline, selectedNuggetsStageId = null) {
    if (!timeline || !Array.isArray(timeline.stages)) return '';
    const activeStage = timeline.stages.find((s) => s.id === selectedNuggetsStageId) || null;
    const stagesHtml = timeline.stages
      .map(
        (s) => `
        <button
          type="button"
          class="nuggets-stage-btn ${activeStage?.id === s.id ? 'is-active' : ''}"
          data-nugget-id="${s.id}"
        >
          <div class="nuggets-stage-title">${s.stepLabel}</div>
          <p class="nuggets-stage-desc">${s.neurobiology}</p>
        </button>`
      )
      .join('');
    return `
      <div class="info-block morpho-nuggets-box" id="inspector-nuggets-timeline">
        <div class="morpho-compare-head">
          <h3>${timeline.title}</h3>
          ${
            activeStage
              ? '<button type="button" id="btn-clear-nugget" class="mini-btn">Limpar</button>'
              : ''
          }
        </div>
        <p class="inspector-hint" style="margin-bottom:8px;">${timeline.source}. Clique em um estágio para visualizar a transição anatômica no 3D.</p>
        <div class="morpho-nuggets-timeline">${stagesHtml}</div>
      </div>
    `;
  }

  _bindNuggetsTimelineEvents(timeline, selectedNuggetsStageId) {
    if (!timeline) return;
    this.rootEl.querySelectorAll('.nuggets-stage-btn[data-nugget-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nid = btn.dataset.nuggetId;
        if (selectedNuggetsStageId === nid) {
          this.onSelectNuggetsStage?.(null);
          return;
        }
        const stage = timeline.stages.find((s) => s.id === nid) || null;
        this.onSelectNuggetsStage?.(stage);
      });
    });
    this.rootEl.querySelector('#btn-clear-nugget')?.addEventListener('click', () => {
      this.onSelectNuggetsStage?.(null);
    });
  }

  _renderRadiographicsPanelBlock(panel) {
    if (!panel || !Array.isArray(panel.patterns)) return '';
    const cardsHtml = panel.patterns
      .map(
        (p) => `
        <div class="rg-card" data-rg-id="${p.id}">
          <div class="rg-card-head">
            <strong>${p.substanceGroup}</strong>
            <span class="rg-pathology">${p.pathologyPattern}</span>
          </div>
          <p class="rg-findings">${p.imagingFindings}</p>
          ${
            p.mriPreset
              ? `<button type="button" class="mini-btn rg-mri-btn" data-rg-mri-id="${p.id}">🧠 Ver Corte na RM (${p.mriPreset.plane.toUpperCase()} ${p.mriPreset.sliceMm} mm)</button>`
              : ''
          }
        </div>`
      )
      .join('');
    return `
      <div class="info-block morpho-radiographics-box" id="inspector-radiographics-panel">
        <h3>${panel.title}</h3>
        <p class="rg-citation">${panel.citation}</p>
        <div class="morpho-radiographics-grid">${cardsHtml}</div>
      </div>
    `;
  }

  _bindRadiographicsPanelEvents(panel) {
    if (!panel || !Array.isArray(panel.patterns)) return;
    this.rootEl.querySelectorAll('.rg-mri-btn[data-rg-mri-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rid = btn.dataset.rgMriId;
        const pattern = panel.patterns.find((p) => p.id === rid);
        if (pattern?.mriPreset) {
          this.onJumpToMriPreset?.(pattern.mriPreset);
        }
      });
    });
  }

  _renderSelectorPillsBlock(
    data,
    selectedId,
    { panelId, btnClass, dataAttr, clearBtnId, detailFields, emptyHint }
  ) {
    if (!data || !Array.isArray(data.items)) return '';
    const activeItem = data.items.find((item) => item.id === selectedId) || null;
    const pillsHtml = data.items
      .map(
        (item) => `
        <button
          type="button"
          class="morpho-syndrome-btn ${btnClass} ${activeItem?.id === item.id ? 'is-active' : ''}"
          ${dataAttr}="${item.id}"
        >
          ${item.label}
        </button>`
      )
      .join('');
    const detailHtml = activeItem
      ? `
        <div class="morpho-syndrome-detail">
          ${detailFields
            .map(([label, key]) => `<p><strong>${label}:</strong> ${activeItem[key]}</p>`)
            .join('')}
        </div>`
      : `<p class="inspector-hint">${emptyHint}</p>`;
    return `
      <div class="info-block morpho-monoamine-panel" id="${panelId}">
        <div class="morpho-compare-head">
          <h3>${data.title}</h3>
          ${activeItem ? `<button type="button" id="${clearBtnId}" class="mini-btn">Limpar</button>` : ''}
        </div>
        <div class="morpho-syndrome-pills morpho-monoamine-pills">${pillsHtml}</div>
        ${detailHtml}
      </div>
    `;
  }

  _bindSelectorPillsEvents(data, selectedId, { btnClass, dataAttr, clearBtnId, callback }) {
    if (!data) return;
    this.rootEl.querySelectorAll(`.${btnClass}[${dataAttr}]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute(dataAttr);
        if (selectedId === id) {
          callback?.(null);
          return;
        }
        const item = data.items.find((entry) => entry.id === id) || null;
        callback?.(item);
      });
    });
    this.rootEl.querySelector(`#${clearBtnId}`)?.addEventListener('click', () => {
      callback?.(null);
    });
  }

  _renderClinicalDimensionsBlock(summary) {
    if (!summary || !Array.isArray(summary.dimensions)) return '';
    const cardsHtml = summary.dimensions
      .map(
        (d) => `
        <div class="morpho-dim-card">
          <strong>${d.label}</strong>
          <p>${d.correlate}</p>
        </div>`
      )
      .join('');
    return `
      <div class="info-block morpho-clinical-triad">
        <h3>${summary.title}</h3>
        <div class="morpho-triad-list">${cardsHtml}</div>
      </div>
    `;
  }

  _renderAuditorySimulationBlock(linkSpec) {
    if (!linkSpec?.url) return '';
    return `
      <div class="info-block info-highlight morpho-youtube-card">
        <h3>${linkSpec.title}</h3>
        <p>${linkSpec.description}</p>
        <div class="morpho-youtube-actions">
          <a
            href="${linkSpec.url}"
            target="_blank"
            rel="noopener noreferrer"
            class="morpho-youtube-btn"
          >
            ${linkSpec.buttonLabel}
          </a>
          <button type="button" class="mini-btn" data-sid="r3_stg">Ver STG / Heschl no 3D</button>
        </div>
      </div>
    `;
  }

  _renderHcp1065ProvenanceBox(hcpProvenance, isStudyActive = false) {
    if (isStudyActive || !hcpProvenance) return '';
    const limsHtml = (hcpProvenance.limitations || [])
      .map((item) => `<li>${item}</li>`)
      .join('');
    return `
      <div class="info-block info-methodology">
        <h3>Proveniência &amp; Limitações — Tractografia HCP1065</h3>
        <p><strong>${hcpProvenance.representation || '@hcp1065_tractography_mni'}</strong> — ${hcpProvenance.citation || ''}</p>
        ${hcpProvenance.pipelineSummary ? `<p style="margin-top:6px;"><strong>Pipeline:</strong> ${hcpProvenance.pipelineSummary}</p>` : ''}
        ${hcpProvenance.colorEncoding ? `<p style="margin-top:6px;"><strong>Codificação DTI-RGB:</strong> ${hcpProvenance.colorEncoding}</p>` : ''}
        ${
          limsHtml
            ? `<div style="margin-top:8px;"><strong>Limitações Importantes:</strong><ul style="margin:4px 0 0 18px; padding:0; font-size:12px;">${limsHtml}</ul></div>`
            : ''
        }
      </div>
    `;
  }

  _renderMorphoSpecificSummary(
    problem,
    submodule,
    centroids,
    {
      isGuidedActive = false,
      isStudyActive = false,
      morphoSubmode = 'willis',
      morphoTerritoryRegion = 'all',
      selectedCavernousId = null,
      activeCameraPreset = null,
      selectedStructureUserData = null,
      hcpProvenance = null,
    } = {}
  ) {
    const activeSubMeta =
      (submodule.submodes || []).find((m) => m.id === morphoSubmode) || submodule.submodes?.[0];

    let bodyHtml = '';
    if (submodule.id === 'r2_especifico') {
      const submodeId = activeSubMeta?.id || 'macroscopia';
      if (submodeId === 'macroscopia') {
        const groups = [
          {
            title: 'Telencéfalo — Lobos & Giros Principais',
            ids: ['r2_lobe_frontal', 'r2_gyrus_precentral', 'r2_gyrus_postcentral', 'r2_lobe_temporal', 'insula'],
          },
          {
            title: 'Tronco Encefálico & Cerebelo',
            ids: ['r2_mesencefalo', 'r2_ponte', 'r2_bulbo', 'r2_cerebelo'],
          },
        ];
        const groupsHtml = groups
          .map((g) => {
            const chips = g.ids
              .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
              .join('');
            return `<div class="info-block"><h3>${g.title}</h3><div class="chip-list">${chips}</div></div>`;
          })
          .join('');
        bodyHtml = `
          <div class="info-block info-highlight">
            <h3>Anatomia Macroscópica — Roteiro 2</h3>
            <p>Explore no 3D os marcos macroscópicos do roteiro: lobos frontal e temporal, giros pré-central (motor) e pós-central (somestésico), ínsula profunda, as três porções do tronco (mesencéfalo, ponte, bulbo) e cerebelo.</p>
          </div>
          ${groupsHtml}
        `;
      } else if (submodeId === 'limbico') {
        const limbicIds = submodule.submodeStructures?.limbico || [];
        const chips = limbicIds
          .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
          .join('');
        bodyHtml = `
          <div class="info-block info-highlight">
            <h3>Componentes do Sistema Límbico</h3>
            <p>O lobo límbico em anel (giro do cíngulo + giro para-hipocampal) articula-se a estruturas subcorticais profundas: hipocampo, amígdala, corpos mamilares, tálamo anterior, hipotálamo e núcleo accumbens/área septal.</p>
          </div>
          <div class="info-block">
            <h3>Estruturas Límbicas (${limbicIds.length})</h3>
            <div class="chip-list">${chips}</div>
          </div>
          <p class="inspector-hint">Clique em qualquer estrutura acima ou diretamente no cérebro 3D para abrir limites, conexões e correlação clínica.</p>
        `;
      } else if (submodeId === 'papez') {
        const papezIds = submodule.submodeStructures?.papez || [];
        const stationChips = papezIds
          .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
          .join('');
        const tractsHtml = (submodule.papezPathways || [])
          .map(
            (pw, idx) => `
            <button type="button" class="chip-btn papez-tract-btn" data-pw-idx="${idx}">
              ${pw.name}
            </button>`
          )
          .join('');
        bodyHtml = `
          <div class="info-block info-highlight">
            <h3>${submodule.papezOverview?.title || 'Circuito de Papez'}</h3>
            <p>${submodule.papezOverview?.summary || ''}</p>
            <p style="margin-top:8px; font-size:12px; color:#bae6fd;"><strong>Sequência:</strong> ${submodule.papezOverview?.sequence || ''}</p>
          </div>
          <div class="info-block">
            <h3>As 5 Estações Cinzentas (Clique no 3D ou nos Chips)</h3>
            <div class="chip-list">${stationChips}</div>
          </div>
          <div class="info-block">
            <h3>Os 5 Tratos de Substância Branca (Anel Animado 3D)</h3>
            <div class="chip-list">${tractsHtml}</div>
          </div>
        `;
      }
    } else if (submodule.id === 'r3_especifico') {
      const submodeId = activeSubMeta?.id || 'giros_ft';
      if (submodeId === 'giros_ft') {
        const frontalChips = ['r3_sfg', 'r3_mfg', 'r3_ifg', 'r3_ofc_gyri', 'r2_gyrus_precentral']
          .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
          .join('');
        const temporalChips = ['r3_stg', 'r3_heschl', 'r3_mtg', 'r3_itg_fusiform']
          .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
          .join('');
        bodyHtml = `
          <div class="info-block info-highlight">
            <h3>Morfologia Frontotemporal — Foco na Esquizofrenia</h3>
            <p>Explore os giros frontais (especialmente o Giro Frontal Médio / DLPFC e Broca) e os giros temporais — com destaque para o <strong>Giro Temporal Superior (STG)</strong> e o <strong>Giro de Heschl (A1)</strong> oculto em sua face dorsal, diretamente associados às alucinações auditivas.</p>
          </div>
          <div class="info-block">
            <h3>Giros do Lobo Frontal (5)</h3>
            <div class="chip-list">${frontalChips}</div>
          </div>
          <div class="info-block">
            <h3>Giros do Lobo Temporal (4)</h3>
            <div class="chip-list">${temporalChips}</div>
          </div>
        `;
      } else if (submodeId === 'ventriculos') {
        const ventIds = submodule.submodeStructures?.ventriculos || [];
        const chips = ventIds
          .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
          .join('');
        bodyHtml = `
          <div class="info-block info-highlight">
            <h3>Sistema Ventricular — Divisões Anatômicas</h3>
            <p>Na esquizofrenia ocorre ventriculomegalia discreta a moderada <em>ex-vacuo</em>, principalmente nos cornos frontais e no corno temporal (adjacente ao hipocampo), secundária à redução do parênquima cerebral.</p>
          </div>
          <div class="info-block">
            <h3>Cavidades Ventriculares (${ventIds.length})</h3>
            <div class="chip-list">${chips}</div>
          </div>
        `;
      } else if (submodeId === 'lcr') {
        const lcrIds = submodule.submodeStructures?.lcr || [];
        const stationChips = lcrIds
          .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
          .join('');
        const csfTractsHtml = (submodule.csfPathways || [])
          .map(
            (pw, idx) => `
            <button type="button" class="chip-btn papez-tract-btn csf-tract-btn" data-pw-idx="${idx}">
              ${pw.name}
            </button>`
          )
          .join('');
        bodyHtml = `
          <div class="info-block info-highlight">
            <h3>${submodule.csfOverview?.title || 'Circulação Liquórica (LCR)'}</h3>
            <p>${submodule.csfOverview?.summary || ''}</p>
            <p style="margin-top:8px; font-size:12px; color:#bae6fd;"><strong>Trajeto do LCR:</strong> ${submodule.csfOverview?.flowSequence || ''}</p>
            <p style="margin-top:8px; font-size:12px; color:#fde68a;"><strong>Ex-Vacuo vs. Hidrocefalia:</strong> ${submodule.csfOverview?.exVacuoVsHydrocephalus || ''}</p>
          </div>
          <div class="info-block">
            <h3>Segmentos do Fluxo Liquórico (3)</h3>
            <div class="chip-list">${csfTractsHtml}</div>
          </div>
          <div class="info-block">
            <h3>Estruturas da Via Liquórica (${lcrIds.length})</h3>
            <div class="chip-list">${stationChips}</div>
          </div>
        `;
      }
    } else if (submodule.id === 'r4_especifico') {
      const submodeId = activeSubMeta?.id || 'cpf_controle';
      if (submodeId === 'cpf_controle') {
        const cpfIds = submodule.submodeStructures?.cpf_controle || [];
        const chips = cpfIds
          .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
          .join('');
        const gage = !isStudyActive ? submodule.phineasGageBox : null;
        const gageChips = (gage?.highlightStructures || [])
          .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
          .join('');
        const gageHtml = gage
          ? `
            <div class="info-block" style="border-left:3px solid rgba(245, 158, 11, 0.78); padding-left:11px;">
              <h3>${gage.title}</h3>
              <p>${gage.summary}</p>
              <div class="chip-list" style="margin-top:8px;">${gageChips}</div>
            </div>
          `
          : '';
        bodyHtml = `
          <div class="info-block info-highlight">
            <h3>Córtex Pré-Frontal e Controle Inibitório</h3>
            <p>Explore as subdivisões do córtex pré-frontal envolvidas na modulação de impulsos e emoções: <strong>CPFvm / Giro Reto</strong>, <strong>OFC Lateral</strong>, <strong>IFG Parte Orbital (VLPFC)</strong>, <strong>DLPFC</strong>, <strong>SFG</strong>, <strong>ACC</strong> e <strong>Ínsula</strong>.</p>
          </div>
          <div class="info-block">
            <h3>Subdivisões do CPF &amp; Ínsula (${cpfIds.length})</h3>
            <div class="chip-list">${chips}</div>
          </div>
          ${gageHtml}
        `;
      } else if (submodeId === 'temporal_limbico') {
        const tempIds = submodule.submodeStructures?.temporal_limbico || [];
        const chips = tempIds
          .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
          .join('');
        bodyHtml = `
          <div class="info-block info-highlight">
            <h3>Amígdala, Região Temporal Medial e PAG</h3>
            <p>Identifique a <strong>Amígdala</strong>, sua extensão pela <strong>Amígdala Estendida (BNST)</strong>, o bloco temporal medial (<strong>Polo Temporal</strong>, <strong>Córtex Entorrinal</strong>, <strong>Giro Para-hipocampal</strong> e <strong>Hipocampo</strong>), o <strong>Accumbens (FStr)</strong>, o <strong>Hipotálamo</strong> e a <strong>PAG</strong> ao redor do aqueduto.</p>
          </div>
          <div class="info-block">
            <h3>Estruturas Límbicas &amp; Efetoras (${tempIds.length})</h3>
            <div class="chip-list">${chips}</div>
          </div>
        `;
      } else if (submodeId === 'circuito_cpf_amigdala') {
        const circIds = submodule.submodeStructures?.circuito_cpf_amigdala || [];
        const stationChips = circIds
          .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
          .join('');
        const tractsHtml = (submodule.cpfAmygdalaPathways || [])
          .map(
            (pw, idx) => `
            <button type="button" class="chip-btn papez-tract-btn" data-pw-idx="${idx}">
              ${pw.name}
            </button>`
          )
          .join('');
        bodyHtml = `
          <div class="info-block info-highlight">
            <h3>${submodule.cpfAmygdalaOverview?.title || 'Circuito CPF–Amígdala'}</h3>
            <p>${submodule.cpfAmygdalaOverview?.summary || ''}</p>
            <p style="margin-top:8px; font-size:12px; color:#bae6fd;"><strong>Sequência Fisiológica:</strong> ${submodule.cpfAmygdalaOverview?.sequence || ''}</p>
          </div>
          <div class="info-block">
            <h3>Feixes do Circuito (Clique para Isolar no 3D)</h3>
            <div class="chip-list">${tractsHtml}</div>
          </div>
          <div class="info-block">
            <h3>Estações do Circuito (${circIds.length})</h3>
            <div class="chip-list">${stationChips}</div>
          </div>
        `;
      } else if (submodeId === 'vias_5ht_da') {
        const ntIds = submodule.submodeStructures?.vias_5ht_da || [];
        const stationChips = ntIds
          .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
          .join('');
        const tractsHtml = (submodule.monoamineR4Pathways || [])
          .map(
            (pw, idx) => `
            <button type="button" class="chip-btn papez-tract-btn csf-tract-btn" data-pw-idx="${idx}">
              ${pw.name}
            </button>`
          )
          .join('');
        bodyHtml = `
          <div class="info-block info-highlight">
            <h3>${submodule.monoamineR4Overview?.title || 'Sistemas 5-HT e Dopamina'}</h3>
            <p>${submodule.monoamineR4Overview?.summary || ''}</p>
            <p style="margin-top:8px; font-size:12px; color:#fde68a;"><strong>Contraste Funcional:</strong> ${submodule.monoamineR4Overview?.contrast || ''}</p>
          </div>
          <div class="info-block">
            <h3>Vias Serotoninérgicas &amp; Dopaminérgicas (4)</h3>
            <div class="chip-list">${tractsHtml}</div>
          </div>
          <div class="info-block">
            <h3>Núcleos de Origem &amp; Alvos (${ntIds.length})</h3>
            <div class="chip-list">${stationChips}</div>
          </div>
        `;
      }
    } else if (submodule.id === 'r5_especifico') {
      const submodeId = activeSubMeta?.id || 'substratos_tp';
      if (submodeId === 'substratos_tp') {
        const subIds = submodule.submodeStructures?.substratos_tp || [];
        const chips = subIds
          .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
          .join('');
        bodyHtml = `
          <div class="info-block info-highlight">
            <h3>Substratos Pré-Frontais, Límbicos &amp; DMN (Roteiro 5)</h3>
            <p>Explore o marcador topográfico central do Roteiro 5 — o <strong>Giro do Cíngulo Anterior (ACC / CG)</strong> imediatamente adiante do <strong>Joelho do Corpo Caloso (gcc)</strong> — junto a <strong>OFC</strong>, <strong>CPFvm</strong>, <strong>IFGOr (VLPFC)</strong>, <strong>DLPFC</strong>, <strong>SFG</strong>, o polo posterior da <strong>DMN (Cíngulo Posterior / Pré-cúneo)</strong>, <strong>Amígdala</strong>, <strong>Ínsula</strong>, <strong>Hipocampo</strong>, <strong>Accumbens (FStr)</strong> e <strong>Amígdala Estendida (BNST)</strong>.</p>
          </div>
          <div class="info-block">
            <h3>Estruturas do Roteiro (${subIds.length})</h3>
            <div class="chip-list">${chips}</div>
          </div>
          <p class="inspector-hint">Clique diretamente no modelo 3D ou nos chips acima para abrir a ficha anatômica MNI152 2009c.</p>
        `;
      } else if (submodeId === 'conectividade_hcp1065') {
        const tractIds = submodule.submodeStructures?.conectividade_hcp1065 || [];
        const tractChips = tractIds
          .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
          .join('');
        const provHtml = this._renderHcp1065ProvenanceBox(hcpProvenance, isStudyActive);
        bodyHtml = `
          <div class="info-block info-highlight">
            <h3>Conectividade Cerebral — Tractografia Real HCP1065 (DTI-RGB)</h3>
            <p>Fibras populacionais reais do atlas <strong>HCP1065</strong> registradas no espaço estereotáxico <strong>MNI152 2009c</strong> e renderizadas com codificação direcional <strong>DTI DEC-RGB</strong> pelo vetor tangente local:</p>
            <ul style="margin:8px 0 0 18px; padding:0; font-size:12px;">
              <li><strong style="color:#f87171;">Vermelho (|tx|):</strong> Esquerda ↔ Direita (ex.: <em>Forceps Minor / Joelho do Corpo Caloso</em>)</li>
              <li><strong style="color:#4ade80;">Verde (|ty|):</strong> Anterior ↔ Posterior (ex.: <em>Feixe do Cíngulo</em>, ramo temporal-frontal do <em>Fascículo Uncinado</em>)</li>
              <li><strong style="color:#60a5fa;">Azul (|tz|):</strong> Superior ↔ Inferior (ex.: colunas do <em>Fórnix</em>, projeções verticais da <em>Radiação Talâmica Anterior</em>)</li>
            </ul>
          </div>
          <div class="info-block">
            <h3>Feixes Tractográficos (${tractIds.length} — Clique no 3D ou no Chip)</h3>
            <div class="chip-list">${tractChips}</div>
          </div>
          ${provHtml}
        `;
      } else if (submodeId === 'eixo_hpa') {
        const hpaIds = submodule.submodeStructures?.eixo_hpa || [];
        const stationChips = hpaIds
          .map((sid) => `<button type="button" class="chip-btn" data-sid="${sid}">${this._getMorphoDisplayName(submodule, sid, centroids)}</button>`)
          .join('');
        const pathwaysHtml = (submodule.hpaPathways || [])
          .map(
            (pw, idx) => `
            <button type="button" class="chip-btn papez-tract-btn" data-pw-idx="${idx}">
              ${pw.name}
            </button>`
          )
          .join('');
        bodyHtml = `
          <div class="info-block info-highlight">
            <h3>${submodule.hpaOverview?.title || 'Fisiologia do Eixo HPA'}</h3>
            <p>${submodule.hpaOverview?.summary || ''}</p>
            <p style="margin-top:8px; font-size:12px; color:#bae6fd;"><strong>Sequência Fisiológica:</strong> ${submodule.hpaOverview?.sequence || ''}</p>
          </div>
          <div class="info-block">
            <h3>Etapas do Eixo HPA (Clique para Isolar no 3D)</h3>
            <div class="chip-list">${pathwaysHtml}</div>
          </div>
          <div class="info-block">
            <h3>Estações Neuroendócrinas &amp; Límbicas (${hpaIds.length})</h3>
            <div class="chip-list">${stationChips}</div>
          </div>
        `;
      }
    } else if (morphoSubmode === 'willis') {
      const chips = (submodule.arterialVessels || [])
        .map((v) => `<button type="button" class="chip-btn" data-sid="${v.id}">${v.name}</button>`)
        .join('');
      bodyHtml = `
        <div class="info-block info-highlight">
          <h3>Polígono de Willis — Foco do Roteiro (Item 1a)</h3>
          <p>Anastomose arterial na base do encéfalo entre a circulação anterior (Carótida Interna → ACA, ACoA, ACM) e posterior (Vertebrais → Basilar → ACP), ligadas pelas ACoPs, além das artérias cerebelares (SCA, AICA, PICA).</p>
        </div>
        <div class="info-block">
          <h3>Artérias Principais (${(submodule.arterialVessels || []).length})</h3>
          <div class="chip-list">${chips}</div>
        </div>
        <p class="inspector-hint">Clique diretamente em qualquer artéria no 3D ou nos chips acima para ver origem, ramos e território irrigado.</p>
      `;
    } else if (morphoSubmode === 'territories') {
      const regionMatch = (t) =>
        morphoTerritoryRegion === 'all' ||
        t.territoryRegion === morphoTerritoryRegion ||
        (morphoTerritoryRegion === 'tronco_cerebelo' &&
          (t.territoryRegion === 'tronco' || t.territoryRegion === 'cerebelo'));
      const groups = [
        { key: 'cerebro', title: 'Cérebro (ACA, ACM, ACP)' },
        { key: 'tronco', title: 'Tronco Encefálico (Mesencéfalo, Ponte, Bulbo)' },
        { key: 'cerebelo', title: 'Cerebelo (SCA, AICA, PICA)' },
      ];
      const groupsHtml = groups
        .map((g) => {
          const items = (submodule.vascularTerritories || []).filter(
            (t) => t.territoryRegion === g.key && regionMatch(t)
          );
          if (items.length === 0) return '';
          const chips = items
            .map((t) => `<button type="button" class="chip-btn" data-sid="${t.id}">${t.name}</button>`)
            .join('');
          return `
            <div class="info-block">
              <h3>${g.title}</h3>
              <div class="chip-list">${chips}</div>
            </div>`;
        })
        .join('');

      bodyHtml = `
        <div class="info-block info-highlight">
          <h3>Territórios Vasculares (Item 1b)</h3>
          <p>Use os filtros acima do cérebro para isolar Cérebro, Tronco ou Cerebelo e ative <strong>Sobrepor Artérias</strong> para enxergar cada tronco nutridor dentro do seu território.</p>
        </div>
        ${groupsHtml}
      `;
    } else if (morphoSubmode === 'venous') {
      const chips = (submodule.venousStructures || [])
        .map((v) => `<button type="button" class="chip-btn" data-sid="${v.id}">${v.name}</button>`)
        .join('');
      bodyHtml = `
        <div class="info-block info-highlight">
          <h3>Drenagem Venosa — Encéfalo, Tronco e Cerebelo (Item 2)</h3>
          <p>Veias superficiais drenam ao Seio Sagital Superior; veias profundas (Cerebrais Internas → Veia de Galeno) unem-se ao Seio Sagital Inferior formando o Seio Reto. Tudo converge na Confluência dos Seios → Seios Transversos → Sigmoides → Veia Jugular Interna (com seios petrosos drenando seio cavernoso, tronco e cerebelo).</p>
        </div>
        <div class="info-block">
          <h3>Seios Durais &amp; Veias Essenciais (${(submodule.venousStructures || []).length})</h3>
          <div class="chip-list">${chips}</div>
        </div>
      `;
    } else if (morphoSubmode === 'cavernous') {
      const cavWidgetHtml = renderCavernousSinusWidgetHtml(
        submodule.cavernousCoronalSchema,
        selectedCavernousId,
        {
          isStudyActive,
          activeCameraPreset: activeCameraPreset || 'cavernous_coronal',
        }
      );

      const selectedSid = selectedStructureUserData?.id || null;
      const selectedItem = selectedSid ? this._findMorphoCatalogItem(submodule, selectedSid) : null;
      const selectedHemi =
        selectedStructureUserData?.hemisphere === 'left'
          ? 'Esquerdo'
          : selectedStructureUserData?.hemisphere === 'right'
          ? 'Direito'
          : 'Mediano / Bilateral';
      const selectedRelatedChips = (selectedItem?.relatedVesselIds || [])
        .map((rid) => `<button type="button" class="chip-btn" data-sid="${rid}">${this._getMorphoDisplayName(submodule, rid, centroids)}</button>`)
        .join('');

      const selectedDetailHtml = selectedItem
        ? `
          <div class="info-block info-highlight">
            <div class="morpho-compare-head">
              <h3>${selectedItem.name}</h3>
              <button type="button" id="btn-clear-cav-selection" class="mini-btn">Limpar</button>
            </div>
            <div class="meta-line" style="margin-bottom:8px;">${selectedItem.subGroup || 'Região Paraselar'} · ${selectedHemi}</div>
            <p><strong>Origem / Localização:</strong> ${selectedItem.origin}</p>
            <p style="margin-top:6px;"><strong>Trajeto / Relações:</strong> ${selectedItem.branchesOrDrainage}</p>
            <p style="margin-top:6px;"><strong>Função / Território:</strong> ${selectedItem.territory}</p>
            <p style="margin-top:6px;"><strong>Correlação Clínica:</strong> ${selectedItem.clinicalKey}</p>
            ${
              selectedRelatedChips
                ? `<div class="chip-list" style="margin-top:8px;">${selectedRelatedChips}</div>`
                : ''
            }
          </div>`
        : '';

      const cavGroups = [
        {
          title: 'Parede Lateral do Seio Cavernoso (4)',
          ids: ['cn_iii', 'cn_iv', 'cn_v1', 'cn_v2'],
        },
        {
          title: 'Interior do Lúmen Venoso (3)',
          ids: ['ven_cavernoso', 'art_aci', 'cn_vi'],
        },
        {
          title: 'Sela Túrcica, Base & Drenagem (4)',
          ids: ['pituitary', 'optic_chiasm', 'sphenoid_sinus', 'ven_petrosos'],
        },
      ];
      const cavGroupsHtml = cavGroups
        .map((grp) => {
          const chips = grp.ids
            .map((sid) => {
              const name = this._getMorphoDisplayName(submodule, sid, centroids);
              const activeCls = sid === selectedSid ? 'is-active' : '';
              return `<button type="button" class="chip-btn ${activeCls}" data-sid="${sid}">${name}</button>`;
            })
            .join('');
          return `
            <div class="info-block">
              <h3>${grp.title}</h3>
              <div class="chip-list">${chips}</div>
            </div>`;
        })
        .join('');

      bodyHtml = `
        ${cavWidgetHtml}
        ${selectedDetailHtml}
        ${cavGroupsHtml}
      `;
    }

    this.rootEl.innerHTML = `
      ${this._renderModeBar({ hasSubmodule: true, isGuidedActive, isStudyActive })}
      <div class="inspector-header">
        <div>
          <span class="pill pill-accent">${problem.title}</span>
          <h2>${activeSubMeta?.title || submodule.label}</h2>
        </div>
      </div>
      <div class="inspector-body">
        ${bodyHtml}
      </div>
    `;

    this._bindModeBar();
    this._bindInteractiveChips();
    this.rootEl.querySelector('#btn-clear-cav-selection')?.addEventListener('click', () => {
      this.onClearPathwaySelection?.();
    });
    this.rootEl.querySelectorAll('.papez-tract-btn[data-pw-idx]').forEach((btn) => {
      const pidx = Number(btn.dataset.pwIdx);
      btn.addEventListener('click', () => {
        this.onInspectPathway?.(pidx);
      });
      btn.addEventListener('mouseenter', () => {
        this.onHoverFocus?.({ kind: 'pathway', pathwayIndex: pidx });
      });
      btn.addEventListener('mouseleave', () => {
        this.onHoverFocus?.(null);
      });
    });
    bindCavernousSinusEvents(this.rootEl.querySelector('#cavernous-sinus-widget'), {
      schema: submodule.cavernousCoronalSchema,
      selectedItemId: selectedCavernousId,
      isStudyActive,
      onSelectItem: (cavId) => this.onSelectCavernousItem?.(cavId),
      onSelectCamera: (camId) => this.onSelectCavernousCamera?.(camId),
    });
  }

  _renderMorphoVesselOrTerritoryCard(
    userData,
    problem,
    submodule,
    catalogItem,
    centroids,
    {
      isGuidedActive = false,
      isStudyActive = false,
      selectedCavernousId = null,
      hcpProvenance = null,
    } = {}
  ) {
    const relatedIds = [
      ...(catalogItem.relatedTerritoryIds || []),
      ...(catalogItem.relatedVesselIds || []),
      ...(catalogItem.relatedIds || []),
    ];
    const relatedChips = relatedIds
      .map((rid) => `<button type="button" class="chip-btn" data-sid="${rid}">${this._getMorphoDisplayName(submodule, rid, centroids)}</button>`)
      .join('');

    const cavExtra =
      catalogItem.id === 'ven_cavernoso' && submodule.cavernousCoronalSchema
        ? renderCavernousSinusWidgetHtml(submodule.cavernousCoronalSchema, selectedCavernousId, {
            isStudyActive,
          })
        : '';

    const isR2Specific =
      submodule?.id === 'r2_especifico' ||
      submodule?.id === 'r3_especifico' ||
      submodule?.id === 'r4_especifico' ||
      submodule?.id === 'r5_especifico';
    const sec1Title = isR2Specific ? 'Localização e Limites' : 'Origem / De onde vem';
    const sec2Title = isR2Specific ? 'Conexões e Relações' : 'Ramos / Para onde segue';
    const sec3Title = isR2Specific ? 'Função Principal' : 'Território Principal';
    const tractProvHtml =
      userData?.kind === 'tract'
        ? this._renderHcp1065ProvenanceBox(hcpProvenance, isStudyActive)
        : '';

    this.rootEl.innerHTML = `
      ${this._renderModeBar({ hasSubmodule: true, isGuidedActive, isStudyActive })}
      <div class="inspector-header">
        <div>
          <div class="pill-row">
            <span class="pill pill-accent">${catalogItem.subGroup || 'Vascularização / Morfo'}</span>
            <span class="pill pill-neutral">${catalogItem.provenanceBadge || 'MNI152 2009c'}</span>
          </div>
          <h2>${catalogItem.name}</h2>
          <div class="meta-line">${problem?.title || 'Modo Morfo'} · Hemisfério: ${
      userData.hemisphere === 'left'
        ? 'Esquerdo'
        : userData.hemisphere === 'right'
        ? 'Direito'
        : 'Mediano / Bilateral'
    }</div>
        </div>
      </div>
      <div class="inspector-body">
        <div class="info-block">
          <h3>${sec1Title}</h3>
          <p>${catalogItem.origin}</p>
        </div>
        <div class="info-block">
          <h3>${sec2Title}</h3>
          <p>${catalogItem.branchesOrDrainage}</p>
        </div>
        <div class="info-block info-highlight">
          <h3>${sec3Title}</h3>
          <p>${catalogItem.territory}</p>
        </div>
        <div class="info-block">
          <h3>Correlação Clínica</h3>
          <p>${catalogItem.clinicalKey}</p>
        </div>
        ${cavExtra}
        ${tractProvHtml}
        ${
          relatedChips
            ? `<div class="info-block"><h3>Conexões Diretas</h3><div class="chip-list">${relatedChips}</div></div>`
            : ''
        }
      </div>
    `;

    this._bindModeBar();
    this._bindInteractiveChips();
    bindCavernousSinusEvents(this.rootEl.querySelector('#cavernous-sinus-widget'), {
      schema: submodule.cavernousCoronalSchema,
      selectedItemId: selectedCavernousId,
      isStudyActive,
      onSelectItem: (cavId) => this.onSelectCavernousItem?.(cavId),
      onSelectCamera: (camId) => this.onSelectCavernousCamera?.(camId),
    });
  }

  showSubmoduleSummary(
    problem,
    submodule,
    centroids,
    {
      isGuidedActive = false,
      isStudyActive = false,
      guidedStudy = null,
      selectedSubstanceId = null,
      selectedTpId = null,
      interventions = [],
      neurotransmitterDysregulation = [],
      activeIntervention = null,
      isComparingBasal = false,
      resetNotice = null,
      morphoSubmode = 'willis',
      morphoTerritoryRegion = 'all',
      selectedCavernousId = null,
      selectedAnxietySyndromeId = null,
      selectedMonoamineId = null,
      selectedMouseDrugId = null,
      selectedNuggetsStageId = null,
      selectedSchizoPathwayId = null,
      selectedSchizoNtId = null,
      selectedAggressionTypeId = null,
      selectedTpMirrorId = null,
      selectedBpdDomainId = null,
      selectedHpaPathologyId = null,
      activeCameraPreset = null,
      selectedStructureUserData = null,
      hcpProvenance = null,
    } = {}
  ) {
    if (
      submodule?.id === 'r1_especifico' ||
      submodule?.id === 'r2_especifico' ||
      submodule?.id === 'r3_especifico' ||
      submodule?.id === 'r4_especifico' ||
      submodule?.id === 'r5_especifico'
    ) {
      this._renderMorphoSpecificSummary(problem, submodule, centroids, {
        isGuidedActive,
        isStudyActive,
        morphoSubmode,
        morphoTerritoryRegion,
        selectedCavernousId,
        activeCameraPreset,
        selectedStructureUserData,
        hcpProvenance,
      });
      return;
    }

    const knowledgeKey = submodule.pharmacologySubmoduleId || submodule.id;
    const knowledge = SUBMODULE_KNOWLEDGE[knowledgeKey];
    const chips = submodule.structures
      .map((sid) => {
        const name = this._getMorphoDisplayName(submodule, sid, centroids);
        return `<button type="button" class="chip-btn" data-sid="${sid}">${name}</button>`;
      })
      .join('');

    const simulatorHtml = this._renderInterventionSimulator({
      interventions,
      neurotransmitterDysregulation,
      activeIntervention,
      isComparingBasal,
      resetNotice,
      isStudyActive,
    });

    const clinicalCardHtml = activeIntervention
      ? this._renderInterventionClinicalCard(
          activeIntervention,
          submodule,
          centroids,
          isComparingBasal,
          { isStudyActive }
        )
      : '';

    const substanceComparison = guidedStudy?.submodules?.[submodule.id]?.substanceComparison || null;
    const substanceCompareHtml =
      submodule.id === 'recompensa_craving' && substanceComparison
        ? `
          <div class="info-block substance-compare-panel" id="inspector-substance-compare">
            <h3>Comparador por Substância (6 Drogas)</h3>
            ${renderSubstanceComparisonHtml(substanceComparison, selectedSubstanceId, {
              showClearBtn: Boolean(selectedSubstanceId),
              fallbackFirst: false,
            })}
          </div>
        `
        : '';

    const clusterComparison =
      guidedStudy?.submodules?.[submodule.id]?.clusterComparison ||
      (submodule.enableClusterTpSelector ? guidedStudy?.submodules?.outros_tp?.clusterComparison : null) ||
      null;
    const clusterCompareHtml =
      !isStudyActive &&
      (submodule.id === 'outros_tp' || submodule.enableClusterTpSelector) &&
      clusterComparison
        ? `
          <div class="info-block cluster-compare-panel" id="inspector-cluster-compare">
            <h3>Comparador dos 9 TP (Clusters A, B e C)</h3>
            ${renderClusterTpSelectorHtml(clusterComparison, selectedTpId, {
              showClearBtn: Boolean(selectedTpId),
              fallbackFirst: false,
              includeMethodologicalNote: true,
            })}
          </div>
        `
        : '';

    const anxietyCompareHtml = submodule.anxietySyndromesComparison
      ? this._renderAnxietyComparisonBlock(
          submodule.anxietySyndromesComparison,
          selectedAnxietySyndromeId
        )
      : '';

    const hpaBlockHtml = submodule.hpaAutonomicBlock
      ? `
        <div class="info-block info-highlight">
          <h3>${submodule.hpaAutonomicBlock.title}</h3>
          <p><strong>Eixo HHA:</strong> ${submodule.hpaAutonomicBlock.hpaSummary}</p>
          <p style="margin-top:6px;"><strong>SNA Simpático:</strong> ${submodule.hpaAutonomicBlock.sympatheticSummary}</p>
        </div>`
      : '';

    const mriPresetsHtml = this._renderMriPresetsBlock(submodule.mriPresets);

    const monoamineHtml =
      !isStudyActive && submodule.monoamineComparison
        ? this._renderMonoamineComparisonBlock(submodule.monoamineComparison, selectedMonoamineId)
        : '';

    const rewardLimbicHtml =
      !isStudyActive && submodule.rewardVsLimbicNote
        ? this._renderRewardVsLimbicBlock(submodule.rewardVsLimbicNote)
        : '';

    const mousePartyHtml =
      !isStudyActive && submodule.mousePartyTable
        ? this._renderMousePartyTableBlock(submodule.mousePartyTable, selectedMouseDrugId)
        : '';

    const nuggetsHtml =
      !isStudyActive && submodule.nuggetsTimeline
        ? this._renderNuggetsTimelineBlock(submodule.nuggetsTimeline, selectedNuggetsStageId)
        : '';

    const radiographicsHtml =
      !isStudyActive && submodule.radiographicsPanel
        ? this._renderRadiographicsPanelBlock(submodule.radiographicsPanel)
        : '';

    const schizoPathwaysHtml =
      !isStudyActive && submodule.schizoPathwaysComparison
        ? this._renderSelectorPillsBlock(
            submodule.schizoPathwaysComparison,
            selectedSchizoPathwayId,
            {
              panelId: 'inspector-schizo-pathways',
              btnClass: 'morpho-schizo-pw-btn',
              dataAttr: 'data-schizo-pw-id',
              clearBtnId: 'btn-clear-schizo-pw',
              detailFields: [
                ['Trajeto', 'originToTarget'],
                ['Estado Funcional', 'functionalState'],
                ['Sintomas e Antipsicóticos', 'clinicalAndDrugs'],
              ],
              emptyHint:
                'Selecione uma via dopaminérgica ou a via tálamo-cortical acima para destacar seu circuito e correlação farmacológica no 3D.',
            }
          )
        : '';

    const aggressionCompareHtml =
      !isStudyActive && submodule.aggressionComparison
        ? this._renderSelectorPillsBlock(
            submodule.aggressionComparison,
            selectedAggressionTypeId,
            {
              panelId: 'inspector-aggression-compare',
              btnClass: 'morpho-aggression-btn',
              dataAttr: 'data-aggression-id',
              clearBtnId: 'btn-clear-aggression',
              detailFields: [
                ['Circuito Neural', 'neuralSignature'],
                ['Afeto e Autonômico', 'affectiveAutonomic'],
                ['Clínica', 'clinicalPrototype'],
              ],
              emptyHint:
                submodule.aggressionComparison.emptyHint ||
                'Selecione um padrão de agressividade acima para comparar o circuito no 3D.',
            }
          )
        : '';

    const tpMirrorHtml =
      !isStudyActive && submodule.tpMirrorComparison
        ? this._renderSelectorPillsBlock(submodule.tpMirrorComparison, selectedTpMirrorId, {
            panelId: 'inspector-tp-mirror',
            btnClass: 'morpho-tp-mirror-btn',
            dataAttr: 'data-tp-mirror-id',
            clearBtnId: 'btn-clear-tp-mirror',
            detailFields: [
              ['Perfil Frontolímbico', 'frontolimbicProfile'],
              ['Eixo HPA & Autonômico', 'hpaAutonomicProfile'],
              ['Clínica & Manejo', 'clinicalAndTherapy'],
            ],
            emptyHint:
              submodule.tpMirrorComparison.emptyHint ||
              'Selecione TP Borderline ou TP Antissocial acima para comparar no 3D.',
          })
        : '';

    const bpdDomainsHtml =
      !isStudyActive && submodule.bpdDomainsComparison
        ? this._renderSelectorPillsBlock(submodule.bpdDomainsComparison, selectedBpdDomainId, {
            panelId: 'inspector-bpd-domains',
            btnClass: 'morpho-bpd-domain-btn',
            dataAttr: 'data-bpd-domain-id',
            clearBtnId: 'btn-clear-bpd-domain',
            detailFields: [
              ['Circuito Neural', 'circuitSummary'],
              ['Expressão Clínica', 'clinicalCorrelate'],
            ],
            emptyHint:
              submodule.bpdDomainsComparison.emptyHint ||
              'Selecione um domínio do TP Borderline acima para destacar suas estruturas e vias no 3D.',
          })
        : '';

    const hpaPathologyHtml =
      !isStudyActive && submodule.hpaPathologyComparison
        ? this._renderSelectorPillsBlock(submodule.hpaPathologyComparison, selectedHpaPathologyId, {
            panelId: 'inspector-hpa-pathology',
            btnClass: 'morpho-hpa-path-btn',
            dataAttr: 'data-hpa-path-id',
            clearBtnId: 'btn-clear-hpa-path',
            detailFields: [
              ['Mecanismo Neuroendócrino', 'mechanism'],
              ['Impacto Comportamental', 'behavioralImpact'],
            ],
            emptyHint:
              submodule.hpaPathologyComparison.emptyHint ||
              'Selecione um perfil neuroendócrino acima para destacar o eixo HPA no 3D.',
          })
        : '';

    const schizoNtHtml =
      !isStudyActive && submodule.neurotransmittersComparison
        ? this._renderSelectorPillsBlock(submodule.neurotransmittersComparison, selectedSchizoNtId, {
            panelId: 'inspector-schizo-nts',
            btnClass: 'morpho-schizo-nt-btn',
            dataAttr: 'data-schizo-nt-id',
            clearBtnId: 'btn-clear-schizo-nt',
            detailFields: [
              ['Ação Sináptica', 'synapticMechanism'],
              ['Disfunção e Clínica', 'dysfunctionClinical'],
            ],
            emptyHint:
              submodule.neurotransmittersComparison.emptyHint ||
              'Selecione um neurotransmissor (DA, Glutamato/NMDA, GABA ou Serotonina 5-HT2A) para ver o efeito sináptico e o circuito no 3D.',
          })
        : '';

    const schizoDimensionsHtml =
      !isStudyActive && submodule.clinicalDimensionsSummary
        ? this._renderClinicalDimensionsBlock(submodule.clinicalDimensionsSummary)
        : '';

    const auditorySimHtml =
      !isStudyActive && submodule.auditorySimulationLink
        ? this._renderAuditorySimulationBlock(submodule.auditorySimulationLink)
        : '';

    const basalSummaryHtml = knowledge
      ? `
        <div class="info-block">
          <h3>Fisiopatologia do Circuito</h3>
          <p>${knowledge.pathophysiology}</p>
        </div>
        <div class="info-block">
          <h3>Correlação Clínica e Farmacológica</h3>
          <p>${knowledge.clinical}</p>
        </div>`
      : '';

    const structuresBlockHtml = `
      <div class="info-block">
        <h3>Estruturas Ativas (${submodule.structures.length})</h3>
        <div class="chip-list">${chips}</div>
      </div>
      <p class="inspector-hint">Passe o mouse ou clique em um chip para destacar e focar no modelo 3D.</p>
    `;

    const lowerContentHtml = activeIntervention
      ? `
        <details class="submodule-base-details">
          <summary>Resumo Basal do Submódulo &amp; Estruturas (${submodule.structures.length})</summary>
          <div class="submodule-base-body">
            ${basalSummaryHtml}
            ${structuresBlockHtml}
          </div>
        </details>`
      : `${basalSummaryHtml}${structuresBlockHtml}`;

    this.rootEl.innerHTML = `
      ${this._renderModeBar({ hasSubmodule: true, isGuidedActive, isStudyActive })}
      <div class="inspector-header">
        <div>
          <span class="pill pill-accent">${problem.title}</span>
          <h2>${submodule.label}</h2>
        </div>
      </div>
      <div class="inspector-body">
        ${anxietyCompareHtml}
        ${hpaBlockHtml}
        ${monoamineHtml}
        ${rewardLimbicHtml}
        ${mousePartyHtml}
        ${nuggetsHtml}
        ${radiographicsHtml}
        ${schizoPathwaysHtml}
        ${aggressionCompareHtml}
        ${tpMirrorHtml}
        ${bpdDomainsHtml}
        ${hpaPathologyHtml}
        ${schizoNtHtml}
        ${schizoDimensionsHtml}
        ${auditorySimHtml}
        ${mriPresetsHtml}
        ${simulatorHtml}
        ${clinicalCardHtml}
        ${substanceCompareHtml}
        ${clusterCompareHtml}
        ${lowerContentHtml}
      </div>
    `;

    this._bindModeBar();
    this._bindInteractiveChips();
    this._bindSimulatorControls();
    this._bindMriPresetsEvents(submodule.mriPresets);
    this._bindMonoamineComparisonEvents(submodule.monoamineComparison, selectedMonoamineId);
    this._bindMousePartyTableEvents(submodule.mousePartyTable, selectedMouseDrugId);
    this._bindNuggetsTimelineEvents(submodule.nuggetsTimeline, selectedNuggetsStageId);
    this._bindRadiographicsPanelEvents(submodule.radiographicsPanel);
    this._bindSelectorPillsEvents(submodule.schizoPathwaysComparison, selectedSchizoPathwayId, {
      btnClass: 'morpho-schizo-pw-btn',
      dataAttr: 'data-schizo-pw-id',
      clearBtnId: 'btn-clear-schizo-pw',
      callback: (item) => this.onSelectSchizoPathway?.(item),
    });
    this._bindSelectorPillsEvents(submodule.aggressionComparison, selectedAggressionTypeId, {
      btnClass: 'morpho-aggression-btn',
      dataAttr: 'data-aggression-id',
      clearBtnId: 'btn-clear-aggression',
      callback: (item) => this.onSelectAggressionType?.(item),
    });
    this._bindSelectorPillsEvents(submodule.tpMirrorComparison, selectedTpMirrorId, {
      btnClass: 'morpho-tp-mirror-btn',
      dataAttr: 'data-tp-mirror-id',
      clearBtnId: 'btn-clear-tp-mirror',
      callback: (item) => this.onSelectTpMirror?.(item),
    });
    this._bindSelectorPillsEvents(submodule.bpdDomainsComparison, selectedBpdDomainId, {
      btnClass: 'morpho-bpd-domain-btn',
      dataAttr: 'data-bpd-domain-id',
      clearBtnId: 'btn-clear-bpd-domain',
      callback: (item) => this.onSelectBpdDomain?.(item),
    });
    this._bindSelectorPillsEvents(submodule.hpaPathologyComparison, selectedHpaPathologyId, {
      btnClass: 'morpho-hpa-path-btn',
      dataAttr: 'data-hpa-path-id',
      clearBtnId: 'btn-clear-hpa-path',
      callback: (item) => this.onSelectHpaPathology?.(item),
    });
    this._bindSelectorPillsEvents(submodule.neurotransmittersComparison, selectedSchizoNtId, {
      btnClass: 'morpho-schizo-nt-btn',
      dataAttr: 'data-schizo-nt-id',
      clearBtnId: 'btn-clear-schizo-nt',
      callback: (item) => this.onSelectSchizoNeurotransmitter?.(item),
    });
    this._bindAnxietyComparisonEvents(
      submodule.anxietySyndromesComparison,
      selectedAnxietySyndromeId
    );
    bindSubstanceComparisonEvents(this.rootEl.querySelector('#inspector-substance-compare'), {
      onSelectSubstance: (substanceId) => {
        if (selectedSubstanceId === substanceId) {
          this.onSelectSubstanceCompare?.(null);
          return;
        }
        const sub = substanceComparison?.substances?.find((s) => s.id === substanceId) || null;
        this.onSelectSubstanceCompare?.(sub);
      },
      onClearSubstance: () => {
        this.onSelectSubstanceCompare?.(null);
      },
    });
    this._bindClusterCompareEvents(clusterComparison, selectedTpId);
  }

  _bindClusterCompareEvents(clusterComparison, selectedTpId) {
    const containerEl = this.rootEl.querySelector('#inspector-cluster-compare');
    if (!containerEl || !clusterComparison) return;
    bindClusterTpEvents(containerEl, {
      onSelectTp: (tpId) => {
        if (selectedTpId === tpId) {
          this.onSelectClusterTp?.(null);
          return;
        }
        const match = findClusterTpById(clusterComparison, tpId);
        this.onSelectClusterTp?.(match?.disorder || null);
      },
      onClearTp: () => {
        this.onSelectClusterTp?.(null);
      },
    });
  }

  showActiveStudy({
    activeProblem,
    activeSubmodule,
    centroids,
    guidedStudy,
    targetSid = null,
    revealed = false,
    ventriclesOnly = false,
    appMode = 'tutoria',
    studySubmode = 'recognize',
    click3dResult = null,
    overrideStructureIds = null,
    morphoSubmode = null,
    selectedCavernousId = null,
  }) {
    const hasSubmodule = Boolean(activeSubmodule);
    const subId = activeSubmodule?.id || 'free';
    const isMorphoSub = Boolean(activeSubmodule?.activeStudyCards);
    const structureIds = Array.isArray(overrideStructureIds) && overrideStructureIds.length > 0
      ? overrideStructureIds
      : activeSubmodule
      ? activeSubmodule.studyPriorityIds || activeSubmodule.structures
      : ventriclesOnly
      ? [...VENTRICULAR_IDS]
      : Object.keys(centroids || {}).filter((k) => k !== 'cortex_glass' && k !== 'brainstem_ref');
    const freeTitle = ventriclesOnly
      ? 'Sistema Ventricular (3 Estruturas)'
      : `Exploração Livre (${structureIds.length} Estruturas)`;

    const stats = getSubmoduleStudyStats(subId, structureIds);
    const pct = stats.total > 0 ? Math.round((stats.masteredCount / stats.total) * 100) : 0;

    const studySub = isMorphoSub
      ? activeSubmodule
      : guidedStudy?.submodules?.[activeSubmodule?.pharmacologySubmoduleId || subId];
    const baseCard = targetSid ? guidedStudy?.baseCards?.[targetSid] : null;
    const subCard = targetSid ? studySub?.activeStudyCards?.[targetSid] : null;

    const cardData = targetSid
      ? {
          promptHint:
            subCard?.promptHint ||
            baseCard?.promptHint ||
            'Observe a localização anatômica e as conexões da estrutura em destaque antes de revelar.',
          anatomicalName:
            subCard?.anatomicalName ||
            baseCard?.anatomicalName ||
            this._getMorphoDisplayName(activeSubmodule, targetSid, centroids),
          clickPrompt:
            subCard?.clickPrompt ||
            `Clique em ${subCard?.anatomicalName || this._getMorphoDisplayName(activeSubmodule, targetSid, centroids)}`,
          physiologicalRole:
            subCard?.physiologicalRole ||
            baseCard?.physiologicalRole ||
            'Estrutura neuroanatômica mapeada no espaço estereotáxico MNI152 2009c.',
          disorderAlteration:
            subCard?.disorderAlteration ||
            (studySub?.preparationNotice
              ? `${studySub.preparationNotice}. Use o modo normal para revisar o resumo geral deste módulo.`
              : 'Participa da modulação corticolímbica e subcortical nos circuitos em saúde mental.'),
          biomarkerOrImaging:
            subCard?.biomarkerOrImaging ||
            'Avaliada por neuroimagem estrutural/funcional em espaço MNI152 2009c.',
          methodologicalNote: subCard?.methodologicalNote || baseCard?.methodologicalNote || null,
        }
      : null;

    const currentStatus = targetSid ? getStructureStudyStatus(subId, targetSid) : null;
    const isClick3d = appMode === 'morpho' && studySubmode === 'click3d';

    const morphoStudyModeBar =
      appMode === 'morpho'
        ? `
        <div class="study-submode-row">
          <span class="control-label">Formato do Estudo</span>
          <div class="segmented-group" id="study-submode-segmented">
            <button type="button" class="seg-btn ${!isClick3d ? 'active' : ''}" data-study-mode="recognize">
              Reconhecer (???)
            </button>
            <button type="button" class="seg-btn ${isClick3d ? 'active' : ''}" data-study-mode="click3d">
              Clique no 3D
            </button>
          </div>
        </div>`
        : '';

    let challengeHtml = '';
    if (!targetSid) {
      challengeHtml = `
        <div class="study-mystery-box">
          <div class="study-mystery-tag">Sem Spoiler Ativo</div>
          <h3>${isClick3d ? 'Desafio: Clique no 3D' : 'Exploração Livre ou Desafio'}</h3>
          <p>
            ${
              isClick3d
                ? 'Clique em <strong>Sortear Próxima Estrutura</strong> abaixo e localize o alvo diretamente no modelo 3D (os rótulos permanecem ocultos).'
                : 'Clique diretamente em qualquer estrutura 3D no cérebro para testá-la, ou clique em <strong>Sortear Próxima Estrutura</strong> para iniciar o desafio sequencial deste módulo.'
            }
          </p>
        </div>
      `;
    } else if (isClick3d) {
      const cStatus = click3dResult?.status || null;
      if (cStatus === 'correct' || cStatus === 'revealed') {
        challengeHtml = `
          <div class="study-revealed-box">
            <div class="click3d-feedback ${cStatus === 'correct' ? 'is-correct' : 'is-revealed'}">
              ${
                cStatus === 'correct'
                  ? `✓ Acertou! Você localizou: <strong>${cardData.anatomicalName}</strong>`
                  : `Localização revelada: <strong>${cardData.anatomicalName}</strong>`
              }
            </div>
            <div class="info-block">
              <h3>Papel / Anatomia</h3>
              <p>${cardData.physiologicalRole}</p>
            </div>
            <div class="info-block info-highlight">
              <h3>Território / Alteração</h3>
              <p>${cardData.disorderAlteration}</p>
            </div>
            <div class="info-block">
              <h3>Correlação / Neuroimagem</h3>
              <p>${cardData.biomarkerOrImaging}</p>
            </div>
            <div class="study-assess-row">
              <button
                type="button"
                id="btn-mark-mastered"
                class="study-assess-btn is-master ${currentStatus === 'dominei' ? 'active' : ''}"
              >
                Dominei ✓
              </button>
              <button
                type="button"
                id="btn-mark-review"
                class="study-assess-btn is-review ${currentStatus === 'revisar' ? 'active' : ''}"
              >
                Revisar depois ↻
              </button>
            </div>
          </div>
        `;
      } else {
        challengeHtml = `
          <div class="study-mystery-box is-interrogating">
            <div class="study-mystery-header">
              <span class="study-mystery-pill">Clique no 3D</span>
              <span class="study-mystery-sub">Rótulos ocultos</span>
            </div>
            <div class="click3d-prompt-box">
              <strong>${cardData.clickPrompt}</strong>
              <p>Clique diretamente sobre a estrutura correspondente no modelo 3D à esquerda.</p>
            </div>
            ${
              cStatus === 'wrong'
                ? `
              <div class="click3d-feedback is-wrong">
                ✕ Você clicou em <strong>${click3dResult.clickedName || 'outra estrutura'}</strong>. Tente novamente no 3D ou revele onde fica.
              </div>`
                : ''
            }
            <button type="button" id="btn-click3d-reveal" class="study-reveal-btn">
              Mostrar Onde Fica
            </button>
          </div>
        `;
      }
    } else if (!revealed) {
      challengeHtml = `
        <div class="study-mystery-box is-interrogating">
          <div class="study-mystery-header">
            <span class="study-mystery-pill">???</span>
            <span class="study-mystery-sub">Qual é esta estrutura?</span>
          </div>
          <div class="study-hint-card">
            <div class="study-hint-label">Dica Clínica (Sem Spoiler)</div>
            <p>${cardData.promptHint}</p>
          </div>
          <button type="button" id="btn-study-reveal" class="study-reveal-btn">
            Revelar Estrutura e Fisiopatologia
          </button>
        </div>
      `;
    } else {
      challengeHtml = `
        <div class="study-revealed-box">
          <div class="study-revealed-top">
            <span class="pill pill-accent">Estrutura Revelada</span>
            <h3>${cardData.anatomicalName}</h3>
          </div>
          <div class="info-block">
            <h3>Papel Fisiológico</h3>
            <p>${cardData.physiologicalRole}</p>
          </div>
          <div class="info-block info-highlight">
            <h3>Alteração no Transtorno</h3>
            <p>${cardData.disorderAlteration}</p>
          </div>
          <div class="info-block">
            <h3>Neuroimagem / Biomarcadores</h3>
            <p>${cardData.biomarkerOrImaging}</p>
          </div>
          ${
            cardData.methodologicalNote
              ? `
            <div class="info-block info-methodology">
              <h3>Parcelização Anatômico-Funcional &amp; Relação com ACC / OFC</h3>
              <p>${cardData.methodologicalNote}</p>
            </div>`
              : ''
          }
          <div class="study-assess-row">
            <button
              type="button"
              id="btn-mark-mastered"
              class="study-assess-btn is-master ${currentStatus === 'dominei' ? 'active' : ''}"
            >
              Dominei ✓
            </button>
            <button
              type="button"
              id="btn-mark-review"
              class="study-assess-btn is-review ${currentStatus === 'revisar' ? 'active' : ''}"
            >
              Revisar depois ↻
            </button>
          </div>
        </div>
      `;
    }

    const maskedChips = structureIds
      .map((sid) => {
        const st = getStructureStudyStatus(subId, sid);
        const isCurrent = sid === targetSid;
        const label =
          isCurrent && revealed
            ? centroids?.[sid]?.name || sid
            : st === 'dominei'
            ? '•••••••• ✓'
            : st === 'revisar'
            ? '•••••••• ↻'
            : '••••••••';
        const statusCls = st === 'dominei' ? 'is-mastered' : st === 'revisar' ? 'is-review' : '';
        return `<button type="button" class="chip-btn study-masked-chip ${statusCls} ${isCurrent ? 'is-current' : ''}" data-study-sid="${sid}">${label}</button>`;
      })
      .join('');

    const maskedCav2dHtml =
      appMode === 'morpho' &&
      activeSubmodule?.id === 'r1_especifico' &&
      morphoSubmode === 'cavernous' &&
      activeSubmodule?.cavernousCoronalSchema &&
      !isClick3d
        ? renderCavernousSinusWidgetHtml(
            activeSubmodule.cavernousCoronalSchema,
            selectedCavernousId,
            {
              isStudyActive: true,
              revealedStudySid: revealed ? targetSid : null,
              compact: true,
            }
          )
        : '';

    this.rootEl.innerHTML = `
      ${this._renderModeBar({ hasSubmodule, isGuidedActive: false, isStudyActive: true })}
      <div class="inspector-header">
        <div>
          <span class="pill pill-study">Estudo Ativo · Sem Spoiler</span>
          <h2>${activeSubmodule ? activeSubmodule.label : freeTitle}</h2>
          ${activeProblem ? `<div class="meta-line">${activeProblem.title}</div>` : ''}
        </div>
      </div>
      <div class="inspector-body">
        ${morphoStudyModeBar}

        <div class="study-progress-card">
          <div class="study-progress-top">
            <span id="study-progress-text">${stats.masteredCount}/${stats.total} estruturas dominadas neste submódulo</span>
            <span class="study-pct">${pct}%</span>
          </div>
          <div class="study-progress-track">
            <div class="study-progress-fill" style="width:${pct}%"></div>
          </div>
          ${
            stats.reviewCount > 0
              ? `<div class="study-review-note">${stats.reviewCount} marcada(s) para revisar depois</div>`
              : ''
          }
          <div class="study-actions-row">
            <button type="button" id="btn-study-random" class="study-primary-btn">
              Sortear Próxima Estrutura
            </button>
            <button type="button" id="btn-study-reset" class="study-reset-btn">
              Resetar Estudo do Módulo
            </button>
          </div>
        </div>

        ${
          studySub?.preparationNotice
            ? `<div class="study-prep-banner">${studySub.preparationNotice} — usando dicas anatômicas gerais.</div>`
            : ''
        }

        ${challengeHtml}
        ${maskedCav2dHtml}

        <div class="info-block">
          <h3>Estruturas do Módulo (Mascaradas)</h3>
          <div class="chip-list">${maskedChips}</div>
        </div>
        ${!activeSubmodule ? this._renderVentricularToggleBtn(ventriclesOnly) : ''}
      </div>
    `;

    this._bindModeBar();
    this._bindVentricularToggle();
    if (maskedCav2dHtml) {
      bindCavernousSinusEvents(this.rootEl.querySelector('#cavernous-sinus-widget'), {
        schema: activeSubmodule.cavernousCoronalSchema,
        selectedItemId: selectedCavernousId,
        isStudyActive: true,
        revealedStudySid: revealed ? targetSid : null,
        onSelectItem: (cavId) => this.onSelectCavernousItem?.(cavId),
      });
    }

    this.rootEl.querySelectorAll('#study-submode-segmented .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onStudyChangeMode?.(btn.dataset.studyMode);
      });
    });
    this.rootEl.querySelector('#btn-click3d-reveal')?.addEventListener('click', () => {
      this.onStudyClick3dReveal?.();
    });
    this.rootEl.querySelector('#btn-study-random')?.addEventListener('click', () => {
      this.onStudyDrawNext?.();
    });
    this.rootEl.querySelector('#btn-study-reset')?.addEventListener('click', () => {
      this.onStudyReset?.();
    });
    this.rootEl.querySelector('#btn-study-reveal')?.addEventListener('click', () => {
      this.onStudyReveal?.();
    });
    this.rootEl.querySelector('#btn-mark-mastered')?.addEventListener('click', () => {
      this.onStudyMarkStatus?.('dominei');
    });
    this.rootEl.querySelector('#btn-mark-review')?.addEventListener('click', () => {
      this.onStudyMarkStatus?.('revisar');
    });
    this.rootEl.querySelectorAll('.study-masked-chip[data-study-sid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onStudyPickChip?.(btn.dataset.studySid);
      });
    });
  }

  showSelection(
    userData,
    activeProblem,
    activeSubmodule,
    centroids,
    {
      isGuidedActive = false,
      isStudyActive = false,
      ventriclesOnly = false,
      guidedStudy = null,
      selectedSubstanceId = null,
      selectedTpId = null,
      interventions = [],
      neurotransmitterDysregulation = [],
      activeIntervention = null,
      isComparingBasal = false,
      resetNotice = null,
      morphoSubmode = 'willis',
      morphoTerritoryRegion = 'all',
      selectedCavernousId = null,
      selectedAnxietySyndromeId = null,
      selectedMonoamineId = null,
      selectedMouseDrugId = null,
      selectedNuggetsStageId = null,
      selectedSchizoPathwayId = null,
      selectedSchizoNtId = null,
      selectedAggressionTypeId = null,
      selectedTpMirrorId = null,
      selectedBpdDomainId = null,
      selectedHpaPathologyId = null,
      activeCameraPreset = null,
      hcpProvenance = null,
      isVideoMode = false,
      morphoRoteiros = null,
    } = {}
  ) {
    this._activeVideoMode = Boolean(isVideoMode);
    if (!userData || (activeSubmodule?.id === 'r1_especifico' && morphoSubmode === 'cavernous' && !isStudyActive)) {
      if (activeProblem && activeSubmodule) {
        this.showSubmoduleSummary(activeProblem, activeSubmodule, centroids, {
          isGuidedActive,
          isStudyActive,
          guidedStudy,
          selectedSubstanceId,
          selectedTpId,
          interventions,
          neurotransmitterDysregulation,
          activeIntervention,
          isComparingBasal,
          resetNotice,
          morphoSubmode,
          morphoTerritoryRegion,
          selectedCavernousId,
          selectedAnxietySyndromeId,
          selectedMonoamineId,
          selectedMouseDrugId,
          selectedNuggetsStageId,
          selectedSchizoPathwayId,
          selectedSchizoNtId,
          selectedAggressionTypeId,
          selectedTpMirrorId,
          selectedBpdDomainId,
          selectedHpaPathologyId,
          activeCameraPreset,
          selectedStructureUserData: userData,
          hcpProvenance,
        });
      } else {
        this.showFreeOverview(centroids, { isGuidedActive, isStudyActive, ventriclesOnly });
      }
      return;
    }

    if (
      activeSubmodule?.id === 'r1_especifico' ||
      activeSubmodule?.id === 'r2_especifico' ||
      activeSubmodule?.id === 'r3_especifico' ||
      activeSubmodule?.id === 'r4_especifico' ||
      activeSubmodule?.id === 'r5_especifico'
    ) {
      const catalogItem = this._findMorphoCatalogItem(activeSubmodule, userData.id);
      if (catalogItem) {
        this._renderMorphoVesselOrTerritoryCard(
          userData,
          activeProblem,
          activeSubmodule,
          catalogItem,
          centroids,
          { isGuidedActive, isStudyActive, selectedCavernousId, hcpProvenance }
        );
        return;
      }
    }

    if (userData.kind === 'tract') {
      const r5EspSub = (morphoRoteiros?.roteiros || [])
        .flatMap((r) => r.submodules || [])
        .find((s) => s.id === 'r5_especifico') || null;
      const tractCatalogItem = r5EspSub ? this._findMorphoCatalogItem(r5EspSub, userData.id) : null;
      if (tractCatalogItem) {
        this._renderMorphoVesselOrTerritoryCard(
          userData,
          activeProblem,
          r5EspSub,
          tractCatalogItem,
          centroids,
          { isGuidedActive, isStudyActive, hcpProvenance }
        );
        return;
      }
      const provHtml = this._renderHcp1065ProvenanceBox(hcpProvenance, isStudyActive);
      this.rootEl.innerHTML = `
        ${this._renderModeBar({ hasSubmodule: Boolean(activeSubmodule), isGuidedActive, isStudyActive })}
        <div class="inspector-header">
          <div>
            <div class="pill-row">
              <span class="pill pill-accent">Tractografia HCP1065 (DTI-RGB)</span>
              <span class="pill pill-neutral">MNI152 2009c</span>
            </div>
            <h2>${userData.name}</h2>
          </div>
        </div>
        <div class="inspector-body">
          <div class="info-block info-highlight">
            <h3>Feixe Populacional HCP1065</h3>
            <p>${userData.description || 'Trato de substância branca do atlas populacional HCP1065 em espaço MNI152 2009c. Selecione Modo Morfo → Roteiro 5 → Específico do Roteiro → Tractografia HCP1065 para detalhes completos.'}</p>
          </div>
          ${provHtml}
        </div>
      `;
      this._bindModeBar();
      return;
    }

    if (userData.kind === 'vascular') {
      this.rootEl.innerHTML = `
        ${this._renderModeBar({ hasSubmodule: Boolean(activeSubmodule), isGuidedActive, isStudyActive })}
        <div class="inspector-header">
          <div>
            <span class="pill pill-accent">Vascularização Encefálica</span>
            <h2>${userData.name}</h2>
          </div>
        </div>
        <div class="inspector-body">
          <div class="info-block">
            <h3>Identificação Anatômica</h3>
            <p>Estrutura vascular calibrada no espaço estereotáxico MNI152 2009c. Selecione <strong>Modo Morfo → Roteiro 1 → Específico do Roteiro</strong> para acessar fichas detalhadas e o Estudo Ativo.</p>
          </div>
        </div>
      `;
      this._bindModeBar();
      return;
    }

    const hasSubmodule = Boolean(activeSubmodule);
    const subSubstanceComparison =
      activeSubmodule?.id === 'recompensa_craving'
        ? guidedStudy?.submodules?.recompensa_craving?.substanceComparison || null
        : null;
    const mousePartyCompactHtml = subSubstanceComparison
      ? renderMousePartyCompactBtn(subSubstanceComparison)
      : '';
    const activeDrugBarHtml =
      hasSubmodule && activeIntervention
        ? `
          <div class="active-drug-context-bar">
            <span>Intervenção: <strong>${activeIntervention.name}</strong></span>
            <button type="button" id="btn-back-to-drug" class="mini-btn">← Ver Card do Fármaco</button>
          </div>`
        : '';

    if (userData.kind === 'pathway') {
      const data = getPathwayInspectionData(userData, activeSubmodule, centroids);
      const nodesHtml = data.nodes
        .map((n, i) => {
          const arrow = i < data.nodes.length - 1 ? '<span class="node-arrow">→</span>' : '';
          return `<button type="button" class="chip-btn" data-sid="${n.id}">${n.name}</button>${arrow}`;
        })
        .join('');

      this.rootEl.innerHTML = `
        ${this._renderModeBar({ hasSubmodule, isGuidedActive, isStudyActive })}
        <div class="inspector-header">
          <div>
            <div class="pill-row">
              <span class="pill" style="background:${data.colorHex}22; color:${data.colorHex}; border-color:${data.colorHex}66;">
                ${data.subtitle}
              </span>
              <span class="activity-badge ${data.activityMeta.cssClass}">${data.activityMeta.badge}</span>
            </div>
            <h2>${data.title}</h2>
            <div class="meta-line">${data.hemisphere}</div>
          </div>
        </div>
        <div class="inspector-body">
          ${activeDrugBarHtml}
          <div class="pathway-isolation-bar">
            <span>Circuito isolado: exibindo apenas esta via e suas <strong>${data.nodes.length}</strong> estruturas conectadas.</span>
            <button type="button" id="btn-clear-pathway-isolation" class="mini-btn">↺ Mostrar Todas</button>
          </div>
          <div class="info-block">
            <h3>Trajeto Sináptico (Direção das Partículas)</h3>
            <div class="chip-list">${nodesHtml}</div>
          </div>
          ${
            data.submoduleContext
              ? `
            <div class="info-block">
              <h3>Contexto Fisiopatológico — ${data.submoduleContext.label}</h3>
              <p>${data.submoduleContext.pathophysiology}</p>
            </div>
            <div class="info-block">
              <h3>Correlação Clínica &amp; Farmacológica</h3>
              <p>${data.submoduleContext.clinical}</p>
            </div>`
              : ''
          }
          ${mousePartyCompactHtml}
        </div>
      `;

      this.rootEl.querySelector('#btn-clear-pathway-isolation')?.addEventListener('click', () => {
        this.onClearPathwaySelection?.();
      });
      this._bindModeBar();
      this._bindInteractiveChips();
      this._bindSimulatorControls();
      return;
    }

    // Structure inspection
    const data = getStructureInspectionData(userData, activeSubmodule);
    const displayTitle = this._getMorphoDisplayName(activeSubmodule, userData.id, centroids) || data.title;
    const pharmaSubId = activeSubmodule?.pharmacologySubmoduleId || activeSubmodule?.id;
    const subCard = hasSubmodule
      ? activeSubmodule?.activeStudyCards?.[userData.id] ||
        guidedStudy?.submodules?.[pharmaSubId]?.activeStudyCards?.[userData.id] ||
        null
      : null;
    const disorderShort = getShortDisorderTitle(activeSubmodule);
    const disorderRoleHeading = getDisorderRoleHeading(activeSubmodule);
    const disorderExampleSublabel = getDisorderExampleSublabel(activeSubmodule);

    let clinicalOrDisorderHtml = '';
    if (!hasSubmodule) {
      clinicalOrDisorderHtml = `
        <div class="info-block">
          <h3>Relevância Psiquiátrica Geral</h3>
          <p>${data.clinical}</p>
        </div>
      `;
    } else if (
      subCard?.alteration &&
      subCard?.everydayExample &&
      subCard?.clinicalSymptoms &&
      subCard?.mediatorsAndFindings
    ) {
      clinicalOrDisorderHtml = `
        <div class="info-block info-highlight disorder-role-card">
          <h3>${disorderRoleHeading}</h3>
          <div class="disorder-subblock">
            <div class="disorder-sublabel">O que muda aqui</div>
            <p>${subCard.alteration}</p>
          </div>
          <div class="disorder-subblock disorder-subblock-example">
            <div class="disorder-sublabel">${disorderExampleSublabel}</div>
            <p>${subCard.everydayExample}</p>
          </div>
          <div class="disorder-subblock">
            <div class="disorder-sublabel">Como aparece na consulta (Sintomas)</div>
            <p>${subCard.clinicalSymptoms}</p>
          </div>
          <div class="disorder-subblock">
            <div class="disorder-sublabel">Mediadores e Achados</div>
            <p>${subCard.mediatorsAndFindings}</p>
          </div>
        </div>
      `;
    } else {
      const altText =
        subCard?.disorderAlteration ||
        data.submoduleContext?.pathophysiology ||
        'Participa da rede neurocircuitária alterada neste transtorno.';
      const bioText =
        subCard?.biomarkerOrImaging ||
        data.submoduleContext?.clinical ||
        'Alterações descritas em estudos de neuroimagem multimodal.';
      clinicalOrDisorderHtml = `
        <div class="info-block info-highlight disorder-role-card">
          <h3>Papel em ${disorderShort}</h3>
          <div class="disorder-subblock">
            <div class="disorder-sublabel">Alteração neste Transtorno</div>
            <p>${altText}</p>
          </div>
          <div class="disorder-subblock">
            <div class="disorder-sublabel">Mediadores, Clínica e Achados</div>
            <p>${bioText}</p>
          </div>
        </div>
      `;
    }

    const pathwaysHtml =
      data.participatingPathways.length > 0
        ? `
          <div class="info-block">
            <h3>Vias Conectadas neste Submódulo</h3>
            <div class="chip-list">
              ${data.participatingPathways
                .map((pw) => {
                  const idx = activeSubmodule.pathways.indexOf(pw);
                  return `<button type="button" class="chip-btn" data-pidx="${idx}">${pw.name}</button>`;
                })
                .join('')}
            </div>
          </div>`
        : '';

    const subClusterComparison =
      !isStudyActive &&
      (activeSubmodule?.id === 'outros_tp' || activeSubmodule?.enableClusterTpSelector)
        ? guidedStudy?.submodules?.[activeSubmodule.id]?.clusterComparison ||
          guidedStudy?.submodules?.outros_tp?.clusterComparison ||
          null
        : null;
    const clusterCompareAboveHtml = subClusterComparison
      ? `
        <div class="info-block cluster-compare-panel is-above-structure" id="inspector-cluster-compare">
          <h3>Comparador dos 9 TP (Clusters A, B e C)</h3>
          ${renderClusterTpSelectorHtml(subClusterComparison, selectedTpId, {
            showClearBtn: Boolean(selectedTpId),
            fallbackFirst: false,
            includeMethodologicalNote: true,
          })}
        </div>
      `
      : '';

    this.rootEl.innerHTML = `
      ${this._renderModeBar({ hasSubmodule, isGuidedActive, isStudyActive })}
      <div class="inspector-header">
        <div>
          <span class="pill pill-accent">${data.subtitle}</span>
          <h2>${displayTitle}</h2>
          <div class="meta-line">${data.hemisphere} · Atlas: <strong>${data.atlas}</strong></div>
        </div>
      </div>
      <div class="inspector-body">
        ${activeDrugBarHtml}
        <div class="info-block">
          <h3>Função Fisiológica Normal</h3>
          <p>${data.summary}</p>
        </div>
        ${clusterCompareAboveHtml}
        ${clinicalOrDisorderHtml}
        ${
          data.methodologicalNote
            ? `
          <div class="info-block info-methodology">
            <h3>Parcelização Anatômico-Funcional &amp; Relação com ACC / OFC</h3>
            <p>${data.methodologicalNote}</p>
          </div>`
            : ''
        }
        ${pathwaysHtml}
        ${mousePartyCompactHtml}
        ${!hasSubmodule ? this._renderVentricularToggleBtn(ventriclesOnly) : ''}
      </div>
    `;

    this._bindModeBar();
    this._bindInteractiveChips();
    this._bindVentricularToggle();
    this._bindSimulatorControls();
    this._bindClusterCompareEvents(subClusterComparison, selectedTpId);
  }
}
