export type VocabFilter = 'all' | 'new' | 'reviewing' | 'hard';

const HARD_MIN_INCORRECT = 1;

export function vocabTargetId(lesson: number, index: number): string {
  return `vocab-${String(lesson).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`;
}

export function classifyVocab(incorrectCount: number | undefined): Exclude<VocabFilter, 'all'>[] {
  if (incorrectCount === undefined) return ['new'];
  return incorrectCount >= HARD_MIN_INCORRECT ? ['reviewing', 'hard'] : ['reviewing'];
}

export function groupVocab(lesson: number, total: number, reviews: ReadonlyMap<string, number>) {
  const indices: Record<VocabFilter, number[]> = { all: [], new: [], reviewing: [], hard: [] };
  for (let i = 0; i < total; i++) {
    indices.all.push(i);
    for (const g of classifyVocab(reviews.get(vocabTargetId(lesson, i)))) indices[g].push(i);
  }
  const counts = {
    all: indices.all.length,
    new: indices.new.length,
    reviewing: indices.reviewing.length,
    hard: indices.hard.length,
  } satisfies Record<VocabFilter, number>;
  return { counts, indices };
}

export function filterVocab<T>(words: readonly T[], indices: readonly number[]): T[] {
  return indices.map((i) => words[i]);
}
