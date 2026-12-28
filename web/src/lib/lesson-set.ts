import type { PracticeLessonSetPart, QuestionItem } from '../types/index.ts';
import type { ReadingPassage } from '../types/reading.ts';
import { DICTATION_SENTENCES, type DictationSentence } from './dictation.ts';
import { isDrill } from './drill-kind.ts';
import { isConjugation } from './filter.ts';
import { COMPREHENSION_ITEMS } from './comprehension-data.ts';
import type { ComprehensionCatalog } from './comprehension.ts';
import { buildSession } from './practice.ts';
import { READING_PASSAGES } from './reading-data.ts';
import { readingPassageLesson } from './reading.ts';
import { TRANSLATION_SENTENCES, type TranslationSentence } from './translation-data.ts';
import { TRANSLATION_PART_QUESTIONS } from './lesson-set-core.ts';
import { isSingleParticle, practiceConfig, selectPracticeQuestions, type PracticePart } from './lesson-set-practice.ts';

export * from './lesson-set-core.ts';
export * from './lesson-parts.ts';
export * from './lesson-set-practice.ts';

export const comprehensionIdsForLesson = (lesson: number, catalog: ComprehensionCatalog = COMPREHENSION_ITEMS): string[] =>
  catalog.filter((item) => item.lesson === lesson).map((item) => item.id);

export const dictationForLesson = (lesson: number, sentences: readonly DictationSentence[] = DICTATION_SENTENCES): DictationSentence[] =>
  sentences.filter((s) => s.minimumLesson === lesson);

/** Toàn bộ bài đọc gắn với bài N (hội thoại Minna đứng đầu, sau đó là đoạn văn biên soạn theo id). */
export const readingsForLesson = (lesson: number, passages: readonly ReadingPassage[] = READING_PASSAGES): ReadingPassage[] =>
  passages
    .filter((p) => readingPassageLesson(p) === lesson)
    .sort((a, b) => {
      const aMinna = a.source.kind === 'minna-dialogue' ? 0 : 1;
      const bMinna = b.source.kind === 'minna-dialogue' ? 0 : 1;
      return aMinna - bMinna || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });

/** Bài đọc đầu tiên của bài (ưu tiên hội thoại Minna). */
export const readingForLesson = (lesson: number): ReadingPassage | undefined => readingsForLesson(lesson)[0];

export interface LessonSetCatalog {
  dictation: readonly DictationSentence[];
  comprehension: ComprehensionCatalog;
  translation: readonly TranslationSentence[];
  reading: readonly ReadingPassage[];
}

export const DEFAULT_CATALOG: LessonSetCatalog = {
  dictation: DICTATION_SENTENCES,
  comprehension: COMPREHENSION_ITEMS,
  translation: TRANSLATION_SENTENCES,
  reading: READING_PASSAGES,
};

const dataCounts = (lesson: number, catalog: LessonSetCatalog, translationCap: number) => ({
  dictation: dictationForLesson(lesson, catalog.dictation).length,
  comprehension: comprehensionIdsForLesson(lesson, catalog.comprehension).length,
  translation: Math.min(translationCap, translationIdsForLesson(lesson, catalog.translation).length),
  reading: readingsForLesson(lesson, catalog.reading).length,
});

export const translationIdsForLesson = (lesson: number, sentences: readonly TranslationSentence[] = TRANSLATION_SENTENCES): string[] =>
  sentences.filter((s) => s.minimumLesson === lesson).map((s) => s.id);

export function partCounts(lesson: number, pool: QuestionItem[], catalog: LessonSetCatalog = DEFAULT_CATALOG): Record<PracticeLessonSetPart, number> {
  const practice = (part: PracticePart) => selectPracticeQuestions(pool, lesson, part).length;
  return {
    vocab: practice('vocab'),
    particles: practice('particles'),
    conjugation: practice('conjugation'),
    grammar: practice('grammar'),
    ...dataCounts(lesson, catalog, TRANSLATION_PART_QUESTIONS),
  };
}

export function partPoolSizes(lesson: number, pool: QuestionItem[], catalog: LessonSetCatalog = DEFAULT_CATALOG): Record<PracticeLessonSetPart, number> {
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
    ...dataCounts(lesson, catalog, Infinity),
  };
}
