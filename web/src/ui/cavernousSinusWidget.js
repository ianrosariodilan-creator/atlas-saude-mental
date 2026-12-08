function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const CAV_CAM_PRESETS = [
  { id: 'cavernous_coronal', label: 'Vista Coronal' },
  { id: 'cavernous_lateral', label: 'Parede Lateral' },
  { id: 'cavernous_superior', label: 'Vista Superior' },
];

function buildCavernousSvgMarkup(
  schema,
  selectedItemId,
  { isStudyActive = false, revealedStudySid = null, idPrefix = 'cavMain' } = {}
) {
  const itemsById = new Map((schema?.items || []).map((it) => [it.id, it]));
  const activeId = itemsById.has(selectedItemId) ? selectedItemId : 'cav_cn6';
  const selCls = (id) => (id === activeId ? 'is-selected' : '');

  const maskLabel = (cavId, txt) => {
    if (!isStudyActive) return escapeHtml(txt);
    const item = itemsById.get(cavId);
    if (revealedStudySid && item?.focus3dId === revealedStudySid) {
      return escapeHtml(txt);
    }
    return '???';
  };

  const maskSubLabel = (cavId, txt) => {
    if (!isStudyActive) return escapeHtml(txt);
    const item = itemsById.get(cavId);
    if (revealedStudySid && item?.focus3dId === revealedStudySid) {
      return escapeHtml(txt);
    }
    return '';
  };

  const gVen = `${idPrefix}_venGrad`;
  const gPit = `${idPrefix}_pitGrad`;
  const gSph = `${idPrefix}_sphGrad`;
  const gIca = `${idPrefix}_icaGrad`;
  const gChiasm = `${idPrefix}_chiasmGrad`;
  const gTemp = `${idPrefix}_tempGrad`;
  const pBone = `${idPrefix}_boneTrab`;

  return `
    <svg viewBox="-10 0 584 415" class="cavernous-svg" role="img" aria-label="Corte coronal anatômico do seio cavernoso">
      <defs>
        <linearGradient id="${gVen}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1d4ed8" />
          <stop offset="55%" stop-color="#1e40af" />
          <stop offset="100%" stop-color="#172554" />
        </linearGradient>
        <radialGradient id="${gPit}" cx="45%" cy="38%" r="62%">
          <stop offset="0%" stop-color="#fef9c3" />
          <stop offset="55%" stop-color="#eab308" />
          <stop offset="100%" stop-color="#a16207" />
        </radialGradient>
        <radialGradient id="${gSph}" cx="50%" cy="45%" r="60%">
          <stop offset="0%" stop-color="#fb7185" />
          <stop offset="70%" stop-color="#be123c" />
          <stop offset="100%" stop-color="#701a35" />
        </radialGradient>
        <radialGradient id="${gIca}" cx="45%" cy="45%" r="58%">
          <stop offset="0%" stop-color="#450a0a" />
          <stop offset="48%" stop-color="#7f1d1d" />
          <stop offset="62%" stop-color="#ef4444" />
          <stop offset="100%" stop-color="#991b1b" />
        </radialGradient>
        <linearGradient id="${gChiasm}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#fef08a" />
          <stop offset="100%" stop-color="#eab308" />
        </linearGradient>
        <linearGradient id="${gTemp}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#fef3c7" />
          <stop offset="78%" stop-color="#e7c697" />
          <stop offset="100%" stop-color="#b47b48" />
        </linearGradient>
        <pattern id="${pBone}" width="18" height="18" patternUnits="userSpaceOnUse">
          <rect width="18" height="18" fill="#e6cfa8" />
          <circle cx="4" cy="5" r="1.7" fill="#a88458" fill-opacity="0.52" />
          <circle cx="13" cy="4" r="1.3" fill="#8f6b41" fill-opacity="0.46" />
          <circle cx="9" cy="12" r="2.0" fill="#9c774d" fill-opacity="0.48" />
          <circle cx="15" cy="15" r="1.4" fill="#b48d60" fill-opacity="0.52" />
          <circle cx="3" cy="15" r="1.1" fill="#8f6b41" fill-opacity="0.44" />
        </pattern>
      </defs>

      <!-- Subtle anatomical stage backdrop -->
      <rect x="-10" y="0" width="584" height="415" rx="10" fill="#070d1b" />

      <!-- Orientation header -->
      <text x="14" y="18" class="cav-orient">PAREDE LATERAL</text>
      <text x="280" y="18" text-anchor="middle" class="cav-orient is-center">CORTE CORONAL</text>
      <text x="546" y="18" text-anchor="end" class="cav-orient">SELA TÚRCICA</text>

      <!-- Medial Temporal Lobes (contextual brain parenchyma framing the lateral walls without invading label margins) -->
      <g class="cav-context-brain" opacity="0.88">
        <path d="M 106 130 C 122 138 132 152 130 178 C 128 204 134 220 124 248 C 115 272 122 294 106 308 L 106 130 Z" fill="url(#${gTemp})" stroke="#9a6436" stroke-width="1.8" />
        <path d="M 106 142 C 115 148 121 162 120 182 C 119 204 123 220 116 244 C 110 264 113 284 106 296 Z" fill="#fef3c7" fill-opacity="0.58" />
        <path d="M 454 130 C 438 138 428 152 430 178 C 432 204 426 220 436 248 C 445 272 438 294 454 308 L 454 130 Z" fill="url(#${gTemp})" stroke="#9a6436" stroke-width="1.8" />
        <path d="M 454 142 C 445 148 439 162 440 182 C 441 204 437 220 444 244 C 450 264 447 284 454 296 Z" fill="#fef3c7" fill-opacity="0.58" />
      </g>

      <!-- Sphenoid Bone & Paired Sphenoidal Sinuses -->
      <g class="cav-hit ${selCls('cav_sphenoid')}" data-cav-id="cav_sphenoid">
        <path
          d="M 116 334 L 154 274 C 174 264 206 254 242 248 C 266 244 294 244 318 248 C 354 254 386 264 406 274 L 444 334 L 420 364 C 370 352 325 352 280 362 C 235 352 190 352 140 364 Z"
          fill="url(#${pBone})"
          stroke="#78350f"
          stroke-width="2"
        />
        <!-- Left & Right Sphenoidal Sinus cavities with mucosal lining -->
        <path
          d="M 271 268 C 242 268 208 296 204 328 C 202 342 218 348 242 346 C 260 344 270 342 271 334 Z"
          fill="#fda4af"
          stroke="#6b1d2f"
          stroke-width="2"
        />
        <path
          d="M 267 276 C 245 276 218 300 214 326 C 213 335 224 340 242 338 C 256 337 265 335 267 328 Z"
          fill="url(#${gSph})"
        />
        <path
          d="M 289 268 C 318 268 352 296 356 328 C 358 342 342 348 318 346 C 300 344 290 342 289 334 Z"
          fill="#fda4af"
          stroke="#6b1d2f"
          stroke-width="2"
        />
        <path
          d="M 293 276 C 315 276 342 300 346 326 C 347 335 336 340 318 338 C 304 337 295 335 293 328 Z"
          fill="url(#${gSph})"
        />
        <!-- Leader lines -->
        <line x1="242" y1="322" x2="212" y2="386" class="cav-leader" />
        <circle cx="242" cy="322" r="2.8" class="cav-leader-dot" />
        <text x="208" y="399" text-anchor="middle" class="cav-svg-label is-rose">${maskLabel('cav_sphenoid', 'Seio Esfenoidal')}</text>

        <line x1="358" y1="336" x2="366" y2="386" class="cav-leader" />
        <circle cx="358" cy="336" r="2.8" class="cav-leader-dot" />
        <text x="372" y="399" text-anchor="middle" class="cav-svg-label is-bone">${maskLabel('cav_sphenoid', 'Osso Esfenoide')}</text>
      </g>

      <!-- Bilateral Trabeculated Cavernous Sinuses + Dural Envelopes -->
      <g class="cav-hit ${selCls('cav_lumen')}" data-cav-id="cav_lumen">
        <!-- Intercavernous bridge behind/below sella -->
        <path d="M 232 222 Q 280 236 328 222 L 328 238 Q 280 248 232 238 Z" fill="url(#${gVen})" stroke="#cbd5e1" stroke-width="1.4" />

        <!-- Left Cavernous Sinus chamber -->
        <path
          d="M 236 146 C 204 146 164 136 150 156 C 142 168 136 218 128 286 L 146 284 C 166 254 202 246 246 242 C 232 216 226 180 236 146 Z"
          fill="url(#${gVen})"
          stroke="#e2e8f0"
          stroke-width="2.2"
        />
        <!-- Right Cavernous Sinus chamber -->
        <path
          d="M 324 146 C 356 146 396 136 410 156 C 418 168 424 218 432 286 L 414 284 C 394 254 358 246 314 242 C 328 216 334 180 324 146 Z"
          fill="url(#${gVen})"
          stroke="#e2e8f0"
          stroke-width="2.2"
        />

        <!-- Organic Fibrous Venous Trabeculae (Left) -->
        <g stroke="#e0f2fe" stroke-opacity="0.62" fill="none" stroke-linecap="round">
          <path d="M 164 156 Q 192 174 226 162" stroke-width="2.4" />
          <path d="M 156 188 Q 186 184 224 188" stroke-width="1.9" />
          <path d="M 152 218 Q 178 214 196 206" stroke-width="2.1" />
          <path d="M 156 254 Q 194 238 238 236" stroke-width="2.3" />
          <path d="M 184 150 Q 178 196 172 244" stroke-width="2.0" />
          <path d="M 218 152 Q 222 198 228 238" stroke-width="1.8" />
          <path d="M 200 176 Q 214 202 198 236" stroke-width="1.6" />
        </g>
        <!-- Organic Fibrous Venous Trabeculae (Right) -->
        <g stroke="#e0f2fe" stroke-opacity="0.62" fill="none" stroke-linecap="round">
          <path d="M 396 156 Q 368 174 334 162" stroke-width="2.4" />
          <path d="M 404 188 Q 374 184 336 188" stroke-width="1.9" />
          <path d="M 408 218 Q 382 214 364 206" stroke-width="2.1" />
          <path d="M 404 254 Q 366 238 322 236" stroke-width="2.3" />
          <path d="M 376 150 Q 382 196 388 244" stroke-width="2.0" />
          <path d="M 342 152 Q 338 198 332 238" stroke-width="1.8" />
          <path d="M 360 176 Q 346 202 362 236" stroke-width="1.6" />
        </g>

        <!-- Dural leaves & Diaphragma Sellae framing the pituitary -->
        <path d="M 224 128 Q 252 130 272 134 M 336 128 Q 308 130 288 134" fill="none" stroke="#cbd5e1" stroke-width="2.6" stroke-linecap="round" />

        <!-- Leader line -->
        <line x1="368" y1="154" x2="452" y2="124" class="cav-leader" />
        <circle cx="368" cy="154" r="2.8" class="cav-leader-dot" />
        <text x="456" y="122" text-anchor="start" class="cav-svg-label is-blue">${maskLabel('cav_lumen', 'Seio Cavernoso')}</text>
        <text x="456" y="134" text-anchor="start" class="cav-svg-sub">${maskSubLabel('cav_lumen', '(Lúmen Trabeculado)')}</text>
      </g>

      <!-- Pituitary Gland & Infundibular Stalk -->
      <g class="cav-hit ${selCls('cav_pituitary')}" data-cav-id="cav_pituitary">
        <path d="M 275 110 L 285 110 L 284 142 L 276 142 Z" fill="#eab308" stroke="#fef08a" stroke-width="1.1" />
        <path
          d="M 280 138 C 254 138 234 154 234 176 C 234 200 254 218 280 218 C 306 218 326 200 326 176 C 326 154 306 138 280 138 Z"
          fill="url(#${gPit})"
          stroke="#422006"
          stroke-width="2"
        />
        <line x1="298" y1="154" x2="364" y2="42" class="cav-leader" />
        <circle cx="298" cy="154" r="2.8" class="cav-leader-dot" />
        <text x="368" y="45" text-anchor="start" class="cav-svg-label is-gold">${maskLabel('cav_pituitary', 'Hipófise')}</text>
      </g>

      <!-- Optic Chiasm above Diaphragma Sellae -->
      <g class="cav-hit ${selCls('cav_chiasm')}" data-cav-id="cav_chiasm">
        <path
          d="M 232 90 C 242 78 262 82 280 84 C 298 82 318 78 328 90 C 334 98 330 110 318 112 C 302 114 292 108 280 108 C 268 108 258 114 242 112 C 230 110 226 98 232 90 Z"
          fill="url(#${gChiasm})"
          stroke="#713f12"
          stroke-width="1.8"
        />
        <line x1="280" y1="88" x2="280" y2="46" class="cav-leader" />
        <circle cx="280" cy="88" r="2.8" class="cav-leader-dot" />
        <text x="280" y="38" text-anchor="middle" class="cav-svg-label is-gold">${maskLabel('cav_chiasm', 'Quiasma Óptico')}</text>
      </g>

      <!-- Internal Carotid Artery (Intracavernous cross-section + Supraclinoid trunk bilaterally) -->
      <g class="cav-hit ${selCls('cav_ica')}" data-cav-id="cav_ica">
        <!-- Supraclinoid ICA emerging superiorly -->
        <path
          d="M 226 144 C 224 124 208 110 184 102 L 190 86 C 220 96 242 116 246 142 Z"
          fill="#dc2626"
          stroke="#450a0a"
          stroke-width="1.8"
        />
        <ellipse cx="187" cy="94" rx="5.5" ry="9" transform="rotate(20 187 94)" fill="#7f1d1d" stroke="#fecaca" stroke-width="1.4" />
        <path
          d="M 334 144 C 336 124 352 110 376 102 L 370 86 C 340 96 318 116 314 142 Z"
          fill="#dc2626"
          stroke="#450a0a"
          stroke-width="1.8"
        />
        <ellipse cx="373" cy="94" rx="5.5" ry="9" transform="rotate(-20 373 94)" fill="#7f1d1d" stroke="#fecaca" stroke-width="1.4" />

        <!-- Intracavernous ICA inside venous lumen -->
        <circle cx="208" cy="194" r="16" fill="url(#${gIca})" stroke="#fecaca" stroke-width="1.8" />
        <circle cx="352" cy="194" r="16" fill="url(#${gIca})" stroke="#fecaca" stroke-width="1.8" />

        <!-- Leader lines -->
        <line x1="187" y1="94" x2="148" y2="54" class="cav-leader" />
        <circle cx="187" cy="94" r="2.8" class="cav-leader-dot" />
        <line x1="208" y1="194" x2="148" y2="54" class="cav-leader" stroke-dasharray="3 2" />
        <circle cx="208" cy="194" r="2.8" class="cav-leader-dot" />
        <text x="142" y="48" text-anchor="end" class="cav-svg-label is-red">${maskLabel('cav_ica', 'Artéria Carótida')}</text>
        <text x="142" y="60" text-anchor="end" class="cav-svg-label is-red">${maskLabel('cav_ica', 'Interna (ACI)')}</text>
      </g>

      <!-- CN VI inside venous lumen, inferolateral to ICA -->
      <g class="cav-hit ${selCls('cav_cn6')}" data-cav-id="cav_cn6">
        <circle cx="182" cy="218" r="8" fill="#facc15" stroke="#1e293b" stroke-width="2" />
        <circle cx="378" cy="218" r="8" fill="#facc15" stroke="#1e293b" stroke-width="2" />
        <line x1="378" y1="218" x2="448" y2="316" class="cav-leader" />
        <circle cx="378" cy="218" r="2.6" class="cav-leader-dot" />
        <text x="452" y="316" text-anchor="start" class="cav-svg-label is-gold">${maskLabel('cav_cn6', 'NC VI (Abducente)')}</text>
        <text x="452" y="328" text-anchor="start" class="cav-svg-sub">${maskSubLabel('cav_cn6', 'Interior do Seio')}</text>
      </g>

      <!-- Lateral Wall Cranial Nerves (top to bottom: III, IV, V1, V2) -->
      <g class="cav-hit ${selCls('cav_cn3')}" data-cav-id="cav_cn3">
        <ellipse cx="162" cy="158" rx="9" ry="7.5" fill="#fde047" stroke="#1e293b" stroke-width="2" />
        <ellipse cx="398" cy="158" rx="9" ry="7.5" fill="#fde047" stroke="#1e293b" stroke-width="2" />
        <line x1="154" y1="158" x2="104" y2="148" class="cav-leader" />
        <circle cx="154" cy="158" r="2.5" class="cav-leader-dot" />
        <text x="99" y="145" text-anchor="end" class="cav-svg-label is-cyan">${maskLabel('cav_cn3', 'NC III')}</text>
        <text x="99" y="156" text-anchor="end" class="cav-svg-sub">${maskSubLabel('cav_cn3', 'Oculomotor')}</text>
      </g>

      <g class="cav-hit ${selCls('cav_cn4')}" data-cav-id="cav_cn4">
        <circle cx="152" cy="184" r="6.5" fill="#fef08a" stroke="#1e293b" stroke-width="2" />
        <circle cx="408" cy="184" r="6.5" fill="#fef08a" stroke="#1e293b" stroke-width="2" />
        <line x1="146" y1="184" x2="104" y2="184" class="cav-leader" />
        <circle cx="146" cy="184" r="2.5" class="cav-leader-dot" />
        <text x="99" y="182" text-anchor="end" class="cav-svg-label is-cyan">${maskLabel('cav_cn4', 'NC IV')}</text>
        <text x="99" y="193" text-anchor="end" class="cav-svg-sub">${maskSubLabel('cav_cn4', 'Troclear')}</text>
      </g>

      <g class="cav-hit ${selCls('cav_cn5_1')}" data-cav-id="cav_cn5_1">
        <ellipse cx="146" cy="218" rx="7.5" ry="13.5" fill="#fbbf24" stroke="#1e293b" stroke-width="2" />
        <ellipse cx="414" cy="218" rx="7.5" ry="13.5" fill="#fbbf24" stroke="#1e293b" stroke-width="2" />
        <line x1="139" y1="218" x2="104" y2="220" class="cav-leader" />
        <circle cx="139" cy="218" r="2.5" class="cav-leader-dot" />
        <text x="99" y="218" text-anchor="end" class="cav-svg-label is-violet">${maskLabel('cav_cn5_1', 'NC V1')}</text>
        <text x="99" y="229" text-anchor="end" class="cav-svg-sub">${maskSubLabel('cav_cn5_1', 'Oftálmico')}</text>
      </g>

      <g class="cav-hit ${selCls('cav_cn5_2')}" data-cav-id="cav_cn5_2">
        <ellipse cx="139" cy="264" rx="7" ry="12" transform="rotate(10 139 264)" fill="#f59e0b" stroke="#1e293b" stroke-width="2" />
        <ellipse cx="421" cy="264" rx="7" ry="12" transform="rotate(-10 421 264)" fill="#f59e0b" stroke="#1e293b" stroke-width="2" />
        <line x1="132" y1="264" x2="104" y2="266" class="cav-leader" />
        <circle cx="132" cy="264" r="2.5" class="cav-leader-dot" />
        <text x="99" y="264" text-anchor="end" class="cav-svg-label is-violet">${maskLabel('cav_cn5_2', 'NC V2')}</text>
        <text x="99" y="275" text-anchor="end" class="cav-svg-sub">${maskSubLabel('cav_cn5_2', 'Maxilar')}</text>
      </g>
    </svg>
  `;
}

