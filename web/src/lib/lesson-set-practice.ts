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
  const chosenDrills = preferNewTargets(drills, new Set()).slice(0, drillTake);
  const covered = new Set(chosenDrills.map((q) => q.targetId));
  const chosen = [...chosenDrills, ...preferNewTargets(generated, covered).slice(0, PRACTICE_PART_QUESTIONS - drillTake)];
  return shuffle(chosen, rng);
}
