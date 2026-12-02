/**
 * Shared renderer & event binder for Problem 6 (`outros_tp`) methodological banner
 * and the 9-disorder comparative Cluster A, B, C selector.
 */

export function findClusterTpById(clusterComparison, tpId) {
  const clusters = clusterComparison?.clusters || [];
  for (const cluster of clusters) {
    const disorder = (cluster.disorders || []).find((d) => d.id === tpId);
    if (disorder) {
      return { cluster, disorder };
    }
  }
  return null;
}

export function renderClusterMethodologicalNoteHtml(clusterComparison) {
  const note = clusterComparison?.methodologicalNote;
  if (!note) return '';
  return `<div class="tp-methodological-banner">${note}</div>`;
}

export function renderClusterTpSelectorHtml(
  clusterComparison,
  selectedTpId,
  {
    showClearBtn = false,
    fallbackFirst = true,
    includeMethodologicalNote = true,
  } = {}
) {
  const clusters = clusterComparison?.clusters || [];
  if (clusters.length === 0) return '';

  let activeMatch = findClusterTpById(clusterComparison, selectedTpId);
  if (!activeMatch && fallbackFirst) {
    const firstCluster = clusters[0];
    const firstDisorder = firstCluster?.disorders?.[0] || null;
    if (firstDisorder) {
      activeMatch = { cluster: firstCluster, disorder: firstDisorder };
    }
  }

  const activeTp = activeMatch?.disorder || null;
  const activeCluster = activeMatch?.cluster || null;

  const clustersHtml = clusters
    .map((cluster) => {
      const pillsHtml = (cluster.disorders || [])
        .map((tp) => {
          const isActive = activeTp?.id === tp.id;
          return `
            <button
              type="button"
              class="tp-pill ${isActive ? 'is-active' : ''}"
              data-tp-id="${tp.id}"
              aria-pressed="${isActive ? 'true' : 'false'}"
            >${tp.shortName || tp.name}</button>
          `;
        })
        .join('');

      const prevalenceLabel = cluster.prevalence ? ` (${cluster.prevalence})` : '';
      return `
        <div class="tp-cluster-group">
          <div class="tp-cluster-label ${cluster.colorClass || ''}">${cluster.label}${prevalenceLabel}</div>
          <div class="tp-pill-row" role="group" aria-label="${cluster.label}">
            ${pillsHtml}
          </div>
        </div>
      `;
    })
    .join('');

  const detailHtml = activeTp
    ? `
      <div class="tp-detail-card">
        <div class="tp-detail-head">
          <div class="tp-detail-title-wrap">
            <strong>${activeTp.name}</strong>
            <span class="tp-cluster-badge ${activeCluster?.colorClass || ''}">${activeCluster?.label || ''}</span>
          </div>
          ${
            showClearBtn
              ? `<button type="button" class="mini-btn tp-clear-btn" data-tp-clear="true">↺ 4 Sistemas Compartilhados</button>`
              : ''
          }
        </div>
        <div class="tp-detail-grid">
          <div class="tp-detail-row">
            <span class="tp-detail-label">Núcleo Clínico</span>
            <p>${activeTp.clinicalCore}</p>
          </div>
          <div class="tp-detail-row">
            <span class="tp-detail-label">Diferencial-Chave (vs. TPB e outros)</span>
            <p>${activeTp.keyDifferential}</p>
          </div>
          <div class="tp-detail-row">
            <span class="tp-detail-label">Sistemas Mais Implicados no 3D</span>
            <p>${activeTp.systemsLabel}</p>
          </div>
          <div class="tp-detail-row tp-detail-alert">
            <span class="tp-detail-label">Herdabilidade, Comorbidades e Manejo</span>
            <p>${activeTp.heritabilityAndManagement}</p>
          </div>
        </div>
      </div>
    `
    : `
      <p class="tp-selector-hint">
        Clique em um dos 9 Transtornos de Personalidade (Clusters A, B ou C) acima para destacar seus sistemas compartilhados mais implicados no 3D e comparar diagnóstico diferencial e manejo.
      </p>
    `;

  const noteHtml = includeMethodologicalNote
    ? renderClusterMethodologicalNoteHtml(clusterComparison)
    : '';

  return `
    <div class="tp-selector-block">
      ${noteHtml}
      <div class="tp-clusters-stack">${clustersHtml}</div>
      ${detailHtml}
    </div>
  `;
}

export function bindClusterTpEvents(
  containerEl,
  { onSelectTp, onClearTp } = {}
) {
  if (!containerEl) return;

  containerEl.querySelectorAll('.tp-pill[data-tp-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      onSelectTp?.(btn.dataset.tpId);
    });
  });

  containerEl.querySelector('[data-tp-clear="true"]')?.addEventListener('click', () => {
    onClearTp?.();
  });
}
