import {
  browserSessionPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured, missingFirebaseEnvVars } from './firebase.js';

export const SESSION_STORAGE_KEY = 'atlas_active_session_id';
export const SINGLE_SESSION_KICK_MESSAGE =
  'Esta conta foi acessada em outro dispositivo. Apenas um aparelho por vez é permitido.';

function generateSessionId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Translate Firebase Auth/Firestore errors into user-friendly Portuguese messages.
 * @param {unknown} err
 * @returns {string}
 */
export function formatAuthError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha inválidos. Verifique suas credenciais e tente novamente.';
    case 'auth/invalid-email':
      return 'Informe um endereço de e-mail válido.';
    case 'auth/user-disabled':
      return 'Esta conta foi desativada pelo administrador.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde alguns minutos antes de tentar novamente.';
    case 'auth/network-request-failed':
      return 'Falha de conexão com o servidor de autenticação. Verifique sua internet.';
    case 'permission-denied':
      return 'Permissão negada ao validar sessão no Firestore. Verifique as regras de segurança.';
    default:
      return err?.message || 'Não foi possível autenticar. Tente novamente.';
  }
}

let unsubscribeSessionSnapshot = null;
let unsubscribeAuthListener = null;
let isLoginFlowInProgress = false;
let isHandlingSignOut = false;
let activeUid = null;
let controllerCallbacks = null;

function stopSessionWatch() {
  if (unsubscribeSessionSnapshot) {
    unsubscribeSessionSnapshot();
    unsubscribeSessionSnapshot = null;
  }
}

async function handleRemoteSessionConflict() {
  if (isHandlingSignOut) return;
  isHandlingSignOut = true;
  try {
    stopSessionWatch();
    try {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore sessionStorage restrictions
    }
    activeUid = null;
    if (auth) {
      await signOut(auth).catch(() => {});
    }
    await controllerCallbacks?.onUnauthenticated?.({ notice: SINGLE_SESSION_KICK_MESSAGE });
  } finally {
    isHandlingSignOut = false;
  }
}

function startSessionWatch(uid, expectedSessionId) {
  stopSessionWatch();
  if (!db || !uid) return;

  const userDocRef = doc(db, 'users', uid);
  unsubscribeSessionSnapshot = onSnapshot(
    userDocRef,
    (snap) => {
      if (isHandlingSignOut || !snap.exists()) return;
      let localSessionId = expectedSessionId;
      try {
        localSessionId = window.sessionStorage.getItem(SESSION_STORAGE_KEY) || expectedSessionId;
      } catch {
        // Fallback to in-memory expectedSessionId
      }
      const remoteSessionId = snap.data()?.activeSessionId;
      if (remoteSessionId && remoteSessionId !== localSessionId) {
        void handleRemoteSessionConflict();
      }
    },
    (err) => {
      // Keep running on transient network hiccups; ignore expected teardown errors
      if (err?.code !== 'permission-denied') {
        console.warn('Oscilação no listener de sessão única:', err?.message || err);
      }
    }
  );
}

/**
 * Authenticate with email/password, register a unique activeSessionId in `users/{uid}`,
 * and enforce single-device session locking via real-time `onSnapshot`.
 */
export async function loginWithSingleSession(email, password) {
  if (!isFirebaseConfigured || !auth || !db) {
    throw new Error(
      `Configuração do Firebase ausente (${missingFirebaseEnvVars.join(', ')}).`
    );
  }

  const trimmedEmail = String(email || '').trim();
  isLoginFlowInProgress = true;

  try {
    await setPersistence(auth, browserSessionPersistence);
    const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
    const user = cred.user;
    const sessionId = generateSessionId();

    try {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, sessionId);
    } catch {
      // Ignore if sessionStorage is restricted; in-memory expectedSessionId still guards
    }

    try {
      await setDoc(
        doc(db, 'users', user.uid),
        {
          activeSessionId: sessionId,
          lastLoginAt: serverTimestamp(),
          email: user.email || trimmedEmail,
        },
        { merge: true }
      );
    } catch (writeErr) {
      try {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // Ignore
      }
      await signOut(auth).catch(() => {});
      throw writeErr;
    }

    activeUid = user.uid;
    startSessionWatch(user.uid, sessionId);
    await controllerCallbacks?.onAuthenticated?.(user);

    return { user, sessionId };
  } finally {
    isLoginFlowInProgress = false;
  }
}

