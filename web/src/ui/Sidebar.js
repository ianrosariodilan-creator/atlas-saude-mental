import { ACTIVITY_META, PATHWAY_TYPE_LABELS } from '../data/clinicalKnowledge.js';

function normalizeText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export class Sidebar {
  constructor(rootEl, problemsMap, centroids, callbacks) {
    this.rootEl = rootEl;
    this.problemsMap = problemsMap;
    this.centroids = centroids || {};
    this.callbacks = callbacks || {};
    this.userEmail = this.callbacks.userEmail || '';
    this.appMode = 'tutoria';
    this.morphoData = null;
    this.activeSubmoduleId = null;
    this.currentSubmodule = null;
    this.activeIntervention = null;
    this.isComparingBasal = false;
    this.selectedPathwayIndex = null;
    this.spoilerMask = false;

    this._buildSearchIndex(this.centroids);
    this._render();
  }

  _buildSearchIndex(centroidsObj) {
    this.searchableStructures = Object.values(centroidsObj || {})
      .filter((entry) => entry && entry.id !== 'cortex_glass' && entry.id !== 'brainstem_ref')
      .map((entry) => ({
        id: entry.id,
        name: entry.name,
        atlas: entry.atlas,
        searchKey: normalizeText(`${entry.name} ${entry.id} ${entry.atlas}`),
      }));
  }

  setSearchCentroids(centroidsObj) {
    if (!centroidsObj) return;
    this._buildSearchIndex(centroidsObj);
  }

  _render() {
    const problemsHtml = this.problemsMap.problems
      .map((problem, idx) => {
        const submodulesHtml = problem.submodules
          .map(
            (sub) => `
            <button
              type="button"
              class="sub-btn"
              data-problem-id="${problem.id}"
              data-submodule-id="${sub.id}"
            >
              <span>${sub.label}</span>
              <span class="sub-count">${sub.structures.length} est.</span>
            </button>`
          )
          .join('');

        return `
          <details class="problem-group" data-problem-group="${problem.id}" ${idx === 0 ? 'open' : ''}>
            <summary class="problem-summary">${problem.title}</summary>
            <div class="submodule-list">${submodulesHtml}</div>
          </details>`;
      })
      .join('');

    const logoutTitle = this.userEmail
      ? `Conectado como ${this.userEmail} — Clique para sair`
      : 'Encerrar sessão';

    this.rootEl.innerHTML = `
      <div class="sidebar-header">
        <div class="sidebar-header-top">
          <div class="brand-badge">MNI152 2009c · CEP Saúde Mental</div>
          <button
            type="button"
            id="btn-logout"
            class="logout-header-btn"
            title="${logoutTitle}"
          >
            Sair
          </button>
        </div>
        <h1>Atlas Neuroanatômico 3D</h1>

        <div class="quick-search-wrap">
          <input
            type="search"
            id="quick-search-input"
            class="quick-search-input"
            placeholder="Buscar estrutura (ex: STN, Locus, Amígdala)..."
            autocomplete="off"
          />
          <div id="quick-search-results" class="quick-search-results" hidden></div>
        </div>

        <button type="button" id="btn-sidebar-exams" class="sidebar-exams-btn">
          <span class="sidebar-exams-icon">📝</span>
          <span class="sidebar-exams-text">Provas / Simulados</span>
          <span id="sidebar-exams-badge" class="sidebar-exams-badge">19 provas</span>
        </button>
      </div>

      <div class="sidebar-scroll">
        <details class="section-accordion" id="acc-modules" open>
          <summary class="accordion-summary" id="acc-modules-summary">Módulos — 6 Problemas do CEP</summary>
          <div class="accordion-body">
            <button type="button" id="btn-free-overview" class="overview-btn active">
              Visão Geral / Exploração Livre
            </button>
            <div class="problems-accordion" id="tutoria-problems-accordion">${problemsHtml}</div>
            <div class="problems-accordion" id="morpho-roteiros-accordion" hidden></div>
            <div class="problems-accordion" id="videos-catalog-list" hidden></div>
          </div>
        </details>

        <details class="section-accordion" id="legend-section" open hidden>
          <summary class="accordion-summary">Vias Neurais do Submódulo</summary>
          <div class="accordion-body">
            <div id="pathway-legend" class="pathway-legend"></div>
          </div>
        </details>

        <details class="section-accordion" id="acc-mri" open>
          <summary class="accordion-summary">Ressonância Magnética (RM)</summary>
          <div class="accordion-body">
            <div class="control-label">Ponderação</div>
            <div class="segmented-group" id="mri-mod-segmented">
              <button type="button" class="seg-btn active" data-mri-mod="off">Desligada</button>
              <button type="button" class="seg-btn" data-mri-mod="t1">T1</button>
              <button type="button" class="seg-btn" data-mri-mod="t2">T2</button>
            </div>

            <div id="mri-controls-body" class="mri-subcontrols" hidden>
              <div class="control-label">Plano da RM</div>
              <div class="segmented-group" id="mri-plane-segmented">
                <button type="button" class="seg-btn active" data-mri-plane="axial">Axial (Z)</button>
                <button type="button" class="seg-btn" data-mri-plane="coronal">Coronal (Y)</button>
                <button type="button" class="seg-btn" data-mri-plane="sagittal">Sagital (X)</button>
              </div>

              <div class="control-label">Modo de Exibição</div>
              <div class="segmented-group" id="mri-mode-segmented">
                <button type="button" class="seg-btn active" data-mri-mode="split">Lado a Lado (50/50)</button>
                <button type="button" class="seg-btn" data-mri-mode="overlay">Sobreposição 3D</button>
              </div>

              <div class="slider-row">
                <div class="slider-header">
                  <span id="mri-slice-label">Fatia Axial (Z)</span>
                  <span id="mri-slice-val">0 mm</span>
                </div>
                <input type="range" id="slider-mri-slice" min="-76" max="86" value="0" step="1" />
              </div>

              <div id="mri-split-controls" class="mri-mode-box">
                <div class="control-label">Corte 3D Sincronizado</div>
                <div class="segmented-group" id="mri-cut-segmented">
                  <button type="button" class="seg-btn active" data-mri-cut="true">Cortar Estruturas</button>
                  <button type="button" class="seg-btn" data-mri-cut="false">Apenas Guia + Córtex</button>
                </div>
              </div>
              <label class="toggle-item mri-flip-check">
                <input type="checkbox" id="check-mri-flip" />
                <span>Inverter Lado do Corte 3D</span>
              </label>

              <div id="mri-overlay-controls" class="mri-mode-box" hidden>
                <div class="slider-row">
                  <div class="slider-header">
                    <span>Opacidade da Fatia 3D</span>
                    <span id="mri-opacity-val">85%</span>
                  </div>
                  <input type="range" id="slider-mri-opacity" min="10" max="100" value="85" />
                </div>
              </div>

              <div class="mri-bc-grid">
                <div class="slider-row">
                  <div class="slider-header">
                    <span>Brilho</span>
                    <span id="mri-bright-val">100%</span>
                  </div>
                  <input type="range" id="slider-mri-bright" min="50" max="160" value="100" />
                </div>
                <div class="slider-row">
                  <div class="slider-header">
                    <span>Contraste</span>
                    <span id="mri-contrast-val">100%</span>
                  </div>
                  <input type="range" id="slider-mri-contrast" min="50" max="180" value="100" />
                </div>
              </div>
            </div>
          </div>
        </details>

        <details class="section-accordion" id="acc-layers" open>
          <summary class="accordion-summary">Camadas, Hemisfério &amp; Rótulos</summary>
          <div class="accordion-body">
            <div class="control-label">Hemisfério</div>
            <div class="segmented-group" id="hemi-segmented">
              <button type="button" class="seg-btn" data-hemi="left">Esq</button>
              <button type="button" class="seg-btn" data-hemi="right">Dir</button>
              <button type="button" class="seg-btn active" data-hemi="both">Ambos</button>
            </div>

            <div class="control-label">Rótulos 3D</div>
            <div class="segmented-group" id="labels-segmented">
              <button type="button" class="seg-btn" data-label-mode="hidden">Ocultos</button>
              <button type="button" class="seg-btn active" data-label-mode="hover">Hover / Seleção</button>
              <button type="button" class="seg-btn" data-label-mode="all">Todos (Anticolisão)</button>
            </div>

            <div class="toggle-grid">
              <label class="toggle-item">
                <input type="checkbox" id="toggle-cortex" checked />
                <span>Córtex em Vidro</span>
              </label>
              <label class="toggle-item">
                <input type="checkbox" id="toggle-structures" checked />
                <span>Estruturas</span>
              </label>
              <label class="toggle-item">
                <input type="checkbox" id="toggle-pathways" checked />
                <span>Vias Neurais</span>
              </label>
            </div>

            <div class="slider-row">
              <div class="slider-header">
                <span>Opacidade do Córtex</span>
                <span id="cortex-opacity-val">55%</span>
              </div>
              <input type="range" id="slider-cortex-opacity" min="0" max="100" value="55" />
            </div>
          </div>
        </details>

        <details class="section-accordion" id="acc-clips">
          <summary class="accordion-summary">Planos de Corte (Apenas Córtex)</summary>
          <div class="accordion-body">
            <div class="clip-header-actions">
              <button type="button" id="btn-reset-clips" class="mini-btn">Resetar Cortes</button>
            </div>
            ${this._renderClipControl('sagittal', 'Sagital (X)', -90, 90, 0)}
            ${this._renderClipControl('coronal', 'Coronal (Y)', -120, 90, 10)}
            ${this._renderClipControl('axial', 'Axial (Z)', -70, 105, 20)}
          </div>
        </details>

        <details class="section-accordion" id="acc-camera" open>
          <summary class="accordion-summary">Câmera Rápida &amp; Link</summary>
          <div class="accordion-body">
            <div class="camera-grid">
              <button type="button" class="cam-btn active" data-cam="anterolateral">3/4 Anterolat.</button>
              <button type="button" class="cam-btn" data-cam="frontal">Frontal</button>
              <button type="button" class="cam-btn" data-cam="left">Lateral Esq.</button>
              <button type="button" class="cam-btn" data-cam="right">Lateral Dir.</button>
              <button type="button" class="cam-btn" data-cam="superior">Superior</button>
              <button type="button" class="cam-btn" data-cam="deep">Zoom Profundo</button>
              <button type="button" class="cam-btn cam-btn-morpho" data-cam="inferior_willis" hidden>Base / Willis</button>
            </div>
            <button type="button" id="btn-copy-link" class="copy-link-btn">
              Copiar Link da Visão (#url)
            </button>
          </div>
        </details>
      </div>

      <div class="sidebar-footer">
        <button type="button" id="btn-credits" class="credits-btn">
          Créditos / Fontes (CerebrA &amp; CIT168)
        </button>
      </div>
    `;

    this._bindEvents();
  }

  _renderClipControl(axis, label, min, max, initial) {
    return `
      <div class="clip-control" data-axis="${axis}">
        <div class="clip-row">
          <label class="clip-check">
            <input type="checkbox" class="clip-enable" data-axis="${axis}" />
            <span>${label}</span>
          </label>
          <label class="clip-flip">
            <input type="checkbox" class="clip-flip-input" data-axis="${axis}" />
            <span>Inverter</span>
          </label>
          <span class="clip-val" id="clip-val-${axis}">${initial} mm</span>
        </div>
        <input type="range" class="clip-slider" data-axis="${axis}" min="${min}" max="${max}" value="${initial}" />
      </div>
    `;
  }

  _renderSearchResults(query) {
    const resultsEl = this.rootEl.querySelector('#quick-search-results');
    const q = normalizeText(query).trim();
    if (!q) {
      resultsEl.hidden = true;
      resultsEl.innerHTML = '';
      return;
    }

    const matches = this.searchableStructures
      .filter((s) => s.searchKey.includes(q))
      .slice(0, 10);

    if (matches.length === 0) {
      resultsEl.innerHTML = '<div class="search-empty">Nenhuma estrutura encontrada</div>';
      resultsEl.hidden = false;
      return;
    }

    resultsEl.innerHTML = matches
      .map(
        (m) => `
        <button type="button" class="search-result-btn" data-sid="${m.id}">
          <span class="search-name">${m.name}</span>
          <span class="search-meta">${m.id} · ${m.atlas}</span>
        </button>`
      )
      .join('');
    resultsEl.hidden = false;

    resultsEl.querySelectorAll('.search-result-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.sid;
        resultsEl.hidden = true;
        this.rootEl.querySelector('#quick-search-input').value = '';
        this.callbacks.onSearchStructure?.(sid);
      });
    });
  }

  _bindEvents() {
    const searchInput = this.rootEl.querySelector('#quick-search-input');
    const resultsEl = this.rootEl.querySelector('#quick-search-results');

    searchInput.addEventListener('input', (e) => {
      this._renderSearchResults(e.target.value);
    });
    searchInput.addEventListener('focus', (e) => {
      if (e.target.value.trim()) this._renderSearchResults(e.target.value);
    });
    this._onDocClick = (e) => {
      if (!this.rootEl.querySelector('.quick-search-wrap')?.contains(e.target)) {
        resultsEl.hidden = true;
      }
    };
    document.addEventListener('click', this._onDocClick);

    this.rootEl.querySelector('#btn-logout')?.addEventListener('click', () => {
      this.callbacks.onLogout?.();
    });

    this.rootEl.querySelector('#btn-sidebar-exams')?.addEventListener('click', () => {
      this.callbacks.onOpenExams?.();
    });

    const freeBtn = this.rootEl.querySelector('#btn-free-overview');
    freeBtn.addEventListener('click', () => {
      this.setActiveSubmoduleUI(null, null);
      this.callbacks.onSelectFreeOverview?.();
    });

    this.rootEl.querySelectorAll('.problem-group').forEach((group) => {
      group.addEventListener('toggle', () => {
        if (group.open) {
          group.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      });
    });

    this.rootEl.querySelectorAll('#tutoria-problems-accordion .sub-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.problemId;
        const sid = btn.dataset.submoduleId;
        const problem = this.problemsMap.problems.find((p) => p.id === pid);
        const submodule = problem?.submodules.find((s) => s.id === sid);
        if (!submodule) return;

        this.setActiveSubmoduleUI(pid, submodule);
        this.callbacks.onSelectSubmodule?.(problem, submodule);
      });
    });

    this.rootEl.querySelectorAll('#hemi-segmented .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hemi = btn.dataset.hemi;
        this.setHemisphereUI(hemi);
        this.callbacks.onHemisphereChange?.(hemi);
      });
    });

    this.rootEl.querySelectorAll('#labels-segmented .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.labelMode;
        this.setLabelModeUI(mode);
        this.callbacks.onLabelModeChange?.(mode);
      });
    });

    // MRI controls
    this.rootEl.querySelectorAll('#mri-mod-segmented .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onMriModalityChange?.(btn.dataset.mriMod);
      });
    });
    this.rootEl.querySelectorAll('#mri-plane-segmented .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onMriPlaneChange?.(btn.dataset.mriPlane);
      });
    });
    this.rootEl.querySelectorAll('#mri-mode-segmented .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onMriModeChange?.(btn.dataset.mriMode);
      });
    });
    this.rootEl.querySelectorAll('#mri-cut-segmented .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onMriCutChange?.(btn.dataset.mriCut === 'true');
      });
    });
    this.rootEl.querySelector('#check-mri-flip').addEventListener('change', (e) => {
      this.callbacks.onMriFlipChange?.(e.target.checked);
    });
    this.rootEl.querySelector('#slider-mri-slice').addEventListener('input', (e) => {
      this.callbacks.onMriSliceChange?.(Number(e.target.value));
    });
    this.rootEl.querySelector('#slider-mri-opacity').addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      this.rootEl.querySelector('#mri-opacity-val').textContent = `${pct}%`;
      this.callbacks.onMriOpacityChange?.(pct / 100);
    });
    this.rootEl.querySelector('#slider-mri-bright').addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      this.rootEl.querySelector('#mri-bright-val').textContent = `${pct}%`;
      this.callbacks.onMriBrightnessChange?.(pct / 100);
    });
    this.rootEl.querySelector('#slider-mri-contrast').addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      this.rootEl.querySelector('#mri-contrast-val').textContent = `${pct}%`;
      this.callbacks.onMriContrastChange?.(pct / 100);
    });

    const layerMap = [
      ['#toggle-cortex', 'cortex'],
      ['#toggle-structures', 'structures'],
      ['#toggle-pathways', 'pathways'],
    ];
    for (const [selector, layerKey] of layerMap) {
      this.rootEl.querySelector(selector).addEventListener('change', (e) => {
        this.callbacks.onToggleLayer?.(layerKey, e.target.checked);
      });
    }

    const opacitySlider = this.rootEl.querySelector('#slider-cortex-opacity');
    const opacityVal = this.rootEl.querySelector('#cortex-opacity-val');
    opacitySlider.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      opacityVal.textContent = `${pct}%`;
      this.callbacks.onCortexOpacity?.(pct / 100);
    });

    for (const axis of ['sagittal', 'coronal', 'axial']) {
      const enableEl = this.rootEl.querySelector(`.clip-enable[data-axis="${axis}"]`);
      const flipEl = this.rootEl.querySelector(`.clip-flip-input[data-axis="${axis}"]`);
      const sliderEl = this.rootEl.querySelector(`.clip-slider[data-axis="${axis}"]`);
      const valEl = this.rootEl.querySelector(`#clip-val-${axis}`);

      const emitClip = () => {
        const val = Number(sliderEl.value);
        valEl.textContent = `${val} mm`;
        this.callbacks.onClippingChange?.(axis, {
          enabled: enableEl.checked,
          flip: flipEl.checked,
          value: val,
        });
      };

      enableEl.addEventListener('change', emitClip);
      flipEl.addEventListener('change', emitClip);
      sliderEl.addEventListener('input', () => {
        if (!enableEl.checked) enableEl.checked = true;
        emitClip();
      });
    }

    this.rootEl.querySelector('#btn-reset-clips').addEventListener('click', () => {
      this.rootEl.querySelectorAll('.clip-enable').forEach((el) => {
        el.checked = false;
      });
      this.rootEl.querySelectorAll('.clip-flip-input').forEach((el) => {
        el.checked = false;
      });
      this.callbacks.onResetClips?.();
    });

    this.rootEl.querySelectorAll('.cam-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cam = btn.dataset.cam;
        this.setCameraPresetUI(cam);
        this.callbacks.onCameraPreset?.(cam);
      });
    });

    const copyBtn = this.rootEl.querySelector('#btn-copy-link');
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(window.location.href);
        copyBtn.textContent = 'Link copiado!';
        setTimeout(() => {
          copyBtn.textContent = 'Copiar Link da Visão (#url)';
        }, 1800);
      } catch {
        copyBtn.textContent = window.location.hash || '#link';
      }
    });

    this.rootEl.querySelector('#btn-credits').addEventListener('click', () => {
      this.callbacks.onOpenCredits?.();
    });
  }

  setAppMode(mode, morphoData = null, allCentroids = null) {
    this.appMode = mode === 'morpho' ? 'morpho' : mode === 'videos' ? 'videos' : 'tutoria';
    if (morphoData) {
      this.morphoData = morphoData;
    }
    if (allCentroids) {
      this.setSearchCentroids(allCentroids);
    }

    const summaryEl = this.rootEl.querySelector('#acc-modules-summary');
    const freeBtn = this.rootEl.querySelector('#btn-free-overview');
    const tutoriaEl = this.rootEl.querySelector('#tutoria-problems-accordion');
    const morphoEl = this.rootEl.querySelector('#morpho-roteiros-accordion');
    const videosEl = this.rootEl.querySelector('#videos-catalog-list');
    const willisCamBtn = this.rootEl.querySelector('.cam-btn-morpho');
    const accMri = this.rootEl.querySelector('#acc-mri');
    const accLayers = this.rootEl.querySelector('#acc-layers');
    const accClips = this.rootEl.querySelector('#acc-clips');
    const cameraGrid = this.rootEl.querySelector('#acc-camera .camera-grid');
    const legendSection = this.rootEl.querySelector('#legend-section');

    const isMorpho = this.appMode === 'morpho';
    const isVideos = this.appMode === 'videos';

    if (summaryEl) {
      summaryEl.textContent = isVideos
        ? 'Vídeos 3D Interativos (8 Episódios)'
        : isMorpho
        ? 'Roteiros — Morfofuncional'
        : 'Módulos — 6 Problemas do CEP';
    }
    if (freeBtn) freeBtn.hidden = isVideos;
    if (tutoriaEl) tutoriaEl.hidden = isMorpho || isVideos;
    if (morphoEl) morphoEl.hidden = !isMorpho;
    if (videosEl) videosEl.hidden = !isVideos;
    if (willisCamBtn) willisCamBtn.hidden = !isMorpho;

    if (accMri) accMri.hidden = isVideos;
    if (accLayers) accLayers.hidden = isVideos;
    if (accClips) accClips.hidden = isVideos;
    if (cameraGrid) cameraGrid.hidden = isVideos;
    if (legendSection && isVideos) legendSection.hidden = true;

    if (isMorpho && morphoEl && this.morphoData && !morphoEl.dataset.bound) {
      morphoEl.innerHTML = (this.morphoData.roteiros || [])
        .map((rot, idx) => {
          const subsHtml = (rot.submodules || [])
            .map(
              (sub) => `
              <button
                type="button"
                class="sub-btn morpho-sub-item"
                data-roteiro-id="${rot.id}"
                data-submodule-id="${sub.id}"
              >
                <span>${sub.label}</span>
                <span class="sub-count">${sub.structures.length} est.</span>
              </button>`
            )
            .join('');
          return `
            <details class="problem-group" data-problem-group="${rot.id}" ${idx === 0 ? 'open' : ''}>
              <summary class="problem-summary">${rot.title}</summary>
              <div class="submodule-list">${subsHtml}</div>
            </details>`;
        })
        .join('');

      morphoEl.querySelectorAll('.morpho-sub-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          const rid = btn.dataset.roteiroId;
          const sid = btn.dataset.submoduleId;
          const roteiro = (this.morphoData?.roteiros || []).find((r) => r.id === rid);
          const submodule = roteiro?.submodules?.find((s) => s.id === sid);
          if (!submodule) return;
          this.setActiveSubmoduleUI(rid, submodule);
          this.callbacks.onSelectMorphoSubmodule?.(roteiro, submodule);
        });
      });
      morphoEl.dataset.bound = '1';
    }
  }

  setVideosCatalog(manifestItems = [], watchedSet = new Set(), activeVideoId = null) {
    const videosEl = this.rootEl.querySelector('#videos-catalog-list');
    if (!videosEl) return;

    const watchedCount = manifestItems.filter((item) => watchedSet.has(item.id)).length;
    const fmtDur = (sec) => {
      const s = Math.max(0, Math.round(sec || 0));
      return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    };

    const itemsHtml = manifestItems
      .map((item, idx) => {
        const isWatched = watchedSet.has(item.id);
        const isActive = item.id === activeVideoId;
        const dtiBadge = item.hasDtiRgb
          ? '<span class="video-cat-tag is-dti">DTI-RGB</span>'
          : '';
        const watchedBadge = isWatched
          ? '<span class="video-cat-watched" title="Episódio assistido">✓</span>'
          : '';
        return `
          <button
            type="button"
            class="video-cat-btn ${isActive ? 'is-active' : ''}"
            data-video-id="${item.id}"
          >
            <div class="video-cat-top">
              <span class="video-cat-prob">Ep. ${idx + 1} · ${item.problemLabel.split('—')[0].trim()}</span>
              <span class="video-cat-meta">${dtiBadge}<span class="video-cat-dur">${fmtDur(item.clinicalEndSec || item.durationSec)}</span>${watchedBadge}</span>
            </div>
            <div class="video-cat-title">${item.shortTitle}</div>
          </button>`;
      })
      .join('');

    videosEl.innerHTML = `
      <div class="video-cat-progress">
        <span>Progresso: <strong>${watchedCount}/${manifestItems.length}</strong> assistidos</span>
        <span class="video-cat-hint">Pause e clique no 3D para explorar</span>
      </div>
      <div class="video-cat-stack">${itemsHtml}</div>
    `;

    videosEl.querySelectorAll('.video-cat-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onSelectVideo?.(btn.dataset.videoId);
      });
    });
  }

  setActiveVideoUI(videoId, watchedSet = new Set()) {
    const videosEl = this.rootEl.querySelector('#videos-catalog-list');
    if (!videosEl) return;
    videosEl.querySelectorAll('.video-cat-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.videoId === videoId);
    });
    const total = videosEl.querySelectorAll('.video-cat-btn').length;
    const watchedCount = Array.from(videosEl.querySelectorAll('.video-cat-btn')).filter((btn) =>
      watchedSet.has(btn.dataset.videoId)
    ).length;
    const progStrong = videosEl.querySelector('.video-cat-progress strong');
    if (progStrong) progStrong.textContent = `${watchedCount}/${total}`;
    videosEl.querySelectorAll('.video-cat-btn').forEach((btn) => {
      const vid = btn.dataset.videoId;
      const metaEl = btn.querySelector('.video-cat-meta');
      if (!metaEl) return;
      const existing = metaEl.querySelector('.video-cat-watched');
      if (watchedSet.has(vid) && !existing) {
        const span = document.createElement('span');
        span.className = 'video-cat-watched';
        span.title = 'Episódio assistido';
        span.textContent = '✓';
        metaEl.appendChild(span);
      }
    });
  }

  setActiveSubmoduleUI(problemId, submodule) {
    const freeBtn = this.rootEl.querySelector('#btn-free-overview');
    const subId = submodule?.id || null;
    this.activeSubmoduleId = subId;
    this.selectedPathwayIndex = null;

    freeBtn.classList.toggle('active', !subId);
    this.rootEl.querySelectorAll('.sub-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.submoduleId === subId);
    });

    if (problemId) {
      const group = this.rootEl.querySelector(`[data-problem-group="${problemId}"]`);
      if (group) group.open = true;
    }
    this.updateLegend(submodule);
  }

  setHemisphereUI(hemi) {
    this.rootEl.querySelectorAll('#hemi-segmented .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.hemi === hemi);
    });
  }

  setLabelModeUI(mode) {
    this.rootEl.querySelectorAll('#labels-segmented .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.labelMode === mode);
    });
  }

  setCameraPresetUI(cam) {
    this.rootEl.querySelectorAll('.cam-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.cam === cam);
    });
  }

  setSpoilerMask(masked) {
    this.spoilerMask = Boolean(masked);
    const searchInput = this.rootEl.querySelector('#quick-search-input');
    const resultsEl = this.rootEl.querySelector('#quick-search-results');
    if (searchInput) {
      searchInput.disabled = this.spoilerMask;
      searchInput.placeholder = this.spoilerMask
        ? 'Busca bloqueada no modo Sem Spoiler...'
        : 'Buscar estrutura (ex: STN, Locus, Amígdala)...';
      if (this.spoilerMask) {
        searchInput.value = '';
      }
    }
    if (resultsEl && this.spoilerMask) {
      resultsEl.hidden = true;
    }

    const labelGroup = this.rootEl.querySelector('#labels-segmented');
    if (labelGroup) {
      labelGroup.classList.toggle('is-disabled-group', this.spoilerMask);
      labelGroup.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.disabled = this.spoilerMask;
      });
    }

    this.updateLegend(this.currentSubmodule, this.activeIntervention, this.isComparingBasal);
  }

  setMriUI({ modality, plane, mode, sliceMm, minMm, maxMm, cutStructures, flipCut }) {
    this.rootEl.querySelectorAll('#mri-mod-segmented .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mriMod === modality);
    });
    const bodyEl = this.rootEl.querySelector('#mri-controls-body');
    bodyEl.hidden = modality === 'off';

    this.rootEl.querySelectorAll('#mri-plane-segmented .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mriPlane === plane);
    });
    this.rootEl.querySelectorAll('#mri-mode-segmented .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mriMode === mode);
    });
    this.rootEl.querySelectorAll('#mri-cut-segmented .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.mriCut === 'true') === Boolean(cutStructures));
    });

    const splitBox = this.rootEl.querySelector('#mri-split-controls');
    const overlayBox = this.rootEl.querySelector('#mri-overlay-controls');
    splitBox.hidden = mode !== 'split';
    overlayBox.hidden = mode !== 'overlay';

    const flipCb = this.rootEl.querySelector('#check-mri-flip');
    if (flipCb && typeof flipCut === 'boolean') flipCb.checked = flipCut;

    const planeName = plane === 'axial' ? 'Fatia Axial (Z)' : plane === 'coronal' ? 'Fatia Coronal (Y)' : 'Fatia Sagital (X)';
    this.rootEl.querySelector('#mri-slice-label').textContent = planeName;

    const slider = this.rootEl.querySelector('#slider-mri-slice');
    if (typeof minMm === 'number') slider.min = String(minMm);
    if (typeof maxMm === 'number') slider.max = String(maxMm);
    if (typeof sliceMm === 'number') {
      slider.value = String(sliceMm);
      const sign = sliceMm > 0 ? '+' : '';
      this.rootEl.querySelector('#mri-slice-val').textContent = `${sign}${sliceMm} mm`;
    }
  }

  updateLegend(submodule, activeIntervention = null, isComparingBasal = false) {
    this.currentSubmodule = submodule || null;
    this.activeIntervention = activeIntervention || null;
    this.isComparingBasal = Boolean(isComparingBasal);
    const section = this.rootEl.querySelector('#legend-section');
    const legendEl = this.rootEl.querySelector('#pathway-legend');
    if (!submodule || !Array.isArray(submodule.pathways) || submodule.pathways.length === 0) {
      section.hidden = true;
      legendEl.innerHTML = '';
      return;
    }

    section.hidden = false;
    section.open = true;
    const palette = this.problemsMap.pathwayPalette || {};
    const overridesByName = new Map();
    if (!this.spoilerMask && this.activeIntervention && !this.isComparingBasal) {
      for (const pe of this.activeIntervention.pathwayEffects || []) {
        overridesByName.set(pe.pathwayName, pe);
      }
    }

    legendEl.innerHTML = submodule.pathways
      .map((pw, idx) => {
        const color = palette[pw.type] || '#38bdf8';
        const basalActKey = pw.activity || 'normal';
        const override = overridesByName.get(pw.name) || null;
        const effectiveActKey = override?.newActivity || basalActKey;
        const typeDesc = this.spoilerMask
          ? ''
          : override?.effectLabel
          ? `${PATHWAY_TYPE_LABELS[pw.type] || pw.type} — ${override.effectLabel}`
          : PATHWAY_TYPE_LABELS[pw.type] || pw.type;
        const labelText = this.spoilerMask ? '••••••••' : pw.name;
        const basalMeta = ACTIVITY_META[basalActKey] || ACTIVITY_META.normal;
        const effectiveMeta = ACTIVITY_META[effectiveActKey] || ACTIVITY_META.normal;
        const badgeHtml = override
          ? `<span class="activity-badge ${effectiveMeta.cssClass} is-modulated" title="${override.effectLabel}">${basalMeta.short} → ${effectiveActKey === 'normal' ? 'Normal' : effectiveMeta.short}</span>`
          : `<span class="activity-badge ${effectiveMeta.cssClass}">${effectiveMeta.short}</span>`;

        const isSelected = this.selectedPathwayIndex === idx;
        return `
          <button type="button" class="legend-item ${override ? 'is-modulated' : ''} ${isSelected ? 'is-selected' : ''}" data-pathway-idx="${idx}" title="${typeDesc}">
            <span class="legend-dot ${effectiveActKey === 'hyper' ? 'dot-hyper' : ''}" style="background:${color}; box-shadow: 0 0 8px ${color};"></span>
            <span class="legend-text">${labelText}</span>
            ${badgeHtml}
          </button>`;
      })
      .join('');

    legendEl.querySelectorAll('.legend-item').forEach((item) => {
      const pIdx = Number(item.dataset.pathwayIdx);
      item.addEventListener('click', () => {
        this.callbacks.onSelectPathway?.(pIdx);
      });
      item.addEventListener('mouseenter', () => {
        this.callbacks.onHoverFocus?.({ kind: 'pathway', pathwayIndex: pIdx });
      });
      item.addEventListener('mouseleave', () => {
        this.callbacks.onHoverFocus?.(null);
      });
    });
  }

  setSelectedPathwayUI(pathwayIndexOrNull) {
    this.selectedPathwayIndex =
      typeof pathwayIndexOrNull === 'number' && !Number.isNaN(pathwayIndexOrNull)
        ? pathwayIndexOrNull
        : null;
    this.rootEl.querySelectorAll('#pathway-legend .legend-item').forEach((btn) => {
      btn.classList.toggle('is-selected', Number(btn.dataset.pathwayIdx) === this.selectedPathwayIndex);
    });
  }

  updateExamsBadge({ wrongCount = 0, totalExams = 19, unitLabel = 'provas', buttonLabel = null } = {}) {
    const textEl = this.rootEl.querySelector('.sidebar-exams-text');
    if (textEl && buttonLabel) {
      textEl.textContent = buttonLabel;
    }
    const badge = this.rootEl.querySelector('#sidebar-exams-badge');
    if (!badge) return;
    if (wrongCount > 0) {
      badge.textContent = `${wrongCount} erro${wrongCount > 1 ? 's' : ''}`;
      badge.classList.add('has-errors');
    } else {
      badge.textContent = `${totalExams} ${unitLabel}`;
      badge.classList.remove('has-errors');
    }
  }

  dispose() {
    if (this._onDocClick) {
      document.removeEventListener('click', this._onDocClick);
      this._onDocClick = null;
    }
    this.rootEl.innerHTML = '';
  }
}
