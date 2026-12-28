import { getCharacter, MAIN_CHARACTER_IDS } from './characters.ts';
import { stripFurigana, toKanaSentence, wanakana } from './japanese.ts';
import { normalizeSearchText } from './search-text.ts';
import type { ReadingCoverageBucket, ReadingFilter, ReadingPassage, ReadingSession } from '../types/reading.ts';
import { isLessonNumber } from './lesson-range.ts';

export const READING_SCOPE_KEY = 'jp:reading-scope';

export const DEFAULT_READING_FILTER: ReadingFilter = { minCoverage: 90, maxNewGrammar: 1 };

export interface ReadingScope extends ReadingFilter {
  lesson: number;
}

export type ReadingStatus = 'in-progress' | 'unread' | 'completed';

const inRange = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

export function readingPassageLesson(passage: Pick<ReadingPassage, 'source' | 'coverage'>): number | null {
  if (passage.source.kind === 'minna-dialogue') {
    return isLessonNumber(passage.source.lesson) ? passage.source.lesson : null;
  }
  if (passage.source.kind === 'original') {
    const keys = [
      ...Object.keys(passage.coverage.vocab.byLesson),
      ...Object.keys(passage.coverage.grammar.byLesson),
    ].map(Number);
    const maxLesson = keys.length > 0 ? Math.max(...keys) : 0;
    return isLessonNumber(maxLesson) ? maxLesson : null;
  }
  return null;
}

export function knownTypes(bucket: ReadingCoverageBucket, lesson: number): number {
  let sum = 0;
  for (const [key, count] of Object.entries(bucket.byLesson)) if (Number(key) <= lesson) sum += count;
  return sum;
}

export interface ReadingNewCounts {
  newVocab: number;
  newGrammar: number;
}

export function readingNewCounts(passage: ReadingPassage, lesson: number): ReadingNewCounts {
  const { vocab, grammar } = passage.coverage;
  return { newVocab: vocab.totalTypes - knownTypes(vocab, lesson), newGrammar: grammar.totalTypes - knownTypes(grammar, lesson) };
}

export function isReadingEligible(passage: ReadingPassage, scope: ReadingScope): boolean {
  const { vocab } = passage.coverage;
  if (vocab.totalTypes <= 0) return false;
  return 100 * knownTypes(vocab, scope.lesson) >= scope.minCoverage * vocab.totalTypes &&
    readingNewCounts(passage, scope.lesson).newGrammar <= scope.maxNewGrammar;
}

export function readingStatuses(sessions: Pick<ReadingSession, 'passage' | 'completedAt'>[]): Map<string, ReadingStatus> {
  const statuses = new Map<string, ReadingStatus>();
  for (const { passage, completedAt } of sessions) {
    if (!completedAt) statuses.set(passage.id, 'in-progress');
    else if (statuses.get(passage.id) !== 'in-progress') statuses.set(passage.id, 'completed');
  }
  return statuses;
}

export interface ReadingListItem extends ReadingNewCounts {
  passage: ReadingPassage;
  status: ReadingStatus;
  hasNew: boolean;
}

const STATUS_ORDER: Record<ReadingStatus, number> = { 'in-progress': 0, unread: 1, completed: 2 };

export function buildReadingItems(
  passages: readonly ReadingPassage[],
  lesson: number,
  statuses: ReadonlyMap<string, ReadingStatus> = new Map(),
): ReadingListItem[] {
  return passages
    .map((passage) => {
      const counts = readingNewCounts(passage, lesson);
      return { passage, ...counts, status: statuses.get(passage.id) ?? 'unread', hasNew: counts.newVocab + counts.newGrammar > 0 };
    })
    .sort((a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      a.newVocab + a.newGrammar - (b.newVocab + b.newGrammar) ||
      (a.passage.id < b.passage.id ? -1 : a.passage.id > b.passage.id ? 1 : 0));
}

export function listReadingPassages(
  passages: readonly ReadingPassage[],
  scope: ReadingScope,
  statuses: ReadonlyMap<string, ReadingStatus> = new Map(),
): ReadingListItem[] {
  return buildReadingItems(passages.filter((passage) => isReadingEligible(passage, scope)), scope.lesson, statuses);
}

interface PassageSearchText { vi: string; jp: string }
const searchIndexes = new WeakMap<readonly ReadingPassage[], PassageSearchText[]>();

function passageSearchText(p: ReadingPassage): PassageSearchText {
  const jp = [
    ...p.sentences.flatMap((s) => [stripFurigana(s.jp), toKanaSentence(s.jp)]),
    ...p.glossary.flatMap((g) => [stripFurigana(g.labelJp), g.reading ?? '']),
    ...(p.roles ?? []).flatMap((r) => [stripFurigana(r.name), toKanaSentence(r.name)]),
  ].join('\n');
  const cast = MAIN_CHARACTER_IDS.filter((id) => p.roles?.some((r) => r.id === id) || jp.includes(stripFurigana(getCharacter(id)!.name)));
  const vi = [p.titleVi, ...p.sentences.map((s) => s.vi), ...p.glossary.flatMap((g) => g.meaningsVi), ...cast].join('\n');
  return { vi: normalizeSearchText(vi), jp: normalizeSearchText(`${jp}\n${wanakana.toHiragana(jp)}`) };
}

export function searchReadingPassages(passages: readonly ReadingPassage[], query: string): ReadingPassage[] {
  const words = normalizeSearchText(query).split(' ').filter(Boolean);
  if (!words.length) return [...passages];
  let index = searchIndexes.get(passages);
  if (!index) searchIndexes.set(passages, (index = passages.map(passageSearchText)));
  const terms = words.map((w) => {
    const kana = wanakana.toHiragana(w);
    const usable = kana !== w && wanakana.isKana(kana) && (!/^[a-z]+$/u.test(w) || w.length >= 3);
    return { w, kana: usable ? kana : null };
  });
  return passages.filter((_, i) => {
    const { vi, jp } = index[i]!;
    return terms.every(({ w, kana }) => vi.includes(w) || jp.includes(w) || (kana !== null && jp.includes(kana)));
  });
}

export function parseReadingScope(raw: string | null): ReadingScope | null {
  try {
    const c = JSON.parse(raw ?? '') as Record<string, unknown> | null;
    if (!c || c.version !== 1 || !isLessonNumber(c.lesson) || !inRange(c.minCoverage, 80, 100) || !inRange(c.maxNewGrammar, 0, 2)) return null;
    return { lesson: c.lesson, minCoverage: c.minCoverage, maxNewGrammar: c.maxNewGrammar };
  } catch {
    return null;
  }
}

export function loadReadingScope(): ReadingScope | null {
  try {
    return parseReadingScope(window.localStorage.getItem(READING_SCOPE_KEY));
  } catch {
    return null;
  }
}

export function saveReadingScope(scope: ReadingScope): boolean {
  try {
    window.localStorage.setItem(READING_SCOPE_KEY, JSON.stringify({ version: 1, ...scope }));
    return true;
  } catch {
    return false;
  }
}

export const effectiveReadingScope = (scope: ReadingScope | null, passage: Pick<ReadingPassage, 'source' | 'coverage'>): ReadingScope =>
  scope ?? { lesson: readingPassageLesson(passage) ?? 1, ...DEFAULT_READING_FILTER };

export function resolveReadingScope(stored: ReadingScope | null, learnedThroughLesson: number): ReadingScope | null {
  if (stored) return stored;
  return isLessonNumber(learnedThroughLesson) ? { lesson: learnedThroughLesson, ...DEFAULT_READING_FILTER } : null;
}
