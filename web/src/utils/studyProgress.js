import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase.js';

const LEGACY_STORAGE_KEY = 'atlas_active_study_v1';
const LOCAL_CACHE_PREFIX = 'atlas_progress_v2_';
const SYNC_DEBOUNCE_MS = 350;

let currentUid = null;
let remoteUpdateCallback = null;
let lifecycleListenersBound = false;
let studySyncTimer = null;
let questionsSyncTimer = null;
let hydratedRemoteStudy = false;
let hydratedRemoteQuestions = false;

let state = createEmptyState();

function normalizeStatusTimestamps(rawStatuses, rawTimestamps, fallbackTs = 0) {
  const out = {};
  if (!rawStatuses || typeof rawStatuses !== 'object') return out;
  for (const [subId, subMap] of Object.entries(rawStatuses)) {
    if (!subMap || typeof subMap !== 'object') continue;
    out[subId] = {};
    const tsSub = rawTimestamps?.[subId];
    for (const sid of Object.keys(subMap)) {
      const ts = Number(tsSub?.[sid]);
      out[subId][sid] = Number.isFinite(ts) && ts > 0 ? ts : fallbackTs;
    }
  }
  return out;
}

function normalizeResetMap(rawReset) {
  const out = {};
  if (!rawReset || typeof rawReset !== 'object') return out;
  for (const [key, val] of Object.entries(rawReset)) {
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) {
      out[key] = num;
    }
  }
  return out;
}

function normalizeExamAttempt(entry, fallbackUpdatedAt = 0) {
  const src = entry && typeof entry === 'object' ? entry : {};
  const entryUpdatedAt = Math.max(0, Number(src.updatedAt) || fallbackUpdatedAt || 0);
  const resetAt = Math.max(0, Number(src.resetAt) || 0);

  const rawAnswers = src.answers && typeof src.answers === 'object' ? src.answers : {};
  const rawAnswerTs =
    src.answerTimestamps && typeof src.answerTimestamps === 'object' ? src.answerTimestamps : {};
  const answers = {};
  const answerTimestamps = {};
  for (const [qid, letter] of Object.entries(rawAnswers)) {
    if (!qid || !letter) continue;
    answers[qid] = String(letter).toUpperCase();
    const ts = Number(rawAnswerTs[qid]);
    answerTimestamps[qid] =
      Number.isFinite(ts) && ts > 0 ? ts : entryUpdatedAt > 0 ? entryUpdatedAt : 1;
  }

  const eliminated = {};
  if (src.eliminated && typeof src.eliminated === 'object') {
    for (const [qid, letters] of Object.entries(src.eliminated)) {
      if (Array.isArray(letters) && letters.length > 0) {
        eliminated[qid] = Array.from(new Set(letters.map((l) => String(l).toUpperCase())));
      }
    }
  }

  const rawScore = src.lastScore && typeof src.lastScore === 'object' ? src.lastScore : null;
  const lastScore = rawScore
    ? {
        correct: Number(rawScore.correct) || 0,
        total: Number(rawScore.total) || 0,
        percent: Number(rawScore.percent) || 0,
        updatedAt: Math.max(0, Number(rawScore.updatedAt) || entryUpdatedAt || 0),
      }
    : null;

  return {
    answers,
    answerTimestamps,
    eliminated,
    currentIndex: Math.max(0, Number(src.currentIndex) || 0),
    completed: Boolean(src.completed),
    updatedAt: entryUpdatedAt,
    resetAt,
    lastScore,
  };
}

function normalizeMetaBooleanMap(rawMeta, legacyArray, booleanKey, fallbackTs = 1) {
  const meta = {};
  if (rawMeta && typeof rawMeta === 'object') {
    for (const [qid, item] of Object.entries(rawMeta)) {
      if (!qid || !item || typeof item !== 'object') continue;
      meta[qid] = {
        [booleanKey]: Boolean(item[booleanKey]),
        updatedAt: Math.max(1, Number(item.updatedAt) || fallbackTs || 1),
      };
    }
  }
  if (Array.isArray(legacyArray)) {
    for (const qid of legacyArray) {
      if (typeof qid === 'string' && qid && !meta[qid]) {
        meta[qid] = {
          [booleanKey]: true,
          updatedAt: Math.max(1, fallbackTs || 1),
        };
      }
    }
  }
  return meta;
}

function deriveIdsFromMeta(meta, booleanKey, preferredOrder = []) {
  const seen = new Set();
  const ordered = [];
  for (const qid of preferredOrder) {
    if (typeof qid === 'string' && meta[qid]?.[booleanKey] && !seen.has(qid)) {
      seen.add(qid);
      ordered.push(qid);
    }
  }
  for (const [qid, entry] of Object.entries(meta)) {
    if (entry?.[booleanKey] && !seen.has(qid)) {
      seen.add(qid);
      ordered.push(qid);
    }
  }
  return ordered;
}

function normalizeExamsData(raw, fallbackDocUpdatedAt = 0) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawAttempts =
    src.examAttempts && typeof src.examAttempts === 'object' ? src.examAttempts : {};
  const examAttempts = {};

  for (const [eid, entry] of Object.entries(rawAttempts)) {
    if (!entry || typeof entry !== 'object') continue;
    examAttempts[eid] = normalizeExamAttempt(entry, fallbackDocUpdatedAt);
  }

  const legacyWrong = Array.isArray(src.wrongQuestionIds) ? src.wrongQuestionIds : [];
  const legacyFlagged = Array.isArray(src.flaggedQuestionIds) ? src.flaggedQuestionIds : [];

  const wrongMeta = normalizeMetaBooleanMap(
    src.wrongMeta,
    legacyWrong,
    'wrong',
    fallbackDocUpdatedAt || 1
  );
  const flagMeta = normalizeMetaBooleanMap(
    src.flagMeta,
    legacyFlagged,
    'flagged',
    fallbackDocUpdatedAt || 1
  );

  const wrongQuestionIds = deriveIdsFromMeta(wrongMeta, 'wrong', legacyWrong);
  const flaggedQuestionIds = deriveIdsFromMeta(flagMeta, 'flagged', legacyFlagged);

  return {
    examAttempts,
    wrongMeta,
    flagMeta,
    wrongQuestionIds,
    flaggedQuestionIds,
  };
}

