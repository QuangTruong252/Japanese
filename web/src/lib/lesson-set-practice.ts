import type { PracticeConfig, QuestionItem } from '../types/index.ts';
import { isDrill } from './drill-kind.ts';
import { isConjugation } from './filter.ts';
import { buildSession, shuffle } from './practice.ts';

export const PRACTICE_PART_QUESTIONS = 10;

export type PracticePart = 'vocab' | 'particles' | 'conjugation' | 'grammar';

const PRACTICE_TYPES = {
  vocab: ['mc', 'matching'],
  particles: ['cloze', 'mc'],
  conjugation: ['mc', 'cloze'],
  grammar: ['cloze', 'reorder', 'mc', 'matching'],
} as const;

const MIN_DRILL_QUESTIONS = 6;

export function practiceConfig(lesson: number, part: PracticePart): PracticeConfig {
  return {
    mode: 'lesson',
    lessons: [lesson],
    maxLearnedLesson: lesson,
    selectedTypes: [...PRACTICE_TYPES[part]],
    questionCount: PRACTICE_PART_QUESTIONS,
    lessonSet: { lesson, part },
  };
}

export const isSingleParticle = (q: QuestionItem): boolean =>
  q.targetId.startsWith('particle-') && !(q.blanks && q.blanks.length > 1);

function prioritizeUnseen<T extends { id: string }>(
  items: readonly T[],
  excludeIds?: ReadonlySet<string>,
  rng: () => number = Math.random,
): T[] {
  if (!excludeIds || excludeIds.size === 0) return shuffle([...items], rng);
  const unseen: T[] = [];
  const seen: T[] = [];
  for (const item of items) {
    if (excludeIds.has(item.id)) seen.push(item);
    else unseen.push(item);
  }
  return [...shuffle(unseen, rng), ...shuffle(seen, rng)];
}

function preferNewTargets<T extends { targetId: string }>(items: readonly T[], covered: ReadonlySet<string>): T[] {
  const seen = new Set(covered);
  const fresh: T[] = [];
  const repeated: T[] = [];
  for (const item of items) {
    if (seen.has(item.targetId)) repeated.push(item);
    else {
      seen.add(item.targetId);
      fresh.push(item);
    }
  }
  return [...fresh, ...repeated];
}

function firstPerPattern(items: readonly QuestionItem[], lesson: number, excludeIds?: ReadonlySet<string>): QuestionItem[] {
  const prefix = `grammar-${String(lesson).padStart(2, '0')}-`;
  const own = items.filter((q) => q.targetId.startsWith(prefix));
  const unseenFirst = [...own.filter((q) => !excludeIds?.has(q.id)), ...own.filter((q) => excludeIds?.has(q.id))];
  return [...new Map(unseenFirst.reverse().map((q) => [q.targetId, q])).values()];
}

export function selectPracticeQuestions(
  pool: QuestionItem[],
  lesson: number,
  part: PracticePart,
  rng: () => number = Math.random,
  excludeIds?: ReadonlySet<string>,
): QuestionItem[] {
  const baseConfig = practiceConfig(lesson, part);
  const allConfig: PracticeConfig = { ...baseConfig, questionCount: Math.max(pool.length, PRACTICE_PART_QUESTIONS) };
  const pickAll = (questions: QuestionItem[]) =>
    prioritizeUnseen(buildSession(questions, allConfig, new Set(), undefined, rng).questions, excludeIds, rng);

  if (part === 'vocab') return pickAll(pool.filter((q) => !isDrill(q) && !isConjugation(q))).slice(0, PRACTICE_PART_QUESTIONS);
  if (part === 'particles') return pickAll(pool.filter(isSingleParticle)).slice(0, PRACTICE_PART_QUESTIONS);
  if (part === 'conjugation') return pickAll(pool.filter(isConjugation)).slice(0, PRACTICE_PART_QUESTIONS);
  const drills = pickAll(pool.filter((q) => isDrill(q) && !isSingleParticle(q)));
  const generated = pickAll(
    pool.filter(
      (q) =>
        !isDrill(q) &&
        !isConjugation(q) &&
        (q.type === 'reorder' || (q.type === 'cloze' && !q.targetId.startsWith('particle-'))),
    ),
  );
  const drillTake = Math.min(drills.length, Math.max(MIN_DRILL_QUESTIONS, PRACTICE_PART_QUESTIONS - generated.length));
  const patterns = shuffle(firstPerPattern([...drills, ...generated], lesson, excludeIds), rng).slice(0, PRACTICE_PART_QUESTIONS);
  const chosen = new Set(patterns);
  const addFrom = (items: QuestionItem[], limit: number) => {
    const covered = new Set([...chosen].map((q) => q.targetId));
    const rest = preferNewTargets(items.filter((q) => !chosen.has(q)), covered);
    rest.slice(0, Math.max(0, Math.min(limit, PRACTICE_PART_QUESTIONS - chosen.size))).forEach((q) => chosen.add(q));
  };
  addFrom(drills, drillTake - patterns.filter(isDrill).length);
  addFrom(generated, PRACTICE_PART_QUESTIONS);
  return shuffle([...chosen], rng);
}
