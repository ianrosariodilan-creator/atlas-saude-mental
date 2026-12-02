import { isFirebaseConfigured, missingFirebaseEnvVars } from '../firebase.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class LoginView {
  constructor(rootEl, { onSubmit } = {}) {
    this.rootEl = rootEl;
    this.onSubmit = onSubmit;
    this.checkingSession = false;
    this.submitting = false;
    this.notice = null;
    this.error = null;
    this.lastEmail = '';

    this._render();
  }

  show({ notice = null, error = null } = {}) {
    this.notice = notice || null;
    this.error = error || null;
    this.submitting = false;
    this.rootEl.hidden = false;
    this._render();
  }

  hide() {
    this.rootEl.hidden = true;
    this.submitting = false;
    this.error = null;
  }

  setCheckingSession(checking) {
    this.checkingSession = Boolean(checking);
    if (!this.rootEl.hidden) {
      this._render();
    }
  }

  _render() {
    if (this.checkingSession) {
      this.rootEl.innerHTML = `
        <div class="auth-card auth-checking-card">
          <div class="brand-badge">MNI152 2009c · CEP Saúde Mental</div>
          <div class="auth-project-name">NeuroAtlas-DilanRosario</div>
          <h1>Atlas Neuroanatômico 3D</h1>
          <div class="auth-checking-body">
            <div class="spinner"></div>
            <p>Verificando sessão segura...</p>
          </div>
        </div>
      `;
      return;
    }

    const configMissingBanner = !isFirebaseConfigured
      ? `
        <div class="auth-notice-banner" role="alert">
          <strong>Configuração do Firebase pendente:</strong> defina as variáveis
          <code>${escapeHtml(missingFirebaseEnvVars.join(', '))}</code> em <code>web/.env</code>.
          <br />
          <span>Modo de verificação liberado: insira seu <strong>usuário específico</strong> e <strong>senha de verificação</strong> abaixo para acessar o Atlas 3D.</span>
        </div>`
      : '';

    const noticeBanner = this.notice
      ? `
        <div class="auth-notice-banner" role="alert">
          ${escapeHtml(this.notice)}
        </div>`
      : '';

    const errorBanner = this.error
      ? `
        <div id="login-error" class="auth-error-box" role="alert">
          ${escapeHtml(this.error)}
        </div>`
      : '<div id="login-error" class="auth-error-box" hidden></div>';

    const disabledAttr = this.submitting ? 'disabled' : '';

    this.rootEl.innerHTML = `
      <div class="auth-card">
        <div class="brand-badge">MNI152 2009c · CEP Saúde Mental</div>
        <div class="auth-project-name">NeuroAtlas-DilanRosario</div>
        <h1>Atlas Neuroanatômico 3D</h1>
        <p class="auth-subtitle">
          Acesso exclusivo para usuários autorizados. Apenas 1 aparelho ativo por conta é permitido.
        </p>

        ${configMissingBanner}
        ${noticeBanner}

        <form id="login-form" class="auth-form" novalidate>
          <label class="auth-field">
            <span>E-mail ou Usuário</span>
            <input
              type="text"
              id="login-email"
              name="email"
              autocomplete="username"
              placeholder="seu.email@instituicao.edu.br ou usuário"
              value="${escapeHtml(this.lastEmail)}"
              required
              ${disabledAttr}
            />
          </label>

          <label class="auth-field">
            <span>Senha</span>
            <input
              type="password"
              id="login-password"
              name="password"
              autocomplete="current-password"
              placeholder="••••••••"
              required
              ${disabledAttr}
            />
          </label>

          ${errorBanner}

          <button type="submit" id="btn-login-submit" class="auth-submit-btn" ${disabledAttr}>
            ${this.submitting ? 'Autenticando...' : 'Entrar no Atlas 3D'}
          </button>
        </form>
      </div>
    `;

    this._bindEvents();
  }

  _bindEvents() {
    const form = this.rootEl.querySelector('#login-form');
    const emailInput = this.rootEl.querySelector('#login-email');
    const passwordInput = this.rootEl.querySelector('#login-password');
    const errorEl = this.rootEl.querySelector('#login-error');

    if (!form || !emailInput || !passwordInput) return;

    emailInput.addEventListener('input', () => {
      this.lastEmail = emailInput.value;
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (this.submitting) return;

      const email = emailInput.value.trim();
      const password = passwordInput.value;

      if (!email || !password) {
        this.error = 'Preencha o usuário/e-mail e a senha para continuar.';
        if (errorEl) {
          errorEl.textContent = this.error;
          errorEl.hidden = false;
        }
        return;
      }

      this.lastEmail = email;
      this.error = null;
      this.submitting = true;
      this._render();

      try {
        await this.onSubmit?.(email, password);
      } catch (err) {
        this.submitting = false;
        this.error = err?.friendlyMessage || err?.message || 'Não foi possível entrar.';
        this._render();
      }
    });
  }
}
