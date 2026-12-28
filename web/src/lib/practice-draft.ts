import type {
  AnswerResult,
  PracticeConfig,
  QuestionItem,
} from '../types/index.ts';
import { targetTypeFromId } from './practice.ts';
import { resolveListening } from './listening-readings.ts';
import { conjTargetIdForSaved } from './conjugation-targets.ts';
import { normalizeJapaneseInput, toKanaSentence } from './japanese.ts';

export const PRACTICE_DRAFT_KEY = 'jp:practice-draft';
export const PRACTICE_DRAFT_VERSION = 1;

export interface PracticeDraft {
  sessionId?: string;
  version: number;
  questions: QuestionItem[];
  currentIndex: number;
  results: AnswerResult[];
  elapsedSec: number;
  savedAt: number;
  config?: PracticeConfig;
  /** Chỉ phiên Lộ trình: đã trả lời hết, chỉ còn chốt. Khôi phục thẳng màn lưu thay vì hỏi lại câu cuối. */
  pendingCommit?: boolean;
}

/**
 * Xác định xem có nên lưu nháp sau khi trả lời câu hỏi hay không.
 * Ở câu cuối cùng (currentIndex + 1 >= totalQuestions), không lưu nháp
 * để tránh câu cuối bị lặp lại hoặc tính 2 lần khi khôi phục.
 */
export function shouldSaveDraftOnAnswer(
  currentIndex: number,
  totalQuestions: number,
): boolean {
  return currentIndex + 1 < totalQuestions;
}

function regroupConjugation(questions: QuestionItem[], results: AnswerResult[]): { questions: QuestionItem[]; results: AnswerResult[] } {
  const unlabelled = new Set(results.filter((r) => !r.questionId).map((r) => r.targetId));
  const retargeted = new Map<string, string>();
  const fixed = questions.map((q) => {
    if (unlabelled.has(q.targetId)) return q;
    const targetId = conjTargetIdForSaved(q);
    if (!targetId || targetId === q.targetId) return q;
    retargeted.set(q.id, targetId);
    return { ...q, targetId };
  });
  if (retargeted.size === 0) return { questions, results };
  return {
    questions: fixed,
    results: results.map((r) => {
      const targetId = r.questionId ? retargeted.get(r.questionId) : undefined;
      return targetId ? { ...r, targetId, targetType: targetTypeFromId(targetId) } : r;
    }),
  };
}

/**
 * Kiểm tra tính hợp lệ của bản nháp phiên luyện tập.
 * Trả về PracticeDraft đã chuẩn hóa nếu hợp lệ, null nếu hỏng hoặc khác version.
 */
export function validatePracticeDraft(data: unknown, options: { retargetConjugation?: boolean } = {}): PracticeDraft | null {
  if (!data || typeof data !== 'object') {
    return null;
  }

  const obj = data as Record<string, unknown>;

  if (obj.version !== PRACTICE_DRAFT_VERSION) {
    return null;
  }

  if (!Array.isArray(obj.questions) || obj.questions.length === 0) {
    return null;
  }

  // Kiểm tra cấu trúc câu hỏi cơ bản
  for (const q of obj.questions) {
    if (
      !q ||
      typeof q !== 'object' ||
      typeof q.id !== 'string' ||
      typeof q.type !== 'string' ||
      typeof q.lesson !== 'number' ||
      typeof q.targetId !== 'string' ||
      typeof q.prompt !== 'string' ||
      q.answer === undefined ||
      // Ghép cặp không có cặp nào không chấm được: runner sẽ kẹt, coi như nháp hỏng.
      (q.type === 'matching' && !(Array.isArray(q.pairs) && q.pairs.length > 0))
    ) {
      return null;
    }
  }

  if (
    typeof obj.currentIndex !== 'number' ||
    !Number.isFinite(obj.currentIndex) ||
    obj.currentIndex < 0 ||
    obj.currentIndex >= obj.questions.length
  ) {
    return null;
  }

  if (!Array.isArray(obj.results)) {
    return null;
  }

  const elapsedSec =
    typeof obj.elapsedSec === 'number' && Number.isFinite(obj.elapsedSec) && obj.elapsedSec >= 0
      ? Math.round(obj.elapsedSec)
      : 0;

  const savedAt =
    typeof obj.savedAt === 'number' && Number.isFinite(obj.savedAt) && obj.savedAt > 0
      ? obj.savedAt
      : Date.now();

  const config =
    obj.config && typeof obj.config === 'object'
      ? (obj.config as PracticeConfig)
      : undefined;

  const reviewed = (obj.questions as QuestionItem[]).map((q) => (q.type === 'listening' ? resolveListening(q) ?? q : q));
  const { questions, results } = options.retargetConjugation === false
    ? { questions: reviewed, results: obj.results as AnswerResult[] }
    : regroupConjugation(reviewed, obj.results as AnswerResult[]);

  return {
    version: PRACTICE_DRAFT_VERSION,
    ...(typeof obj.sessionId === 'string' && obj.sessionId.length > 0 ? { sessionId: obj.sessionId } : {}),
    questions,
    currentIndex: Math.floor(obj.currentIndex),
    results,
    elapsedSec,
    savedAt,
    ...(config ? { config } : {}),
    ...(obj.pendingCommit === true ? { pendingCommit: true } : {}),
  };
}

