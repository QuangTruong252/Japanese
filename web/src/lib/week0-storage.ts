/**
 * Trạng thái Tuần 0 trên máy này (localStorage). Kết quả học thật đã nằm trong lịch ôn và được sao lưu;
 * đây chỉ là bài làm dở, kết quả và hàng đợi việc của một tuần, mất thì làm lại bài kiểm tra.
 */
import type { Day } from './roadmap-contract.ts';
import type { Group, Rating, Week0Result, Week0Task } from './week0.ts';

export const WEEK0_KEY = 'jp:week0';
export const WEEK0_HREF = '/lo-trinh/tuan-0';

export type Week0State = {
  version: 1;
  /** Bước quét từ: targetId → tự đánh giá. */
  ratings: Record<string, Rating>;
  /** Phiên kiểm tra đã dựng; chấm khi phiên này được lưu. */
  test: { sessionId: string; groups: Record<string, Group>; lastLesson?: number } | null;
  result: Week0Result | null;
  tasks: Week0Task[];
  /** Việc luyện → phiên đã mở cho nó; việc xong khi phiên này lưu xong. */
  launches: Record<string, string>;
  /** Việc tự xác nhận → ngày xác nhận. */
  manual: Record<string, Day>;
  /** Ngày hoàn thành đầu tiên của từng việc ôn từ trong kỳ này, để lần ôn/kiểm tra lại sau không kéo việc cũ sang ngày mới. */
  vocabDone: Record<string, Day>;
};

export const emptyWeek0 = (): Week0State => ({ version: 1, ratings: {}, test: null, result: null, tasks: [], launches: {}, manual: {}, vocabDone: {} });

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isStringMap = (v: unknown) => isRecord(v) && Object.values(v).every(x => typeof x === 'string');

/** Bản lưu sai hình dạng hoặc khác phiên bản thì coi như chưa có, không làm hỏng trang. */
export function parseWeek0(raw: string | null): Week0State {
  if (!raw) return emptyWeek0();
  try {
    const v: unknown = JSON.parse(raw);
    if (!isRecord(v) || v.version !== 1 || !isStringMap(v.ratings) || !isStringMap(v.launches) || !isStringMap(v.manual) ||
      (v.vocabDone !== undefined && !isStringMap(v.vocabDone)) ||
      !Array.isArray(v.tasks) || (v.test !== null && !(isRecord(v.test) && typeof v.test.sessionId === 'string' && isStringMap(v.test.groups))) ||
      (v.result !== null && !(isRecord(v.result) && typeof v.result.sessionId === 'string' && Array.isArray(v.result.weakWords)))) {
      return emptyWeek0();
    }
    const vocabDone = isStringMap(v.vocabDone) ? (v.vocabDone as Record<string, Day>) : {};
    return { ...(v as Omit<Week0State, 'vocabDone'>), vocabDone };
  } catch {
    return emptyWeek0();
  }
}

const listeners = new Set<() => void>();
let cache: { raw: string | null; state: Week0State } | null = null;

export function readWeek0(): Week0State {
  if (typeof window === 'undefined') return EMPTY;
  const raw = window.localStorage.getItem(WEEK0_KEY);
  if (cache?.raw !== raw) cache = { raw, state: parseWeek0(raw) };
  return cache.state;
}

/** Trả false khi không ghi được (bộ nhớ đầy, chế độ riêng tư) để màn hình báo lỗi thay vì mất bước làm. */
export function writeWeek0(next: Week0State): boolean {
  try {
    window.localStorage.setItem(WEEK0_KEY, JSON.stringify(next));
  } catch {
    return false;
  }
  listeners.forEach(fn => fn());
  return true;
}

export const updateWeek0 = (change: (s: Week0State) => Week0State): boolean => writeWeek0(change(readWeek0()));

export function subscribeWeek0(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => { if (e.key === WEEK0_KEY) fn(); };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(fn); window.removeEventListener('storage', onStorage); };
}

const EMPTY = emptyWeek0();
export const serverWeek0 = (): Week0State => EMPTY;
