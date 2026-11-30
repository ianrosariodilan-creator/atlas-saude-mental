import {
  bindSubstanceComparisonEvents,
  renderSubstanceComparisonHtml,
} from './substanceCompareWidget.js';

const SHORT_DISORDER_NAMES = {
  tag: 'TAG',
  toc: 'TOC',
  tdm: 'TDM',
  tab: 'TAB',
  recompensa_craving: 'TUS',
  esquizofrenia: 'Esquizofrenia',
  catatonia: 'Catatonia',
  tei_tod: 'TOD/TEI',
  tc: 'TC',
  borderline: 'TPB',
  antissocial: 'TP Antissocial',
};

function deriveShortDisorderName(submoduleId, submoduleLabel) {
  if (submoduleId && SHORT_DISORDER_NAMES[submoduleId]) {
    return SHORT_DISORDER_NAMES[submoduleId];
  }
  const raw = String(submoduleLabel || '').split('(')[0].trim();
  return raw || 'Transtorno';
}

export class GuidedTourBar {
  constructor(rootEl, { onStepChange, onExit, onLayoutChange, onSubstanceHighlight } = {}) {
    this.rootEl = rootEl;
    this.onStepChange = onStepChange;
    this.onExit = onExit;
    this.onLayoutChange = onLayoutChange;
    this.onSubstanceHighlight = onSubstanceHighlight;

    this.active = false;
    this.isCollapsed = false;
    this.submoduleId = '';
    this.submoduleLabel = '';
    this.shortDisorderName = 'Transtorno';
    this.steps = [];
    this.preparationNotice = null;
    this.substanceComparison = null;
    this.selectedSubstanceId = null;
    this.currentIndex = 0;
    this.isPlaying = false;
    this._playTimer = null;
    this._manualScrollTarget = null;
    this._manualScrollUntil = 0;

    this._onKeyDown = (e) => {
      if (!this.active) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        e.preventDefault();
        this.close(true);
      } else if (e.key === 'ArrowRight' && this.steps.length > 0) {
        e.preventDefault();
        this.stopAutoplay();
        this.goToStep(this.currentIndex + 1);
      } else if (e.key === 'ArrowLeft' && this.steps.length > 0) {
        e.preventDefault();
        this.stopAutoplay();
        this.goToStep(this.currentIndex - 1);
      }
    };

