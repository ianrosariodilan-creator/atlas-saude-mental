import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase.js';

const LEGACY_STORAGE_KEY = 'atlas_active_study_v1';
const LOCAL_CACHE_PREFIX = 'atlas_progress_v2_';
const SYNC_DEBOUNCE_MS = 350;

let currentUid = null;
let remoteUpdateCallback = null;
let onlineListenerBound = false;
let studySyncTimer = null;
let questionsSyncTimer = null;

let state = createEmptyState();

function createEmptyState() {
  return {
    activeStudy: {},
    questions: {},
    dirtyStudy: false,
    dirtyQuestions: false,
    updatedAtStudy: 0,
    updatedAtQuestions: 0,
  };
}

function getLocalCacheKey(uid = currentUid) {
  return uid ? `${LOCAL_CACHE_PREFIX}${uid}` : null;
}

function readLocalCache(uid) {
  const key = getLocalCacheKey(uid);
  if (!key) return createEmptyState();
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createEmptyState();
    return {
      activeStudy: parsed.activeStudy && typeof parsed.activeStudy === 'object' ? parsed.activeStudy : {},
      questions: parsed.questions && typeof parsed.questions === 'object' ? parsed.questions : {},
      dirtyStudy: Boolean(parsed.dirtyStudy),
      dirtyQuestions: Boolean(parsed.dirtyQuestions),
      updatedAtStudy: Number(parsed.updatedAtStudy) || 0,
      updatedAtQuestions: Number(parsed.updatedAtQuestions) || 0,
    };
  } catch {
    return createEmptyState();
  }
}

function writeLocalCache() {
  const key = getLocalCacheKey(currentUid);
  if (!key) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Ignore storage quota / private mode restrictions safely
  }
}

