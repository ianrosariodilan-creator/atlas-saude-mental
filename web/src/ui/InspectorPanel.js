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
    this._isDysregOpen = true;

    this.showFreeOverview(null);
  }

  _renderModeBar({ hasSubmodule = false, isGuidedActive = false, isStudyActive = false } = {}) {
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
    } = {}
  ) {
    const knowledge = SUBMODULE_KNOWLEDGE[submodule.id];
    const chips = submodule.structures
      .map((sid) => {
        const name = centroids?.[sid]?.name || sid;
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

    const clusterComparison = guidedStudy?.submodules?.[submodule.id]?.clusterComparison || null;
    const clusterCompareHtml =
      submodule.id === 'outros_tp' && clusterComparison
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
  }) {
    const hasSubmodule = Boolean(activeSubmodule);
    const subId = activeSubmodule?.id || 'free';
    const structureIds = activeSubmodule
      ? activeSubmodule.structures
      : ventriclesOnly
      ? [...VENTRICULAR_IDS]
      : Object.keys(centroids || {}).filter((k) => k !== 'cortex_glass' && k !== 'brainstem_ref');
    const freeTitle = ventriclesOnly
      ? 'Sistema Ventricular (3 Estruturas)'
      : `Exploração Livre (${structureIds.length} Estruturas)`;

    const stats = getSubmoduleStudyStats(subId, structureIds);
    const pct = stats.total > 0 ? Math.round((stats.masteredCount / stats.total) * 100) : 0;

    const studySub = guidedStudy?.submodules?.[subId];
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
            centroids?.[targetSid]?.name ||
            targetSid,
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

    let challengeHtml = '';
    if (!targetSid) {
      challengeHtml = `
        <div class="study-mystery-box">
          <div class="study-mystery-tag">Sem Spoiler Ativo</div>
          <h3>Exploração Livre ou Desafio</h3>
          <p>
            Clique diretamente em qualquer estrutura 3D no cérebro para testá-la, ou clique em
            <strong>Sortear Próxima Estrutura</strong> para iniciar o desafio sequencial deste módulo.
          </p>
        </div>
      `;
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

        <div class="info-block">
          <h3>Estruturas do Módulo (Mascaradas)</h3>
          <div class="chip-list">${maskedChips}</div>
        </div>
        ${!activeSubmodule ? this._renderVentricularToggleBtn(ventriclesOnly) : ''}
      </div>
    `;

    this._bindModeBar();
    this._bindVentricularToggle();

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
    } = {}
  ) {
    if (!userData) {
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
        });
      } else {
        this.showFreeOverview(centroids, { isGuidedActive, isStudyActive, ventriclesOnly });
      }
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
    const subCard = hasSubmodule
      ? guidedStudy?.submodules?.[activeSubmodule.id]?.activeStudyCards?.[userData.id] || null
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
      activeSubmodule?.id === 'outros_tp'
        ? guidedStudy?.submodules?.outros_tp?.clusterComparison || null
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
          <h2>${data.title}</h2>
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
