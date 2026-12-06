import { resolveAsset } from '../utils/assets.js';
import {
  finalizeMorphoExamAttempt,
  getMorphoExamAttempt,
  getMorphoFlaggedQuestionIds,
  getMorphoFlashcardFlaggedAbks,
  getMorphoFlashcardWrongAbks,
  getMorphoWrongQuestionIds,
  isMorphoFlashcardFlagged,
  isMorphoQuestionFlagged,
  recordMorphoFlashcardOutcome,
  recordMorphoQuestionAnswer,
  resetMorphoExamAttempt,
  setMorphoExamCurrentIndex,
  syncMorphoDatasetVersion,
  toggleMorphoExamEliminatedOption,
  toggleMorphoFlashcardFlag,
  toggleMorphoQuestionFlag,
} from '../utils/studyProgress.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatParagraphsHtml(text) {
  return String(text || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join('');
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sanitizeHintRole(roleText, st) {
  let cleaned = String(roleText || '');
  const stopWords = new Set([
    'do',
    'da',
    'de',
    'dos',
    'das',
    'no',
    'na',
    'em',
    'e',
    'ou',
    'para',
    'parte',
    'giro',
    'lobo',
  ]);
  const tokens = [
    st.abk,
    ...String(st.namePt || '')
      .replace(/[()/,]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !stopWords.has(w.toLowerCase())),
  ];
  for (const tok of tokens) {
    if (!tok) continue;
    const esc = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleaned = cleaned.replace(new RegExp(`\\b${esc}\\w*`, 'gi'), '[estrutura]');
  }
  return cleaned;
}

export class MorphoPracticeOverlay {
  constructor(rootEl, { onProgressChanged, onClose } = {}) {
    this.rootEl = rootEl;
    this.onProgressChanged = onProgressChanged;
    this.onClose = onClose;

    this.slicesAtlas = null;
    this.simuladosBank = null;
    this.slicesById = new Map();
    this.questionById = new Map();

    this.isOpen = false;
    this.activeTab = 'simulados'; // 'simulados' | 'fc_identify' | 'fc_pinquiz'
    this.activeRoteiroId = null;

    // Simulados state
    this.simMode = 'hub'; // 'hub' | 'runner' | 'results'
    this.scopeFilter = 'all';
    this.session = null;
    this.resultsFilter = 'all';

    // Slice viewer shared options
    this.sliceViewMode = 'both'; // 'photo' | 'diagram' | 'both'
    this.sliceZoom = false;
    this.bilateral = true;

    // Flashcards state (shared filters + per-tab deck state)
    this.fcDisorderIds = new Set();
    this.fcDeckSource = 'all'; // 'all' | 'wrong' | 'flagged'
    this.fcOnlyGabarito = false;
    this.fcShowCodeInPin = true;
    this.fcDeck = [];
    this.fcIndex = 0;
    this.fcHits = 0;
    this.fcMisses = 0;
    this.fcStreak = 0;
    this.fcRevealed = false;
    this.fcHintShown = false;
    this.fcHadMiss = false;
    this.fcWrongPinKeys = new Set();
    this.fcPinFeedback = null;

    this._onKeyDown = (e) => {
      if (!this.isOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
        return;
      }
      if (e.code === 'Space' && this.activeTab === 'fc_identify') {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        const card = this._getActiveFlashcard();
        if (card && !this.fcRevealed) {
          e.preventDefault();
          this.fcRevealed = true;
          this._render({ preserveBodyScroll: true });
        }
      }
    };
    document.addEventListener('keydown', this._onKeyDown);
  }

  setData({ slicesAtlas = null, simuladosBank = null } = {}) {
    this.slicesAtlas = slicesAtlas;
    this.simuladosBank = simuladosBank;

    this.slicesById.clear();
    for (const sl of slicesAtlas?.slices || []) {
      this.slicesById.set(sl.id, sl);
    }

    if (this.fcDisorderIds.size === 0 && slicesAtlas?.disorders) {
      const defaults = slicesAtlas.disorders
        .filter((d) => d.group === 'prova')
        .map((d) => d.id);
      this.fcDisorderIds = new Set(
        defaults.length > 0 ? defaults : slicesAtlas.disorders.map((d) => d.id)
      );
    }

    this.questionById.clear();
    for (const rot of simuladosBank?.roteiros || []) {
      for (const q of rot.questions || []) {
        const qid = q.id || `morfo_${rot.id}_q${q.number}`;
        q.id = qid;
        this.questionById.set(qid, { question: q, roteiro: rot });
      }
    }

    if (simuladosBank?.meta?.datasetVersion) {
      syncMorphoDatasetVersion(simuladosBank.meta.datasetVersion);
    }

    if (this.isOpen) {
      if (this.activeTab !== 'simulados' && this.fcDeck.length === 0) {
        this._buildFlashcardDeck(false);
      }
      this._render();
    }
  }

  refreshIfOpen() {
    if (this.isOpen) {
      this._render({ preserveBodyScroll: true });
    }
  }

  open({ activeRoteiroId = null, initialTab = 'simulados' } = {}) {
    this.activeRoteiroId = activeRoteiroId || null;
    this.scopeFilter = activeRoteiroId || 'all';
    this.activeTab = ['simulados', 'fc_identify', 'fc_pinquiz'].includes(initialTab)
      ? initialTab
      : 'simulados';
    if (this.activeTab === 'simulados') {
      this.simMode = 'hub';
      this.session = null;
    } else {
      this._buildFlashcardDeck(false);
    }
    this.isOpen = true;
    this.rootEl.hidden = false;
    this._render({ resetBodyScroll: true });
  }

  close() {
    if (!this.isOpen && this.rootEl.hidden) return;
    this.isOpen = false;
    this.session = null;
    this.rootEl.hidden = true;
    this.rootEl.innerHTML = '';
    this.onClose?.();
  }

  dispose() {
    document.removeEventListener('keydown', this._onKeyDown);
    this.isOpen = false;
    this.session = null;
    this.rootEl.hidden = true;
    this.rootEl.innerHTML = '';
  }

  // ---------------------------------------------------------------------------
  // Simulados helpers
  // ---------------------------------------------------------------------------

  _getSessionAnswers() {
    if (!this.session) return {};
    if (this.session.type === 'exam') {
      return getMorphoExamAttempt(this.session.id).answers;
    }
    return this.session.answers;
  }

  _getSessionEliminated() {
    if (!this.session) return {};
    if (this.session.type === 'exam') {
      return getMorphoExamAttempt(this.session.id).eliminated;
    }
    return this.session.eliminated;
  }

  _isQuestionCorrect(q, ans) {
    if (!q || !ans) return false;
    if (q.type === 'mental') return ans === 'MENTAL_HIT';
    return ans === q.correctOption;
  }

  _getRoteiroMeta(rotId) {
    return (this.simuladosBank?.roteiros || []).find((r) => r.id === rotId) || null;
  }

  _filterQuestionIdsByScope(qids, scopeId) {
    const out = [];
    for (const qid of qids) {
      const entry = this.questionById.get(qid);
      if (!entry) continue;
      if (scopeId !== 'all' && entry.roteiro.id !== scopeId) continue;
      out.push(entry);
    }
    return out;
  }

  _startRegularExam(rotId, { restart = false, initialIndex = null } = {}) {
    const rot = this._getRoteiroMeta(rotId);
    if (!rot) return;
    if (restart) {
      resetMorphoExamAttempt(rot.id);
      this.onProgressChanged?.();
    }
    const attempt = getMorphoExamAttempt(rot.id);
    const total = rot.questions.length;
    const rawIdx = initialIndex !== null ? initialIndex : attempt.currentIndex;
    const safeIdx = Math.max(0, Math.min(Math.max(0, total - 1), rawIdx));

    this.session = {
      type: 'exam',
      id: rot.id,
      title: rot.title,
      subtitle: rot.subtitle || rot.shortTitle,
      roteiro: rot,
      questions: rot.questions,
      removedFromWrongIds: new Set(),
      mentalRevealedIds: new Set(),
      currentIndex: safeIdx,
    };
    this.activeTab = 'simulados';
    this.simMode = 'runner';
    this._render({ resetBodyScroll: true });
  }

  _startSimuladao() {
    const roteiros = this.simuladosBank?.roteiros || [];
    if (roteiros.length === 0) return;
    const picked = [];
    for (const rot of roteiros) {
      const shuffled = shuffleArray(rot.questions || []);
      picked.push(...shuffled.slice(0, 4));
    }
    const questions = shuffleArray(picked);
    this._startDynamicSession({
      type: 'simuladao',
      title: '🎲 Simuladão Embaralhado (5 Roteiros)',
      subtitle: '20 questões sorteadas e embaralhadas dos 5 roteiros (objetivas A–D e mentais).',
      questions,
    });
  }

  _startDynamicSession({ type, title, subtitle, questions, sourceExamId = null }) {
    if (!questions || questions.length === 0) return;
    this.session = {
      type,
      id: type,
      title,
      subtitle,
      sourceExamId,
      questions,
      answers: {},
      eliminated: {},
      removedFromWrongIds: new Set(),
      mentalRevealedIds: new Set(),
      currentIndex: 0,
    };
    this.activeTab = 'simulados';
    this.simMode = 'runner';
    this._render({ resetBodyScroll: true });
  }

  _goToQuestion(idx) {
    if (!this.session) return;
    const clamped = Math.max(0, Math.min(this.session.questions.length - 1, idx));
    this.session.currentIndex = clamped;
    if (this.session.type === 'exam') {
      setMorphoExamCurrentIndex(this.session.id, clamped);
    }
    this._render({ resetBodyScroll: true });
  }

  _toggleEliminated(question, letter) {
    if (!this.session || !question || question.type === 'mental') return;
    const answers = this._getSessionAnswers();
    if (answers[question.id]) return;

    const norm = String(letter).toUpperCase();
    if (this.session.type === 'exam') {
      toggleMorphoExamEliminatedOption(this.session.id, question.id, norm);
    } else {
      const prev = this.session.eliminated[question.id] || [];
      const idx = prev.indexOf(norm);
      if (idx >= 0) prev.splice(idx, 1);
      else prev.push(norm);
      this.session.eliminated[question.id] = prev;
    }
    this._render({ preserveBodyScroll: true });
  }

  _recordAnswer(question, answerValue, isCorrect) {
    if (!this.session || !question) return;
    const answers = this._getSessionAnswers();
    if (answers[question.id]) return;

    const norm = String(answerValue).toUpperCase();
    const isDynamic = this.session.type !== 'exam';
    if (isDynamic) {
      this.session.answers[question.id] = norm;
    }

    const res = recordMorphoQuestionAnswer({
      examId: this.session.type === 'exam' ? this.session.id : null,
      questionId: question.id,
      answerValue: norm,
      isCorrect,
      isDynamicSession: isDynamic,
      removeWrongOnCorrect: true,
    });

    if (res.removedFromWrong) {
      this.session.removedFromWrongIds.add(question.id);
    }
    this.onProgressChanged?.();
    this._render({ preserveBodyScroll: true });
  }

  _finishSession() {
    if (!this.session) return;
    if (this.session.type === 'exam') {
      finalizeMorphoExamAttempt(this.session.id, this.session.questions);
      this.onProgressChanged?.();
    }
    this.resultsFilter = 'all';
    this.simMode = 'results';
    this._render({ resetBodyScroll: true });
  }

  // ---------------------------------------------------------------------------
  // Flashcards helpers
  // ---------------------------------------------------------------------------

  _pickSliceForStructure(abk, matchingDisorders) {
    const st = this.slicesAtlas?.structures?.[abk];
    if (!st || !Array.isArray(st.plates) || st.plates.length === 0) return 6;
    const preferred = st.plates.filter((p) => p >= 4 && p <= 9);
    const pool = preferred.length > 0 ? preferred : st.plates;
    const hasBorderlineCg =
      abk === 'CG' && matchingDisorders.some((m) => m.disorderId === 'borderline');
    if (hasBorderlineCg) {
      const cgAnt = pool.filter((p) => p >= 5 && p <= 7);
      if (cgAnt.length > 0) return cgAnt[Math.floor(Math.random() * cgAnt.length)];
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  _getAllFlashcardEntriesByAbk() {
    const byAbk = new Map();
    for (const d of this.slicesAtlas?.disorders || []) {
      for (const item of d.structures || []) {
        if (!byAbk.has(item.abk)) {
          byAbk.set(item.abk, []);
        }
        byAbk.get(item.abk).push({
          disorderId: d.id,
          shortName: d.shortName,
          color: d.color,
          isExamHighlight: Boolean(item.isExamHighlight),
          role: item.role,
        });
      }
    }
    return byAbk;
  }

  _buildFlashcardDeck(resetScores = false) {
    if (resetScores) {
      this.fcHits = 0;
      this.fcMisses = 0;
      this.fcStreak = 0;
    }
    if (!this.slicesAtlas) {
      this.fcDeck = [];
      return;
    }

    const wrongSet = new Set(getMorphoFlashcardWrongAbks());
    const flaggedSet = new Set(getMorphoFlashcardFlaggedAbks());
    const allByAbk = this._getAllFlashcardEntriesByAbk();

    const byAbk = new Map();
    for (const d of this.slicesAtlas.disorders || []) {
      if (!this.fcDisorderIds.has(d.id)) continue;
      for (const item of d.structures || []) {
        if (this.fcOnlyGabarito && !item.isExamHighlight) continue;
        if (!byAbk.has(item.abk)) {
          byAbk.set(item.abk, []);
        }
        byAbk.get(item.abk).push({
          disorderId: d.id,
          shortName: d.shortName,
          color: d.color,
          isExamHighlight: Boolean(item.isExamHighlight),
          role: item.role,
        });
      }
    }

    const cards = [];
    for (const [abk, disordersMatching] of byAbk.entries()) {
      if (this.fcDeckSource === 'wrong' && !wrongSet.has(abk)) continue;
      if (this.fcDeckSource === 'flagged' && !flaggedSet.has(abk)) continue;
      cards.push({
        abk,
        sliceId: this._pickSliceForStructure(abk, disordersMatching),
        disordersMatching,
      });
    }

    // Also store global counts matching deck source regardless of disorder filter
    this._allWrongFcCount = [...wrongSet].filter((abk) => allByAbk.has(abk)).length;
    this._allFlaggedFcCount = [...flaggedSet].filter((abk) => allByAbk.has(abk)).length;

    this.fcDeck = shuffleArray(cards);
    this.fcIndex = 0;
    this._resetCurrentFlashcardState();
  }

  _resetCurrentFlashcardState() {
    this.fcRevealed = false;
    this.fcHintShown = false;
    this.fcHadMiss = false;
    this.fcWrongPinKeys = new Set();
    this.fcPinFeedback = null;
  }

  _getActiveFlashcard() {
    if (!this.fcDeck.length) return null;
    return this.fcDeck[this.fcIndex] || null;
  }

  _advanceFlashcard(delta = 1) {
    if (!this.fcDeck.length) return;
    if (delta < 0) {
      this.fcIndex = Math.max(0, this.fcIndex - 1);
    } else if (this.fcIndex + 1 < this.fcDeck.length) {
      this.fcIndex += 1;
    } else {
      this._buildFlashcardDeck(false);
    }
    this._resetCurrentFlashcardState();
    this._render({ preserveBodyScroll: true });
  }

  _handlePinClick(clickedAbk, pinIdx) {
    if (this.activeTab !== 'fc_pinquiz' || this.fcRevealed) return;
    const card = this._getActiveFlashcard();
    if (!card) return;
    const clickedSt = this.slicesAtlas?.structures?.[clickedAbk];
    if (!clickedSt) return;

    if (clickedAbk === card.abk) {
      if (!this.fcHadMiss) {
        this.fcHits += 1;
        this.fcStreak += 1;
        recordMorphoFlashcardOutcome(card.abk, true);
        this.onProgressChanged?.();
      }
      this.fcRevealed = true;
      this.fcPinFeedback = {
        type: 'correct',
        text: `Correto! ${clickedSt.abk} — ${clickedSt.namePt} (${clickedSt.nameEn}).`,
      };
    } else {
      if (!this.fcHadMiss) {
        this.fcHadMiss = true;
        this.fcMisses += 1;
        this.fcStreak = 0;
        recordMorphoFlashcardOutcome(card.abk, false);
        this.onProgressChanged?.();
      }
      this.fcWrongPinKeys.add(`${clickedAbk}:${pinIdx}`);
      this.fcPinFeedback = {
        type: 'wrong',
        text: `Você clicou em: ${clickedSt.abk} — ${clickedSt.namePt}. Tente outra bolinha!`,
      };
    }
    this._render({ preserveBodyScroll: true });
  }

  // ---------------------------------------------------------------------------
  // Shared Axial Slice Viewer Rendering
  // ---------------------------------------------------------------------------

  _renderSlicePaneHtml({
    sliceId,
    targetAbk,
    revealed = false,
    pinMode = false,
    captionText = '',
  }) {
    const sl = this.slicesById.get(sliceId) || (this.slicesAtlas?.slices || [])[0];
    if (!sl) {
      return '<div class="morpho-slice-pane"><p class="empty-msg">Corte axial indisponível.</p></div>';
    }

    const arrowUrl = resolveAsset('morpho_slices/arrow.png');
    const buildMarkersHtml = (coordKey) => {
      if (pinMode) {
        let html = '';
        for (const [code, pts] of Object.entries(sl.markers || {})) {
          pts.forEach((pt, idx) => {
            const key = `${code}:${idx}`;
            let cls = 'morpho-pin-dot';
            if (revealed && code === targetAbk) cls += ' is-pin-correct';
            else if (this.fcWrongPinKeys.has(key)) cls += ' is-pin-wrong';
            html += `<button type="button" class="${cls}" data-pin-abk="${escapeHtml(code)}" data-pin-idx="${idx}" style="left:${pt[coordKey]}%;top:${pt.yPct}%" aria-label="Marcador anatômico"></button>`;
          });
        }
        if (revealed && targetAbk && sl.markers?.[targetAbk]) {
          const pts = sl.markers[targetAbk];
          const showPts = this.bilateral ? pts : pts.slice(0, 1);
          for (const pt of showPts) {
            html += `<div class="morpho-arrow-marker" style="left:${pt[coordKey]}%;top:${pt.yPct}%"><img src="${arrowUrl}" alt="" /><span class="morpho-arrow-tag">${escapeHtml(targetAbk)}</span></div>`;
          }
        }
        return html;
      }

      const pts = (targetAbk && sl.markers?.[targetAbk]) || [];
      const showPts = this.bilateral ? pts : pts.slice(0, 1);
      return showPts
        .map(
          (pt) =>
            `<div class="morpho-arrow-marker" style="left:${pt[coordKey]}%;top:${pt.yPct}%"><img src="${arrowUrl}" alt="" />${
              revealed && targetAbk
                ? `<span class="morpho-arrow-tag">${escapeHtml(targetAbk)}</span>`
                : ''
            }</div>`
        )
        .join('');
    };

    const showPhoto = this.sliceViewMode === 'photo' || this.sliceViewMode === 'both';
    const showDiagram = this.sliceViewMode === 'diagram' || this.sliceViewMode === 'both';
    const photoUrl = resolveAsset(sl.photo);
    const diagramUrl = resolveAsset(sl.diagram);

    return `
      <div class="morpho-slice-pane">
        <div class="morpho-slice-toolbar">
          <span class="morpho-slice-title-badge">${escapeHtml(sl.title || sl.label)}</span>
          <div class="morpho-slice-view-pills" role="group" aria-label="Visualização do Corte">
            <button type="button" class="morpho-mini-seg ${this.sliceViewMode === 'photo' ? 'is-active' : ''}" data-sview="photo">Foto Real</button>
            <button type="button" class="morpho-mini-seg ${this.sliceViewMode === 'both' ? 'is-active' : ''}" data-sview="both">Foto + Esquema</button>
            <button type="button" class="morpho-mini-seg ${this.sliceViewMode === 'diagram' ? 'is-active' : ''}" data-sview="diagram">Esquema</button>
          </div>
          <div class="morpho-slice-extra-btns">
            <button type="button" class="morpho-mini-seg ${this.bilateral ? 'is-active' : ''}" id="btn-morpho-bilateral" title="Mostrar nos dois hemisférios">E/D</button>
            <button type="button" class="morpho-mini-seg ${this.sliceZoom ? 'is-active' : ''}" id="btn-morpho-zoom">${this.sliceZoom ? '🔍 100%' : '🔍 Ampliar'}</button>
          </div>
        </div>

        <div class="morpho-slice-viewport ${this.sliceZoom ? 'is-zoomed' : ''}">
          <div class="morpho-slice-panels ${this.sliceViewMode === 'both' && !this.sliceZoom ? 'is-two-cols' : 'is-one-col'}">
            ${
              showPhoto
                ? `
              <figure class="morpho-slice-card">
                <figcaption>Fotografia Anatômica Real</figcaption>
                <div class="morpho-slice-stage">
                  <img src="${photoUrl}" alt="${escapeHtml(sl.label)} — fotografia real" />
                  <div class="morpho-marker-layer">${buildMarkersHtml('photoXPct')}</div>
                </div>
              </figure>`
                : ''
            }
            ${
              showDiagram
                ? `
              <figure class="morpho-slice-card">
                <figcaption>Esquema Anatômico · Systema nervosum</figcaption>
                <div class="morpho-slice-stage">
                  <img src="${diagramUrl}" alt="${escapeHtml(sl.label)} — esquema anatômico" />
                  <div class="morpho-marker-layer">${buildMarkersHtml('diagramXPct')}</div>
                </div>
              </figure>`
                : ''
            }
          </div>
        </div>

        <div class="morpho-slice-caption ${revealed ? 'is-revealed' : ''}">
          ${captionText}
        </div>
      </div>
    `;
  }

  _bindSlicePaneEvents() {
    this.rootEl.querySelectorAll('.morpho-mini-seg[data-sview]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sliceViewMode = btn.dataset.sview;
        this._render({ preserveBodyScroll: true });
      });
    });
    this.rootEl.querySelector('#btn-morpho-bilateral')?.addEventListener('click', () => {
      this.bilateral = !this.bilateral;
      this._render({ preserveBodyScroll: true });
    });
    this.rootEl.querySelector('#btn-morpho-zoom')?.addEventListener('click', () => {
      this.sliceZoom = !this.sliceZoom;
      this._render({ preserveBodyScroll: true });
    });
    this.rootEl.querySelectorAll('.morpho-pin-dot[data-pin-abk]').forEach((pin) => {
      pin.addEventListener('click', (e) => {
        e.stopPropagation();
        this._handlePinClick(pin.dataset.pinAbk, Number(pin.dataset.pinIdx));
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Top Chrome & Render Dispatcher
  // ---------------------------------------------------------------------------

  _renderHeaderShell(bodyHtml, { wideSplit = false } = {}) {
    const totalSimErrors = getMorphoWrongQuestionIds().length;
    const fcWrongCount = getMorphoFlashcardWrongAbks().length;
    const isHubOrResults = this.activeTab === 'simulados' && this.simMode !== 'runner';

    this.rootEl.innerHTML = `
      <div class="exam-modal-card ${wideSplit && !isHubOrResults ? 'is-morpho-split' : 'is-morpho-wide'}">
        <div class="exam-modal-header">
          <div>
            <div class="exam-modal-kicker">Modo Morfofuncional · Cortes Axiais &amp; Simulados</div>
            <h2>🧠 Prática &amp; Simulados Morfo</h2>
          </div>
          <button type="button" id="btn-morpho-close" class="mini-btn">✕ Voltar ao Atlas 3D</button>
        </div>

        <div class="morpho-top-tabs" role="tablist" aria-label="Modos de Prática Morfo">
          <button
            type="button"
            class="morpho-top-tab ${this.activeTab === 'simulados' ? 'is-active' : ''}"
            data-mtab="simulados"
            role="tab"
            aria-selected="${this.activeTab === 'simulados'}"
          >
            📝 Simulados &amp; Revisão
            ${totalSimErrors > 0 ? `<span class="morpho-tab-badge is-err">${totalSimErrors} erro${totalSimErrors > 1 ? 's' : ''}</span>` : ''}
          </button>
          <button
            type="button"
            class="morpho-top-tab ${this.activeTab === 'fc_identify' ? 'is-active' : ''}"
            data-mtab="fc_identify"
            role="tab"
            aria-selected="${this.activeTab === 'fc_identify'}"
          >
            🃏 Flashcards: Qual estrutura é essa?
            ${fcWrongCount > 0 ? `<span class="morpho-tab-badge is-err">${fcWrongCount}</span>` : ''}
          </button>
          <button
            type="button"
            class="morpho-top-tab ${this.activeTab === 'fc_pinquiz' ? 'is-active' : ''}"
            data-mtab="fc_pinquiz"
            role="tab"
            aria-selected="${this.activeTab === 'fc_pinquiz'}"
          >
            🎯 Flashcards: Aperte na bolinha
          </button>
        </div>

        ${bodyHtml}
      </div>
    `;

    this.rootEl.querySelector('#btn-morpho-close')?.addEventListener('click', () => this.close());
    this.rootEl.querySelectorAll('.morpho-top-tab[data-mtab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        const nextTab = tabBtn.dataset.mtab;
        if (nextTab === this.activeTab) return;
        this.activeTab = nextTab;
        if (nextTab === 'simulados') {
          if (!this.session) this.simMode = 'hub';
        } else {
          this._buildFlashcardDeck(false);
        }
        this._render({ resetBodyScroll: true });
      });
    });
  }

  _render({ resetBodyScroll = false, preserveBodyScroll = false } = {}) {
    if (!this.isOpen) return;

    const prevQuestionPane = this.rootEl.querySelector('.morpho-question-pane');
    const prevScrollEl = prevQuestionPane || this.rootEl.querySelector('.exam-scroll-body');
    const prevScrollTop = preserveBodyScroll && prevScrollEl ? prevScrollEl.scrollTop : 0;

    if (!this.slicesAtlas || !this.simuladosBank) {
      this._renderHeaderShell(
        '<div class="exam-scroll-body"><p class="empty-msg">Carregando banco morfofuncional e cortes axiais...</p></div>'
      );
      return;
    }

    if (this.activeTab === 'simulados') {
      if (this.simMode === 'runner' && this.session) {
        this._renderSimRunner();
      } else if (this.simMode === 'results' && this.session) {
        this._renderSimResults();
      } else {
        this.simMode = 'hub';
        this._renderSimHub();
      }
    } else {
      this._renderFlashcardsTab();
    }

    const nextQuestionPane = this.rootEl.querySelector('.morpho-question-pane');
    const nextScrollEl = nextQuestionPane || this.rootEl.querySelector('.exam-scroll-body');
    if (nextScrollEl) {
      if (resetBodyScroll) nextScrollEl.scrollTop = 0;
      else if (preserveBodyScroll) nextScrollEl.scrollTop = prevScrollTop;
    }
  }

  // ---------------------------------------------------------------------------
  // Tab 1: Simulados Hub / Runner / Results
  // ---------------------------------------------------------------------------

  _renderSimHub() {
    const roteiros = this.simuladosBank?.roteiros || [];
    const scopePills = [
      { id: 'all', label: `Todos os Roteiros (R1–R${roteiros.length})` },
      ...roteiros.map((r) => ({
        id: r.id,
        label: `R${r.number}${r.id === this.activeRoteiroId ? ' · Atual' : ''}`,
        title: r.title,
      })),
    ];

    const scopeHtml = scopePills
      .map(
        (sp) => `
        <button
          type="button"
          class="exam-scope-pill ${this.scopeFilter === sp.id ? 'is-active' : ''}"
          data-mscope-id="${sp.id}"
          ${sp.title ? `title="${escapeHtml(sp.title)}"` : ''}
        >${escapeHtml(sp.label)}</button>
      `
      )
      .join('');

    const allWrongIds = getMorphoWrongQuestionIds();
    const scopedWrongEntries = this._filterQuestionIdsByScope(allWrongIds, this.scopeFilter);
    const allFlaggedIds = getMorphoFlaggedQuestionIds();
    const scopedFlaggedEntries = this._filterQuestionIdsByScope(allFlaggedIds, this.scopeFilter);

    const isFiltered = this.scopeFilter !== 'all';
    const wrongHint =
      isFiltered && allWrongIds.length > scopedWrongEntries.length
        ? ` (${allWrongIds.length} no total)`
        : '';
    const flaggedHint =
      isFiltered && allFlaggedIds.length > scopedFlaggedEntries.length
        ? ` (${allFlaggedIds.length} no total)`
        : '';

    const specialCardsHtml = `
      <div class="exam-special-cards morpho-special-cards">
        <div class="exam-special-card is-simuladao">
          <div class="exam-special-top">
            <span class="exam-special-badge">Prova Mista · 5 Roteiros</span>
            <strong>20 questões</strong>
          </div>
          <h3>🎲 Simuladão Embaralhado</h3>
          <p>
            Sorteia 4 questões de cada um dos 5 roteiros misturando objetivas A–D e mentais em ordem aleatória.
          </p>
          <button type="button" id="btn-morpho-simuladao" class="exam-primary-btn is-amber">
            Gerar Simuladão (20 questões)
          </button>
        </div>

        <div class="exam-special-card is-wrong-notebook">
          <div class="exam-special-top">
            <span class="exam-special-badge">Caderno de Erros</span>
            <strong>${scopedWrongEntries.length} pendente${scopedWrongEntries.length === 1 ? '' : 's'}${wrongHint}</strong>
          </div>
          <h3>Refazer Só as que Errei</h3>
          <p>
            Reúne as questões erradas nos roteiros (objetivas e mentais). Ao acertar aqui, sai da fila de pendências.
          </p>
          <button
            type="button"
            id="btn-morpho-wrong-notebook"
            class="exam-primary-btn is-danger"
            ${scopedWrongEntries.length === 0 ? 'disabled' : ''}
          >
            ${
              scopedWrongEntries.length > 0
                ? `📕 Refazer Erros (${scopedWrongEntries.length})`
                : '✓ Nenhum erro pendente neste filtro'
            }
          </button>
        </div>

        <div class="exam-special-card is-flagged-review">
          <div class="exam-special-top">
            <span class="exam-special-badge">Revisão Dirigida</span>
            <strong>${scopedFlaggedEntries.length} marcada${scopedFlaggedEntries.length === 1 ? '' : 's'}${flaggedHint}</strong>
          </div>
          <h3>Marcadas com Bandeirinha</h3>
          <p>
            Questões sinalizadas por você com 🚩 durante os simulados para revisar antes da prova prática.
          </p>
          <button
            type="button"
            id="btn-morpho-flagged-review"
            class="exam-primary-btn is-amber"
            ${scopedFlaggedEntries.length === 0 ? 'disabled' : ''}
          >
            ${
              scopedFlaggedEntries.length > 0
                ? `🚩 Revisar Marcadas (${scopedFlaggedEntries.length})`
                : 'Nenhuma questão marcada neste filtro'
            }
          </button>
        </div>
      </div>
    `;

    const visibleRoteiros =
      this.scopeFilter === 'all'
        ? roteiros
        : roteiros.filter((r) => r.id === this.scopeFilter);

    const cardsHtml = visibleRoteiros
      .map((rot) => {
        const attempt = getMorphoExamAttempt(rot.id);
        const answeredCount = Object.keys(attempt.answers).length;
        const total = rot.questions.length;
        const pct = total > 0 ? Math.round((answeredCount / total) * 100) : 0;
        const scoreHtml = attempt.lastScore
          ? `<span class="exam-score-pill">${attempt.lastScore.correct}/${attempt.lastScore.total} · ${attempt.lastScore.percent}%</span>`
          : '<span class="exam-score-pill is-muted">Sem nota</span>';

        let mainBtnLabel = 'Iniciar Prova';
        let restart = false;
        if (attempt.completed) {
          mainBtnLabel = 'Refazer Prova';
          restart = true;
        } else if (answeredCount > 0) {
          mainBtnLabel = `Continuar (Q${Math.min(attempt.currentIndex + 1, total)}/${total})`;
        }

        const resultBtnHtml =
          attempt.completed || answeredCount >= total
            ? `<button type="button" class="mini-btn morpho-view-res-btn" data-mrot-id="${rot.id}">Ver Resultado</button>`
            : '';

        return `
          <article class="exam-card track-neuro">
            <div class="exam-card-top">
              <span class="exam-track-badge">15 A–D · 5 Mentais · Cortes Axiais</span>
              ${scoreHtml}
            </div>
            <h4>${escapeHtml(rot.shortTitle || rot.title)}</h4>
            <p class="exam-card-sub">${escapeHtml(rot.subtitle || '')}</p>
            <div class="exam-progress-meta">
              <span>Progresso: <strong>${answeredCount}/${total}</strong> questões</span>
              <span>${pct}%</span>
            </div>
            <div class="exam-progress-bar">
              <div class="exam-progress-fill" style="width:${pct}%"></div>
            </div>
            <div class="exam-card-actions">
              <button
                type="button"
                class="exam-primary-btn morpho-start-rot-btn"
                data-mrot-id="${rot.id}"
                data-restart="${restart ? 'true' : 'false'}"
              >${mainBtnLabel}</button>
              ${resultBtnHtml}
            </div>
          </article>
        `;
      })
      .join('');

    this._renderHeaderShell(`
      <div class="exam-scope-bar" role="tablist" aria-label="Filtrar Simulados por Roteiro">
        ${scopeHtml}
      </div>
      <div class="exam-scroll-body">
        ${specialCardsHtml}
        <section class="exam-problem-group">
          <div class="exam-problem-head">
            <h3>Simulados Oficiais por Roteiro (5 Roteiros × 20 Questões)</h3>
          </div>
          <div class="exam-hub-grid">${cardsHtml}</div>
        </section>
      </div>
    `);

    this.rootEl.querySelectorAll('.exam-scope-pill[data-mscope-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.scopeFilter = btn.dataset.mscopeId;
        this._renderSimHub();
      });
    });

    this.rootEl.querySelector('#btn-morpho-simuladao')?.addEventListener('click', () => {
      this._startSimuladao();
    });

    this.rootEl.querySelector('#btn-morpho-wrong-notebook')?.addEventListener('click', () => {
      const entries = this._filterQuestionIdsByScope(
        getMorphoWrongQuestionIds(),
        this.scopeFilter
      );
      if (entries.length === 0) return;
      this._startDynamicSession({
        type: 'wrong_notebook',
        title: '📕 Caderno de Erros Morfo — Refazer Só as que Errei',
        subtitle:
          this.scopeFilter === 'all'
            ? 'Todos os Roteiros (R1–R5)'
            : this._getRoteiroMeta(this.scopeFilter)?.shortTitle || '',
        questions: entries.map((e) => e.question),
      });
    });

    this.rootEl.querySelector('#btn-morpho-flagged-review')?.addEventListener('click', () => {
      const entries = this._filterQuestionIdsByScope(
        getMorphoFlaggedQuestionIds(),
        this.scopeFilter
      );
      if (entries.length === 0) return;
      this._startDynamicSession({
        type: 'flagged_review',
        title: '🚩 Marcadas com Bandeirinha — Revisão Morfo',
        subtitle:
          this.scopeFilter === 'all'
            ? 'Todos os Roteiros (R1–R5)'
            : this._getRoteiroMeta(this.scopeFilter)?.shortTitle || '',
        questions: entries.map((e) => e.question),
      });
    });

    this.rootEl.querySelectorAll('.morpho-start-rot-btn[data-mrot-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._startRegularExam(btn.dataset.mrotId, {
          restart: btn.dataset.restart === 'true',
        });
      });
    });

    this.rootEl.querySelectorAll('.morpho-view-res-btn[data-mrot-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rot = this._getRoteiroMeta(btn.dataset.mrotId);
        if (!rot) return;
        this.session = {
          type: 'exam',
          id: rot.id,
          title: rot.title,
          subtitle: rot.subtitle || rot.shortTitle,
          roteiro: rot,
          questions: rot.questions,
          removedFromWrongIds: new Set(),
          mentalRevealedIds: new Set(),
          currentIndex: 0,
        };
        this.resultsFilter = 'all';
        this.simMode = 'results';
        this._render({ resetBodyScroll: true });
      });
    });
  }

  _renderSimRunner() {
    const s = this.session;
    const questions = s.questions || [];
    const total = questions.length;
    const idx = Math.max(0, Math.min(total - 1, s.currentIndex));
    s.currentIndex = idx;
    const q = questions[idx];

    const answers = this._getSessionAnswers();
    const eliminated = this._getSessionEliminated();
    const ans = answers[q.id] || null;
    const isAnswered = Boolean(ans);
    const isCorrect = isAnswered && this._isQuestionCorrect(q, ans);
    const isMental = q.type === 'mental';
    const mentalRevealed = isMental && (isAnswered || s.mentalRevealedIds.has(q.id));
    const sliceRevealed = isMental ? mentalRevealed : isAnswered;

    const elimSet = new Set(eliminated[q.id] || []);
    const flagged = isMorphoQuestionFlagged(q.id);
    const answeredTotal = questions.filter((item) => Boolean(answers[item.id])).length;

    const st = this.slicesAtlas?.structures?.[q.targetAbk];
    const captionHtml =
      sliceRevealed && st
        ? `<span class="morpho-swatch-dot" style="background:${st.color}"></span><strong>${escapeHtml(st.abk)} — ${escapeHtml(st.namePt)}</strong> <small>(${escapeHtml(st.nameEn)} · ${escapeHtml(st.region)})</small>`
        : '<span>Identifique a estrutura apontada pela <strong>seta vermelha</strong> no corte axial.</span>';

    const slicePaneHtml = this._renderSlicePaneHtml({
      sliceId: q.sliceId,
      targetAbk: q.targetAbk,
      revealed: sliceRevealed,
      pinMode: false,
      captionText: captionHtml,
    });

    const navDotsHtml = questions
      .map((item, qIdx) => {
        const itemAns = answers[item.id];
        let stateCls = 'is-pending';
        if (itemAns) {
          stateCls = this._isQuestionCorrect(item, itemAns) ? 'is-correct' : 'is-wrong';
        }
        const currCls = qIdx === idx ? 'is-current' : '';
        const flagCls = isMorphoQuestionFlagged(item.id) ? 'is-flagged' : '';
        const mentalCls = item.type === 'mental' ? 'is-mental-dot' : '';
        return `
          <button
            type="button"
            class="exam-nav-dot ${stateCls} ${currCls} ${flagCls} ${mentalCls}"
            data-mq-idx="${qIdx}"
            title="Questão ${qIdx + 1}${item.type === 'mental' ? ' (Resposta Mental)' : ''}"
          >${qIdx + 1}</button>
        `;
      })
      .join('');

    const removedTagHtml =
      isCorrect && s.removedFromWrongIds?.has(q.id)
        ? '<span class="exam-removed-wrong-tag">✓ Removida do Caderno de Erros</span>'
        : '';

    let interactionHtml = '';
    if (!isMental) {
      const optionsHtml = ['A', 'B', 'C', 'D']
        .map((letter) => {
          const optText = q.options?.[letter] || '';
          const isElim = elimSet.has(letter);
          const isChosen = ans === letter;
          const isRightOpt = q.correctOption === letter;

          const classes = ['exam-opt-wrap'];
          if (!isAnswered && isElim) classes.push('is-eliminated');
          if (isAnswered && isElim) classes.push('was-eliminated');
          if (isAnswered) {
            if (isRightOpt) classes.push('is-correct-choice');
            else if (isChosen) classes.push('is-wrong-choice');
          }

          const strikeTitle = isAnswered
            ? 'Alternativa travada após resposta'
            : isElim
            ? 'Desfazer risco desta alternativa'
            : 'Riscar / descartar alternativa (sem enviar resposta)';

          return `
            <div class="${classes.join(' ')}">
              <button
                type="button"
                class="exam-opt-btn"
                data-mletter="${letter}"
                ${isAnswered ? 'disabled' : ''}
              >
                <span class="exam-opt-letter">${letter}</span>
                <span class="exam-opt-text">${escapeHtml(optText)}</span>
              </button>
              <button
                type="button"
                class="exam-opt-strike"
                data-mstrike="${letter}"
                title="${strikeTitle}"
                aria-label="${strikeTitle}"
                aria-pressed="${isElim ? 'true' : 'false'}"
                ${isAnswered ? 'disabled' : ''}
              >✂</button>
            </div>
          `;
        })
        .join('');

      const feedbackHtml = isAnswered
        ? `
          <div class="exam-feedback-banner ${isCorrect ? 'is-correct' : 'is-wrong'}" role="status">
            <div class="exam-feedback-status">
              <strong>${isCorrect ? '✓ Resposta Correta' : `✕ Incorreta — Gabarito: ${escapeHtml(q.correctOption)}`}</strong>
              ${removedTagHtml}
            </div>
          </div>
          <div class="exam-justification-box">
            <div class="exam-just-heading">Gabarito Comentado</div>
            <div class="exam-just-body">${formatParagraphsHtml(q.explanation)}</div>
          </div>
        `
        : '';

      interactionHtml = `
        <div class="exam-opt-hint">
          Dica: clique em <strong>✂</strong> à direita (ou botão direito) para riscar alternativas antes de responder. Clique direto na alternativa para responder.
        </div>
        <div class="exam-options-list">${optionsHtml}</div>
        ${feedbackHtml}
      `;
    } else {
      const revealBtnHtml = !mentalRevealed
        ? `
          <button type="button" id="btn-morpho-reveal-mental" class="exam-primary-btn morpho-reveal-btn">
            👁️ Ver Espelho de Resposta
          </button>
        `
        : '';

      const mirrorHtml = mentalRevealed
        ? `
          <div class="morpho-mental-answer-box">
            <div class="exam-just-heading">Espelho de Resposta</div>
            <div class="exam-just-body">${formatParagraphsHtml(q.mentalAnswer)}</div>
          </div>
          <div class="exam-justification-box">
            <div class="exam-just-heading">Gabarito Comentado</div>
            <div class="exam-just-body">${formatParagraphsHtml(q.explanation)}</div>
          </div>
          ${
            !isAnswered
              ? `
                <div class="morpho-selfgrade-row">
                  <button type="button" id="btn-morpho-mental-miss" class="exam-primary-btn is-danger">
                    ✕ Errei (enviar p/ Caderno de Erros)
                  </button>
                  <button type="button" id="btn-morpho-mental-hit" class="exam-primary-btn is-success">
                    ✓ Acertei na cabeça
                  </button>
                </div>
              `
              : `
                <div class="exam-feedback-banner ${isCorrect ? 'is-correct' : 'is-wrong'}" role="status">
                  <div class="exam-feedback-status">
                    <strong>${isCorrect ? '✓ Autoavaliação: Acertei na cabeça' : '✕ Autoavaliação: Errei — enviada para o Caderno de Erros'}</strong>
                    ${removedTagHtml}
                  </div>
                </div>
              `
          }
        `
        : '';

      interactionHtml = `
        <div class="morpho-mental-prompt-box">
          <strong>Questão de Resposta Mental:</strong> responda na sua cabeça identificando a estrutura apontada pela seta vermelha e correlacionando com o comando acima (sem campo de digitação).
        </div>
        ${revealBtnHtml}
        ${mirrorHtml}
      `;
    }

    const isLast = idx >= total - 1;
    const rotMeta = q.roteiroTitle || this.questionById.get(q.id)?.roteiro?.shortTitle || '';

    this._renderHeaderShell(
      `
        <div class="morpho-runner-subbar">
          <div class="exam-runner-head-left">
            <button type="button" id="btn-morpho-back-hub" class="mini-btn">← Voltar às Provas</button>
            <div class="exam-runner-title-wrap">
              <div class="exam-modal-kicker">${escapeHtml(rotMeta || s.subtitle)}</div>
              <h3>${escapeHtml(s.title)}</h3>
            </div>
          </div>
          <div class="exam-runner-head-right">
            <span class="morpho-type-pill ${isMental ? 'is-mental' : 'is-mcq'}">${isMental ? 'Resposta Mental' : 'Objetiva A–D'}</span>
            <span class="exam-counter-pill">Questão ${idx + 1} de ${total}</span>
            <button
              type="button"
              id="btn-morpho-flag-q"
              class="exam-flag-btn ${flagged ? 'is-flagged' : ''}"
              aria-pressed="${flagged ? 'true' : 'false'}"
            >${flagged ? '🚩 Marcada p/ revisar' : '🚩 Marcar para revisar'}</button>
          </div>
        </div>

        <div class="exam-nav-strip" role="navigation" aria-label="Navegação das Questões">
          ${navDotsHtml}
        </div>

        <div class="morpho-split-body">
          ${slicePaneHtml}
          <div class="morpho-question-pane">
            <div class="exam-q-stem">${formatParagraphsHtml(q.stem)}</div>
            <div class="morpho-q-command">${escapeHtml(q.command)}</div>
            ${interactionHtml}
          </div>
        </div>

        <div class="exam-runner-footer">
          <button type="button" id="btn-morpho-prev" class="mini-btn" ${idx === 0 ? 'disabled' : ''}>
            ◀ Anterior
          </button>
          <span class="exam-answered-count">Respondidas: <strong>${answeredTotal}</strong> de ${total}</span>
          <div class="morpho-footer-right">
            ${
              answeredTotal > 0 && !isLast
                ? '<button type="button" id="btn-morpho-finish-early" class="mini-btn">Ver Resultado</button>'
                : ''
            }
            ${
              isLast
                ? '<button type="button" id="btn-morpho-finish" class="exam-primary-btn">Finalizar e Ver Resultado</button>'
                : '<button type="button" id="btn-morpho-next" class="exam-primary-btn">Próxima ▶</button>'
            }
          </div>
        </div>
      `,
      { wideSplit: true }
    );

    this._bindSlicePaneEvents();

    this.rootEl.querySelector('#btn-morpho-back-hub')?.addEventListener('click', () => {
      this.simMode = 'hub';
      this.session = null;
      this._render({ resetBodyScroll: true });
    });

    this.rootEl.querySelector('#btn-morpho-flag-q')?.addEventListener('click', () => {
      toggleMorphoQuestionFlag(q.id);
      this.onProgressChanged?.();
      this._render({ preserveBodyScroll: true });
    });

    this.rootEl.querySelectorAll('.exam-nav-dot[data-mq-idx]').forEach((dot) => {
      dot.addEventListener('click', () => {
        this._goToQuestion(Number(dot.dataset.mqIdx));
      });
    });

    this.rootEl.querySelectorAll('.exam-opt-btn[data-mletter]').forEach((btn) => {
      const letter = btn.dataset.mletter;
      btn.addEventListener('click', () => {
        this._recordAnswer(q, letter, letter === q.correctOption);
      });
      btn.addEventListener('contextmenu', (e) => {
        if (!isAnswered) {
          e.preventDefault();
          this._toggleEliminated(q, letter);
        }
      });
    });

    this.rootEl.querySelectorAll('.exam-opt-strike[data-mstrike]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._toggleEliminated(q, btn.dataset.mstrike);
      });
    });

    this.rootEl.querySelector('#btn-morpho-reveal-mental')?.addEventListener('click', () => {
      s.mentalRevealedIds.add(q.id);
      this._render({ preserveBodyScroll: true });
    });

    this.rootEl.querySelector('#btn-morpho-mental-hit')?.addEventListener('click', () => {
      this._recordAnswer(q, 'MENTAL_HIT', true);
    });
    this.rootEl.querySelector('#btn-morpho-mental-miss')?.addEventListener('click', () => {
      this._recordAnswer(q, 'MENTAL_MISS', false);
    });

    this.rootEl.querySelector('#btn-morpho-prev')?.addEventListener('click', () => {
      this._goToQuestion(idx - 1);
    });
    this.rootEl.querySelector('#btn-morpho-next')?.addEventListener('click', () => {
      this._goToQuestion(idx + 1);
    });
    this.rootEl.querySelector('#btn-morpho-finish')?.addEventListener('click', () => {
      this._finishSession();
    });
    this.rootEl.querySelector('#btn-morpho-finish-early')?.addEventListener('click', () => {
      this._finishSession();
    });
  }

  _renderSimResults() {
    const s = this.session;
    const questions = s.questions || [];
    const answers = this._getSessionAnswers();

    let correctCount = 0;
    let wrongCount = 0;
    let blankCount = 0;
    const wrongQuestions = [];

    questions.forEach((q, qIdx) => {
      const ans = answers[q.id];
      if (!ans) {
        blankCount += 1;
      } else if (this._isQuestionCorrect(q, ans)) {
        correctCount += 1;
      } else {
        wrongCount += 1;
        wrongQuestions.push({ q, qIdx });
      }
    });

    const total = questions.length;
    const pct = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const flaggedCount = questions.filter((q) => isMorphoQuestionFlagged(q.id)).length;

    const filteredItems = questions
      .map((q, qIdx) => ({
        q,
        qIdx,
        ans: answers[q.id] || null,
        flagged: isMorphoQuestionFlagged(q.id),
      }))
      .filter((item) => {
        if (this.resultsFilter === 'wrong') {
          return item.ans && !this._isQuestionCorrect(item.q, item.ans);
        }
        if (this.resultsFilter === 'flagged') {
          return item.flagged;
        }
        return true;
      });

    const listHtml =
      filteredItems.length > 0
        ? filteredItems
            .map(({ q, qIdx, ans, flagged }) => {
              const isOk = Boolean(ans && this._isQuestionCorrect(q, ans));
              let statusLabel = 'Em branco';
              if (ans) {
                if (q.type === 'mental') {
                  statusLabel = isOk ? 'Mental: Acertou' : 'Mental: Errou';
                } else {
                  statusLabel = isOk
                    ? `Correta (${ans})`
                    : `Errou (${ans} · Gab: ${q.correctOption})`;
                }
              }
              const cls = !ans ? 'is-blank' : isOk ? 'is-ok' : 'is-err';
              const previewText = q.command || q.stem || '';
              const previewStem =
                previewText.length > 135 ? `${previewText.slice(0, 132)}...` : previewText;

              return `
                <button type="button" class="exam-res-item ${cls}" data-mopen-qidx="${qIdx}">
                  <div class="exam-res-item-head">
                    <strong>Questão ${qIdx + 1} · ${q.type === 'mental' ? 'Mental' : 'A–D'} (${escapeHtml(q.targetAbk)})</strong>
                    <div class="exam-res-badges">
                      ${flagged ? '<span class="exam-res-flag">🚩 Revisar</span>' : ''}
                      <span class="exam-res-status ${cls}">${statusLabel}</span>
                    </div>
                  </div>
                  <p>${escapeHtml(previewStem)}</p>
                </button>
              `;
            })
            .join('')
        : '<p class="empty-msg">Nenhuma questão corresponde a este filtro.</p>';

    this._renderHeaderShell(`
      <div class="exam-scroll-body">
        <div class="exam-results-summary">
          <div class="exam-score-hero ${pct >= 70 ? 'is-good' : pct >= 50 ? 'is-mid' : 'is-low'}">
            <strong>${correctCount}/${total}</strong>
            <span>${pct}% de acerto · ${escapeHtml(s.title)}</span>
          </div>
          <div class="exam-results-kpis">
            <div class="exam-kpi"><span>Acertos</span><strong class="txt-ok">${correctCount}</strong></div>
            <div class="exam-kpi"><span>Erros</span><strong class="txt-err">${wrongCount}</strong></div>
            <div class="exam-kpi"><span>Em branco</span><strong>${blankCount}</strong></div>
            <div class="exam-kpi"><span>Marcadas 🚩</span><strong class="txt-amber">${flaggedCount}</strong></div>
          </div>
        </div>

        <div class="exam-results-actions">
          <button
            type="button"
            id="btn-mresults-redo-wrong"
            class="exam-primary-btn is-danger"
            ${wrongQuestions.length === 0 ? 'disabled' : ''}
          >📕 Refazer Só as que Errei (${wrongQuestions.length})</button>
          <button type="button" id="btn-mresults-redo-full" class="mini-btn">
            ↻ Refazer Prova Completa
          </button>
          <button type="button" id="btn-mresults-back-hub" class="mini-btn">
            ← Voltar ao Hub Morfo
          </button>
        </div>

        <div class="exam-results-filter-bar" role="tablist">
          <button type="button" class="exam-scope-pill ${this.resultsFilter === 'all' ? 'is-active' : ''}" data-mres-filter="all">
            Todas (${total})
          </button>
          <button type="button" class="exam-scope-pill ${this.resultsFilter === 'wrong' ? 'is-active' : ''}" data-mres-filter="wrong">
            Erradas (${wrongCount})
          </button>
          <button type="button" class="exam-scope-pill ${this.resultsFilter === 'flagged' ? 'is-active' : ''}" data-mres-filter="flagged">
            Marcadas para Revisar (${flaggedCount})
          </button>
        </div>

        <div class="exam-results-list">${listHtml}</div>
      </div>
    `);

    this.rootEl.querySelector('#btn-mresults-back-hub')?.addEventListener('click', () => {
      this.simMode = 'hub';
      this.session = null;
      this._render({ resetBodyScroll: true });
    });

    this.rootEl.querySelector('#btn-mresults-redo-wrong')?.addEventListener('click', () => {
      if (wrongQuestions.length === 0) return;
      this._startDynamicSession({
        type: 'redo_wrong',
        title: `📕 Refazendo Erros — ${s.title}`,
        subtitle: `${wrongQuestions.length} questão(ões) errada(s)`,
        sourceExamId: s.id,
        questions: wrongQuestions.map((w) => w.q),
      });
    });

    this.rootEl.querySelector('#btn-mresults-redo-full')?.addEventListener('click', () => {
      if (s.type === 'exam') {
        this._startRegularExam(s.id, { restart: true });
      } else if (s.type === 'simuladao') {
        this._startSimuladao();
      } else {
        this._startDynamicSession({
          type: s.type,
          title: s.title,
          subtitle: s.subtitle,
          sourceExamId: s.sourceExamId,
          questions: s.questions,
        });
      }
    });

    this.rootEl.querySelectorAll('[data-mres-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.resultsFilter = btn.dataset.mresFilter;
        this._renderSimResults();
      });
    });

    this.rootEl.querySelectorAll('.exam-res-item[data-mopen-qidx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.simMode = 'runner';
        this._goToQuestion(Number(btn.dataset.mopenQidx));
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Tabs 2 & 3: Flashcards ("Qual estrutura é essa?" & "Aperte na bolinha")
  // ---------------------------------------------------------------------------

  _renderFlashcardsTab() {
    const isPinMode = this.activeTab === 'fc_pinquiz';
    const wrongAbks = getMorphoFlashcardWrongAbks();
    const flaggedAbks = getMorphoFlashcardFlaggedAbks();
    const disorders = this.slicesAtlas?.disorders || [];

    // Compute total cards across selected disorders for "Todas do Filtro" pill
    const allDisorderAbks = new Set();
    for (const d of disorders) {
      if (!this.fcDisorderIds.has(d.id)) continue;
      for (const item of d.structures || []) {
        if (this.fcOnlyGabarito && !item.isExamHighlight) continue;
        allDisorderAbks.add(item.abk);
      }
    }

    const wrongInFilterCount = [...allDisorderAbks].filter((a) => wrongAbks.includes(a)).length;
    const flaggedInFilterCount = [...allDisorderAbks].filter((a) => flaggedAbks.includes(a)).length;

    const disorderChipsHtml = disorders
      .map((d) => {
        const checked = this.fcDisorderIds.has(d.id);
        return `
          <button
            type="button"
            class="morpho-fc-disorder-chip ${checked ? 'is-checked' : ''}"
            data-fc-did="${escapeHtml(d.id)}"
            style="--chip-color:${d.color}"
          >
            <span class="morpho-chip-dot" style="background:${d.color}"></span>
            <span>${escapeHtml(d.shortName)}</span>
          </button>
        `;
      })
      .join('');

    const filterStripHtml = `
      <div class="morpho-fc-filter-bar">
        <div class="morpho-fc-filter-top">
          <div class="morpho-fc-source-pills" role="group" aria-label="Origem do Baralho">
            <button type="button" class="exam-scope-pill ${this.fcDeckSource === 'all' ? 'is-active' : ''}" data-fc-src="all">
              Todas do Filtro (${allDisorderAbks.size})
            </button>
            <button type="button" class="exam-scope-pill is-danger-pill ${this.fcDeckSource === 'wrong' ? 'is-active' : ''}" data-fc-src="wrong">
              📕 Só Erros (${wrongInFilterCount}${wrongAbks.length > wrongInFilterCount ? ` / ${wrongAbks.length}` : ''})
            </button>
            <button type="button" class="exam-scope-pill is-amber-pill ${this.fcDeckSource === 'flagged' ? 'is-active' : ''}" data-fc-src="flagged">
              🚩 Só Marcadas (${flaggedInFilterCount}${flaggedAbks.length > flaggedInFilterCount ? ` / ${flaggedAbks.length}` : ''})
            </button>
          </div>
          <div class="morpho-fc-quick-actions">
            <label class="morpho-fc-gab-check">
              <input type="checkbox" id="chk-morpho-fc-gab" ${this.fcOnlyGabarito ? 'checked' : ''} />
              <span>★ Só Gabarito</span>
            </label>
            <button type="button" id="btn-morpho-fc-prova" class="mini-btn">Da Prova</button>
            <button type="button" id="btn-morpho-fc-all" class="mini-btn">Todos</button>
            <button type="button" id="btn-morpho-fc-reshuffle" class="mini-btn">🔀 Embaralhar</button>
          </div>
        </div>
        <div class="morpho-fc-disorder-row">${disorderChipsHtml}</div>
      </div>
    `;

    const card = this._getActiveFlashcard();
    if (!card) {
      const hasAnyOther =
        (this.fcDeckSource === 'wrong' && wrongAbks.length > 0) ||
        (this.fcDeckSource === 'flagged' && flaggedAbks.length > 0);
      const emptyMsg =
        this.fcDeckSource === 'wrong'
          ? 'Nenhuma estrutura pendente no Caderno de Erros para os transtornos filtrados.'
          : this.fcDeckSource === 'flagged'
          ? 'Nenhuma estrutura marcada com 🚩 para os transtornos filtrados.'
          : 'Selecione pelo menos um transtorno acima para montar o baralho.';

      this._renderHeaderShell(
        `
          ${filterStripHtml}
          <div class="exam-scroll-body">
            <div class="morpho-empty-deck">
              <p>${emptyMsg}</p>
              ${
                hasAnyOther
                  ? '<button type="button" id="btn-morpho-fc-expand-all" class="exam-primary-btn">Mostrar de todos os transtornos</button>'
                  : this.fcDeckSource !== 'all'
                  ? '<button type="button" id="btn-morpho-fc-back-all" class="exam-primary-btn">Voltar para Todas do Filtro</button>'
                  : ''
              }
            </div>
          </div>
        `
      );
      this._bindFlashcardFilterEvents();
      this.rootEl.querySelector('#btn-morpho-fc-expand-all')?.addEventListener('click', () => {
        this.fcDisorderIds = new Set(disorders.map((d) => d.id));
        this.fcOnlyGabarito = false;
        this._buildFlashcardDeck(false);
        this._render({ resetBodyScroll: true });
      });
      this.rootEl.querySelector('#btn-morpho-fc-back-all')?.addEventListener('click', () => {
        this.fcDeckSource = 'all';
        this._buildFlashcardDeck(false);
        this._render({ resetBodyScroll: true });
      });
      return;
    }

    const st = this.slicesAtlas.structures[card.abk];
    const isFlagged = isMorphoFlashcardFlagged(card.abk);

    const roleCardsHtml = card.disordersMatching
      .map(
        (m) => `
          <div class="morpho-role-card">
            <div class="morpho-role-head">
              <span style="color:${m.color}">● ${escapeHtml(m.shortName)}</span>
              ${m.isExamHighlight ? '<span class="morpho-gab-tag">★ Gabarito</span>' : ''}
            </div>
            <p>${escapeHtml(m.role)}</p>
          </div>
        `
      )
      .join('');

    const sliceCaptionHtml = isPinMode
      ? this.fcPinFeedback
        ? `<span>${escapeHtml(this.fcPinFeedback.text)}</span>`
        : `<span>Alvo atual: <strong>${this.fcShowCodeInPin ? `${escapeHtml(st.abk)} — ` : ''}${escapeHtml(st.namePt)}</strong> — clique na bolinha correspondente acima.</span>`
      : this.fcRevealed
      ? `<span class="morpho-swatch-dot" style="background:${st.color}"></span><strong>${escapeHtml(st.abk)} — ${escapeHtml(st.namePt)}</strong> <small>(${escapeHtml(st.nameEn)})</small>`
      : '<span><strong>Qual estrutura é essa?</strong> Observe a seta vermelha e tente lembrar antes de revelar.</span>';

    const slicePaneHtml = this._renderSlicePaneHtml({
      sliceId: card.sliceId,
      targetAbk: card.abk,
      revealed: this.fcRevealed,
      pinMode: isPinMode,
      captionText: sliceCaptionHtml,
    });

    const scoreboardHtml = `
      <div class="morpho-fc-score-head">
        <span class="exam-counter-pill">Card ${this.fcIndex + 1} de ${this.fcDeck.length}</span>
        <div class="morpho-fc-stats">
          <span class="txt-ok">✓ ${this.fcHits}</span>
          <span class="txt-err">✕ ${this.fcMisses}</span>
          <span class="txt-amber">🔥 ${this.fcStreak}</span>
        </div>
        <button
          type="button"
          id="btn-morpho-fc-flag"
          class="exam-flag-btn ${isFlagged ? 'is-flagged' : ''}"
          aria-pressed="${isFlagged ? 'true' : 'false'}"
        >${isFlagged ? '🚩 Marcada' : '🚩 Marcar'}</button>
      </div>
    `;

    let rightCardHtml = '';
    if (!isPinMode) {
      // Tab 2: "Qual estrutura é essa?"
      const disorderNames = card.disordersMatching.map((m) => m.shortName).join(', ');
      const safeHint = card.disordersMatching.length
        ? sanitizeHintRole(card.disordersMatching[0].role, st)
        : '';

      rightCardHtml = `
        <div class="morpho-fc-card">
          ${scoreboardHtml}
          <h3 class="morpho-fc-prompt">Qual estrutura anatômica está apontada pela seta vermelha?</h3>

          ${
            !this.fcRevealed
              ? `
                <div class="morpho-fc-actions-row">
                  <button type="button" id="btn-morpho-fc-hint" class="mini-btn">💡 Dica Clínica (sem spoiler)</button>
                  <button type="button" id="btn-morpho-fc-reveal" class="exam-primary-btn">👁️ Mostrar Resposta (Espaço)</button>
                </div>
                ${
                  this.fcHintShown
                    ? `
                      <div class="morpho-fc-hint-box">
                        <div><strong>Região:</strong> ${escapeHtml(st.region)}</div>
                        <div><strong>Transtorno(s):</strong> ${escapeHtml(disorderNames)}</div>
                        <div><strong>Papel clínico:</strong> ${escapeHtml(safeHint)}</div>
                      </div>
                    `
                    : ''
                }
              `
              : `
                <div class="morpho-fc-answer-card">
                  <div class="morpho-fc-answer-head">
                    <span class="morpho-swatch-lg" style="background:${st.color}"></span>
                    <div>
                      <div class="morpho-fc-answer-code">${escapeHtml(st.abk)}</div>
                      <h4>${escapeHtml(st.namePt)}</h4>
                      <div class="morpho-fc-answer-en">${escapeHtml(st.nameEn)} · ${escapeHtml(st.region)}</div>
                    </div>
                  </div>
                  <div class="morpho-fc-plates">Aparece nos cortes: ${(st.plates || []).map((p) => String(p).padStart(2, '0')).join(', ')}</div>
                  <div class="morpho-role-list">${roleCardsHtml}</div>
                </div>
                <div class="morpho-selfgrade-row">
                  <button type="button" id="btn-morpho-fc-miss" class="exam-primary-btn is-danger">
                    ✕ Errei (enviar p/ Erros)
                  </button>
                  <button type="button" id="btn-morpho-fc-hit" class="exam-primary-btn is-success">
                    ✓ Acertei (dominada)
                  </button>
                </div>
              `
          }
          <div class="morpho-fc-nav-row">
            <button type="button" id="btn-morpho-fc-prev" class="mini-btn" ${this.fcIndex === 0 ? 'disabled' : ''}>◀ Anterior</button>
            <button type="button" id="btn-morpho-fc-next" class="mini-btn">Pular / Próximo ▶</button>
          </div>
        </div>
      `;
    } else {
      // Tab 3: "Aperte na bolinha"
      const disorderTags = card.disordersMatching
        .map(
          (m) =>
            `<span class="morpho-mini-disorder-tag" style="border-color:${m.color}">${escapeHtml(m.shortName)}${m.isExamHighlight ? ' ★' : ''}</span>`
        )
        .join('');

      const feedbackBanner = this.fcPinFeedback
        ? `<div class="morpho-pin-feedback ${this.fcPinFeedback.type === 'correct' ? 'is-ok' : 'is-err'}">${escapeHtml(this.fcPinFeedback.text)}</div>`
        : '<div class="morpho-pin-feedback">Clique diretamente em uma das bolinhas amarelas sobre o corte axial à esquerda.</div>';

      rightCardHtml = `
        <div class="morpho-fc-card">
          ${scoreboardHtml}
          <div class="morpho-pin-target-box">
            <div class="morpho-pin-target-top">
              <span>Aperte na bolinha correspondente a:</span>
              <label class="morpho-fc-gab-check">
                <input type="checkbox" id="chk-morpho-pin-code" ${this.fcShowCodeInPin ? 'checked' : ''} />
                <span>Mostrar sigla</span>
              </label>
            </div>
            <div class="morpho-pin-target-title">
              ${this.fcShowCodeInPin ? `<span class="morpho-pin-code-pill">${escapeHtml(st.abk)}</span>` : ''}
              <strong>${escapeHtml(st.namePt)}</strong>
            </div>
            <div class="morpho-pin-disorder-tags">${disorderTags}</div>
          </div>

          ${feedbackBanner}

          ${this.fcRevealed ? `<div class="morpho-role-list">${roleCardsHtml}</div>` : ''}

          <div class="morpho-fc-nav-row">
            <button type="button" id="btn-morpho-fc-prev" class="mini-btn" ${this.fcIndex === 0 ? 'disabled' : ''}>◀ Anterior</button>
            ${
              !this.fcRevealed
                ? '<button type="button" id="btn-morpho-pin-giveup" class="mini-btn">👁️ Mostrar onde fica</button>'
                : ''
            }
            <button type="button" id="btn-morpho-fc-next" class="exam-primary-btn">Próxima Estrutura ▶</button>
          </div>
        </div>
      `;
    }

    this._renderHeaderShell(
      `
        ${filterStripHtml}
        <div class="morpho-split-body">
          ${slicePaneHtml}
          <div class="morpho-question-pane">
            ${rightCardHtml}
          </div>
        </div>
      `,
      { wideSplit: true }
    );

    this._bindSlicePaneEvents();
    this._bindFlashcardFilterEvents();

    this.rootEl.querySelector('#btn-morpho-fc-flag')?.addEventListener('click', () => {
      toggleMorphoFlashcardFlag(card.abk);
      this.onProgressChanged?.();
      this._render({ preserveBodyScroll: true });
    });

    this.rootEl.querySelector('#btn-morpho-fc-hint')?.addEventListener('click', () => {
      this.fcHintShown = true;
      this._render({ preserveBodyScroll: true });
    });

    this.rootEl.querySelector('#btn-morpho-fc-reveal')?.addEventListener('click', () => {
      this.fcRevealed = true;
      this._render({ preserveBodyScroll: true });
    });

    this.rootEl.querySelector('#btn-morpho-fc-hit')?.addEventListener('click', () => {
      this.fcHits += 1;
      this.fcStreak += 1;
      recordMorphoFlashcardOutcome(card.abk, true);
      this.onProgressChanged?.();
      this._advanceFlashcard(1);
    });

    this.rootEl.querySelector('#btn-morpho-fc-miss')?.addEventListener('click', () => {
      this.fcMisses += 1;
      this.fcStreak = 0;
      recordMorphoFlashcardOutcome(card.abk, false);
      this.onProgressChanged?.();
      this._advanceFlashcard(1);
    });

    this.rootEl.querySelector('#chk-morpho-pin-code')?.addEventListener('change', (e) => {
      this.fcShowCodeInPin = Boolean(e.target.checked);
      this._render({ preserveBodyScroll: true });
    });

    this.rootEl.querySelector('#btn-morpho-pin-giveup')?.addEventListener('click', () => {
      if (!this.fcHadMiss) {
        this.fcMisses += 1;
        this.fcStreak = 0;
        this.fcHadMiss = true;
        recordMorphoFlashcardOutcome(card.abk, false);
        this.onProgressChanged?.();
      }
      this.fcRevealed = true;
      this.fcPinFeedback = {
        type: 'wrong',
        text: `Localização revelada: ${st.abk} — ${st.namePt} (${st.nameEn}).`,
      };
      this._render({ preserveBodyScroll: true });
    });

    this.rootEl.querySelector('#btn-morpho-fc-prev')?.addEventListener('click', () => {
      this._advanceFlashcard(-1);
    });
    this.rootEl.querySelector('#btn-morpho-fc-next')?.addEventListener('click', () => {
      this._advanceFlashcard(1);
    });
  }

  _bindFlashcardFilterEvents() {
    const disorders = this.slicesAtlas?.disorders || [];

    this.rootEl.querySelectorAll('.exam-scope-pill[data-fc-src]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.fcDeckSource = btn.dataset.fcSrc;
        this._buildFlashcardDeck(false);
        this._render({ resetBodyScroll: true });
      });
    });

    this.rootEl.querySelector('#chk-morpho-fc-gab')?.addEventListener('change', (e) => {
      this.fcOnlyGabarito = Boolean(e.target.checked);
      this._buildFlashcardDeck(false);
      this._render({ resetBodyScroll: true });
    });

    this.rootEl.querySelector('#btn-morpho-fc-prova')?.addEventListener('click', () => {
      this.fcDisorderIds = new Set(disorders.filter((d) => d.group === 'prova').map((d) => d.id));
      this._buildFlashcardDeck(false);
      this._render({ resetBodyScroll: true });
    });

    this.rootEl.querySelector('#btn-morpho-fc-all')?.addEventListener('click', () => {
      this.fcDisorderIds = new Set(disorders.map((d) => d.id));
      this._buildFlashcardDeck(false);
      this._render({ resetBodyScroll: true });
    });

    this.rootEl.querySelector('#btn-morpho-fc-reshuffle')?.addEventListener('click', () => {
      this._buildFlashcardDeck(false);
      this._render({ resetBodyScroll: true });
    });

    this.rootEl.querySelectorAll('.morpho-fc-disorder-chip[data-fc-did]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const did = chip.dataset.fcDid;
        if (this.fcDisorderIds.has(did)) this.fcDisorderIds.delete(did);
        else this.fcDisorderIds.add(did);
        this._buildFlashcardDeck(false);
        this._render({ resetBodyScroll: true });
      });
    });
  }
}
