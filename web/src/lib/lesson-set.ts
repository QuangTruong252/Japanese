import type { PracticeLessonSetPart, QuestionItem } from '../types/index.ts';
import type { ReadingPassage } from '../types/reading.ts';
import type { DictationSentence } from './dictation.ts';
import { isDrill } from './drill-kind.ts';
import { isConjugation } from './filter.ts';
import type { ComprehensionCatalog } from './comprehension.ts';
import { buildSession } from './practice.ts';
import { readingPassageLesson } from './reading.ts';
import type { TranslationSentence } from './translation-data.ts';
import { indexedPartCounts } from './lesson-parts.ts';
import { TRANSLATION_PART_QUESTIONS } from './lesson-set-core.ts';
import { isSingleParticle, practiceConfig, selectPracticeQuestions, type PracticePart } from './lesson-set-practice.ts';

export * from './lesson-set-core.ts';
export * from './lesson-parts.ts';
export * from './lesson-set-practice.ts';

export const comprehensionIdsForLesson = (lesson: number, catalog: ComprehensionCatalog): string[] =>
  catalog.filter((item) => item.lesson === lesson).map((item) => item.id);

export const dictationForLesson = (lesson: number, sentences: readonly DictationSentence[]): DictationSentence[] =>
  sentences.filter((s) => s.minimumLesson === lesson);

export const readingsForLesson = (lesson: number, passages: readonly ReadingPassage[]): ReadingPassage[] =>
  passages
    .filter((p) => readingPassageLesson(p) === lesson)
    .sort((a, b) => {
      const aMinna = a.source.kind === 'minna-dialogue' ? 0 : 1;
      const bMinna = b.source.kind === 'minna-dialogue' ? 0 : 1;
      return aMinna - bMinna || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });

export const translationIdsForLesson = (lesson: number, sentences: readonly TranslationSentence[]): string[] =>
  sentences.filter((s) => s.minimumLesson === lesson).map((s) => s.id);

const indexedDataCounts = (lesson: number, translationCap: number) => {
  const { dictation, comprehension, translation, reading } = indexedPartCounts(lesson);
  return { dictation, comprehension, translation: Math.min(translationCap, translation), reading };
};

export function partCounts(lesson: number, pool: QuestionItem[]): Record<PracticeLessonSetPart, number> {
  const practice = (part: PracticePart) => selectPracticeQuestions(pool, lesson, part).length;
  return {
    vocab: practice('vocab'),
    particles: practice('particles'),
    conjugation: practice('conjugation'),
    grammar: practice('grammar'),
    ...indexedDataCounts(lesson, TRANSLATION_PART_QUESTIONS),
  };
}

export function partPoolSizes(lesson: number, pool: QuestionItem[]): Record<PracticeLessonSetPart, number> {
  const countAll = (part: PracticePart, subset: QuestionItem[]) =>
    buildSession(subset, { ...practiceConfig(lesson, part), questionCount: Math.max(pool.length, 1) }, new Set()).questions.length;
  return {
    vocab: countAll('vocab', pool.filter((q) => !isDrill(q) && !isConjugation(q))),
    particles: countAll('particles', pool.filter(isSingleParticle)),
    conjugation: countAll('conjugation', pool.filter(isConjugation)),
    grammar: countAll(
      'grammar',
      pool.filter(
        (q) =>
          (isDrill(q) && !isSingleParticle(q)) ||
          (!isDrill(q) && !isConjugation(q) && (q.type === 'reorder' || (q.type === 'cloze' && !q.targetId.startsWith('particle-')))),
      ),
    ),
    ...indexedDataCounts(lesson, Infinity),
  };
}
