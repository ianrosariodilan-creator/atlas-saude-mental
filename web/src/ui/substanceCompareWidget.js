/**
 * Shared renderer & event binder for Problem 3 (TUS) 6-substance comparator
 * and the external University of Utah Mouse Party link card.
 */

export function renderMousePartyCardHtml(substanceComparison) {
  const mp = substanceComparison?.mouseParty;
  if (!mp || !mp.url) return '';

  return `
    <div class="mouse-party-card">
      <div class="mouse-party-header">${mp.title}</div>
      <p class="mouse-party-desc">${mp.description}</p>
      ${mp.tip ? `<p class="mouse-party-tip">${mp.tip}</p>` : ''}
      <a
        href="${mp.url}"
        target="_blank"
        rel="noopener noreferrer"
        class="mouse-party-link-btn"
      >${mp.buttonLabel || '🐭 Explorar sinapse no Mouse Party (Univ. of Utah) ↗'}</a>
    </div>
  `;
}

export function renderMousePartyCompactBtn(substanceComparison) {
  const mp = substanceComparison?.mouseParty;
  if (!mp || !mp.url) return '';

  return `
    <div class="info-block mouse-party-compact-block">
      <div class="mouse-party-compact-note">
        Quer revisar a entrada molecular desta região na sinapse?
      </div>
      <a
        href="${mp.url}"
        target="_blank"
        rel="noopener noreferrer"
        class="mouse-party-link-btn is-compact"
      >${mp.buttonLabel || '🐭 Explorar sinapse no Mouse Party (Univ. of Utah) ↗'}</a>
    </div>
  `;
}

export function renderSubstanceComparisonHtml(
  substanceComparison,
  selectedSubstanceId,
  { showClearBtn = false, fallbackFirst = true } = {}
) {
  const substances = substanceComparison?.substances || [];
  if (substances.length === 0) return '';

  const activeSub =
    substances.find((s) => s.id === selectedSubstanceId) ||
    (fallbackFirst ? substances[0] : null);

  const pillsHtml = substances
    .map((sub) => {
      const isActive = activeSub?.id === sub.id;
      return `
        <button
          type="button"
          class="substance-pill ${isActive ? 'is-active' : ''}"
          data-substance-id="${sub.id}"
          aria-pressed="${isActive ? 'true' : 'false'}"
        >${sub.shortName || sub.name}</button>
      `;
    })
    .join('');

  const detailHtml = activeSub
    ? `
      <div class="substance-detail-card">
        <div class="substance-detail-head">
          <strong>${activeSub.name}</strong>
          ${
            showClearBtn
              ? `<button type="button" class="mini-btn substance-clear-btn" data-substance-clear="true">↺ Circuito Comum</button>`
              : ''
          }
        </div>
        <div class="substance-detail-grid">
          <div class="substance-detail-row">
            <span class="substance-detail-label">Porta Molecular (Sinapse)</span>
            <p>${activeSub.synapseMechanism}</p>
          </div>
          <div class="substance-detail-row">
            <span class="substance-detail-label">Intoxicação Aguda</span>
            <p>${activeSub.acuteIntoxication}</p>
          </div>
          <div class="substance-detail-row substance-detail-alert">
            <span class="substance-detail-label">Abstinência e Complicações Graves</span>
            <p>${activeSub.withdrawalAndEmergencies}</p>
          </div>
        </div>
      </div>
    `
    : `
      <p class="substance-selector-hint">
        Clique em uma das 6 substâncias acima para destacar seus principais alvos no 3D e comparar porta sináptica, intoxicação aguda e complicações.
      </p>
    `;

  return `
    <div class="substance-selector-block">
      <div class="substance-pill-row" role="group" aria-label="Comparador das 6 Substâncias">
        ${pillsHtml}
      </div>
      ${detailHtml}
      ${renderMousePartyCardHtml(substanceComparison)}
    </div>
  `;
}

export function bindSubstanceComparisonEvents(
  containerEl,
  { onSelectSubstance, onClearSubstance } = {}
) {
  if (!containerEl) return;

  containerEl.querySelectorAll('.substance-pill[data-substance-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      onSelectSubstance?.(btn.dataset.substanceId);
    });
  });

  containerEl.querySelector('[data-substance-clear="true"]')?.addEventListener('click', () => {
    onClearSubstance?.();
  });
}