/**
 * Nháp luyện và nháp ôn dùng chung một khóa lưu; mỗi route chỉ được khôi phục nháp của mình,
 * nếu không `/luyen-tap/phien` mở phiên ôn (due) như một phiên luyện thường.
 */
export function draftMatchesMode(
  draft: PracticeDraft | null,
  mode: PracticeConfig['mode'],
): draft is PracticeDraft {
  return draft !== null && (draft.config?.mode === 'due') === (mode === 'due');
}

export function serializePracticeDraft(draft: PracticeDraft): string {
  return JSON.stringify(draft);
}

export function deserializePracticeDraft(raw: string): PracticeDraft | null {
  try {
    const parsed = JSON.parse(raw);
    return validatePracticeDraft(parsed);
  } catch {
    return null;
  }
}

function getStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

type DraftListener = () => void;
const draftListeners = new Set<DraftListener>();

let cachedDraft: PracticeDraft | null = null;
let lastRawDraft: string | null = null;

export function subscribePracticeDraft(listener: DraftListener): () => void {
  draftListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === PRACTICE_DRAFT_KEY) {
      lastRawDraft = e.newValue;
      cachedDraft = e.newValue ? deserializePracticeDraft(e.newValue) : null;
      listener();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    draftListeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

export function getPracticeDraftSnapshot(): PracticeDraft | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  const raw = window.localStorage.getItem(PRACTICE_DRAFT_KEY);
  if (raw === lastRawDraft && cachedDraft !== null) {
    return cachedDraft;
  }
  lastRawDraft = raw;
  cachedDraft = loadPracticeDraft();
  return cachedDraft;
}

export function savePracticeDraft(draft: PracticeDraft, storage?: Storage): boolean {
  const store = getStorage(storage);
  if (!store) return false;
  try {
    const validated = validatePracticeDraft(draft);
    if (!validated) return false;
    const serialized = serializePracticeDraft(validated);
    store.setItem(PRACTICE_DRAFT_KEY, serialized);
    lastRawDraft = serialized;
    cachedDraft = validated;
    draftListeners.forEach((fn) => fn());
    return true;
  } catch {
    return false;
  }
}

/**
 * Ghi phiên mới trước khi mở màn phiên: mất mạng thì chuyển trang là tải lại cả trang, cấu hình trong bộ nhớ sẽ mất.
 * Ghi đè trong một lần nên ghi hỏng (bộ nhớ đầy) thì phiên dở cũ còn nguyên; đừng xóa nháp cũ trước khi gọi.
 */
export function saveNewSession(questions: QuestionItem[], config: PracticeConfig, storage?: Storage): boolean {
  return savePracticeDraft({
    version: PRACTICE_DRAFT_VERSION, sessionId: crypto.randomUUID(), questions, currentIndex: 0, results: [], elapsedSec: 0,
    savedAt: Date.now(), config,
  }, storage);
}

export function loadPracticeDraft(storage?: Storage): PracticeDraft | null {
  const store = getStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(PRACTICE_DRAFT_KEY);
    if (!raw) return null;
    return deserializePracticeDraft(raw);
  } catch {
    return null;
  }
}

export function clearPracticeDraft(storage?: Storage): void {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.removeItem(PRACTICE_DRAFT_KEY);
    lastRawDraft = null;
    cachedDraft = null;
    draftListeners.forEach((fn) => fn());
  } catch {
    // Bỏ qua lỗi truy cập storage
  }
}

/**
 * Gợi ý có mục tiêu khi câu trả lời sai của người dùng chỉ khác đáp án
 * ở các trợ từ đọc khác viết: わ↔は, え↔へ, お↔を.
 * Tuyệt đối không thay đổi kết quả chấm.
 */
