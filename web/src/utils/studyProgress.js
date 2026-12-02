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

function normalizeExamsData(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawAttempts = src.examAttempts && typeof src.examAttempts === 'object' ? src.examAttempts : {};
  const examAttempts = {};

  for (const [eid, entry] of Object.entries(rawAttempts)) {
    if (!entry || typeof entry !== 'object') continue;
    const answers = entry.answers && typeof entry.answers === 'object' ? { ...entry.answers } : {};
    const eliminated = {};
    if (entry.eliminated && typeof entry.eliminated === 'object') {
      for (const [qid, letters] of Object.entries(entry.eliminated)) {
        if (Array.isArray(letters) && letters.length > 0) {
          eliminated[qid] = Array.from(new Set(letters.map((l) => String(l).toUpperCase())));
        }
      }
    }
    const rawScore = entry.lastScore && typeof entry.lastScore === 'object' ? entry.lastScore : null;
    examAttempts[eid] = {
      answers,
      eliminated,
      currentIndex: Math.max(0, Number(entry.currentIndex) || 0),
      completed: Boolean(entry.completed),
      lastScore: rawScore
        ? {
            correct: Number(rawScore.correct) || 0,
            total: Number(rawScore.total) || 0,
            percent: Number(rawScore.percent) || 0,
            updatedAt: Number(rawScore.updatedAt) || 0,
          }
        : null,
    };
  }

  const wrongQuestionIds = Array.isArray(src.wrongQuestionIds)
    ? Array.from(new Set(src.wrongQuestionIds.filter((id) => typeof id === 'string' && id)))
    : [];
  const flaggedQuestionIds = Array.isArray(src.flaggedQuestionIds)
    ? Array.from(new Set(src.flaggedQuestionIds.filter((id) => typeof id === 'string' && id)))
    : [];

  return { examAttempts, wrongQuestionIds, flaggedQuestionIds };
}