    window.addEventListener('keydown', this._onKeyDown);

    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => {
        if (this.active && !this.isCollapsed) {
          this._notifyLayout({ adjustZoom: false });
        }
      });
      this._resizeObserver.observe(this.rootEl);
    }
  }

  _notifyLayout({ adjustZoom = false } = {}) {
    if (!this.active || this.rootEl.hidden) {
      this.onLayoutChange?.({ active: false, expanded: false, heightPx: 0, adjustZoom });
      return;
    }
    if (this.isCollapsed) {
      this.onLayoutChange?.({ active: true, expanded: false, heightPx: 0, adjustZoom });
      return;
    }
    const card = this.rootEl.querySelector('.guided-card');
    const cardHeight = card ? Math.ceil(card.getBoundingClientRect().height) : this.rootEl.offsetHeight;
    const obstruction = cardHeight > 0 ? cardHeight + 18 : 0;
    this.onLayoutChange?.({
      active: true,
      expanded: true,
      heightPx: obstruction,
      adjustZoom,
    });
  }

  open({
    submoduleId = '',
    submoduleLabel = '',
    steps = [],
    preparationNotice = null,
    substanceComparison = null,
  }) {
    this.stopAutoplay();
    this.active = true;
    this.isCollapsed = false;
    this.submoduleId = submoduleId || '';
    this.submoduleLabel = submoduleLabel || '';
    this.shortDisorderName = deriveShortDisorderName(submoduleId, submoduleLabel);
    this.steps = Array.isArray(steps) ? steps : [];
    this.preparationNotice = preparationNotice;
    this.substanceComparison = substanceComparison || null;
    this.selectedSubstanceId = substanceComparison?.substances?.[0]?.id || null;
    this.currentIndex = 0;
    this.rootEl.hidden = false;

    this._render({ resetScroll: true });
    // Notify layout BEFORE onStepChange so flyToCameraSpec already applies expanded zoom scale
    this._notifyLayout({ adjustZoom: this.steps.length === 0 });
    requestAnimationFrame(() => {
      this._notifyLayout({ adjustZoom: false });
    });

    if (this.steps.length > 0) {
      this.onStepChange?.(this.steps[0], 0);
    }
  }

  close(notify = false) {
    if (!this.active && this.rootEl.hidden) return;
    this.stopAutoplay();
    this.active = false;
    this.isCollapsed = false;
    this.steps = [];
    this.substanceComparison = null;
    this.selectedSubstanceId = null;
    this.rootEl.hidden = true;
    this.rootEl.innerHTML = '';
    this.onLayoutChange?.({ active: false, expanded: false, heightPx: 0, adjustZoom: true });
    if (notify) {
      this.onExit?.();
    }
  }

  goToStep(index) {
    if (this.steps.length === 0) return;
    const clamped = Math.max(0, Math.min(this.steps.length - 1, index));
    if (clamped === this.currentIndex && this.isPlaying) {
      this.stopAutoplay();
      this._render({ resetScroll: false });
      return;
    }
    this.currentIndex = clamped;
    this._render({ resetScroll: true });
    requestAnimationFrame(() => {
      if (!this.isCollapsed) {
        this._notifyLayout({ adjustZoom: false });
      }
    });
    this.onStepChange?.(this.steps[clamped], clamped);
  }

  toggleCollapse() {
    if (!this.active) return;
    this.isCollapsed = !this.isCollapsed;
    this._render({ resetScroll: true });
    requestAnimationFrame(() => {
      this._notifyLayout({ adjustZoom: true });
    });
  }

  toggleAutoplay() {
    if (this.isPlaying) {
      this.stopAutoplay();
      this._render({ resetScroll: false });
      return;
    }
    if (this.steps.length <= 1) return;
    if (this.currentIndex >= this.steps.length - 1) {
      this.goToStep(0);
    }
    this.isPlaying = true;
    this._render({ resetScroll: false });
    this._playTimer = window.setInterval(() => {
      if (!this.active) {
        this.stopAutoplay();
        return;
      }
      if (this.currentIndex >= this.steps.length - 1) {
        this.stopAutoplay();
        this._render({ resetScroll: false });
        return;
      }
      this.goToStep(this.currentIndex + 1);
    }, 8000);
  }

  stopAutoplay() {
    this.isPlaying = false;
    if (this._playTimer !== null) {
      window.clearInterval(this._playTimer);
      this._playTimer = null;
    }
  }

  _updateActiveAnchor(targetId) {
    this.rootEl.querySelectorAll('.guided-anchor-pill').forEach((pill) => {
      pill.classList.toggle('is-active', pill.dataset.target === targetId);
    });
  }

  _bindScrollSpy() {
    const scrollEl = this.rootEl.querySelector('.guided-scroll-body');
    if (!scrollEl) return;

    const sections = [...scrollEl.querySelectorAll('.guided-sec[id]')];
    if (sections.length === 0) return;

    const syncSpy = () => {
      if (Date.now() < this._manualScrollUntil && this._manualScrollTarget) {
        this._updateActiveAnchor(this._manualScrollTarget);
        return;
      }
      const nearBottom = scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 10;
      if (nearBottom) {
        this._updateActiveAnchor(sections[sections.length - 1].id);
        return;
      }
      const probeTop = scrollEl.scrollTop + 26;
      let activeId = sections[0].id;
      for (const sec of sections) {
        const relTop = sec.offsetTop - scrollEl.offsetTop;
        if (relTop <= probeTop) {
          activeId = sec.id;
        }
      }
      this._updateActiveAnchor(activeId);
    };

    scrollEl.addEventListener('scroll', syncSpy, { passive: true });
    this.rootEl.querySelectorAll('.guided-anchor-pill[data-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.target;
        const targetEl = scrollEl.querySelector(`#${targetId}`);
        if (!targetEl) return;
        this._manualScrollTarget = targetId;
        this._manualScrollUntil = Date.now() + 550;
        this._updateActiveAnchor(targetId);
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  _render({ resetScroll = false } = {}) {
    if (!this.active) return;

    if (this.steps.length === 0) {
      this.rootEl.innerHTML = `
        <div class="guided-card guided-prep-card">
          <div class="guided-bar-top">
            <div class="guided-top-left">
              <span class="guided-badge">${this.submoduleLabel}</span>
            </div>
            <div class="guided-top-actions">
              <button type="button" id="btn-guided-exit" class="guided-icon-btn guided-exit-btn" title="Sair (Esc)">✕</button>
            </div>
          </div>
          <div class="guided-prep-msg">
            ${this.preparationNotice || 'Roteiro guiado em preparação.'}
          </div>
        </div>
      `;
      this.rootEl.querySelector('#btn-guided-exit')?.addEventListener('click', () => this.close(true));
      return;
    }

    const step = this.steps[this.currentIndex];
    const dotsHtml = this.steps
      .map(
        (s, idx) => `
        <button
          type="button"
          class="step-dot ${idx === this.currentIndex ? 'active' : idx < this.currentIndex ? 'visited' : ''}"
          data-step-idx="${idx}"
          title="Passo ${idx + 1}: ${s.title}"
          aria-label="Ir para o passo ${idx + 1}"
        ></button>`
      )
      .join('');

    const isRich = Array.isArray(step.keyPoints) && step.keyPoints.length > 0;

    let anchorsHtml = '';
    let bodyHtml = '';

    if (!this.isCollapsed) {
      if (isRich) {
        const hasSubstances = Boolean(
          step.hasSubstanceSelector && this.substanceComparison?.substances?.length
        );
        const pills = [
          { id: 'guided-sec-keypoints', label: '🎯 Pontos-Chave' },
          ...(hasSubstances
            ? [{ id: 'guided-sec-substances', label: '🧪 6 Substâncias · Mouse Party' }]
            : []),
          { id: 'guided-sec-circuit', label: 'Circuito' },
          { id: 'guided-sec-example', label: `Normal vs. ${this.shortDisorderName}` },
          { id: 'guided-sec-mediators', label: 'Mediadores → Sintomas' },
        ];
        anchorsHtml = `
          <div class="guided-anchor-bar" role="tablist" aria-label="Navegação do Passo">
            ${pills
              .map(
                (p, i) =>
                  `<button type="button" class="guided-anchor-pill ${i === 0 ? 'is-active' : ''}" data-target="${p.id}">${p.label}</button>`
              )
              .join('')}
          </div>
        `;

        const keyPointsHtml = step.keyPoints.map((pt) => `<li>${pt}</li>`).join('');
        const substanceSectionHtml = hasSubstances
          ? `
            <section id="guided-sec-substances" class="guided-sec guided-sec-substances">
              <h4>🧪 Comparador das 6 Substâncias + Mouse Party</h4>
              <div id="guided-substance-mount">
                ${renderSubstanceComparisonHtml(this.substanceComparison, this.selectedSubstanceId, {
                  fallbackFirst: true,
                })}
              </div>
            </section>`
          : '';
        const mediatorsHtml = (step.symptomLinks || [])
          .map(
            (link) => `
            <div class="mediator-item">
              <div class="mediator-badge">${link.mediator}</div>
              <div class="mediator-effect">${link.effect}</div>
            </div>`
          )
          .join('');

        bodyHtml = `
          <div class="guided-scroll-body" id="guided-scroll-body">
            <section id="guided-sec-keypoints" class="guided-sec guided-sec-keypoints">
              <h4>🎯 Pontos-Chave</h4>
              <ul>${keyPointsHtml}</ul>
            </section>
            ${substanceSectionHtml}
            <section id="guided-sec-circuit" class="guided-sec">
              <h4>Entenda o Circuito</h4>
              <p>${step.mechanism}</p>
            </section>
            <section id="guided-sec-example" class="guided-sec guided-sec-example">
              <h4>Na Prática: Normal vs. ${this.shortDisorderName}</h4>
              <p>${step.everydayExample}</p>
            </section>
            <section id="guided-sec-mediators" class="guided-sec">
              <h4>Do Mediador ao Sintoma</h4>
              <div class="mediator-list">${mediatorsHtml}</div>
            </section>
          </div>
        `;
      } else {
        const legacyPills = [];
        if (step.keyTakeaway) {
          legacyPills.push({ id: 'guided-sec-keypoints', label: '🎯 Pontos-Chave' });
        }
        if (step.narration) {
          legacyPills.push({ id: 'guided-sec-circuit', label: 'Circuito' });
        }

        anchorsHtml =
          legacyPills.length > 0
            ? `
          <div class="guided-anchor-bar" role="tablist" aria-label="Navegação do Passo">
            ${legacyPills
              .map(
                (p, i) =>
                  `<button type="button" class="guided-anchor-pill ${i === 0 ? 'is-active' : ''}" data-target="${p.id}">${p.label}</button>`
              )
              .join('')}
          </div>`
            : '';

        bodyHtml = `
          <div class="guided-scroll-body" id="guided-scroll-body">
            ${
              step.keyTakeaway
                ? `
              <section id="guided-sec-keypoints" class="guided-sec guided-sec-keypoints">
                <h4>🎯 Ponto-Chave</h4>
                <p>${step.keyTakeaway}</p>
              </section>`
                : ''
            }
            ${
              step.narration
                ? `
              <section id="guided-sec-circuit" class="guided-sec">
                <h4>Entenda o Circuito</h4>
                <p>${step.narration}</p>
              </section>`
                : ''
            }
          </div>
        `;
      }
    }

    this.rootEl.innerHTML = `
      <div class="guided-card ${this.isCollapsed ? 'is-collapsed' : ''}">
        <div class="guided-bar-top">
          <div class="guided-top-left">
            <div class="step-dots">${dotsHtml}</div>
            <span class="guided-counter">Passo ${this.currentIndex + 1}/${this.steps.length}</span>
            <span class="guided-badge">${step.badge}</span>
            <span class="guided-step-title" title="${step.title}">${step.title}</span>
          </div>
          <div class="guided-top-actions">
            <button
              type="button"
              id="btn-guided-prev"
              class="guided-icon-btn"
              title="Passo anterior (←)"
              aria-label="Passo anterior"
              ${this.currentIndex === 0 ? 'disabled' : ''}
            >◀</button>
            <button
              type="button"
              id="btn-guided-next"
              class="guided-icon-btn"
              title="Próximo passo (→)"
              aria-label="Próximo passo"
              ${this.currentIndex === this.steps.length - 1 ? 'disabled' : ''}
            >▶</button>
            <button
              type="button"
              id="btn-guided-play"
              class="guided-icon-btn guided-play-mini ${this.isPlaying ? 'is-playing' : ''}"
              title="${this.isPlaying ? 'Pausar reprodução automática' : 'Reproduzir passos (8s)'}"
              aria-label="Play ou Pausar"
            >⏯${this.isPlaying ? '<span class="guided-play-timer">8s</span>' : ''}</button>
            <button
              type="button"
              id="btn-guided-collapse"
              class="guided-icon-btn"
              title="${this.isCollapsed ? 'Expandir card da aula' : 'Recolher card e centralizar 3D'}"
              aria-label="${this.isCollapsed ? 'Expandir card' : 'Recolher card'}"
            >${this.isCollapsed ? '▴' : '▾'}</button>
            <button
              type="button"
              id="btn-guided-exit"
              class="guided-icon-btn guided-exit-btn"
              title="Sair da Aula Guiada (Esc)"
              aria-label="Sair da Aula Guiada"
            >✕</button>
          </div>
        </div>
        ${anchorsHtml}
        ${bodyHtml}
      </div>
    `;

    this.rootEl.querySelector('#btn-guided-exit')?.addEventListener('click', () => this.close(true));
    this.rootEl.querySelector('#btn-guided-collapse')?.addEventListener('click', () => this.toggleCollapse());
    this.rootEl.querySelector('#btn-guided-prev')?.addEventListener('click', () => {
      this.stopAutoplay();
      this.goToStep(this.currentIndex - 1);
    });
    this.rootEl.querySelector('#btn-guided-next')?.addEventListener('click', () => {
      this.stopAutoplay();
      this.goToStep(this.currentIndex + 1);
    });
    this.rootEl.querySelector('#btn-guided-play')?.addEventListener('click', () => {
      this.toggleAutoplay();
    });
    this.rootEl.querySelectorAll('.step-dot').forEach((dot) => {
      dot.addEventListener('click', () => {
        this.stopAutoplay();
        this.goToStep(Number(dot.dataset.stepIdx));
      });
    });

    if (!this.isCollapsed) {
      const scrollEl = this.rootEl.querySelector('.guided-scroll-body');
      if (scrollEl && resetScroll) {
        scrollEl.scrollTop = 0;
        this._manualScrollTarget = null;
        this._manualScrollUntil = 0;
      }
      this._bindSubstanceSection();
      this._bindScrollSpy();
    }
  }

  _bindSubstanceSection() {
    const mountEl = this.rootEl.querySelector('#guided-substance-mount');
    if (!mountEl || !this.substanceComparison) return;
    bindSubstanceComparisonEvents(mountEl, {
      onSelectSubstance: (substanceId) => {
        const sub = this.substanceComparison.substances?.find((s) => s.id === substanceId);
        if (!sub) return;
        this.selectedSubstanceId = sub.id;
        mountEl.innerHTML = renderSubstanceComparisonHtml(
          this.substanceComparison,
          this.selectedSubstanceId,
          { fallbackFirst: true }
        );
        this._bindSubstanceSection();
        this.onSubstanceHighlight?.(sub);
        requestAnimationFrame(() => {
          this._notifyLayout({ adjustZoom: false });
        });
      },
    });
  }

  dispose() {
    this.stopAutoplay();
    this._resizeObserver?.disconnect();
    window.removeEventListener('keydown', this._onKeyDown);
  }
}
