function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderCavernousSinusWidgetHtml(
  schema,
  selectedItemId = null,
  { isStudyActive = false } = {}
) {
  if (!schema || !Array.isArray(schema.items)) return '';

  const itemsById = new Map(schema.items.map((it) => [it.id, it]));
  const activeId = itemsById.has(selectedItemId) ? selectedItemId : 'cav_cn6';
  const activeItem = itemsById.get(activeId);
  const maskLabel = (txt) => (isStudyActive ? '???' : escapeHtml(txt));
  const selCls = (id) => (id === activeId ? 'is-selected' : '');

  return `
    <div class="cavernous-widget" id="cavernous-sinus-widget">
      <div class="cavernous-widget-head">
        <span class="pill pill-accent">${escapeHtml(schema.provenanceBadge || 'Esquemático')}</span>
        <h4>${escapeHtml(schema.title)}</h4>
      </div>
      <div class="cavernous-svg-wrap">
        <svg viewBox="0 0 340 230" class="cavernous-svg" role="img" aria-label="Corte coronal esquemático do seio cavernoso">
          <defs>
            <linearGradient id="cavSellaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#1e293b" />
              <stop offset="100%" stop-color="#0f172a" />
            </linearGradient>
          </defs>

          <!-- Sphenoid sinus & bone base -->
          <g class="cav-hit ${selCls('cav_sphenoid')}" data-cav-id="cav_sphenoid">
            <path d="M 45 148 Q 170 154 295 148 L 308 214 L 32 214 Z" fill="#1e293b" stroke="#475569" stroke-width="1.5" />
            <ellipse cx="145" cy="186" rx="28" ry="18" fill="#090d16" stroke="#334155" stroke-width="1.2" />
            <ellipse cx="195" cy="186" rx="26" ry="18" fill="#090d16" stroke="#334155" stroke-width="1.2" />
            <text x="170" y="191" text-anchor="middle" class="cav-svg-label is-muted">${maskLabel('Seio Esfenoidal')}</text>
          </g>

          <!-- Optic Chiasm above sella -->
          <g class="cav-hit ${selCls('cav_chiasm')}" data-cav-id="cav_chiasm">
            <rect x="128" y="20" width="84" height="20" rx="10" fill="#fef08a" fill-opacity="0.88" stroke="#facc15" stroke-width="1.5" />
            <text x="170" y="34" text-anchor="middle" class="cav-svg-label is-dark">${maskLabel('Quiasma Óptico')}</text>
          </g>

          <!-- Pituitary Gland in Sella Turcica -->
          <g class="cav-hit ${selCls('cav_pituitary')}" data-cav-id="cav_pituitary">
            <rect x="166" y="42" width="8" height="28" rx="3" fill="#f472b6" />
            <ellipse cx="170" cy="96" rx="28" ry="28" fill="#f472b6" fill-opacity="0.88" stroke="#fbcfe8" stroke-width="1.6" />
            <text x="170" y="100" text-anchor="middle" class="cav-svg-label is-dark">${maskLabel('Hipófise')}</text>
          </g>

          <!-- Bilateral Cavernous Sinuses (left shown detailed, right mirrored context) -->
          <g class="cav-hit ${selCls('cav_lumen')}" data-cav-id="cav_lumen">
            <path d="M 134 68 C 102 68 58 84 54 114 C 50 140 84 148 134 144 Z" fill="#312e81" fill-opacity="0.72" stroke="#818cf8" stroke-width="2" />
            <path d="M 206 68 C 238 68 282 84 286 114 C 290 140 256 148 206 144 Z" fill="#312e81" fill-opacity="0.45" stroke="#6366f1" stroke-width="1.4" stroke-dasharray="3 2" />
            <text x="258" y="136" text-anchor="middle" class="cav-svg-label is-muted">${maskLabel('Seio Cavernoso')}</text>
          </g>

          <!-- Internal Carotid Artery inside sinus -->
          <g class="cav-hit ${selCls('cav_ica')}" data-cav-id="cav_ica">
            <circle cx="105" cy="108" r="14" fill="#ef4444" stroke="#fecaca" stroke-width="2" />
            <circle cx="235" cy="108" r="11" fill="#ef4444" fill-opacity="0.65" stroke="#fca5a5" stroke-width="1.2" />
            <text x="105" y="112" text-anchor="middle" class="cav-svg-label is-light">${maskLabel('ACI')}</text>
          </g>

          <!-- CN VI inside sinus, inferolateral to ICA -->
          <g class="cav-hit ${selCls('cav_cn6')}" data-cav-id="cav_cn6">
            <circle cx="84" cy="121" r="6.5" fill="#fde047" stroke="#ffffff" stroke-width="1.5" />
            <text x="84" y="137" text-anchor="middle" class="cav-svg-label is-gold">${maskLabel('NC VI')}</text>
          </g>

          <!-- Lateral Wall Nerves (top to bottom: III, IV, V1, V2) -->
          <g class="cav-hit ${selCls('cav_cn3')}" data-cav-id="cav_cn3">
            <circle cx="66" cy="79" r="6.5" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.5" />
            <text x="26" y="83" text-anchor="start" class="cav-svg-label is-cyan">${maskLabel('NC III')}</text>
          </g>
          <g class="cav-hit ${selCls('cav_cn4')}" data-cav-id="cav_cn4">
            <circle cx="59" cy="96" r="6" fill="#2dd4bf" stroke="#ccfbf1" stroke-width="1.5" />
            <text x="22" y="100" text-anchor="start" class="cav-svg-label is-cyan">${maskLabel('NC IV')}</text>
          </g>
          <g class="cav-hit ${selCls('cav_cn5_1')}" data-cav-id="cav_cn5_1">
            <circle cx="55" cy="113" r="6.5" fill="#a78bfa" stroke="#ede9fe" stroke-width="1.5" />
            <text x="20" y="117" text-anchor="start" class="cav-svg-label is-violet">${maskLabel('NC V1')}</text>
          </g>
          <g class="cav-hit ${selCls('cav_cn5_2')}" data-cav-id="cav_cn5_2">
            <circle cx="62" cy="131" r="6.5" fill="#c084fc" stroke="#f3e8ff" stroke-width="1.5" />
            <text x="22" y="135" text-anchor="start" class="cav-svg-label is-violet">${maskLabel('NC V2')}</text>
          </g>

          <!-- Orientation hints -->
          <text x="14" y="16" class="cav-orient">LATERAL (Parede Dural)</text>
          <text x="326" y="16" text-anchor="end" class="cav-orient">MEDIAL (Sela Túrcica)</text>
        </svg>
      </div>

      ${
        isStudyActive
          ? `<div class="cavernous-detail-box">
              <strong>Modo Sem Spoiler:</strong> clique nas estruturas acima para revisar visualmente a posição antes de revelar no 3D.
            </div>`
          : activeItem
          ? `<div class="cavernous-detail-box">
              <div class="cavernous-detail-head">
                <span class="cavernous-group-pill">${escapeHtml(activeItem.group)}</span>
                <strong>${escapeHtml(activeItem.label)}</strong>
              </div>
              <p>${escapeHtml(activeItem.summary)}</p>
              <p class="cavernous-clinical"><strong>Clínica:</strong> ${escapeHtml(activeItem.detail)}</p>
            </div>`
          : ''
      }
      ${
        !isStudyActive && schema.clinicalPearl
          ? `<div class="cavernous-pearl"><strong>Ponto de prova:</strong> ${escapeHtml(schema.clinicalPearl)}</div>`
          : ''
      }
    </div>
  `;
}

export function bindCavernousSinusEvents(containerEl, { onSelectItem } = {}) {
  if (!containerEl) return;
  containerEl.querySelectorAll('.cav-hit[data-cav-id]').forEach((node) => {
    node.addEventListener('click', () => {
      const cavId = node.getAttribute('data-cav-id');
      if (cavId) onSelectItem?.(cavId);
    });
  });
}