export function particleHint(
  user: string,
  expected: string | string[],
): string | null {
  if (!user || user.trim().length === 0) return null;

  const expectedList = Array.isArray(expected) ? expected : [expected];
  if (expectedList.length === 0) return null;

  const normUser = normalizeJapaneseInput(user);
  if (!normUser) return null;

  // Nếu người dùng đã khớp với một trong các đáp án đúng thì không gợi ý sai trợ từ
  for (const exp of expectedList) {
    const normExp = normalizeJapaneseInput(toKanaSentence(exp));
    if (normUser === normExp) {
      return null;
    }
  }

  // Duyệt qua các đáp án kỳ vọng để tìm xem có đáp án nào CHỈ khác ở trợ từ không
  for (const exp of expectedList) {
    const normExp = normalizeJapaneseInput(toKanaSentence(exp));
    if (!normExp) continue;

    // So sánh độ dài
    if (normUser.length !== normExp.length) {
      continue;
    }

    let onlyParticleMismatch = true;
    let hasWaHa = false;
    let hasEHe = false;
    let hasOWo = false;
    let hasHaWa = false;
    let hasHeE = false;
    let hasWoO = false;

    for (let i = 0; i < normUser.length; i++) {
      const u = normUser[i];
      const e = normExp[i];

      if (u === e) continue;

      if (u === 'わ' && e === 'は') {
        hasWaHa = true;
      } else if (u === 'は' && e === 'わ') {
        hasHaWa = true;
      } else if (u === 'え' && e === 'へ') {
        hasEHe = true;
      } else if (u === 'へ' && e === 'え') {
        hasHeE = true;
      } else if (u === 'お' && e === 'を') {
        hasOWo = true;
      } else if (u === 'を' && e === 'お') {
        hasWoO = true;
      } else {
        // Có ký tự khác biệt không thuộc nhóm trợ từ nhầm lẫn
        onlyParticleMismatch = false;
        break;
      }
    }

    if (
      onlyParticleMismatch &&
      (hasWaHa || hasEHe || hasOWo || hasHaWa || hasHeE || hasWoO)
    ) {
      const hints: string[] = [];
      if (hasWaHa) {
        hints.push("Trợ từ は đọc là 'wa' nhưng viết は — khi gõ romaji hãy gõ 'ha'");
      }
      if (hasEHe) {
        hints.push("Trợ từ へ đọc là 'e' nhưng viết へ — khi gõ romaji hãy gõ 'he'");
      }
      if (hasOWo) {
        hints.push("Trợ từ を đọc là 'o' nhưng viết を — khi gõ romaji hãy gõ 'wo'");
      }
      if (hasHaWa) {
        hints.push("Chữ わ đọc là 'wa' và viết là わ — khi gõ romaji hãy gõ 'wa'");
      }
      if (hasHeE) {
        hints.push("Chữ え đọc là 'e' và viết là え — khi gõ romaji hãy gõ 'e'");
      }
      if (hasWoO) {
        hints.push("Chữ お đọc là 'o' và viết là お — khi gõ romaji hãy gõ 'o'");
      }
      return hints.join('; ');
    }
  }

  return null;
}

// Space/Enter chỉ sang câu khi đã trả lời, phiên chưa kết thúc và không có dialog che phía trước.
export function shouldAdvanceOnKey(state: {
  key: string;
  code?: string;
  targetTag?: string;
  answered: boolean;
  isFinished: boolean;
  exitDialogOpen: boolean;
}): boolean {
  if (state.targetTag === 'INPUT' || state.targetTag === 'TEXTAREA') return false;
  const isAdvanceKey = state.key === ' ' || state.code === 'Space' || state.key === 'Enter';
  return isAdvanceKey && state.answered && !state.isFinished && !state.exitDialogOpen;
}

const seenKey = (lesson: number, part: string) => `jp:lesson-seen:${lesson}:${part}`;

/** Đọc danh sách ID câu đã làm gần đây trong session để ưu tiên rút câu mới ở lượt tiếp theo. */
export function loadSeenLessonIds(lesson: number, part: string): Set<string> {
  if (typeof window === 'undefined' || !window.sessionStorage) return new Set();
  try {
    const raw = window.sessionStorage.getItem(seenKey(lesson, part));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

/** Ghi nhận các câu vừa hoàn thành; nếu đã phủ hết kho (`poolSize`) thì chỉ giữ lượt vừa xong để quay vòng sạch. */
export function recordSeenLessonIds(
  lesson: number,
  part: string,
  ids: readonly string[],
  poolSize?: number,
): Set<string> {
  const prev = loadSeenLessonIds(lesson, part);
  const merged = new Set(prev);
  for (const id of ids) merged.add(id);
  const next = poolSize !== undefined && poolSize > 0 && merged.size >= poolSize ? new Set(ids) : merged;
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(seenKey(lesson, part), JSON.stringify([...next]));
    } catch {
      // Bỏ qua lỗi hạn mức sessionStorage
    }
  }
  return next;
}