function renderDetailBoxHtml(schema, activeItem, { isStudyActive = false } = {}) {
  if (isStudyActive) {
    return `
      <div class="cavernous-detail-box">
        <strong>Modo Sem Spoiler:</strong> clique nas regiões anatômicas acima para testar a localização no 2D e destacar o alvo correspondente no 3D.
      </div>
    `;
  }
  if (!activeItem) return '';
  return `
    <div class="cavernous-detail-box">
      <div class="cavernous-detail-head">
        <span class="cavernous-group-pill">${escapeHtml(activeItem.group)}</span>
        <strong>${escapeHtml(activeItem.label)}</strong>
      </div>
      <p>${escapeHtml(activeItem.summary)}</p>
      <p class="cavernous-clinical"><strong>Clínica:</strong> ${escapeHtml(activeItem.detail)}</p>
    </div>
  `;
}

export function renderCavernousSinusWidgetHtml(
  schema,
  selectedItemId = null,
  {
    isStudyActive = false,
    activeCameraPreset = 'cavernous_coronal',
    revealedStudySid = null,
    compact = false,
  } = {}
) {
  if (!schema || !Array.isArray(schema.items)) return '';

  const itemsById = new Map(schema.items.map((it) => [it.id, it]));
  const activeId = itemsById.has(selectedItemId) ? selectedItemId : 'cav_cn6';
  const activeItem = itemsById.get(activeId);

  const camButtonsHtml = !compact
    ? `
      <div class="cavernous-cam-bar" role="group" aria-label="Ângulos 3D do Seio Cavernoso">
        ${CAV_CAM_PRESETS.map(
          (cam) => `
          <button
            type="button"
            class="cav-cam-pill ${activeCameraPreset === cam.id ? 'is-active' : ''}"
            data-cav-cam="${cam.id}"
          >
            ${cam.label}
          </button>`
        ).join('')}
      </div>`
    : '';

  return `
    <div class="cavernous-widget ${compact ? 'is-compact' : ''}" id="cavernous-sinus-widget">
      <div class="cavernous-widget-head">
        <div class="cavernous-head-top">
          <span class="pill pill-accent">${escapeHtml(schema.provenanceBadge || 'Esquemático')}</span>
          <button type="button" class="mini-btn cav-expand-btn" id="btn-expand-cavernous-2d" title="Ampliar ilustração coronal 2D">
            🔍 Ampliar 2D
          </button>
        </div>
        <h4>${escapeHtml(schema.title)}</h4>
      </div>

      ${camButtonsHtml}

      <div class="cavernous-svg-wrap">
        ${buildCavernousSvgMarkup(schema, activeId, {
          isStudyActive,
          revealedStudySid,
          idPrefix: 'cavMain',
        })}
      </div>

      ${renderDetailBoxHtml(schema, activeItem, { isStudyActive })}
      ${
        !isStudyActive && !compact && schema.clinicalPearl
          ? `<div class="cavernous-pearl"><strong>Ponto de prova:</strong> ${escapeHtml(schema.clinicalPearl)}</div>`
          : ''
      }
    </div>
  `;
}

