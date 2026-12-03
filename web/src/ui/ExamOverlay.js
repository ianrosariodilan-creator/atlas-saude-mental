import {
  finalizeExamAttempt,
  getExamAttempt,
  getFlaggedQuestionIds,
  getWrongQuestionIds,
  isQuestionFlagged,
  recordExamQuestionAnswer,
  resetExamAttempt,
  setExamCurrentIndex,
  toggleExamEliminatedOption,
  toggleQuestionFlag,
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

export class ExamOverlay {
  constructor(
    rootEl,
    { onViewIn3D, onFocusSingleStructure, onProgressChanged, onClose } = {}
  ) {
    this.rootEl = rootEl;
    this.onViewIn3D = onViewIn3D;
    this.onFocusSingleStructure = onFocusSingleStructure;
    this.onProgressChanged = onProgressChanged;
    this.onClose = onClose;

    this.examsBank = null;
    this.problemsMap = null;
    this.centroids = {};
    this.questionById = new Map();

    this.isOpen = false;
    this.is3dPeek = false;
    this.mode = 'hub'; // 'hub' | 'runner' | 'results'
    this.activeProblemId = null;
    this.scopeFilter = 'all';
    this.trackFilter = 'all';
    this.session = null;
    this.resultsFilter = 'all';

    this._onKeyDown = (e) => {
      if (!this.isOpen || e.key !== 'Escape') return;
      e.preventDefault();
      if (this.is3dPeek) {
        this._exit3dPeek();
      } else {
        this.close();
      }
    };
    document.addEventListener('keydown', this._onKeyDown);
  }

  setData({ examsBank = null, problemsMap = null, centroids = {} } = {}) {
    this.examsBank = examsBank;
    this.problemsMap = problemsMap;
    this.centroids = centroids || {};
    this.questionById.clear();

    for (const exam of this.examsBank?.exams || []) {
      for (const q of exam.questions || []) {
        this.questionById.set(q.id, { question: q, exam });
      }
    }
    if (this.isOpen) {
      this._render();
    }
  }

  refreshIfOpen() {
    if (this.isOpen) {
      this._render();
    }
  }

  openHub({ activeProblemId = null } = {}) {
    this.activeProblemId = activeProblemId || null;
    this.scopeFilter = activeProblemId || 'all';
    this.trackFilter = 'all';
    this.isOpen = true;
    this.is3dPeek = false;
    this.mode = 'hub';
    this.session = null;
    this.rootEl.hidden = false;
    this.rootEl.classList.remove('is-3d-peek');
    this._render();
  }

  close() {
    if (!this.isOpen && this.rootEl.hidden) return;
    this.isOpen = false;
    this.is3dPeek = false;
    this.session = null;
    this.rootEl.hidden = true;
    this.rootEl.classList.remove('is-3d-peek');
    this.rootEl.innerHTML = '';
    this.onClose?.();
  }

  dispose() {
    document.removeEventListener('keydown', this._onKeyDown);
    this.isOpen = false;
    this.is3dPeek = false;
    this.session = null;
    this.rootEl.hidden = true;
    this.rootEl.classList.remove('is-3d-peek');
    this.rootEl.innerHTML = '';
  }

  _getSessionAnswers() {
    if (!this.session) return {};
    if (this.session.type === 'exam') {
      return getExamAttempt(this.session.id).answers;
    }
    return this.session.answers;
  }

  _getSessionEliminated() {
    if (!this.session) return {};
    if (this.session.type === 'exam') {
      return getExamAttempt(this.session.id).eliminated;
    }
    return this.session.eliminated;
  }

  _getProblemMeta(problemId) {
    return (this.problemsMap?.problems || []).find((p) => p.id === problemId) || null;
  }

  _getTrackUi(track, count3d = 0) {
    switch (track) {
      case 'neuro':
        return {
          cardClass: 'track-neuro',
          badge: `Neurofisiologia · ${count3d} no 3D`,
          kicker: 'Neurofisiologia',
          filterLabel: 'Neurofisiologia',
        };
      case 'manejo':
        return {
          cardClass: 'track-manejo',
          badge: count3d > 0 ? `Manejo Clínico · ${count3d} no 3D` : 'Manejo Clínico',
          kicker: 'Manejo Clínico',
          filterLabel: 'Manejo Clínico',
        };
      case 'intoxicacao_abstinencia':
        return {
          cardClass: 'track-tox',
          badge:
            count3d > 0
              ? `Intoxicação & Abstinência · ${count3d} no 3D`
              : 'Intoxicação & Abstinência',
          kicker: 'Intoxicação e Abstinência',
          filterLabel: 'Intoxicação & Abstinência',
        };
      case 'geral':
      default:
        return {
          cardClass: 'track-geral',
          badge: count3d > 0 ? `Geral · Tutoria · ${count3d} no 3D` : 'Geral · Tutoria',
          kicker: 'Geral · Tutoria',
          filterLabel: 'Geral',
        };
    }
  }

  _filterQuestionIdsByScope(qids, scopeId, trackFilter = 'all') {
    const out = [];
    for (const qid of qids) {
      const entry = this.questionById.get(qid);
      if (!entry) continue;
      if (scopeId !== 'all' && entry.exam.problemId !== scopeId) continue;
      if (trackFilter !== 'all' && entry.exam.track !== trackFilter) continue;
      out.push(entry);
    }
    return out;
  }

  _startRegularExam(examId, { restart = false, initialIndex = null } = {}) {
    const exam = (this.examsBank?.exams || []).find((e) => e.id === examId);
    if (!exam) return;
    if (restart) {
      resetExamAttempt(exam.id);
      this.onProgressChanged?.();
    }
    const attempt = getExamAttempt(exam.id);
    const total = exam.questions.length;
    const rawIdx = initialIndex !== null ? initialIndex : attempt.currentIndex;
    const safeIdx = Math.max(0, Math.min(Math.max(0, total - 1), rawIdx));

    this.session = {
      type: 'exam',
      id: exam.id,
      title: exam.title,
      track: exam.track,
      pdfSubtitle: exam.pdfSubtitle,
      exam,
      questions: exam.questions,
      removedFromWrongIds: new Set(),
      currentIndex: safeIdx,
    };
    this.is3dPeek = false;
    this.mode = 'runner';
    this._render();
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
      currentIndex: 0,
    };
    this.is3dPeek = false;
    this.mode = 'runner';
    this._render();
  }

  _goToQuestion(idx) {
    if (!this.session) return;
    const clamped = Math.max(0, Math.min(this.session.questions.length - 1, idx));
    this.session.currentIndex = clamped;
    if (this.session.type === 'exam') {
      setExamCurrentIndex(this.session.id, clamped);
    }
    this._render({ resetBodyScroll: true });
  }

  _toggleEliminated(question, letter) {
    if (!this.session || !question) return;
    const answers = this._getSessionAnswers();
    if (answers[question.id]) return;

    const norm = String(letter).toUpperCase();
    if (this.session.type === 'exam') {
      toggleExamEliminatedOption(this.session.id, question.id, norm);
    } else {
      const prev = this.session.eliminated[question.id] || [];
      const idx = prev.indexOf(norm);
      if (idx >= 0) {
        prev.splice(idx, 1);
      } else {
        prev.push(norm);
      }
      this.session.eliminated[question.id] = prev;
    }
    this._render({ preserveBodyScroll: true });
  }

  _selectAnswer(question, letter) {
    if (!this.session || !question) return;
    const answers = this._getSessionAnswers();
    if (answers[question.id]) return;

    const norm = String(letter).toUpperCase();
    const isCorrect = norm === question.correctOption;
    const isDynamic = this.session.type !== 'exam';

    if (isDynamic) {
      this.session.answers[question.id] = norm;
    }

    const res = recordExamQuestionAnswer({
      examId: this.session.type === 'exam' ? this.session.id : null,
      questionId: question.id,
      selectedLetter: norm,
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
      finalizeExamAttempt(this.session.id, this.session.questions);
      this.onProgressChanged?.();
    }
    this.resultsFilter = 'all';
    this.mode = 'results';
    this.is3dPeek = false;
    this._render({ resetBodyScroll: true });
  }

  _enter3dPeek(question) {
    if (!question) return;
    this.is3dPeek = true;
    this.rootEl.classList.add('is-3d-peek');
    this._render();
    this.onViewIn3D?.(question);
  }

  _exit3dPeek() {
    this.is3dPeek = false;
    this.rootEl.classList.remove('is-3d-peek');
    this._render();
  }

  _render({ resetBodyScroll = false, preserveBodyScroll = false } = {}) {
    if (!this.isOpen) return;

    const prevScrollEl = this.rootEl.querySelector('.exam-scroll-body');
    const prevScrollTop = preserveBodyScroll && prevScrollEl ? prevScrollEl.scrollTop : 0;

    if (!this.examsBank) {
      this.rootEl.innerHTML = `
        <div class="exam-modal-card">
          <div class="exam-modal-header">
            <h2>📝 Provas &amp; Simulados</h2>
            <button type="button" id="btn-exam-close" class="mini-btn">✕ Fechar</button>
          </div>
          <div class="exam-scroll-body">
            <p class="empty-msg">Banco de provas ainda carregando ou indisponível.</p>
          </div>
        </div>
      `;
      this.rootEl.querySelector('#btn-exam-close')?.addEventListener('click', () => this.close());
      return;
    }

    if (this.is3dPeek && this.mode === 'runner' && this.session) {
      this._renderPeekBar();
      return;
    }

    this.rootEl.classList.remove('is-3d-peek');

    if (this.mode === 'hub') {
      this._renderHub();
    } else if (this.mode === 'runner' && this.session) {
      this._renderRunner();
    } else if (this.mode === 'results' && this.session) {
      this._renderResults();
    } else {
      this.mode = 'hub';
      this._renderHub();
    }

    const nextScrollEl = this.rootEl.querySelector('.exam-scroll-body');
    if (nextScrollEl) {
      if (resetBodyScroll) {
        nextScrollEl.scrollTop = 0;
      } else if (preserveBodyScroll) {
        nextScrollEl.scrollTop = prevScrollTop;
      }
    }
  }

  _renderHub() {
    const problems = this.problemsMap?.problems || [];
    const exams = this.examsBank?.exams || [];

    const scopePills = [
      { id: 'all', label: `Todos os Problemas (P1–P${problems.length})` },
      ...problems.map((p, i) => {
        const isCurrent = p.id === this.activeProblemId;
        return {
          id: p.id,
          label: `P${i + 1}${isCurrent ? ' · Atual' : ''}`,
          title: p.title,
        };
      }),
    ];

    const scopeHtml = scopePills
      .map(
        (sp) => `
        <button
          type="button"
          class="exam-scope-pill ${this.scopeFilter === sp.id ? 'is-active' : ''}"
          data-scope-id="${sp.id}"
          ${sp.title ? `title="${escapeHtml(sp.title)}"` : ''}
        >${escapeHtml(sp.label)}</button>`
      )
      .join('');

    const scopedExams =
      this.scopeFilter === 'all' ? exams : exams.filter((e) => e.problemId === this.scopeFilter);

    const trackDefs = [
      { id: 'all', label: 'Todas as Trilhas' },
      { id: 'geral', label: this._getTrackUi('geral').filterLabel },
      { id: 'neuro', label: this._getTrackUi('neuro').filterLabel },
      { id: 'manejo', label: this._getTrackUi('manejo').filterLabel },
      { id: 'intoxicacao_abstinencia', label: this._getTrackUi('intoxicacao_abstinencia').filterLabel },
    ];
    const trackHtml = trackDefs
      .map((td) => {
        const totalInTrack =
          td.id === 'all' ? exams.length : exams.filter((e) => e.track === td.id).length;
        if (td.id !== 'all' && totalInTrack === 0) return '';
        const count =
          td.id === 'all'
            ? scopedExams.length
            : scopedExams.filter((e) => e.track === td.id).length;
        return `
          <button
            type="button"
            class="exam-track-pill ${this.trackFilter === td.id ? 'is-active' : ''} ${
              count === 0 ? 'is-empty-scope' : ''
            }"
            data-track-id="${td.id}"
            data-total-track="${totalInTrack}"
          >${escapeHtml(td.label)} (${count})</button>
        `;
      })
      .join('');

    const allWrongIds = getWrongQuestionIds();
    const scopedWrongEntries = this._filterQuestionIdsByScope(
      allWrongIds,
      this.scopeFilter,
      this.trackFilter
    );
    const allFlaggedIds = getFlaggedQuestionIds();
    const scopedFlaggedEntries = this._filterQuestionIdsByScope(
      allFlaggedIds,
      this.scopeFilter,
      this.trackFilter
    );

    const isFiltered = this.scopeFilter !== 'all' || this.trackFilter !== 'all';
    const wrongScopeHint =
      isFiltered && allWrongIds.length > scopedWrongEntries.length
        ? ` (${allWrongIds.length} no total geral)`
        : '';
    const flaggedScopeHint =
      isFiltered && allFlaggedIds.length > scopedFlaggedEntries.length
        ? ` (${allFlaggedIds.length} no total geral)`
        : '';

    const specialCardsHtml = `
      <div class="exam-special-cards">
        <div class="exam-special-card is-wrong-notebook">
          <div class="exam-special-top">
            <span class="exam-special-badge">Caderno de Erros</span>
            <strong>${scopedWrongEntries.length} pendente${scopedWrongEntries.length === 1 ? '' : 's'}${wrongScopeHint}</strong>
          </div>
          <h3>Refazer Só as que Errei</h3>
          <p>
            Reúne automaticamente as questões que você errou. Ao acertar uma questão aqui, ela sai da fila de pendências.
          </p>
          <button
            type="button"
            id="btn-start-wrong-notebook"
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
            <strong>${scopedFlaggedEntries.length} marcada${scopedFlaggedEntries.length === 1 ? '' : 's'}${flaggedScopeHint}</strong>
          </div>
          <h3>Marcadas com Bandeirinha</h3>
          <p>
            Questões sinalizadas por você durante os simulados para revisar justificativa e circuito 3D antes da tutoria.
          </p>
          <button
            type="button"
            id="btn-start-flagged-review"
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

    const visibleProblems =
      this.scopeFilter === 'all'
        ? problems
        : problems.filter((p) => p.id === this.scopeFilter);

    const groupsHtml = visibleProblems
      .map((prob) => {
        const probExams = exams.filter(
          (e) =>
            e.problemId === prob.id &&
            (this.trackFilter === 'all' || e.track === this.trackFilter)
        );
        if (probExams.length === 0) return '';

        const cardsHtml = probExams
          .map((exam) => {
            const attempt = getExamAttempt(exam.id);
            const answeredCount = Object.keys(attempt.answers).length;
            const total = exam.totalQuestions || exam.questions.length;
            const pct = total > 0 ? Math.round((answeredCount / total) * 100) : 0;
            const count3d = (exam.questions || []).filter(
              (q) => (q.focusStructureIds && q.focusStructureIds.length > 0) || q.focusPathwayName
            ).length;
            const trackUi = this._getTrackUi(exam.track, count3d);

            const scoreHtml = attempt.lastScore
              ? `<span class="exam-score-pill">${attempt.lastScore.correct}/${attempt.lastScore.total} · ${attempt.lastScore.percent}%</span>`
              : `<span class="exam-score-pill is-muted">Sem nota</span>`;

            let mainBtnLabel = 'Iniciar Prova';
            let restartOnClick = false;
            if (attempt.completed) {
              mainBtnLabel = 'Refazer Prova';
              restartOnClick = true;
            } else if (answeredCount > 0) {
              mainBtnLabel = `Continuar (Q${Math.min(attempt.currentIndex + 1, total)}/${total})`;
            }

            const resultBtnHtml =
              attempt.completed || answeredCount >= total
                ? `<button type="button" class="mini-btn exam-view-res-btn" data-exam-id="${exam.id}">Ver Resultado</button>`
                : '';

            return `
              <article class="exam-card ${trackUi.cardClass}">
                <div class="exam-card-top">
                  <span class="exam-track-badge">${trackUi.badge}</span>
                  ${scoreHtml}
                </div>
                <h4>${escapeHtml(exam.title)}</h4>
                <p class="exam-card-sub">${escapeHtml(exam.pdfSubtitle || '')}</p>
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
                    class="exam-primary-btn exam-start-btn"
                    data-exam-id="${exam.id}"
                    data-restart="${restartOnClick ? 'true' : 'false'}"
                  >${mainBtnLabel}</button>
                  ${resultBtnHtml}
                </div>
              </article>
            `;
          })
          .join('');

        return `
          <section class="exam-problem-group">
            <div class="exam-problem-head">
              <h3>${escapeHtml(prob.title)}</h3>
              ${
                prob.id === this.activeProblemId
                  ? '<span class="exam-current-tag">Problema em foco no 3D</span>'
                  : ''
              }
            </div>
            <div class="exam-hub-grid">${cardsHtml}</div>
          </section>
        `;
      })
      .join('');

    this.rootEl.innerHTML = `
      <div class="exam-modal-card">
        <div class="exam-modal-header">
          <div>
            <div class="exam-modal-kicker">Simulados de Tutoria · Questões Objetivas</div>
            <h2>📝 Hub de Provas &amp; Revisão</h2>
          </div>
          <button type="button" id="btn-exam-close" class="mini-btn">✕ Voltar ao Atlas 3D</button>
        </div>

        <div class="exam-scope-bar" role="tablist" aria-label="Filtrar Provas por Problema">
          ${scopeHtml}
        </div>
        <div class="exam-track-bar" role="tablist" aria-label="Filtrar Provas por Trilha">
          ${trackHtml}
        </div>

        <div class="exam-scroll-body">
          ${specialCardsHtml}
          ${groupsHtml || '<p class="empty-msg">Nenhuma prova disponível para este filtro.</p>'}
        </div>
      </div>
    `;

    this.rootEl.querySelector('#btn-exam-close')?.addEventListener('click', () => this.close());
    this.rootEl.querySelectorAll('.exam-scope-pill[data-scope-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.scopeFilter = btn.dataset.scopeId;
        this._renderHub();
      });
    });

    this.rootEl.querySelectorAll('.exam-track-pill[data-track-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTrack = btn.dataset.trackId;
        this.trackFilter = nextTrack;
        if (nextTrack !== 'all' && this.scopeFilter !== 'all') {
          const hasInScope = exams.some(
            (e) => e.problemId === this.scopeFilter && e.track === nextTrack
          );
          if (!hasInScope) {
            this.scopeFilter = 'all';
          }
        }
        this._renderHub();
      });
    });

    this.rootEl.querySelector('#btn-start-wrong-notebook')?.addEventListener('click', () => {
      const entries = this._filterQuestionIdsByScope(
        getWrongQuestionIds(),
        this.scopeFilter,
        this.trackFilter
      );
      if (entries.length === 0) return;
      this._startDynamicSession({
        type: 'wrong_notebook',
        title: 'Caderno de Erros — Refazer Só as que Errei',
        subtitle:
          this.scopeFilter === 'all'
            ? `Todos os Problemas (P1–P${problems.length})`
            : this._getProblemMeta(this.scopeFilter)?.title || '',
        questions: entries.map((e) => e.question),
      });
    });

    this.rootEl.querySelector('#btn-start-flagged-review')?.addEventListener('click', () => {
      const entries = this._filterQuestionIdsByScope(
        getFlaggedQuestionIds(),
        this.scopeFilter,
        this.trackFilter
      );
      if (entries.length === 0) return;
      this._startDynamicSession({
        type: 'flagged_review',
        title: 'Marcadas para Revisão — Bandeirinha',
        subtitle:
          this.scopeFilter === 'all'
            ? `Todos os Problemas (P1–P${problems.length})`
            : this._getProblemMeta(this.scopeFilter)?.title || '',
        questions: entries.map((e) => e.question),
      });
    });

    this.rootEl.querySelectorAll('.exam-start-btn[data-exam-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._startRegularExam(btn.dataset.examId, {
          restart: btn.dataset.restart === 'true',
        });
      });
    });

    this.rootEl.querySelectorAll('.exam-view-res-btn[data-exam-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const exam = (this.examsBank?.exams || []).find((e) => e.id === btn.dataset.examId);
        if (!exam) return;
        this.session = {
          type: 'exam',
          id: exam.id,
          title: exam.title,
          track: exam.track,
          pdfSubtitle: exam.pdfSubtitle,
          exam,
          questions: exam.questions,
          removedFromWrongIds: new Set(),
          currentIndex: 0,
        };
        this.resultsFilter = 'all';
        this.mode = 'results';
        this._render({ resetBodyScroll: true });
      });
    });
  }

  _renderRunner() {
    const s = this.session;
    const questions = s.questions || [];
    const total = questions.length;
    const idx = Math.max(0, Math.min(total - 1, s.currentIndex));
    s.currentIndex = idx;
    const q = questions[idx];

    const answers = this._getSessionAnswers();
    const eliminated = this._getSessionEliminated();
    const answeredLetter = answers[q.id] || null;
    const isAnswered = Boolean(answeredLetter);
    const isCorrect = isAnswered && answeredLetter === q.correctOption;
    const elimSet = new Set(eliminated[q.id] || []);
    const flagged = isQuestionFlagged(q.id);
    const answeredTotal = questions.filter((item) => Boolean(answers[item.id])).length;

    const sourceMeta = this.questionById.get(q.id)?.exam;
    const trackText =
      s.type === 'exam'
        ? this._getTrackUi(s.track, 0).kicker
        : sourceMeta?.title || 'Revisão Dinâmica';

    const navDotsHtml = questions
      .map((item, qIdx) => {
        const ans = answers[item.id];
        let stateCls = 'is-pending';
        if (ans) {
          stateCls = ans === item.correctOption ? 'is-correct' : 'is-wrong';
        }
        const currCls = qIdx === idx ? 'is-current' : '';
        const flagCls = isQuestionFlagged(item.id) ? 'is-flagged' : '';
        return `
          <button
            type="button"
            class="exam-nav-dot ${stateCls} ${currCls} ${flagCls}"
            data-q-idx="${qIdx}"
            title="Questão ${qIdx + 1}"
          >${qIdx + 1}</button>
        `;
      })
      .join('');

    const optionsHtml = (q.options || [])
      .map((opt) => {
        const isElim = elimSet.has(opt.letter);
        const isChosen = answeredLetter === opt.letter;
        const isRightOpt = q.correctOption === opt.letter;

        const classes = ['exam-opt-wrap'];
        if (!isAnswered && isElim) classes.push('is-eliminated');
        if (isAnswered && isElim) classes.push('was-eliminated');
        if (isAnswered) {
          if (isRightOpt) classes.push('is-correct-choice');
          else if (isChosen) classes.push('is-wrong-choice');
        } else if (isChosen) {
          classes.push('is-selected');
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
              data-letter="${opt.letter}"
              ${isAnswered ? 'disabled' : ''}
            >
              <span class="exam-opt-letter">${opt.letter}</span>
              <span class="exam-opt-text">${escapeHtml(opt.text)}</span>
            </button>
            <button
              type="button"
              class="exam-opt-strike"
              data-strike-letter="${opt.letter}"
              title="${strikeTitle}"
              aria-label="${strikeTitle}"
              aria-pressed="${isElim ? 'true' : 'false'}"
              ${isAnswered ? 'disabled' : ''}
            >✂</button>
          </div>
        `;
      })
      .join('');

    const has3dLink =
      (q.focusStructureIds && q.focusStructureIds.length > 0) || Boolean(q.focusPathwayName);
    const structNames = (q.focusStructureIds || []).map(
      (sid) => this.centroids?.[sid]?.name || sid
    );
    const summary3dParts = [];
    if (structNames.length > 0) summary3dParts.push(structNames.join(', '));
    if (q.focusPathwayName) summary3dParts.push(`Via: ${q.focusPathwayName}`);

    const view3dBtnHtml = has3dLink
      ? `
        <button type="button" id="btn-exam-peek-3d" class="btn-exam-3d">
          <span>🧠 Ver no 3D</span>
          <small>${escapeHtml(summary3dParts.join(' · '))}</small>
        </button>
      `
      : '';

    const removedTagHtml =
      isCorrect && s.removedFromWrongIds?.has(q.id)
        ? '<span class="exam-removed-wrong-tag">✓ Removida do Caderno de Erros</span>'
        : '';

    const feedbackAndJustHtml = isAnswered
      ? `
        <div class="exam-feedback-banner ${isCorrect ? 'is-correct' : 'is-wrong'}" role="status">
          <div class="exam-feedback-status">
            <strong>${isCorrect ? '✓ Resposta Correta' : `✕ Incorreta — Gabarito: ${q.correctOption}`}</strong>
            ${removedTagHtml}
          </div>
          ${view3dBtnHtml}
        </div>
        <div class="exam-justification-box">
          <div class="exam-just-heading">Gabarito Comentado</div>
          <div class="exam-just-body">${formatParagraphsHtml(q.justification)}</div>
        </div>
      `
      : '';

    const isLast = idx >= total - 1;

    this.rootEl.innerHTML = `
      <div class="exam-modal-card is-runner">
        <div class="exam-modal-header is-runner-head">
          <div class="exam-runner-head-left">
            <button type="button" id="btn-exam-back-hub" class="mini-btn">← Voltar às Provas</button>
            <div class="exam-runner-title-wrap">
              <div class="exam-modal-kicker">${escapeHtml(trackText)}</div>
              <h2>${escapeHtml(s.title)}</h2>
            </div>
          </div>
          <div class="exam-runner-head-right">
            <span class="exam-counter-pill" id="exam-question-counter">Questão ${idx + 1} de ${total}</span>
            <button
              type="button"
              id="btn-toggle-flag"
              class="exam-flag-btn ${flagged ? 'is-flagged' : ''}"
              aria-pressed="${flagged ? 'true' : 'false'}"
            >${flagged ? '🚩 Marcada p/ revisar' : '🚩 Marcar para revisar'}</button>
            <button type="button" id="btn-exam-close" class="mini-btn" title="Fechar Provas">✕</button>
          </div>
        </div>

        <div class="exam-nav-strip" role="navigation" aria-label="Navegação das Questões">
          ${navDotsHtml}
        </div>

        <div class="exam-scroll-body exam-runner-body">
          <div class="exam-q-stem">${formatParagraphsHtml(q.stem)}</div>
          <div class="exam-opt-hint">
            Dica: clique em <strong>✂</strong> à direita (ou botão direito) para riscar alternativas antes de responder.
          </div>
          <div class="exam-options-list">${optionsHtml}</div>
          ${feedbackAndJustHtml}
        </div>

        <div class="exam-runner-footer">
          <button type="button" id="btn-exam-prev" class="mini-btn" ${idx === 0 ? 'disabled' : ''}>
            ◀ Anterior
          </button>
          <span class="exam-answered-count">Respondidas: <strong>${answeredTotal}</strong> de ${total}</span>
          ${
            isLast
              ? `<button type="button" id="btn-exam-finish" class="exam-primary-btn">Finalizar e Ver Resultado</button>`
              : `<button type="button" id="btn-exam-next" class="exam-primary-btn">Próxima ▶</button>`
          }
        </div>
      </div>
    `;

    this.rootEl.querySelector('#btn-exam-close')?.addEventListener('click', () => this.close());
    this.rootEl.querySelector('#btn-exam-back-hub')?.addEventListener('click', () => {
      this.mode = 'hub';
      this.is3dPeek = false;
      this.session = null;
      this._render({ resetBodyScroll: true });
    });

    this.rootEl.querySelector('#btn-toggle-flag')?.addEventListener('click', () => {
      toggleQuestionFlag(q.id);
      this.onProgressChanged?.();
      this._render({ preserveBodyScroll: true });
    });

    this.rootEl.querySelectorAll('.exam-nav-dot[data-q-idx]').forEach((dot) => {
      dot.addEventListener('click', () => {
        this._goToQuestion(Number(dot.dataset.qIdx));
      });
    });

    this.rootEl.querySelectorAll('.exam-opt-btn[data-letter]').forEach((btn) => {
      const letter = btn.dataset.letter;
      btn.addEventListener('click', () => {
        this._selectAnswer(q, letter);
      });
      btn.addEventListener('contextmenu', (e) => {
        if (!isAnswered) {
          e.preventDefault();
          this._toggleEliminated(q, letter);
        }
      });
    });

    this.rootEl.querySelectorAll('.exam-opt-strike[data-strike-letter]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._toggleEliminated(q, btn.dataset.strikeLetter);
      });
    });

    this.rootEl.querySelector('#btn-exam-peek-3d')?.addEventListener('click', () => {
      this._enter3dPeek(q);
    });

    this.rootEl.querySelector('#btn-exam-prev')?.addEventListener('click', () => {
      this._goToQuestion(idx - 1);
    });
    this.rootEl.querySelector('#btn-exam-next')?.addEventListener('click', () => {
      this._goToQuestion(idx + 1);
    });
    this.rootEl.querySelector('#btn-exam-finish')?.addEventListener('click', () => {
      this._finishSession();
    });
  }

  _renderPeekBar() {
    const s = this.session;
    const q = s.questions[s.currentIndex];
    const total = s.questions.length;
    const answers = this._getSessionAnswers();
    const ans = answers[q.id];
    const structChips = (q.focusStructureIds || [])
      .map((sid) => {
        const name = this.centroids?.[sid]?.name || sid;
        return `<button type="button" class="chip-btn exam-peek-chip" data-peek-sid="${sid}">${escapeHtml(name)}</button>`;
      })
      .join('');
    const pwBadge = q.focusPathwayName
      ? `<span class="exam-peek-pw">${escapeHtml(q.focusPathwayName)}</span>`
      : '';

    this.rootEl.innerHTML = `
      <div class="exam-peek-bar" role="region" aria-label="Visualização 3D da Questão">
        <div class="exam-peek-info">
          <div class="exam-peek-kicker">
            <span>${escapeHtml(s.title)}</span>
            <strong>Questão ${s.currentIndex + 1}/${total} · Gabarito ${escapeHtml(q.correctOption)}${ans ? ` (Você: ${escapeHtml(ans)})` : ''}</strong>
          </div>
          <div class="exam-peek-chips">
            ${structChips}
            ${pwBadge}
          </div>
        </div>
        <div class="exam-peek-actions">
          <button type="button" id="btn-return-from-3d" class="exam-primary-btn">
            ↩ Voltar para a Questão ${s.currentIndex + 1}
          </button>
        </div>
      </div>
    `;

    this.rootEl.querySelectorAll('.exam-peek-chip[data-peek-sid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onFocusSingleStructure?.(btn.dataset.peekSid);
      });
    });

    this.rootEl.querySelector('#btn-return-from-3d')?.addEventListener('click', () => {
      this._exit3dPeek();
    });
  }

  _renderResults() {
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
      } else if (ans === q.correctOption) {
        correctCount += 1;
      } else {
        wrongCount += 1;
        wrongQuestions.push({ q, qIdx });
      }
    });

    const total = questions.length;
    const pct = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const flaggedCount = questions.filter((q) => isQuestionFlagged(q.id)).length;

    const filteredItems = questions
      .map((q, qIdx) => ({ q, qIdx, ans: answers[q.id] || null, flagged: isQuestionFlagged(q.id) }))
      .filter((item) => {
        if (this.resultsFilter === 'wrong') {
          return item.ans && item.ans !== item.q.correctOption;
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
              const isOk = ans === q.correctOption;
              const statusLabel = !ans
                ? 'Em branco'
                : isOk
                ? `Correta (${ans})`
                : `Errou (${ans} · Gab: ${q.correctOption})`;
              const cls = !ans ? 'is-blank' : isOk ? 'is-ok' : 'is-err';
              const previewStem =
                q.stem.length > 135 ? `${q.stem.slice(0, 132)}...` : q.stem;

              return `
                <button type="button" class="exam-res-item ${cls}" data-open-qidx="${qIdx}">
                  <div class="exam-res-item-head">
                    <strong>Questão ${qIdx + 1}</strong>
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

    this.rootEl.innerHTML = `
      <div class="exam-modal-card is-results">
        <div class="exam-modal-header">
          <div>
            <div class="exam-modal-kicker">Resultado Final</div>
            <h2>${escapeHtml(s.title)}</h2>
          </div>
          <button type="button" id="btn-exam-close" class="mini-btn">✕ Fechar</button>
        </div>

        <div class="exam-scroll-body">
          <div class="exam-results-summary">
            <div class="exam-score-hero ${pct >= 70 ? 'is-good' : pct >= 50 ? 'is-mid' : 'is-low'}">
              <strong>${correctCount}/${total}</strong>
              <span>${pct}% de acerto</span>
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
              id="btn-results-redo-wrong"
              class="exam-primary-btn is-danger"
              ${wrongQuestions.length === 0 ? 'disabled' : ''}
            >📕 Refazer Só as que Errei (${wrongQuestions.length})</button>
            <button type="button" id="btn-results-redo-full" class="mini-btn">
              ↻ Refazer Prova Completa
            </button>
            <button type="button" id="btn-results-back-hub" class="mini-btn">
              ← Voltar ao Hub de Provas
            </button>
          </div>

          <div class="exam-results-filter-bar" role="tablist">
            <button type="button" class="exam-scope-pill ${this.resultsFilter === 'all' ? 'is-active' : ''}" data-res-filter="all">
              Todas (${total})
            </button>
            <button type="button" class="exam-scope-pill ${this.resultsFilter === 'wrong' ? 'is-active' : ''}" data-res-filter="wrong">
              Erradas (${wrongCount})
            </button>
            <button type="button" class="exam-scope-pill ${this.resultsFilter === 'flagged' ? 'is-active' : ''}" data-res-filter="flagged">
              Marcadas para Revisar (${flaggedCount})
            </button>
          </div>

          <div class="exam-results-list">${listHtml}</div>
        </div>
      </div>
    `;

    this.rootEl.querySelector('#btn-exam-close')?.addEventListener('click', () => this.close());
    this.rootEl.querySelector('#btn-results-back-hub')?.addEventListener('click', () => {
      this.mode = 'hub';
      this.session = null;
      this._render({ resetBodyScroll: true });
    });

    this.rootEl.querySelector('#btn-results-redo-wrong')?.addEventListener('click', () => {
      if (wrongQuestions.length === 0) return;
      this._startDynamicSession({
        type: 'redo_wrong',
        title: `Refazendo Erros — ${s.title}`,
        subtitle: `${wrongQuestions.length} questão(ões) errada(s)`,
        sourceExamId: s.id,
        questions: wrongQuestions.map((w) => w.q),
      });
    });

    this.rootEl.querySelector('#btn-results-redo-full')?.addEventListener('click', () => {
      if (s.type === 'exam') {
        this._startRegularExam(s.id, { restart: true });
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

    this.rootEl.querySelectorAll('[data-res-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.resultsFilter = btn.dataset.resFilter;
        this._renderResults();
      });
    });

    this.rootEl.querySelectorAll('.exam-res-item[data-open-qidx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.mode = 'runner';
        this._goToQuestion(Number(btn.dataset.openQidx));
      });
    });
  }
}
