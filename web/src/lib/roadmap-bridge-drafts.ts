import type { SessionDraft } from './roadmap-contract.ts';

// Nháp của phiên Lộ trình, tách khỏi nháp tự do (jp:practice-draft, jp:vocab-draft:*) để
// hai bên không ghi đè nhau. Khóa theo lần tham gia + resumeKey; localStorage để đọc đồng bộ.
const PREFIX = 'jp:roadmap-draft:';
const VERSION = 1;

export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
export type DraftEntry = {
  version: 1; enrollmentId: string; draft: SessionDraft; payload: unknown; savedAt: number;
};

function defaultStorage(): DraftStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // Chế độ riêng tư hoặc chạy ngoài trình duyệt.
  }
}

const enrollmentPrefix = (enrollmentId: string) => PREFIX + encodeURIComponent(enrollmentId) + ':';
const keyOf = (enrollmentId: string, resumeKey: string) =>
  enrollmentPrefix(enrollmentId) + encodeURIComponent(resumeKey);

const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

function parseEntry(raw: string | null): DraftEntry | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<DraftEntry>;
    const d = v.draft;
    if (v.version !== VERSION || !isText(v.enrollmentId) || !d || typeof d !== 'object') return null;
    if (!isText(d.resumeKey) || !isText(d.workId) || !Array.isArray(d.targetIds) || !d.targetIds.every(isText)) return null;
    if (!Number.isInteger(d.position) || d.position < 0 || !Array.isArray(d.answers)) return null;
    if (!d.answers.every(a => a && isText(a.targetId) && typeof a.answer === 'string')) return null;
    return {
      version: VERSION, enrollmentId: v.enrollmentId, payload: v.payload ?? null,
      savedAt: typeof v.savedAt === 'number' ? v.savedAt : 0,
      draft: {
        resumeKey: d.resumeKey, workId: d.workId, targetIds: [...d.targetIds], position: d.position,
        answers: d.answers.map(a => ({ targetId: a.targetId, answer: a.answer })),
      },
    };
  } catch {
    return null;
  }
}

/** Nháp hợp lệ của một lần tham gia, kèm dữ liệu riêng của runner. Hỏng hoặc lạ thì bỏ qua. */
export function readRoadmapDraftEntries(
  enrollmentId: string, storage: DraftStorage | null = defaultStorage(),
): DraftEntry[] {
  if (!storage || !enrollmentId) return [];
  const out: DraftEntry[] = [];
  try {
    const prefix = enrollmentPrefix(enrollmentId);
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key || !key.startsWith(prefix)) continue;
      const entry = parseEntry(storage.getItem(key));
      if (entry && entry.enrollmentId === enrollmentId && keyOf(enrollmentId, entry.draft.resumeKey) === key) out.push(entry);
    }
  } catch {
    return [];
  }
  return out.sort((a, b) => (a.draft.resumeKey < b.draft.resumeKey ? -1 : a.draft.resumeKey > b.draft.resumeKey ? 1 : 0));
}

/** Đồng bộ, không ném lỗi: để lập ngày và kiểm tra dời việc biết việc nào đang làm dở. */
export function readRoadmapDrafts(enrollmentId: string, storage?: DraftStorage | null): SessionDraft[] {
  return readRoadmapDraftEntries(enrollmentId, storage === undefined ? defaultStorage() : storage).map(e => e.draft);
}

/** false khi không ghi được (hết chỗ, không có storage); phiên vẫn chạy, chỉ mất khả năng tiếp tục. */
export function writeRoadmapDraft(
  enrollmentId: string, draft: SessionDraft, payload: unknown = null,
  storage: DraftStorage | null = defaultStorage(), now: number = Date.now(),
): boolean {
  if (!storage) return false;
  try {
    const entry: DraftEntry = { version: VERSION, enrollmentId, draft, payload, savedAt: now };
    storage.setItem(keyOf(enrollmentId, draft.resumeKey), JSON.stringify(entry));
    return true;
  } catch {
    return false;
  }
}

export function clearRoadmapDraft(
  enrollmentId: string, resumeKey: string, storage: DraftStorage | null = defaultStorage(),
): void {
  try {
    storage?.removeItem(keyOf(enrollmentId, resumeKey));
  } catch {
    // Không xóa được thì lần mở sau sẽ tự tỉa nháp cũ.
  }
}

// Dấu vân tay của một lần ghi đang dở (thời điểm và thời gian hoạt động). Store coi cùng requestId
// khác payload là lỗi, nên thử lại sau reload phải gửi lại đúng các giá trị lần đầu.
const INTENT_PREFIX = 'jp:roadmap-intent:';
export type WriteIntent = { at: string; activeMs: number };

const intentKey = (enrollmentId: string, id: string) =>
  INTENT_PREFIX + encodeURIComponent(enrollmentId) + ':' + encodeURIComponent(id);

export function readWriteIntent(
  enrollmentId: string, id: string, storage: DraftStorage | null = defaultStorage(),
): WriteIntent | null {
  try {
    const raw = storage?.getItem(intentKey(enrollmentId, id));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<WriteIntent>;
    return typeof v.at === 'string' && Number.isFinite(Date.parse(v.at)) && typeof v.activeMs === 'number' && v.activeMs >= 0
      ? { at: v.at, activeMs: v.activeMs }
      : null;
  } catch {
    return null;
  }
}

export function saveWriteIntent(
  enrollmentId: string, id: string, intent: WriteIntent, storage: DraftStorage | null = defaultStorage(),
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(intentKey(enrollmentId, id), JSON.stringify(intent));
    return true;
  } catch {
    return false;
  }
}

export function clearWriteIntent(
  enrollmentId: string, id: string, storage: DraftStorage | null = defaultStorage(),
): void {
  try {
    storage?.removeItem(intentKey(enrollmentId, id));
  } catch {
    // Lần ghi sau dùng ID khác nên dấu cũ còn lại không gây hại.
  }
}