function readLegacyLocalStudy() {
  try {
    const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Object.keys(parsed).length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function flushStudyToFirestore(uid = currentUid) {
  if (!uid || !db || uid !== currentUid) return;
  try {
    await setDoc(doc(db, 'users', uid, 'progress', 'activeStudy'), {
      submodules: state.activeStudy,
      clientUpdatedAt: state.updatedAtStudy,
      updatedAt: serverTimestamp(),
    });
    if (uid === currentUid) {
      state.dirtyStudy = false;
      writeLocalCache();
    }
  } catch (err) {
    // Keep dirtyStudy=true in localStorage fallback so it retries on reconnect
    console.warn('Fallback local ativo para Estudo Ativo (sem conexão com Firestore):', err?.message || err);
  }
}

async function flushQuestionsToFirestore(uid = currentUid) {
  if (!uid || !db || uid !== currentUid) return;
  try {
    await setDoc(doc(db, 'users', uid, 'progress', 'questions'), {
      submodules: state.questions,
      clientUpdatedAt: state.updatedAtQuestions,
      updatedAt: serverTimestamp(),
    });
    if (uid === currentUid) {
      state.dirtyQuestions = false;
      writeLocalCache();
    }
  } catch (err) {
    console.warn('Fallback local ativo para Questões (sem conexão com Firestore):', err?.message || err);
  }
}

function scheduleStudySync() {
  state.dirtyStudy = true;
  state.updatedAtStudy = Date.now();
  writeLocalCache();

  if (!currentUid || !db) return;
  if (studySyncTimer !== null) {
    window.clearTimeout(studySyncTimer);
  }
  const targetUid = currentUid;
  studySyncTimer = window.setTimeout(() => {
    studySyncTimer = null;
    void flushStudyToFirestore(targetUid);
  }, SYNC_DEBOUNCE_MS);
}

function scheduleQuestionsSync() {
  state.dirtyQuestions = true;
  state.updatedAtQuestions = Date.now();
  writeLocalCache();

  if (!currentUid || !db) return;
  if (questionsSyncTimer !== null) {
    window.clearTimeout(questionsSyncTimer);
  }
  const targetUid = currentUid;
  questionsSyncTimer = window.setTimeout(() => {
    questionsSyncTimer = null;
    void flushQuestionsToFirestore(targetUid);
  }, SYNC_DEBOUNCE_MS);
}

function handleOnlineFlush() {
  if (!currentUid || !db) return;
  if (state.dirtyStudy) {
    void flushStudyToFirestore(currentUid);
  }
  if (state.dirtyQuestions) {
    void flushQuestionsToFirestore(currentUid);
  }
}

/**
 * Load user progress from local fallback cache and hydrate/sync with
 * Firestore `users/{uid}/progress/{activeStudy,questions}`.
 */
export async function initUserProgress(uid, { onRemoteUpdate } = {}) {
  clearUserProgressSession();
  if (!uid) return;

  currentUid = uid;
  remoteUpdateCallback = onRemoteUpdate || null;
  state = readLocalCache(uid);

  if (!onlineListenerBound) {
    window.addEventListener('online', handleOnlineFlush);
    onlineListenerBound = true;
  }

  if (!db) return;

  // Push any pending offline mutations before reading remote state
  if (state.dirtyStudy) {
    await flushStudyToFirestore(uid);
  }
  if (state.dirtyQuestions) {
    await flushQuestionsToFirestore(uid);
  }

  if (uid !== currentUid) return;

  const studyRef = doc(db, 'users', uid, 'progress', 'activeStudy');
  const questionsRef = doc(db, 'users', uid, 'progress', 'questions');
  const [studyRes, questionsRes] = await Promise.allSettled([getDoc(studyRef), getDoc(questionsRef)]);

  if (uid !== currentUid) return;

  let changed = false;

  if (studyRes.status === 'fulfilled') {
    const snap = studyRes.value;
    if (snap.exists() && !state.dirtyStudy) {
      const remoteSubmodules = snap.data()?.submodules;
      if (remoteSubmodules && typeof remoteSubmodules === 'object') {
        state.activeStudy = remoteSubmodules;
        state.updatedAtStudy = Number(snap.data()?.clientUpdatedAt) || Date.now();
        writeLocalCache();
        changed = true;
      }
    } else if (!snap.exists() && Object.keys(state.activeStudy).length === 0) {
      const legacy = readLegacyLocalStudy();
      if (legacy) {
        state.activeStudy = legacy;
        scheduleStudySync();
        changed = true;
      }
    }
  } else {
    console.warn('Falha ao ler Estudo Ativo no Firestore (usando fallback local):', studyRes.reason?.message || studyRes.reason);
  }

  if (questionsRes.status === 'fulfilled') {
    const qSnap = questionsRes.value;
    if (qSnap.exists() && !state.dirtyQuestions) {
      const remoteQuestions = qSnap.data()?.submodules;
      if (remoteQuestions && typeof remoteQuestions === 'object') {
        state.questions = remoteQuestions;
        state.updatedAtQuestions = Number(qSnap.data()?.clientUpdatedAt) || Date.now();
        writeLocalCache();
        changed = true;
      }
    }
  } else {
    console.warn('Falha ao ler Questões no Firestore (usando fallback local):', questionsRes.reason?.message || questionsRes.reason);
  }

  if (changed) {
    remoteUpdateCallback?.();
  }
}

/**
 * Clear in-memory progress state and pending sync timers on logout/session change.
 */
export function clearUserProgressSession() {
  if (studySyncTimer !== null) {
    window.clearTimeout(studySyncTimer);
    studySyncTimer = null;
  }
  if (questionsSyncTimer !== null) {
    window.clearTimeout(questionsSyncTimer);
    questionsSyncTimer = null;
  }
  if (onlineListenerBound) {
    window.removeEventListener('online', handleOnlineFlush);
    onlineListenerBound = false;
  }
  currentUid = null;
  remoteUpdateCallback = null;
  state = createEmptyState();
}

// ---------------------------------------------------------------------------
// Active Study (Estudo Ativo) API
// ---------------------------------------------------------------------------

export function getStructureStudyStatus(subId, structureId) {
  const key = subId || 'free';
  return state.activeStudy[key]?.[structureId] || null;
}

export function setStructureStudyStatus(subId, structureId, status) {
  const key = subId || 'free';
  if (!state.activeStudy[key] || typeof state.activeStudy[key] !== 'object') {
    state.activeStudy[key] = {};
  }
  if (status === 'dominei' || status === 'revisar') {
    state.activeStudy[key][structureId] = status;
  } else {
    delete state.activeStudy[key][structureId];
  }
  scheduleStudySync();
}

export function getSubmoduleStudyStats(subId, structureIds = []) {
  const key = subId || 'free';
  const subMap = state.activeStudy[key] || {};
  let masteredCount = 0;
  let reviewCount = 0;

  for (const sid of structureIds) {
    if (subMap[sid] === 'dominei') masteredCount += 1;
    else if (subMap[sid] === 'revisar') reviewCount += 1;
  }

  return {
    masteredCount,
    reviewCount,
    pendingCount: Math.max(0, structureIds.length - masteredCount),
    total: structureIds.length,
  };
}

export function pickNextUnmasteredStructure(subId, structureIds = [], currentSid = null) {
  if (!structureIds || structureIds.length === 0) return null;
  const key = subId || 'free';
  const subMap = state.activeStudy[key] || {};

  let pool = structureIds.filter((sid) => subMap[sid] !== 'dominei');
  if (pool.length === 0) {
    pool = [...structureIds];
  }
  if (currentSid && pool.length > 1) {
    pool = pool.filter((sid) => sid !== currentSid);
  }

  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx] || structureIds[0];
}

export function resetSubmoduleStudy(subId) {
  const key = subId || 'free';
  delete state.activeStudy[key];
  scheduleStudySync();
}

// ---------------------------------------------------------------------------
// Questions Progress (Questões) API — stored in `users/{uid}/progress/questions`
// ---------------------------------------------------------------------------

export function getQuestionProgress(subId, questionId) {
  const key = subId || 'free';
  return state.questions[key]?.[questionId] || null;
}

export function saveQuestionAttempt(subId, questionId, { selected = null, correct = false } = {}) {
  const key = subId || 'free';
  if (!state.questions[key] || typeof state.questions[key] !== 'object') {
    state.questions[key] = {};
  }
  state.questions[key][questionId] = {
    selected,
    correct: Boolean(correct),
    answeredAt: Date.now(),
  };
  scheduleQuestionsSync();
}

export function getSubmoduleQuestionStats(subId, questionIds = []) {
  const key = subId || 'free';
  const subMap = state.questions[key] || {};
  let answeredCount = 0;
  let correctCount = 0;

  for (const qid of questionIds) {
    const entry = subMap[qid];
    if (entry) {
      answeredCount += 1;
      if (entry.correct) correctCount += 1;
    }
  }

  return {
    answeredCount,
    correctCount,
    total: questionIds.length,
  };
}

export function resetSubmoduleQuestions(subId) {
  const key = subId || 'free';
  delete state.questions[key];
  scheduleQuestionsSync();
}
