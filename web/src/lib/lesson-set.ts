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
import { TRANSLATION_SENTENCES } from './translation-data.ts';
import { TRANSLATION_PART_QUESTIONS } from './lesson-set-core.ts';
import { isSingleParticle, practiceConfig, selectPracticeQuestions, type PracticePart } from './lesson-set-practice.ts';

export * from './lesson-set-core.ts';
export * from './lesson-set-practice.ts';








/** Mục nghe hiểu của bài; `catalog` chỉ để test truyền dữ liệu giả. */
export const comprehensionIdsForLesson = (lesson: number, catalog: ComprehensionCatalog = COMPREHENSION_ITEMS): string[] =>
  catalog.filter((item) => item.lesson === lesson).map((item) => item.id);

export const dictationForLesson = (lesson: number): DictationSentence[] =>
  DICTATION_SENTENCES.filter((s) => s.minimumLesson === lesson);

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

export const translationIdsForLesson = (lesson: number): string[] =>
  TRANSLATION_SENTENCES.filter((s) => s.minimumLesson === lesson).map((s) => s.id);

/** Số câu mỗi phần của bài; 0 nghĩa là bài không có dữ liệu cho phần đó. */
export function partCounts(lesson: number, pool: QuestionItem[]): Record<PracticeLessonSetPart, number> {
  const practice = (part: PracticePart) => selectPracticeQuestions(pool, lesson, part).length;
  return {
    vocab: practice('vocab'),
    particles: practice('particles'),
    conjugation: practice('conjugation'),
    grammar: practice('grammar'),
    dictation: dictationForLesson(lesson).length,
    comprehension: comprehensionIdsForLesson(lesson).length,
    translation: Math.min(TRANSLATION_PART_QUESTIONS, translationIdsForLesson(lesson).length),
    reading: readingsForLesson(lesson).length,
  };
}

/** Tổng số câu sẵn có trong kho của mỗi phần (không cắt theo giới hạn mỗi lượt). */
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
    dictation: dictationForLesson(lesson).length,
    comprehension: comprehensionIdsForLesson(lesson).length,
    translation: translationIdsForLesson(lesson).length,
    reading: readingsForLesson(lesson).length,
  };
}
