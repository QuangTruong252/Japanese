import type { PracticeLessonSetPart } from '../types/index.ts';
import partIndex from '../data/part-index.json' with { type: 'json' };
import { visibleParts } from './lesson-set-core.ts';

type PartIndex = Record<string, Record<'dictation' | 'comprehension' | 'translation' | 'reading', number>>;

export const indexedPartCounts = (lesson: number): Record<PracticeLessonSetPart, number> => {
  const data = (partIndex as PartIndex)[lesson];
  return {
    vocab: 1,
    particles: 1,
    conjugation: lesson >= 4 ? 1 : 0,
    grammar: 1,
    dictation: data?.dictation ?? 0,
    comprehension: data?.comprehension ?? 0,
    translation: data?.translation ?? 0,
    reading: data?.reading ?? 0,
  };
};

export const expectedLessonPartCount = (lesson: number): number => visibleParts(indexedPartCounts(lesson)).length;
