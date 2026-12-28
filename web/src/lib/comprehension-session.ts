import type { ComprehensionItem } from '../types/drills.ts';
import type { LessonSetRef } from '../types/index.ts';
import { comprehensionItem, isComprehensionChoice, isComprehensionCorrect, type ComprehensionCatalog } from './comprehension.ts';
import { COMPREHENSION_DATA_VERSION, COMPREHENSION_ITEMS } from './comprehension-data.ts';
import { comprehensionIdsForLesson, lessonSetHref, parseLessonSet } from './lesson-set.ts';
import { shuffle } from './practice.ts';
import { isLessonNumber } from './lesson-range.ts';

export interface ComprehensionAnswer {
  /** Id lựa chọn (text, picture) hoặc số người học nhập (number), đúng như đã gửi. */
  choice: string;
  correct: boolean;
}

export const COMPREHENSION_CONFIG_KEY = 'jp:comprehension-config';
export const COMPREHENSION_COUNTS = [5, 10, 20] as const;
export type ComprehensionCount = (typeof COMPREHENSION_COUNTS)[number] | 'all';

export interface ComprehensionConfig {
  scope: number;
  count: ComprehensionCount;
}

/**
 * Phiên của Bài tập bài N có `lessonSet` (và tính điểm cho hub); phiên luyện tự do từ tab Luyện tập không có
 * `lessonSet` mà có `scope` (bài cuối của phạm vi) để tạo lại phiên khi bản dữ liệu đổi. Không ghi lịch ôn FSRS.
 */
export interface ComprehensionSession {
  id: string;
  lessonSet?: LessonSetRef;
  scope?: number;
  dataVersion: string;
  /** Id mục, thứ tự chốt lúc tạo để tải lại không xáo lại. */
  items: string[];
  optionOrder?: Record<string, string[]>;
  answers: ComprehensionAnswer[];
  index: number;
  startedAt: string;
  updatedAt: string;
  completedAt?: string;
}

const COMPREHENSION_PRACTICE_HREF = '/luyen-tap/nghe-hieu';

/** Phiên của Bài tập bài N quay về hub bài đó; phiên tự do quay về trang chọn. */
export const comprehensionBackHref = (session: ComprehensionSession): string =>
  session.lessonSet ? lessonSetHref(session.lessonSet.lesson) : COMPREHENSION_PRACTICE_HREF;

export type ComprehensionAction = { type: 'answer'; choice: string } | { type: 'next' };