/**
 * Cleanly unsubscribe Firestore listeners, clear local session token, and sign out.
 */
export async function logoutSingleSession() {
  if (isHandlingSignOut) return;
  isHandlingSignOut = true;
  try {
    stopSessionWatch();
    try {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore
    }
    activeUid = null;
    if (auth) {
      await signOut(auth).catch(() => {});
    }
    await controllerCallbacks?.onUnauthenticated?.({ notice: null });
  } finally {
    isHandlingSignOut = false;
  }
}

/**
 * Initialize Firebase Auth state observer with single-session validation before mounting 3D.
 * @param {{ onCheckingChange?: (checking: boolean) => void, onAuthenticated: (user: any) => Promise<void> | void, onUnauthenticated: (opts: { notice: string | null }) => Promise<void> | void }} callbacks
 * @returns {{ login: typeof loginWithSingleSession, logout: typeof logoutSingleSession, destroy: () => void }}
 */
export function initAuthController({ onCheckingChange, onAuthenticated, onUnauthenticated }) {
  controllerCallbacks = { onAuthenticated, onUnauthenticated };

  if (unsubscribeAuthListener) {
    unsubscribeAuthListener();
    unsubscribeAuthListener = null;
  }

  if (!isFirebaseConfigured || !auth || !db) {
    onCheckingChange?.(false);
    void onUnauthenticated?.({ notice: null });
    return {
      login: loginWithSingleSession,
      logout: logoutSingleSession,
      destroy: () => {
        stopSessionWatch();
        controllerCallbacks = null;
      },
    };
  }

  onCheckingChange?.(true);

  unsubscribeAuthListener = onAuthStateChanged(auth, async (user) => {
    if (isLoginFlowInProgress || isHandlingSignOut) {
      onCheckingChange?.(false);
      return;
    }

    if (!user) {
      stopSessionWatch();
      activeUid = null;
      onCheckingChange?.(false);
      await onUnauthenticated?.({ notice: null });
      return;
    }

    if (activeUid === user.uid) {
      onCheckingChange?.(false);
      return;
    }

    let localSessionId = null;
    try {
      localSessionId = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    } catch {
      localSessionId = null;
    }

    if (!localSessionId) {
      isHandlingSignOut = true;
      try {
        await signOut(auth).catch(() => {});
      } finally {
        isHandlingSignOut = false;
      }
      onCheckingChange?.(false);
      await onUnauthenticated?.({ notice: null });
      return;
    }

    try {
      const snap = await getDoc(doc(db, 'users', user.uid));
      const remoteSessionId = snap.exists() ? snap.data()?.activeSessionId : null;
      if (snap.exists() && remoteSessionId && remoteSessionId !== localSessionId) {
        isHandlingSignOut = true;
        try {
          stopSessionWatch();
          window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
          await signOut(auth).catch(() => {});
        } finally {
          isHandlingSignOut = false;
        }
        onCheckingChange?.(false);
        await onUnauthenticated?.({ notice: SINGLE_SESSION_KICK_MESSAGE });
        return;
      }
    } catch (err) {
      // If offline during reload, proceed with cached localSessionId; onSnapshot will validate once reconnected
      console.warn('Não foi possível validar sessão remota imediatamente:', err?.message || err);
    }

    activeUid = user.uid;
    onCheckingChange?.(false);
    startSessionWatch(user.uid, localSessionId);
    await onAuthenticated?.(user);
  });

  return {
    login: loginWithSingleSession,
    logout: logoutSingleSession,
    destroy: () => {
      if (unsubscribeAuthListener) {
        unsubscribeAuthListener();
        unsubscribeAuthListener = null;
      }
      stopSessionWatch();
      controllerCallbacks = null;
    },
  };
}
