import type { ReadingGlossaryEntry } from '../types/reading.ts';
import { db } from './db.ts';
import { loadVocab } from './lessons.ts';
import { Rating } from './fsrs.ts';

export type ReadingReviewResult = 'added' | 'exists' | 'unsupported';

export interface ReadingReviewDeps {
  loadWords(lesson: number): Promise<{ id: string }[]>;
  targetId(lesson: number, wordIndex: number): string | Promise<string>;
  addIfMissing(targetId: string, lesson: number): Promise<boolean>;
}

const defaultDeps: ReadingReviewDeps = {
  loadWords: loadVocab,
  targetId: async (lesson, index) => (await import('./vocab-learning.ts')).getVocabTargetId(lesson, index),
  async addIfMissing(targetId, lesson) {
    const { saveVocabRecall } = await import('./vocab-learning.ts');
    return db.transaction('rw', db.reviewItems, db.pendingSync, async () => {
      if (await db.reviewItems.get(targetId)) return false;
      await saveVocabRecall({ targetId, lesson, grade: Rating.Again, elapsedMs: 0 });
      return true;
    });
  },
};

export async function readingReviewTargetId(
  entry: Pick<ReadingGlossaryEntry, 'vocabRef'>,
  deps: Pick<ReadingReviewDeps, 'loadWords' | 'targetId'> = defaultDeps,
): Promise<string | null> {
  const ref = entry.vocabRef;
  if (!ref) return null;
  const index = (await deps.loadWords(ref.lesson)).findIndex((word) => word.id === ref.wordId);
  return index < 0 ? null : await deps.targetId(ref.lesson, index);
}

export async function addReadingWordToReview(entry: Pick<ReadingGlossaryEntry, 'vocabRef'>, deps: ReadingReviewDeps = defaultDeps): Promise<ReadingReviewResult> {
  const targetId = await readingReviewTargetId(entry, deps);
  if (!targetId) return 'unsupported';
  return (await deps.addIfMissing(targetId, entry.vocabRef!.lesson)) ? 'added' : 'exists';
}