function normalizeMorphoPracticeData(raw, fallbackDocUpdatedAt = 0) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawAttempts =
    src.examAttempts && typeof src.examAttempts === 'object' ? src.examAttempts : {};
  const examAttempts = {};

  for (const [eid, entry] of Object.entries(rawAttempts)) {
    if (!entry || typeof entry !== 'object') continue;
    examAttempts[eid] = normalizeExamAttempt(entry, fallbackDocUpdatedAt);
  }

  const legacyWrong = Array.isArray(src.wrongQuestionIds) ? src.wrongQuestionIds : [];
  const legacyFlagged = Array.isArray(src.flaggedQuestionIds) ? src.flaggedQuestionIds : [];
  const legacyFcWrong = Array.isArray(src.flashcardWrongAbks) ? src.flashcardWrongAbks : [];
  const legacyFcFlagged = Array.isArray(src.flashcardFlaggedAbks) ? src.flashcardFlaggedAbks : [];

  const wrongMeta = normalizeMetaBooleanMap(
    src.wrongMeta,
    legacyWrong,
    'wrong',
    fallbackDocUpdatedAt || 1
  );
  const flagMeta = normalizeMetaBooleanMap(
    src.flagMeta,
    legacyFlagged,
    'flagged',
    fallbackDocUpdatedAt || 1
  );
  const flashcardWrongMeta = normalizeMetaBooleanMap(
    src.flashcardWrongMeta,
    legacyFcWrong,
    'wrong',
    fallbackDocUpdatedAt || 1
  );
  const flashcardFlagMeta = normalizeMetaBooleanMap(
    src.flashcardFlagMeta,
    legacyFcFlagged,
    'flagged',
    fallbackDocUpdatedAt || 1
  );

  return {
    datasetVersion: typeof src.datasetVersion === 'string' ? src.datasetVersion : '',
    examAttempts,
    wrongMeta,
    flagMeta,
    wrongQuestionIds: deriveIdsFromMeta(wrongMeta, 'wrong', legacyWrong),
    flaggedQuestionIds: deriveIdsFromMeta(flagMeta, 'flagged', legacyFlagged),
    flashcardWrongMeta,
    flashcardFlagMeta,
    flashcardWrongAbks: deriveIdsFromMeta(flashcardWrongMeta, 'wrong', legacyFcWrong),
    flashcardFlaggedAbks: deriveIdsFromMeta(flashcardFlagMeta, 'flagged', legacyFcFlagged),
  };
}