function createEmptyState() {
  return {
    activeStudy: {},
    questions: {},
    examsData: normalizeExamsData(null),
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
      examsData: normalizeExamsData(parsed.examsData),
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
      examsData: state.examsData,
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
      const remoteData = qSnap.data() || {};
      const remoteQuestions = remoteData.submodules;
      let updatedAny = false;
      if (remoteQuestions && typeof remoteQuestions === 'object') {
        state.questions = remoteQuestions;
        updatedAny = true;
      }
      if (remoteData.examsData && typeof remoteData.examsData === 'object') {
        state.examsData = normalizeExamsData(remoteData.examsData);
        updatedAny = true;
      }
      if (updatedAny) {
        state.updatedAtQuestions = Number(remoteData.clientUpdatedAt) || Date.now();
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

// ---------------------------------------------------------------------------
// Individual Exams, Error Notebook & Flagged Review API
// ---------------------------------------------------------------------------

function ensureExamAttemptRecord(examId) {
  if (!state.examsData || typeof state.examsData !== 'object') {
    state.examsData = normalizeExamsData(null);
  }
  if (!state.examsData.examAttempts[examId] || typeof state.examsData.examAttempts[examId] !== 'object') {
    state.examsData.examAttempts[examId] = {
      answers: {},
      eliminated: {},
      currentIndex: 0,
      completed: false,
      lastScore: null,
    };
  }
  return state.examsData.examAttempts[examId];
}

export function getExamAttempt(examId) {
  const entry = state.examsData?.examAttempts?.[examId];
  if (!entry) {
    return {
      answers: {},
      eliminated: {},
      currentIndex: 0,
      completed: false,
      lastScore: null,
    };
  }
  const eliminated = {};
  for (const [qid, letters] of Object.entries(entry.eliminated || {})) {
    eliminated[qid] = [...letters];
  }
  return {
    answers: { ...(entry.answers || {}) },
    eliminated,
    currentIndex: Math.max(0, Number(entry.currentIndex) || 0),
    completed: Boolean(entry.completed),
    lastScore: entry.lastScore ? { ...entry.lastScore } : null,
  };
}

export function setExamCurrentIndex(examId, index) {
  if (!examId) return;
  const entry = ensureExamAttemptRecord(examId);
  entry.currentIndex = Math.max(0, Number(index) || 0);
  scheduleQuestionsSync();
}

export function toggleExamEliminatedOption(examId, questionId, letter) {
  const normLetter = String(letter || '').toUpperCase();
  if (!examId || !questionId || !normLetter) return [];
  const entry = ensureExamAttemptRecord(examId);
  if (entry.answers?.[questionId]) {
    return [...(entry.eliminated?.[questionId] || [])];
  }
  if (!entry.eliminated || typeof entry.eliminated !== 'object') {
    entry.eliminated = {};
  }
  const current = Array.isArray(entry.eliminated[questionId])
    ? [...entry.eliminated[questionId]]
    : [];
  const pos = current.indexOf(normLetter);
  if (pos >= 0) {
    current.splice(pos, 1);
  } else {
    current.push(normLetter);
  }
  if (current.length > 0) {
    entry.eliminated[questionId] = current;
  } else {
    delete entry.eliminated[questionId];
  }
  scheduleQuestionsSync();
  return [...current];
}

export function recordExamQuestionAnswer({
  examId = null,
  questionId,
  selectedLetter,
  isCorrect,
  isDynamicSession = false,
  removeWrongOnCorrect = true,
}) {
  if (!questionId) return { addedToWrong: false, removedFromWrong: false };
  if (!state.examsData || typeof state.examsData !== 'object') {
    state.examsData = normalizeExamsData(null);
  }

  if (examId && !isDynamicSession) {
    const entry = ensureExamAttemptRecord(examId);
    entry.answers[questionId] = String(selectedLetter || '').toUpperCase();
  }

  let addedToWrong = false;
  let removedFromWrong = false;
  const wrongList = state.examsData.wrongQuestionIds;
  const existingIdx = wrongList.indexOf(questionId);

  if (!isCorrect) {
    if (existingIdx === -1) {
      wrongList.push(questionId);
      addedToWrong = true;
    }
  } else if (removeWrongOnCorrect && existingIdx !== -1) {
    wrongList.splice(existingIdx, 1);
    removedFromWrong = true;
  }

  scheduleQuestionsSync();
  return { addedToWrong, removedFromWrong };
}

export function finalizeExamAttempt(examId, questions = []) {
  if (!examId) return null;
  const entry = ensureExamAttemptRecord(examId);
  const total = Array.isArray(questions) ? questions.length : 0;
  let correct = 0;
  for (const q of questions) {
    if (entry.answers?.[q.id] === q.correctOption) {
      correct += 1;
    }
  }
  const percent = total > 0 ? Math.round((correct / total) * 100) : 0;
  entry.completed = true;
  entry.lastScore = {
    correct,
    total,
    percent,
    updatedAt: Date.now(),
  };
  scheduleQuestionsSync();
  return { ...entry.lastScore };
}

export function resetExamAttempt(examId) {
  if (!examId) return;
  const entry = ensureExamAttemptRecord(examId);
  entry.answers = {};
  entry.eliminated = {};
  entry.currentIndex = 0;
  entry.completed = false;
  scheduleQuestionsSync();
}

export function getWrongQuestionIds() {
  return [...(state.examsData?.wrongQuestionIds || [])];
}

export function getFlaggedQuestionIds() {
  return [...(state.examsData?.flaggedQuestionIds || [])];
}

export function isQuestionFlagged(questionId) {
  if (!questionId) return false;
  return Boolean(state.examsData?.flaggedQuestionIds?.includes(questionId));
}

export function toggleQuestionFlag(questionId) {
  if (!questionId) return false;
  if (!state.examsData || typeof state.examsData !== 'object') {
    state.examsData = normalizeExamsData(null);
  }
  const list = state.examsData.flaggedQuestionIds;
  const idx = list.indexOf(questionId);
  let flagged;
  if (idx >= 0) {
    list.splice(idx, 1);
    flagged = false;
  } else {
    list.push(questionId);
    flagged = true;
  }
  scheduleQuestionsSync();
  return flagged;
}