function newId(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `co-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function buildOptionOrder(items: readonly string[], random: () => number, catalog?: ComprehensionCatalog): Record<string, string[]> | undefined {
  const order: Record<string, string[]> = {};
  for (const id of items) {
    const item = comprehensionItem(id, catalog);
    if (!item || item.mode === 'number' || !item.options?.length) continue;
    order[id] = shuffle(item.options.map((o) => o.id), random);
  }
  return Object.keys(order).length ? order : undefined;
}

export function createLessonComprehensionSession(lesson: number, now = new Date(), random: () => number = Math.random, catalog?: ComprehensionCatalog): ComprehensionSession {
  const items = shuffle(comprehensionIdsForLesson(lesson, catalog), random);
  if (!items.length) throw new Error('Chưa có mục nghe hiểu cho bài này.');
  const optionOrder = buildOptionOrder(items, random, catalog);
  const stamp = now.toISOString();
  return {
    id: newId(),
    lessonSet: { lesson, part: 'comprehension' },
    dataVersion: String(COMPREHENSION_DATA_VERSION),
    items,
    ...(optionOrder ? { optionOrder } : {}),
    answers: [],
    index: 0,
    startedAt: stamp,
    updatedAt: stamp,
  };
}

/** Mục nghe hiểu của các bài 1..scope; `catalog` chỉ để test truyền dữ liệu giả. */
export const availableComprehensionIds = (scope: number, catalog: ComprehensionCatalog = COMPREHENSION_ITEMS): string[] =>
  isLessonNumber(scope) ? catalog.filter((item) => item.lesson <= scope).map((item) => item.id) : [];

/** Phiên tự do: N mục ngẫu nhiên trong các bài ≤ scope, mỗi mục một lần; ít hơn N thì lấy hết. */
export function createFreeComprehensionSession(scope: number, count: number | 'all', now = new Date(), random: () => number = Math.random, catalog?: ComprehensionCatalog): ComprehensionSession {
  const pool = shuffle(availableComprehensionIds(scope, catalog), random);
  if (!pool.length) throw new Error('Chưa có mục nghe hiểu trong phạm vi này.');
  const items = count === 'all' ? pool : pool.slice(0, count);
  const optionOrder = buildOptionOrder(items, random, catalog);
  const stamp = now.toISOString();
  return {
    id: newId(),
    scope,
    dataVersion: String(COMPREHENSION_DATA_VERSION),
    items,
    ...(optionOrder ? { optionOrder } : {}),
    answers: [],
    index: 0,
    startedAt: stamp,
    updatedAt: stamp,
  };
}

export function parseComprehensionConfig(raw: string | null): ComprehensionConfig | null {
  try {
    const c = JSON.parse(raw ?? '') as ComprehensionConfig;
    const validCount = c.count === 'all' || (COMPREHENSION_COUNTS as readonly unknown[]).includes(c.count);
    return isLessonNumber(c.scope) && validCount ? { scope: c.scope, count: c.count } : null;
  } catch {
    return null;
  }
}

/**
 * Phiên tạo từ bản dữ liệu khác bản hiện tại: mục hoặc đáp án có thể đã đổi, nên không cho làm tiếp
 * (phải tạo phiên mới). Phiên đã hoàn thành vẫn giữ nguyên điểm cho hub.
 */
export const isComprehensionSessionOutdated = (session: ComprehensionSession): boolean => session.dataVersion !== String(COMPREHENSION_DATA_VERSION);

/** Phiên dở có thể làm tiếp: chưa xong và cùng phiên bản dữ liệu. Không có thì hub/route tạo phiên mới. */
export const findResumableComprehension = (sessions: readonly ComprehensionSession[]): ComprehensionSession | undefined =>
  sessions.find((s) => !s.completedAt && !isComprehensionSessionOutdated(s));

/** Lần trả lời đầu không bao giờ bị thay, kể cả khi hai tab cùng gửi một mục. */
export function applyComprehensionAction(session: ComprehensionSession, index: number, action: ComprehensionAction, catalog?: ComprehensionCatalog): ComprehensionSession {
  if (session.completedAt || session.index !== index || isComprehensionSessionOutdated(session)) return session;
  const item = comprehensionItem(session.items[index] ?? '', catalog);
  if (!item) return session;
  const now = new Date().toISOString();
  const answered = session.answers.length > index;
  if (action.type === 'answer') {
    if (answered || !isComprehensionChoice(item, action.choice)) return session;
    return { ...session, updatedAt: now, answers: [...session.answers, { choice: action.choice, correct: isComprehensionCorrect(item, action.choice) }] };
  }
  if (!answered) return session;
  const finished = index === session.items.length - 1;
  return { ...session, updatedAt: now, index: index + 1, ...(finished ? { completedAt: now } : {}) };
}

export const comprehensionTally = (session: ComprehensionSession) => ({
  correct: session.answers.filter((a) => a.correct).length,
  total: session.items.length,
});

function isValidOptionOrder(raw: unknown, itemIds: readonly string[], resolvedItems?: readonly ComprehensionItem[]): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const record = raw as Record<string, unknown>;
  const keys = Object.keys(record);
  if (resolvedItems) {
    const expected = new Map<string, Set<string>>();
    for (const item of resolvedItems) {
      if (item.mode !== 'number' && item.options?.length) {
        expected.set(item.id, new Set(item.options.map((o) => o.id)));
      }
    }
    if (keys.length !== expected.size) return false;
    for (const [id, validIds] of expected) {
      const order = record[id];
      if (!Array.isArray(order) || order.length !== validIds.size) return false;
      const seen = new Set<string>();
      for (const optionId of order) {
        if (typeof optionId !== 'string' || !validIds.has(optionId) || seen.has(optionId)) return false;
        seen.add(optionId);
      }
    }
    return true;
  }
  const allowedIds = new Set(itemIds);
  for (const key of keys) {
    if (!allowedIds.has(key)) return false;
    const order = record[key];
    if (!Array.isArray(order) || !order.length) return false;
    const seen = new Set<string>();
    for (const optionId of order) {
      if (typeof optionId !== 'string' || !optionId || seen.has(optionId)) return false;
      seen.add(optionId);
    }
  }
  return true;
}

export function validateComprehensionSession(raw: unknown, catalog?: ComprehensionCatalog): ComprehensionSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as ComprehensionSession;
  const timestamp = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));
  // Có `lessonSet` thì phải là phần Nghe hiểu; không có thì là phiên tự do và phải mang `scope` hợp lệ.
  const set = s.lessonSet === undefined ? undefined : parseLessonSet(s.lessonSet);
  if (s.lessonSet !== undefined && set?.part !== 'comprehension') return null;
  if (!set && !isLessonNumber(s.scope)) return null;
  const inSet = (lesson: number) => (set ? lesson === set.lesson : lesson <= s.scope!);
  if (typeof s.id !== 'string' || !s.id || typeof s.dataVersion !== 'string' || !s.dataVersion || !timestamp(s.startedAt) || !timestamp(s.updatedAt) ||
      (s.completedAt !== undefined && !timestamp(s.completedAt)) ||
      !Array.isArray(s.items) || !s.items.length || !Array.isArray(s.answers) || s.answers.length > s.items.length ||
      !Number.isInteger(s.index) || s.index < 0 || s.index > s.items.length) return null;
  if (new Set(s.items).size !== s.items.length) return null;
  const answersShaped = s.answers.every((a) => a && typeof a.choice === 'string' && typeof a.correct === 'boolean');
  if (!answersShaped || s.items.some((id) => typeof id !== 'string' || !id)) return null;
  let resolvedItems: ComprehensionItem[] | undefined;
  // Đối chiếu với dữ liệu hiện tại chỉ có nghĩa khi cùng phiên bản; phiên cũ giữ nguyên điểm đã chấm lúc đó.
  if (!isComprehensionSessionOutdated(s)) {
    const items = s.items.map((id) => comprehensionItem(id, catalog));
    if (items.some((item) => !item || !inSet(item.lesson))) return null;
    resolvedItems = items as ComprehensionItem[];
    const answersOk = s.answers.every((a, i) => isComprehensionChoice(resolvedItems![i]!, a.choice) && a.correct === isComprehensionCorrect(resolvedItems![i]!, a.choice));
    if (!answersOk) return null;
  }
  const progressOk = s.completedAt
    ? s.index === s.items.length && s.answers.length === s.items.length
    : s.index < s.items.length && (s.answers.length === s.index || s.answers.length === s.index + 1);
  if (!progressOk) return null;
  if (s.optionOrder !== undefined && !isValidOptionOrder(s.optionOrder, s.items, resolvedItems)) {
    const withoutOrder = { ...s };
    delete withoutOrder.optionOrder;
    return withoutOrder;
  }
  return s;
}

const progress = (s: ComprehensionSession) => s.index + s.answers.length;

/** Gộp sao lưu không bao giờ thay câu đã trả lời bằng bản ngắn hơn hoặc mâu thuẫn. */
export function mergeComprehensionSessions(existing: ComprehensionSession[], incoming: ComprehensionSession[]): ComprehensionSession[] {
  const byId = new Map(existing.map((s) => [s.id, s]));
  for (const next of incoming) {
    const prev = byId.get(next.id);
    if (!prev) { byId.set(next.id, next); continue; }
    const sameItems = prev.items.length === next.items.length && prev.items.every((id, i) => id === next.items[i]);
    const keepsAnswers = prev.answers.every((a, i) => next.answers[i]?.choice === a.choice && next.answers[i]?.correct === a.correct);
    if (!sameItems || !keepsAnswers) continue;
    if (progress(next) > progress(prev) || (progress(next) === progress(prev) && next.updatedAt >= prev.updatedAt)) {
      byId.set(next.id, next.optionOrder || !prev.optionOrder ? next : { ...next, optionOrder: prev.optionOrder });
    }
  }
  return [...byId.values()];
}