function createEmptyState() {
  return {
    activeStudy: {},
    activeStudyTimestamps: {},
    activeStudyResetAt: {},
    questions: {},
    questionsResetAt: {},
    examsData: normalizeExamsData(null),
    morphoPractice: normalizeMorphoPracticeData(null),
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
    const updatedAtStudy = Number(parsed.updatedAtStudy) || 0;
    const updatedAtQuestions = Number(parsed.updatedAtQuestions) || 0;
    const activeStudy =
      parsed.activeStudy && typeof parsed.activeStudy === 'object' ? parsed.activeStudy : {};
    return {
      activeStudy,
      activeStudyTimestamps: normalizeStatusTimestamps(
        activeStudy,
        parsed.activeStudyTimestamps,
        updatedAtStudy || 1
      ),
      activeStudyResetAt: normalizeResetMap(parsed.activeStudyResetAt),
      questions: parsed.questions && typeof parsed.questions === 'object' ? parsed.questions : {},
      questionsResetAt: normalizeResetMap(parsed.questionsResetAt),
      examsData: normalizeExamsData(parsed.examsData, updatedAtQuestions),
      morphoPractice: normalizeMorphoPracticeData(parsed.morphoPractice, updatedAtQuestions),
      dirtyStudy: Boolean(parsed.dirtyStudy),
      dirtyQuestions: Boolean(parsed.dirtyQuestions),
      updatedAtStudy,
      updatedAtQuestions,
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

function stableStringify(obj) {
  return JSON.stringify(obj, (_k, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const sorted = {};
      for (const key of Object.keys(v).sort()) {
        sorted[key] = v[key];
      }
      return sorted;
    }
    return v;
  });
}

function pickNewerScore(scoreA, scoreB) {
  if (!scoreA && !scoreB) return null;
  if (!scoreA) return { ...scoreB };
  if (!scoreB) return { ...scoreA };
  const tsA = Number(scoreA.updatedAt) || 0;
  const tsB = Number(scoreB.updatedAt) || 0;
  if (tsA !== tsB) {
    return tsA > tsB ? { ...scoreA } : { ...scoreB };
  }
  const covA = (Number(scoreA.total) || 0) * 1000 + (Number(scoreA.correct) || 0);
  const covB = (Number(scoreB.total) || 0) * 1000 + (Number(scoreB.correct) || 0);
  return covA >= covB ? { ...scoreA } : { ...scoreB };
}

function mergeExamAttempt(localRaw, remoteRaw, localDocTs = 0, remoteDocTs = 0) {
  if (!localRaw && !remoteRaw) return null;
  if (!localRaw) return normalizeExamAttempt(remoteRaw, remoteDocTs);
  if (!remoteRaw) return normalizeExamAttempt(localRaw, localDocTs);

  const loc = normalizeExamAttempt(localRaw, localDocTs);
  const rem = normalizeExamAttempt(remoteRaw, remoteDocTs);

  const locUpdated = loc.updatedAt || 0;
  const remUpdated = rem.updatedAt || 0;
  const locReset = loc.resetAt || 0;
  const remReset = rem.resetAt || 0;

  // An explicit user "Refazer Prova" on a specific exam resets ONLY that exam if strictly newer than remote activity
  if (locReset > remUpdated && locReset >= remReset) {
    return {
      ...loc,
      lastScore: pickNewerScore(loc.lastScore, rem.lastScore),
    };
  }
  if (remReset > locUpdated && remReset > locReset) {
    return {
      ...rem,
      lastScore: pickNewerScore(loc.lastScore, rem.lastScore),
    };
  }

  const maxReset = Math.max(locReset, remReset);
  const answers = {};
  const answerTimestamps = {};
  const allQids = new Set([...Object.keys(rem.answers), ...Object.keys(loc.answers)]);

  for (const qid of allQids) {
    const hasLoc = Object.prototype.hasOwnProperty.call(loc.answers, qid);
    const hasRem = Object.prototype.hasOwnProperty.call(rem.answers, qid);
    const tsLoc = Number(loc.answerTimestamps[qid]) || locUpdated || 1;
    const tsRem = Number(rem.answerTimestamps[qid]) || remUpdated || 1;

    if (hasLoc && hasRem) {
      if (tsLoc >= tsRem) {
        answers[qid] = loc.answers[qid];
        answerTimestamps[qid] = tsLoc;
      } else {
        answers[qid] = rem.answers[qid];
        answerTimestamps[qid] = tsRem;
      }
    } else if (hasLoc) {
      if (maxReset === 0 || tsLoc >= maxReset || locUpdated >= maxReset) {
        answers[qid] = loc.answers[qid];
        answerTimestamps[qid] = tsLoc;
      }
    } else if (hasRem) {
      if (maxReset === 0 || tsRem >= maxReset || remUpdated >= maxReset) {
        answers[qid] = rem.answers[qid];
        answerTimestamps[qid] = tsRem;
      }
    }
  }

  const eliminated = {};
  const elimQids = new Set([...Object.keys(rem.eliminated), ...Object.keys(loc.eliminated)]);
  for (const qid of elimQids) {
    const combined = Array.from(
      new Set([...(rem.eliminated[qid] || []), ...(loc.eliminated[qid] || [])])
    );
    if (combined.length > 0) {
      eliminated[qid] = combined;
    }
  }

  return {
    answers,
    answerTimestamps,
    eliminated,
    currentIndex: locUpdated >= remUpdated ? loc.currentIndex : rem.currentIndex,
    completed: Boolean(loc.completed || rem.completed),
    updatedAt: Math.max(locUpdated, remUpdated),
    resetAt: maxReset,
    lastScore: pickNewerScore(loc.lastScore, rem.lastScore),
  };
}

function mergeMetaBooleanMaps(locMeta, remMeta, booleanKey) {
  const merged = {};
  const allQids = new Set([...Object.keys(remMeta || {}), ...Object.keys(locMeta || {})]);
  for (const qid of allQids) {
    const l = locMeta?.[qid] || null;
    const r = remMeta?.[qid] || null;
    if (l && r) {
      merged[qid] = (l.updatedAt || 0) >= (r.updatedAt || 0) ? { ...l } : { ...r };
    } else if (l) {
      merged[qid] = { ...l };
    } else if (r) {
      merged[qid] = { ...r };
    }
  }
  const ids = deriveIdsFromMeta(merged, booleanKey);
  return { meta: merged, ids };
}

/**
 * Pure non-destructive merge between local `activeStudy` state and remote Firestore doc.
 * Preserves mastered/review statuses across submodules without overwriting remote data.
 */
export function mergeStudyData(localState, remoteDoc) {
  const locSubmodules =
    localState?.activeStudy && typeof localState.activeStudy === 'object'
      ? localState.activeStudy
      : {};
  const locTsDoc = Number(localState?.updatedAtStudy) || 0;
  const locTsMap = normalizeStatusTimestamps(
    locSubmodules,
    localState?.activeStudyTimestamps,
    locTsDoc || 1
  );
  const locReset = normalizeResetMap(localState?.activeStudyResetAt);

  const remExists = Boolean(remoteDoc && typeof remoteDoc === 'object');
  const remSubmodules =
    remExists && remoteDoc.submodules && typeof remoteDoc.submodules === 'object'
      ? remoteDoc.submodules
      : {};
  const remTsDoc = remExists ? Number(remoteDoc.clientUpdatedAt) || 1 : 0;
  const remTsMap = normalizeStatusTimestamps(
    remSubmodules,
    remoteDoc?.submoduleTimestamps,
    remTsDoc
  );
  const remReset = normalizeResetMap(remoteDoc?.submodulesResetAt);

  const mergedSubmodules = {};
  const mergedTimestamps = {};
  const mergedResetAt = {};

  const allSubIds = new Set([...Object.keys(remSubmodules), ...Object.keys(locSubmodules)]);
  for (const subId of allSubIds) {
    const lReset = locReset[subId] || 0;
    const rReset = remReset[subId] || 0;
    const maxReset = Math.max(lReset, rReset);
    if (maxReset > 0) mergedResetAt[subId] = maxReset;

    const lSub = locSubmodules[subId] || {};
    const rSub = remSubmodules[subId] || {};
    const lSubTs = locTsMap[subId] || {};
    const rSubTs = remTsMap[subId] || {};
    const allSids = new Set([...Object.keys(rSub), ...Object.keys(lSub)]);

    const outSub = {};
    const outTs = {};
    for (const sid of allSids) {
      const hasL = Object.prototype.hasOwnProperty.call(lSub, sid);
      const hasR = Object.prototype.hasOwnProperty.call(rSub, sid);
      const tsL = lSubTs[sid] || locTsDoc || 1;
      const tsR = rSubTs[sid] || remTsDoc || 1;

      if (hasL && hasR) {
        if (maxReset > 0 && Math.max(tsL, tsR) < maxReset) continue;
        if (tsL >= tsR) {
          outSub[sid] = lSub[sid];
          outTs[sid] = tsL;
        } else {
          outSub[sid] = rSub[sid];
          outTs[sid] = tsR;
        }
      } else if (hasL) {
        if (maxReset === 0 || tsL >= maxReset) {
          outSub[sid] = lSub[sid];
          outTs[sid] = tsL;
        }
      } else if (hasR) {
        if (maxReset === 0 || tsR >= maxReset) {
          outSub[sid] = rSub[sid];
          outTs[sid] = tsR;
        }
      }
    }
    if (Object.keys(outSub).length > 0) {
      mergedSubmodules[subId] = outSub;
      mergedTimestamps[subId] = outTs;
    }
  }

  const changedFromLocal =
    stableStringify(mergedSubmodules) !== stableStringify(locSubmodules);
  const needsRemoteWrite =
    !remExists ||
    stableStringify(mergedSubmodules) !== stableStringify(remSubmodules);

  return {
    activeStudy: mergedSubmodules,
    activeStudyTimestamps: mergedTimestamps,
    activeStudyResetAt: mergedResetAt,
    updatedAtStudy: Math.max(locTsDoc, remTsDoc),
    changedFromLocal,
    needsRemoteWrite,
  };
}

/**
 * Pure non-destructive merge between local `questions` + `examsData` state and remote Firestore doc.
 * Preserves all existing examAttempts, submodule quick questions, errors, and flags across updates.
 */
export function mergeQuestionsDocData(localState, remoteDoc) {
  const locQuestions =
    localState?.questions && typeof localState.questions === 'object' ? localState.questions : {};
  const locQReset = normalizeResetMap(localState?.questionsResetAt);
  const locTsDoc = Number(localState?.updatedAtQuestions) || 0;
  const locExams = normalizeExamsData(localState?.examsData, locTsDoc);
  const locMorpho = normalizeMorphoPracticeData(localState?.morphoPractice, locTsDoc);

  const remExists = Boolean(remoteDoc && typeof remoteDoc === 'object');
  const remQuestions =
    remExists && remoteDoc.submodules && typeof remoteDoc.submodules === 'object'
      ? remoteDoc.submodules
      : {};
  const remQReset = normalizeResetMap(remoteDoc?.submodulesResetAt);
  const remTsDoc = remExists ? Number(remoteDoc.clientUpdatedAt) || 1 : 0;
  const remExams = normalizeExamsData(remoteDoc?.examsData, remTsDoc);
  const remMorpho = normalizeMorphoPracticeData(remoteDoc?.morphoPractice, remTsDoc);

  const mergedQuestions = {};
  const mergedQuestionsResetAt = {};
  const allSubIds = new Set([...Object.keys(remQuestions), ...Object.keys(locQuestions)]);
  for (const subId of allSubIds) {
    const maxReset = Math.max(locQReset[subId] || 0, remQReset[subId] || 0);
    if (maxReset > 0) mergedQuestionsResetAt[subId] = maxReset;

    const lSub = locQuestions[subId] || {};
    const rSub = remQuestions[subId] || {};
    const allQids = new Set([...Object.keys(rSub), ...Object.keys(lSub)]);
    const outSub = {};

    for (const qid of allQids) {
      const lEntry = lSub[qid] || null;
      const rEntry = rSub[qid] || null;
      const lAt = Number(lEntry?.answeredAt) || locTsDoc || 1;
      const rAt = Number(rEntry?.answeredAt) || remTsDoc || 1;
      if (lEntry && rEntry) {
        if (maxReset > 0 && Math.max(lAt, rAt) < maxReset) continue;
        outSub[qid] = lAt >= rAt ? { ...lEntry } : { ...rEntry };
      } else if (lEntry) {
        if (maxReset === 0 || lAt >= maxReset) outSub[qid] = { ...lEntry };
      } else if (rEntry) {
        if (maxReset === 0 || rAt >= maxReset) outSub[qid] = { ...rEntry };
      }
    }
    if (Object.keys(outSub).length > 0) {
      mergedQuestions[subId] = outSub;
    }
  }

  const mergedAttempts = {};
  const allExamIds = new Set([
    ...Object.keys(remExams.examAttempts),
    ...Object.keys(locExams.examAttempts),
  ]);
  for (const eid of allExamIds) {
    const merged = mergeExamAttempt(
      locExams.examAttempts[eid] || null,
      remExams.examAttempts[eid] || null,
      locTsDoc,
      remTsDoc
    );
    if (merged) mergedAttempts[eid] = merged;
  }

  const { meta: mergedWrongMeta, ids: mergedWrongIds } = mergeMetaBooleanMaps(
    locExams.wrongMeta,
    remExams.wrongMeta,
    'wrong'
  );
  const { meta: mergedFlagMeta, ids: mergedFlagIds } = mergeMetaBooleanMaps(
    locExams.flagMeta,
    remExams.flagMeta,
    'flagged'
  );

  const mergedExamsData = {
    examAttempts: mergedAttempts,
    wrongMeta: mergedWrongMeta,
    flagMeta: mergedFlagMeta,
    wrongQuestionIds: mergedWrongIds,
    flaggedQuestionIds: mergedFlagIds,
  };

  // Merge isolated Morpho practice state
  const mergedMorphoAttempts = {};
  const allMorphoExamIds = new Set([
    ...Object.keys(remMorpho.examAttempts),
    ...Object.keys(locMorpho.examAttempts),
  ]);
  for (const eid of allMorphoExamIds) {
    const merged = mergeExamAttempt(
      locMorpho.examAttempts[eid] || null,
      remMorpho.examAttempts[eid] || null,
      locTsDoc,
      remTsDoc
    );
    if (merged) mergedMorphoAttempts[eid] = merged;
  }

  const { meta: mergedMWrongMeta, ids: mergedMWrongIds } = mergeMetaBooleanMaps(
    locMorpho.wrongMeta,
    remMorpho.wrongMeta,
    'wrong'
  );
  const { meta: mergedMFlagMeta, ids: mergedMFlagIds } = mergeMetaBooleanMaps(
    locMorpho.flagMeta,
    remMorpho.flagMeta,
    'flagged'
  );
  const { meta: mergedMFcWrongMeta, ids: mergedMFcWrongAbks } = mergeMetaBooleanMaps(
    locMorpho.flashcardWrongMeta,
    remMorpho.flashcardWrongMeta,
    'wrong'
  );
  const { meta: mergedMFcFlagMeta, ids: mergedMFcFlagAbks } = mergeMetaBooleanMaps(
    locMorpho.flashcardFlagMeta,
    remMorpho.flashcardFlagMeta,
    'flagged'
  );

  const mergedMorphoDatasetVersion =
    locTsDoc >= remTsDoc
      ? locMorpho.datasetVersion || remMorpho.datasetVersion
      : remMorpho.datasetVersion || locMorpho.datasetVersion;

  const mergedMorphoPractice = {
    datasetVersion: mergedMorphoDatasetVersion,
    examAttempts: mergedMorphoAttempts,
    wrongMeta: mergedMWrongMeta,
    flagMeta: mergedMFlagMeta,
    wrongQuestionIds: mergedMWrongIds,
    flaggedQuestionIds: mergedMFlagIds,
    flashcardWrongMeta: mergedMFcWrongMeta,
    flashcardFlagMeta: mergedMFcFlagMeta,
    flashcardWrongAbks: mergedMFcWrongAbks,
    flashcardFlaggedAbks: mergedMFcFlagAbks,
  };

  const changedFromLocal =
    stableStringify(mergedQuestions) !== stableStringify(locQuestions) ||
    stableStringify(mergedExamsData) !== stableStringify(locExams) ||
    stableStringify(mergedMorphoPractice) !== stableStringify(locMorpho);

  const needsRemoteWrite =
    !remExists ||
    stableStringify(mergedQuestions) !== stableStringify(remQuestions) ||
    stableStringify(mergedExamsData) !== stableStringify(remExams) ||
    stableStringify(mergedMorphoPractice) !== stableStringify(remMorpho);

  return {
    questions: mergedQuestions,
    questionsResetAt: mergedQuestionsResetAt,
    examsData: mergedExamsData,
    morphoPractice: mergedMorphoPractice,
    updatedAtQuestions: Math.max(locTsDoc, remTsDoc),
    changedFromLocal,
    needsRemoteWrite,
  };
}

async function flushStudyToFirestore(uid = currentUid) {
  if (!uid || !db || uid !== currentUid) return;
  const studyRef = doc(db, 'users', uid, 'progress', 'activeStudy');
  try {
    // Strict read-before-write guard: never push unmerged local state if remote hasn't been read yet
    if (!hydratedRemoteStudy) {
      const snap = await getDoc(studyRef);
      if (uid !== currentUid) return;
      if (snap.exists()) {
        const merged = mergeStudyData(state, snap.data());
        state.activeStudy = merged.activeStudy;
        state.activeStudyTimestamps = merged.activeStudyTimestamps;
        state.activeStudyResetAt = merged.activeStudyResetAt;
        state.updatedAtStudy = Math.max(state.updatedAtStudy, merged.updatedAtStudy);
        writeLocalCache();
        if (merged.changedFromLocal) remoteUpdateCallback?.();
      }
      hydratedRemoteStudy = true;
    }

    const sentAt = state.updatedAtStudy;
    await setDoc(
      studyRef,
      {
        submodules: state.activeStudy,
        submoduleTimestamps: state.activeStudyTimestamps,
        submodulesResetAt: state.activeStudyResetAt,
        clientUpdatedAt: state.updatedAtStudy,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    if (uid === currentUid) {
      if (state.updatedAtStudy === sentAt) {
        state.dirtyStudy = false;
      }
      writeLocalCache();
    }
  } catch (err) {
    console.warn(
      'Fallback local ativo para Estudo Ativo (sem conexão com Firestore):',
      err?.message || err
    );
  }
}

async function flushQuestionsToFirestore(uid = currentUid) {
  if (!uid || !db || uid !== currentUid) return;
  const questionsRef = doc(db, 'users', uid, 'progress', 'questions');
  try {
    // Strict read-before-write guard: never overwrite Firestore if initial remote read did not succeed
    if (!hydratedRemoteQuestions) {
      const qSnap = await getDoc(questionsRef);
      if (uid !== currentUid) return;
      if (qSnap.exists()) {
        const merged = mergeQuestionsDocData(state, qSnap.data());
        state.questions = merged.questions;
        state.questionsResetAt = merged.questionsResetAt;
        state.examsData = merged.examsData;
        state.morphoPractice = merged.morphoPractice;
        state.updatedAtQuestions = Math.max(state.updatedAtQuestions, merged.updatedAtQuestions);
        writeLocalCache();
        if (merged.changedFromLocal) remoteUpdateCallback?.();
      }
      hydratedRemoteQuestions = true;
    }

    const sentAt = state.updatedAtQuestions;
    await setDoc(
      questionsRef,
      {
        submodules: state.questions,
        submodulesResetAt: state.questionsResetAt,
        examsData: state.examsData,
        morphoPractice: state.morphoPractice,
        clientUpdatedAt: state.updatedAtQuestions,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    if (uid === currentUid) {
      if (state.updatedAtQuestions === sentAt) {
        state.dirtyQuestions = false;
      }
      writeLocalCache();
    }
  } catch (err) {
    console.warn(
      'Fallback local ativo para Questões (sem conexão com Firestore):',
      err?.message || err
    );
  }
}

function scheduleStudySync() {
  const now = Date.now();
  state.dirtyStudy = true;
  state.updatedAtStudy = Math.max(state.updatedAtStudy + 1, now);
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
  const now = Date.now();
  state.dirtyQuestions = true;
  state.updatedAtQuestions = Math.max(state.updatedAtQuestions + 1, now);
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

function handleFlushPending() {
  if (!currentUid || !db) return;
  if (state.dirtyStudy) {
    void flushStudyToFirestore(currentUid);
  }
  if (state.dirtyQuestions) {
    void flushQuestionsToFirestore(currentUid);
  }
}

function handleVisibilityChange() {
  if (document.visibilityState === 'hidden') {
    handleFlushPending();
  }
}

/**
 * Load user progress from local fallback cache and perform non-destructive
 * read-before-write merge with Firestore `users/{uid}/progress/{activeStudy,questions}`.
 */
export async function initUserProgress(uid, { onRemoteUpdate } = {}) {
  clearUserProgressSession();
  if (!uid) return;

  currentUid = uid;
  remoteUpdateCallback = onRemoteUpdate || null;
  state = readLocalCache(uid);

  if (!lifecycleListenersBound) {
    window.addEventListener('online', handleFlushPending);
    window.addEventListener('pagehide', handleFlushPending);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    lifecycleListenersBound = true;
  }

  if (!db) return;

  const studyRef = doc(db, 'users', uid, 'progress', 'activeStudy');
  const questionsRef = doc(db, 'users', uid, 'progress', 'questions');
  // ALWAYS read Firestore first before any write so existing progress is never clobbered
  const [studyRes, questionsRes] = await Promise.allSettled([
    getDoc(studyRef),
    getDoc(questionsRef),
  ]);

  if (uid !== currentUid) return;

  let changed = false;

  if (studyRes.status === 'fulfilled') {
    hydratedRemoteStudy = true;
    const snap = studyRes.value;
    const remoteData = snap.exists() ? snap.data() : null;

    if (!remoteData && Object.keys(state.activeStudy).length === 0) {
      const legacy = readLegacyLocalStudy();
      if (legacy) {
        state.activeStudy = legacy;
        state.activeStudyTimestamps = normalizeStatusTimestamps(legacy, null, Date.now());
        state.dirtyStudy = true;
        state.updatedAtStudy = Date.now();
        changed = true;
      }
    }

    const merged = mergeStudyData(state, remoteData);
    state.activeStudy = merged.activeStudy;
    state.activeStudyTimestamps = merged.activeStudyTimestamps;
    state.activeStudyResetAt = merged.activeStudyResetAt;
    state.updatedAtStudy = Math.max(state.updatedAtStudy, merged.updatedAtStudy);
    writeLocalCache();
    if (merged.changedFromLocal) changed = true;

    if ((state.dirtyStudy || merged.needsRemoteWrite) && Object.keys(state.activeStudy).length > 0) {
      await flushStudyToFirestore(uid);
    } else if (!state.dirtyStudy && remoteData) {
      writeLocalCache();
    }
  } else {
    console.warn(
      'Falha ao ler Estudo Ativo no Firestore (mantendo cache local e aguardando leitura segura):',
      studyRes.reason?.message || studyRes.reason
    );
  }

  if (uid !== currentUid) return;

  if (questionsRes.status === 'fulfilled') {
    hydratedRemoteQuestions = true;
    const qSnap = questionsRes.value;
    const remoteData = qSnap.exists() ? qSnap.data() : null;

    const merged = mergeQuestionsDocData(state, remoteData);
    state.questions = merged.questions;
    state.questionsResetAt = merged.questionsResetAt;
    state.examsData = merged.examsData;
    state.morphoPractice = merged.morphoPractice;
    state.updatedAtQuestions = Math.max(state.updatedAtQuestions, merged.updatedAtQuestions);
    writeLocalCache();
    if (merged.changedFromLocal) changed = true;

    const hasAnyLocalQuestionData =
      Object.keys(state.questions).length > 0 ||
      Object.keys(state.examsData.examAttempts).length > 0 ||
      state.examsData.wrongQuestionIds.length > 0 ||
      state.examsData.flaggedQuestionIds.length > 0 ||
      Object.keys(state.morphoPractice.examAttempts).length > 0 ||
      state.morphoPractice.wrongQuestionIds.length > 0 ||
      state.morphoPractice.flaggedQuestionIds.length > 0 ||
      state.morphoPractice.flashcardWrongAbks.length > 0 ||
      state.morphoPractice.flashcardFlaggedAbks.length > 0;

    if (state.dirtyQuestions || (merged.needsRemoteWrite && hasAnyLocalQuestionData)) {
      await flushQuestionsToFirestore(uid);
    }
  } else {
    console.warn(
      'Falha ao ler Questões no Firestore (mantendo cache local e aguardando leitura segura):',
      questionsRes.reason?.message || questionsRes.reason
    );
  }

  if (changed && uid === currentUid) {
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
  if (lifecycleListenersBound) {
    window.removeEventListener('online', handleFlushPending);
    window.removeEventListener('pagehide', handleFlushPending);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    lifecycleListenersBound = false;
  }
  hydratedRemoteStudy = false;
  hydratedRemoteQuestions = false;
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
  const now = Date.now();
  if (!state.activeStudy[key] || typeof state.activeStudy[key] !== 'object') {
    state.activeStudy[key] = {};
  }
  if (!state.activeStudyTimestamps[key] || typeof state.activeStudyTimestamps[key] !== 'object') {
    state.activeStudyTimestamps[key] = {};
  }
  if (status === 'dominei' || status === 'revisar') {
    state.activeStudy[key][structureId] = status;
    state.activeStudyTimestamps[key][structureId] = now;
  } else {
    delete state.activeStudy[key][structureId];
    state.activeStudyTimestamps[key][structureId] = now;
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
  delete state.activeStudyTimestamps[key];
  state.activeStudyResetAt[key] = Date.now();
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
  state.questionsResetAt[key] = Date.now();
  scheduleQuestionsSync();
}

// ---------------------------------------------------------------------------
// Individual Exams, Error Notebook & Flagged Review API
// ---------------------------------------------------------------------------

function ensureExamAttemptRecord(examId) {
  if (!state.examsData || typeof state.examsData !== 'object') {
    state.examsData = normalizeExamsData(null);
  }
  if (
    !state.examsData.examAttempts[examId] ||
    typeof state.examsData.examAttempts[examId] !== 'object'
  ) {
    state.examsData.examAttempts[examId] = {
      answers: {},
      answerTimestamps: {},
      eliminated: {},
      currentIndex: 0,
      completed: false,
      updatedAt: 0,
      resetAt: 0,
      lastScore: null,
    };
  }
  if (
    !state.examsData.examAttempts[examId].answerTimestamps ||
    typeof state.examsData.examAttempts[examId].answerTimestamps !== 'object'
  ) {
    state.examsData.examAttempts[examId].answerTimestamps = {};
  }
  return state.examsData.examAttempts[examId];
}

function syncDerivedExamLists() {
  state.examsData.wrongQuestionIds = deriveIdsFromMeta(
    state.examsData.wrongMeta,
    'wrong',
    state.examsData.wrongQuestionIds
  );
  state.examsData.flaggedQuestionIds = deriveIdsFromMeta(
    state.examsData.flagMeta,
    'flagged',
    state.examsData.flaggedQuestionIds
  );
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
  entry.updatedAt = Math.max(entry.updatedAt + 1, Date.now());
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
  entry.updatedAt = Math.max(entry.updatedAt + 1, Date.now());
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

  const now = Date.now();
  if (examId && !isDynamicSession) {
    const entry = ensureExamAttemptRecord(examId);
    entry.answers[questionId] = String(selectedLetter || '').toUpperCase();
    entry.answerTimestamps[questionId] = now;
    entry.updatedAt = Math.max(entry.updatedAt + 1, now);
  }

  let addedToWrong = false;
  let removedFromWrong = false;
  const wrongList = state.examsData.wrongQuestionIds;
  const existingIdx = wrongList.indexOf(questionId);

  if (!isCorrect) {
    state.examsData.wrongMeta[questionId] = { wrong: true, updatedAt: now };
    if (existingIdx === -1) {
      wrongList.push(questionId);
      addedToWrong = true;
    }
  } else if (removeWrongOnCorrect && (existingIdx !== -1 || state.examsData.wrongMeta[questionId]?.wrong)) {
    state.examsData.wrongMeta[questionId] = { wrong: false, updatedAt: now };
    if (existingIdx !== -1) {
      wrongList.splice(existingIdx, 1);
      removedFromWrong = true;
    }
  }

  syncDerivedExamLists();
  scheduleQuestionsSync();
  return { addedToWrong, removedFromWrong };
}

export function finalizeExamAttempt(examId, questions = []) {
  if (!examId) return null;
  const entry = ensureExamAttemptRecord(examId);
  const now = Date.now();
  const total = Array.isArray(questions) ? questions.length : 0;
  let correct = 0;
  for (const q of questions) {
    if (entry.answers?.[q.id] === q.correctOption) {
      correct += 1;
    }
  }
  const percent = total > 0 ? Math.round((correct / total) * 100) : 0;
  entry.completed = true;
  entry.updatedAt = Math.max(entry.updatedAt + 1, now);
  entry.lastScore = {
    correct,
    total,
    percent,
    updatedAt: now,
  };
  scheduleQuestionsSync();
  return { ...entry.lastScore };
}

export function resetExamAttempt(examId) {
  if (!examId) return;
  const entry = ensureExamAttemptRecord(examId);
  const now = Math.max(entry.updatedAt + 1, Date.now());
  entry.answers = {};
  entry.answerTimestamps = {};
  entry.eliminated = {};
  entry.currentIndex = 0;
  entry.completed = false;
  entry.resetAt = now;
  entry.updatedAt = now;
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
  const now = Date.now();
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
  state.examsData.flagMeta[questionId] = { flagged, updatedAt: now };
  syncDerivedExamLists();
  scheduleQuestionsSync();
  return flagged;
}

// ---------------------------------------------------------------------------
// Morpho Practice Progress (Simulados Morfo + 2 Modos de Flashcards)
// ---------------------------------------------------------------------------

function ensureMorphoState() {
  if (!state.morphoPractice || typeof state.morphoPractice !== 'object') {
    state.morphoPractice = normalizeMorphoPracticeData(null);
  }
  return state.morphoPractice;
}

function ensureMorphoAttemptRecord(examId) {
  const mp = ensureMorphoState();
  if (!mp.examAttempts[examId] || typeof mp.examAttempts[examId] !== 'object') {
    mp.examAttempts[examId] = {
      answers: {},
      answerTimestamps: {},
      eliminated: {},
      currentIndex: 0,
      completed: false,
      updatedAt: 0,
      resetAt: 0,
      lastScore: null,
    };
  }
  if (!mp.examAttempts[examId].answerTimestamps || typeof mp.examAttempts[examId].answerTimestamps !== 'object') {
    mp.examAttempts[examId].answerTimestamps = {};
  }
  return mp.examAttempts[examId];
}

function syncDerivedMorphoLists() {
  const mp = ensureMorphoState();
  mp.wrongQuestionIds = deriveIdsFromMeta(mp.wrongMeta, 'wrong', mp.wrongQuestionIds);
  mp.flaggedQuestionIds = deriveIdsFromMeta(mp.flagMeta, 'flagged', mp.flaggedQuestionIds);
  mp.flashcardWrongAbks = deriveIdsFromMeta(mp.flashcardWrongMeta, 'wrong', mp.flashcardWrongAbks);
  mp.flashcardFlaggedAbks = deriveIdsFromMeta(mp.flashcardFlagMeta, 'flagged', mp.flashcardFlaggedAbks);
}

export function syncMorphoDatasetVersion(datasetVersion) {
  if (!datasetVersion) return false;
  const mp = ensureMorphoState();
  if (mp.datasetVersion === datasetVersion) return false;
  const hadPreviousVersion = Boolean(mp.datasetVersion);
  const hasStaleExamData =
    Object.keys(mp.examAttempts).length > 0 ||
    mp.wrongQuestionIds.length > 0 ||
    mp.flaggedQuestionIds.length > 0;

  mp.datasetVersion = String(datasetVersion);
  if (hadPreviousVersion || hasStaleExamData) {
    mp.examAttempts = {};
    mp.wrongMeta = {};
    mp.wrongQuestionIds = [];
    scheduleQuestionsSync();
  } else {
    writeLocalCache();
  }
  return true;
}

export function getMorphoExamAttempt(examId) {
  const mp = ensureMorphoState();
  const entry = mp.examAttempts?.[examId];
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

export function setMorphoExamCurrentIndex(examId, index) {
  if (!examId) return;
  const entry = ensureMorphoAttemptRecord(examId);
  entry.currentIndex = Math.max(0, Number(index) || 0);
  entry.updatedAt = Math.max(entry.updatedAt + 1, Date.now());
  scheduleQuestionsSync();
}

export function toggleMorphoExamEliminatedOption(examId, questionId, letter) {
  const normLetter = String(letter || '').toUpperCase();
  if (!examId || !questionId || !normLetter) return [];
  const entry = ensureMorphoAttemptRecord(examId);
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
  entry.updatedAt = Math.max(entry.updatedAt + 1, Date.now());
  scheduleQuestionsSync();
  return [...current];
}

export function recordMorphoQuestionAnswer({
  examId = null,
  questionId,
  answerValue,
  isCorrect,
  isDynamicSession = false,
  removeWrongOnCorrect = true,
}) {
  if (!questionId) return { addedToWrong: false, removedFromWrong: false };
  const mp = ensureMorphoState();
  const now = Date.now();

  if (examId && !isDynamicSession) {
    const entry = ensureMorphoAttemptRecord(examId);
    entry.answers[questionId] = String(answerValue || '').toUpperCase();
    entry.answerTimestamps[questionId] = now;
    entry.updatedAt = Math.max(entry.updatedAt + 1, now);
  }

  let addedToWrong = false;
  let removedFromWrong = false;
  const wrongList = mp.wrongQuestionIds;
  const existingIdx = wrongList.indexOf(questionId);

  if (!isCorrect) {
    mp.wrongMeta[questionId] = { wrong: true, updatedAt: now };
    if (existingIdx === -1) {
      wrongList.push(questionId);
      addedToWrong = true;
    }
  } else if (removeWrongOnCorrect && (existingIdx !== -1 || mp.wrongMeta[questionId]?.wrong)) {
    mp.wrongMeta[questionId] = { wrong: false, updatedAt: now };
    if (existingIdx !== -1) {
      wrongList.splice(existingIdx, 1);
      removedFromWrong = true;
    }
  }

  syncDerivedMorphoLists();
  scheduleQuestionsSync();
  return { addedToWrong, removedFromWrong };
}

export function finalizeMorphoExamAttempt(examId, questions = []) {
  if (!examId) return null;
  const entry = ensureMorphoAttemptRecord(examId);
  const now = Date.now();
  const total = Array.isArray(questions) ? questions.length : 0;
  let correct = 0;
  for (const q of questions) {
    const ans = entry.answers?.[q.id];
    if (!ans) continue;
    if (q.type === 'mental') {
      if (ans === 'MENTAL_HIT') correct += 1;
    } else if (ans === q.correctOption) {
      correct += 1;
    }
  }
  const percent = total > 0 ? Math.round((correct / total) * 100) : 0;
  entry.completed = true;
  entry.updatedAt = Math.max(entry.updatedAt + 1, now);
  entry.lastScore = {
    correct,
    total,
    percent,
    updatedAt: now,
  };
  scheduleQuestionsSync();
  return { ...entry.lastScore };
}

export function resetMorphoExamAttempt(examId) {
  if (!examId) return;
  const entry = ensureMorphoAttemptRecord(examId);
  const now = Math.max(entry.updatedAt + 1, Date.now());
  entry.answers = {};
  entry.answerTimestamps = {};
  entry.eliminated = {};
  entry.currentIndex = 0;
  entry.completed = false;
  entry.resetAt = now;
  entry.updatedAt = now;
  scheduleQuestionsSync();
}

export function getMorphoWrongQuestionIds() {
  return [...(ensureMorphoState().wrongQuestionIds || [])];
}

export function getMorphoFlaggedQuestionIds() {
  return [...(ensureMorphoState().flaggedQuestionIds || [])];
}

export function isMorphoQuestionFlagged(questionId) {
  if (!questionId) return false;
  return Boolean(ensureMorphoState().flaggedQuestionIds?.includes(questionId));
}

export function toggleMorphoQuestionFlag(questionId) {
  if (!questionId) return false;
  const mp = ensureMorphoState();
  const now = Date.now();
  const list = mp.flaggedQuestionIds;
  const idx = list.indexOf(questionId);
  let flagged;
  if (idx >= 0) {
    list.splice(idx, 1);
    flagged = false;
  } else {
    list.push(questionId);
    flagged = true;
  }
  mp.flagMeta[questionId] = { flagged, updatedAt: now };
  syncDerivedMorphoLists();
  scheduleQuestionsSync();
  return flagged;
}

export function getMorphoFlashcardWrongAbks() {
  return [...(ensureMorphoState().flashcardWrongAbks || [])];
}

export function getMorphoFlashcardFlaggedAbks() {
  return [...(ensureMorphoState().flashcardFlaggedAbks || [])];
}

export function isMorphoFlashcardFlagged(abk) {
  if (!abk) return false;
  return Boolean(ensureMorphoState().flashcardFlaggedAbks?.includes(abk));
}

export function toggleMorphoFlashcardFlag(abk) {
  if (!abk) return false;
  const mp = ensureMorphoState();
  const now = Date.now();
  const list = mp.flashcardFlaggedAbks;
  const idx = list.indexOf(abk);
  let flagged;
  if (idx >= 0) {
    list.splice(idx, 1);
    flagged = false;
  } else {
    list.push(abk);
    flagged = true;
  }
  mp.flashcardFlagMeta[abk] = { flagged, updatedAt: now };
  syncDerivedMorphoLists();
  scheduleQuestionsSync();
  return flagged;
}

export function recordMorphoFlashcardOutcome(abk, isCorrect) {
  if (!abk) return { addedToWrong: false, removedFromWrong: false };
  const mp = ensureMorphoState();
  const now = Date.now();
  const list = mp.flashcardWrongAbks;
  const idx = list.indexOf(abk);
  let addedToWrong = false;
  let removedFromWrong = false;

  if (!isCorrect) {
    mp.flashcardWrongMeta[abk] = { wrong: true, updatedAt: now };
    if (idx === -1) {
      list.push(abk);
      addedToWrong = true;
    }
  } else if (idx !== -1 || mp.flashcardWrongMeta[abk]?.wrong) {
    mp.flashcardWrongMeta[abk] = { wrong: false, updatedAt: now };
    if (idx !== -1) {
      list.splice(idx, 1);
      removedFromWrong = true;
    }
  }

  syncDerivedMorphoLists();
  scheduleQuestionsSync();
  return { addedToWrong, removedFromWrong };
}