let activeModalEscHandler = null;

function closeCavernousModal() {
  const existing = document.getElementById('cavernous-modal-overlay');
  if (existing) existing.remove();
  if (activeModalEscHandler) {
    window.removeEventListener('keydown', activeModalEscHandler);
    activeModalEscHandler = null;
  }
}

export function openCavernousModal(
  schema,
  selectedItemId,
  { isStudyActive = false, revealedStudySid = null, onSelectItem = null } = {}
) {
  if (!schema || !Array.isArray(schema.items)) return;
  closeCavernousModal();

  const itemsById = new Map(schema.items.map((it) => [it.id, it]));
  let currentId = itemsById.has(selectedItemId) ? selectedItemId : 'cav_cn6';

  const overlay = document.createElement('div');
  overlay.id = 'cavernous-modal-overlay';
  overlay.className = 'cavernous-modal-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', schema.title || 'Corte Coronal do Seio Cavernoso');

  const renderModalContent = () => {
    const activeItem = itemsById.get(currentId);
    overlay.innerHTML = `
      <div class="cavernous-modal-card">
        <div class="cavernous-modal-header">
          <div>
            <span class="pill pill-accent">${escapeHtml(schema.provenanceBadge || 'Corte Coronal')}</span>
            <h3>${escapeHtml(schema.title)}</h3>
          </div>
          <button type="button" class="mini-btn cav-modal-close" id="btn-close-cavernous-modal">✕ Fechar</button>
        </div>
        <div class="cavernous-modal-svg-wrap">
          ${buildCavernousSvgMarkup(schema, currentId, {
            isStudyActive,
            revealedStudySid,
            idPrefix: 'cavModal',
          })}
        </div>
        <div class="cavernous-modal-footer">
          ${renderDetailBoxHtml(schema, activeItem, { isStudyActive })}
          ${
            !isStudyActive && schema.clinicalPearl
              ? `<div class="cavernous-pearl"><strong>Ponto de prova:</strong> ${escapeHtml(schema.clinicalPearl)}</div>`
              : ''
          }
        </div>
      </div>
    `;

    overlay.querySelector('#btn-close-cavernous-modal')?.addEventListener('click', closeCavernousModal);
    overlay.querySelectorAll('.cav-hit[data-cav-id]').forEach((node) => {
      node.addEventListener('click', () => {
        const cavId = node.getAttribute('data-cav-id');
        if (!cavId) return;
        currentId = cavId;
        renderModalContent();
        onSelectItem?.(cavId);
      });
    });
  };

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeCavernousModal();
  });
  activeModalEscHandler = (e) => {
    if (e.key === 'Escape') closeCavernousModal();
  };
  window.addEventListener('keydown', activeModalEscHandler);

  renderModalContent();
  document.body.appendChild(overlay);
}

export function bindCavernousSinusEvents(
  containerEl,
  {
    schema = null,
    selectedItemId = null,
    isStudyActive = false,
    revealedStudySid = null,
    onSelectItem,
    onSelectCamera,
  } = {}
) {
  if (!containerEl) return;
  containerEl.querySelectorAll('.cav-hit[data-cav-id]').forEach((node) => {
    node.addEventListener('click', () => {
      const cavId = node.getAttribute('data-cav-id');
      if (cavId) onSelectItem?.(cavId);
    });
  });
  containerEl.querySelectorAll('.cav-cam-pill[data-cav-cam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const camId = btn.getAttribute('data-cav-cam');
      if (camId) onSelectCamera?.(camId);
    });
  });
  containerEl.querySelector('#btn-expand-cavernous-2d')?.addEventListener('click', () => {
    if (schema) {
      openCavernousModal(schema, selectedItemId, {
        isStudyActive,
        revealedStudySid,
        onSelectItem,
      });
    }
  });
}
