import type { Day } from './roadmap-contract.ts';
import type { Group, Rating, Week0Result, Week0Task } from './week0.ts';

export const WEEK0_KEY = 'jp:week0';
export const WEEK0_HREF = '/lo-trinh/tuan-0';

export type Week0State = {
  version: 1;
  ratings: Record<string, Rating>;
  test: { sessionId: string; groups: Record<string, Group>; lastLesson?: number } | null;
  result: Week0Result | null;
  tasks: Week0Task[];
  launches: Record<string, string>;
  manual: Record<string, Day>;
  vocabDone: Record<string, Day>;
};

export const emptyWeek0 = (): Week0State => ({ version: 1, ratings: {}, test: null, result: null, tasks: [], launches: {}, manual: {}, vocabDone: {} });

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isStringMap = (v: unknown) => isRecord(v) && Object.values(v).every(x => typeof x === 'string');

const isTally = (v: unknown): v is Record<string, unknown> => isRecord(v) && typeof v.correct === 'number' && typeof v.total === 'number';
const isStrings = (v: unknown) => Array.isArray(v) && v.every(x => typeof x === 'string');
const TASK_KINDS: readonly unknown[] = ['vocab', 'grammar', 'reading', 'listening', 'recheck'] satisfies Week0Task['kind'][];

function isResult(v: unknown): boolean {
  if (!isRecord(v)) return false;
  const { vocab, grammar } = v;
  return typeof v.sessionId === 'string' &&
    typeof v.completedAt === 'string' && !Number.isNaN(Date.parse(v.completedAt)) &&
    isRecord(vocab) && ['core', 'know', 'unsure', 'unknown', 'checked', 'checkedCorrect', 'estimated'].every(k => typeof vocab[k] === 'number') &&
    isStrings(v.weakWords) &&
    isTally(grammar) && Array.isArray(grammar.weak) &&
    grammar.weak.every(g => isRecord(g) && typeof g.targetId === 'string' && typeof g.lesson === 'number') &&
    (v.listening === null || isTally(v.listening)) && (v.reading === null || isTally(v.reading));
}

const isTask = (v: unknown): boolean => isRecord(v) && typeof v.id === 'string' && TASK_KINDS.includes(v.kind) &&
  typeof v.lesson === 'number' && typeof v.minutes === 'number' && isStrings(v.targetIds);

export function validateWeek0(v: unknown): Week0State | null {
  if (!isRecord(v) || v.version !== 1 || !isStringMap(v.ratings) || !isStringMap(v.launches) || !isStringMap(v.manual) ||
    (v.vocabDone !== undefined && !isStringMap(v.vocabDone)) ||
    !Array.isArray(v.tasks) || !v.tasks.every(isTask) ||
    (v.test !== null && !(isRecord(v.test) && typeof v.test.sessionId === 'string' && isStringMap(v.test.groups))) ||
    (v.result !== null && !isResult(v.result))) {
    return null;
  }
  return { ...(v as Omit<Week0State, 'vocabDone'>), vocabDone: (v.vocabDone ?? {}) as Record<string, Day> };
}

export function parseWeek0(raw: string | null): Week0State {
  if (!raw) return emptyWeek0();
  try {
    return validateWeek0(JSON.parse(raw)) ?? emptyWeek0();
  } catch {
    return emptyWeek0();
  }
}

const listeners = new Set<() => void>();
let cache: { raw: string | null; state: Week0State } | null = null;

export function readWeek0(): Week0State {
  if (typeof window === 'undefined') return EMPTY;
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(WEEK0_KEY); } catch {  }
  if (cache?.raw !== raw) cache = { raw, state: parseWeek0(raw) };
  return cache.state;
}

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

export function clearWeek0(): void {
  try { window.localStorage.removeItem(WEEK0_KEY); } catch {  }
  listeners.forEach(fn => fn());
}

export function restoreWeek0(incoming: Week0State, mode: 'merge' | 'replace'): boolean {
  if (mode === 'merge') {
    const local = readWeek0();
    if (local.result || local.test || (!incoming.result && Object.keys(local.ratings).length > 0)) return true;
  }
  return writeWeek0(incoming);
}

export function subscribeWeek0(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => { if (e.key === WEEK0_KEY) fn(); };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(fn); window.removeEventListener('storage', onStorage); };
}

const EMPTY = emptyWeek0();
export const serverWeek0 = (): Week0State => EMPTY;
