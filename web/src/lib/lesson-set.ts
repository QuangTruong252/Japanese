import type { LessonSetPart, LessonSetRef, PracticeConfig, PracticeSession, QuestionItem } from '../types/index.ts';
import type { ReadingPassage, ReadingSession } from '../types/reading.ts';
import { DICTATION_SENTENCES, type DictationSentence } from './dictation.ts';
import type { DictationSession } from './dictation-session.ts';
import { isDrill } from './drills.ts';
import { COMPREHENSION_ITEMS } from './comprehension-data.ts';
import type { ComprehensionCatalog } from './comprehension.ts';
import type { ComprehensionSession } from './comprehension-session.ts';
import { buildSession, shuffle } from './practice.ts';
import { READING_PASSAGES } from './reading-data.ts';
import { TRANSLATION_SENTENCES } from './translation-data.ts';
import type { TranslationSession } from './translation-session.ts';

export interface LessonSetPartInfo {
  part: LessonSetPart;
  title: string;
}

/** Thứ tự cũng là thứ tự "Tiếp theo". */
export const LESSON_SET_PARTS: readonly LessonSetPartInfo[] = [
  { part: 'vocab', title: 'Từ vựng' },
  { part: 'grammar', title: 'Trợ từ & câu' },
  { part: 'dictation', title: 'Nghe chép' },
  { part: 'comprehension', title: 'Nghe hiểu' },
  { part: 'translation', title: 'Dịch câu' },
  { part: 'reading', title: 'Đọc hiểu' },
];

export const PRACTICE_PART_QUESTIONS = 10;
export const TRANSLATION_PART_QUESTIONS = 5;

const PART_NAMES = LESSON_SET_PARTS.map((p) => p.part);

export const lessonSetHref = (lesson: number): string => `/hoc/${lesson}/bai-tap`;

/** Bản ghi từ backup hay đồng bộ có thể sai hình dạng; trả null thay vì tin. */
export function parseLessonSet(raw: unknown): LessonSetRef | null {
  if (!raw || typeof raw !== 'object') return null;
  const { lesson, part } = raw as LessonSetRef;
  return Number.isInteger(lesson) && lesson >= 1 && lesson <= 25 && PART_NAMES.includes(part) ? { lesson, part } : null;
}

const PRACTICE_TYPES = {
  vocab: ['mc', 'matching'],
  // mc, matching, reorder còn dùng cho câu drill kiểu sách; câu mc/matching từ vựng bị loại ở bước chọn.
  grammar: ['cloze', 'reorder', 'mc', 'matching'],
} as const;

/** Khi bài có đủ câu kiểu sách, ít nhất chừng này câu trong phần "Trợ từ & câu" là câu kiểu sách. */
export const MIN_DRILL_QUESTIONS = 6;

export function practiceConfig(lesson: number, part: 'vocab' | 'grammar'): PracticeConfig {
  return {
    mode: 'lesson',
    lessons: [lesson],
    maxLearnedLesson: lesson,
    selectedTypes: [...PRACTICE_TYPES[part]],
    questionCount: PRACTICE_PART_QUESTIONS,
    lessonSet: { lesson, part },
  };
}

/**
 * Không có dạng nghe nên không cần giọng đọc: tập khóa âm thanh rỗng.
 * Từ vựng không lấy câu `drill-*`; "Trợ từ & câu" lấy tối thiểu MIN_DRILL_QUESTIONS câu drill khi bài có đủ,
 * phần còn lại là câu cloze/reorder tự sinh (hoặc thêm drill khi câu tự sinh không đủ lấp chỗ).
 */
export function selectPracticeQuestions(pool: QuestionItem[], lesson: number, part: 'vocab' | 'grammar', rng: () => number = Math.random): QuestionItem[] {
  const config = practiceConfig(lesson, part);
  const pick = (questions: QuestionItem[]) => buildSession(questions, config, new Set(), undefined, rng).questions;
  if (part === 'vocab') return pick(pool.filter((q) => !isDrill(q)));
  // Câu mc/matching không phải drill là câu từ vựng, không thuộc phần này.
  const drills = pick(pool.filter(isDrill));
  const generated = pick(pool.filter((q) => !isDrill(q) && (q.type === 'cloze' || q.type === 'reorder')));
  const drillTake = Math.min(drills.length, Math.max(MIN_DRILL_QUESTIONS, PRACTICE_PART_QUESTIONS - generated.length));
  const chosen = [...drills.slice(0, drillTake), ...generated.slice(0, PRACTICE_PART_QUESTIONS - drillTake)];
  return shuffle(chosen, rng);
}

/** Mục nghe hiểu của bài; `catalog` chỉ để test truyền dữ liệu giả. */
export const comprehensionIdsForLesson = (lesson: number, catalog: ComprehensionCatalog = COMPREHENSION_ITEMS): string[] =>
  catalog.filter((item) => item.lesson === lesson).map((item) => item.id);

export const dictationForLesson = (lesson: number): DictationSentence[] => DICTATION_SENTENCES.filter((s) => s.lesson === lesson);

/** Bài đọc hội thoại của bài; các bài đọc biên soạn không gắn với một bài cụ thể. */
export const readingForLesson = (lesson: number): ReadingPassage | undefined =>
  READING_PASSAGES.find((p) => p.source.kind === 'minna-dialogue' && p.source.lesson === lesson);

export const translationIdsForLesson = (lesson: number): string[] =>
  TRANSLATION_SENTENCES.filter((s) => s.minimumLesson === lesson).map((s) => s.id);

/** Số câu mỗi phần của bài; 0 nghĩa là bài không có dữ liệu cho phần đó. */
export function partCounts(lesson: number, pool: QuestionItem[]): Record<LessonSetPart, number> {
  const practice = (part: 'vocab' | 'grammar') => selectPracticeQuestions(pool, lesson, part).length;
  return {
    vocab: practice('vocab'),
    grammar: practice('grammar'),
    dictation: dictationForLesson(lesson).length,
    comprehension: comprehensionIdsForLesson(lesson).length,
    translation: Math.min(TRANSLATION_PART_QUESTIONS, translationIdsForLesson(lesson).length),
    reading: readingForLesson(lesson) ? 1 : 0,
  };
}

export const visibleParts = (counts: Record<LessonSetPart, number>): LessonSetPart[] =>
  PART_NAMES.filter((part) => counts[part] > 0);

export interface PartScore {
  correct: number;
  total: number;
}

export interface LessonSetRecords {
  practice: readonly PracticeSession[];
  dictation: readonly DictationSession[];
  comprehension: readonly ComprehensionSession[];
  translation: readonly TranslationSession[];
  reading: readonly ReadingSession[];
}

function latest<T extends { lessonSet?: LessonSetRef }>(
  sessions: readonly T[],
  ref: LessonSetRef,
  finishedAt: (s: T) => string | undefined,
  score: (s: T) => PartScore,
): PartScore | undefined {
  let best: { at: number; s: T } | undefined;
  for (const s of sessions) {
    const at = Date.parse(finishedAt(s) ?? '');
    if (s.lessonSet?.lesson !== ref.lesson || s.lessonSet.part !== ref.part || !Number.isFinite(at)) continue;
    if (!best || at > best.at) best = { at, s };
  }
  return best && score(best.s);
}

/** Điểm của phiên hoàn thành gần nhất của phần; undefined khi chưa làm. */
export function partScore(lesson: number, part: LessonSetPart, records: LessonSetRecords): PartScore | undefined {
  const ref = { lesson, part };
  switch (part) {
    case 'vocab':
    case 'grammar':
      return latest(records.practice, ref, (s) => s.createdAt, (s) => ({ correct: s.correctCount, total: s.totalQuestions }));
    case 'dictation':
      return latest(records.dictation, ref, (s) => s.completedAt, (s) => ({ correct: s.answers.filter((a) => a.correct).length, total: s.sentences.length }));
    case 'comprehension':
      return latest(records.comprehension, ref, (s) => s.completedAt, (s) => ({ correct: s.answers.filter((a) => a.correct).length, total: s.items.length }));
    case 'translation':
      return latest(records.translation, ref, (s) => s.completedAt, (s) => ({ correct: s.answers.filter((a) => a.correct).length, total: s.items.length }));
    case 'reading':
      return latest(records.reading, ref, (s) => s.completedAt, (s) => ({ correct: s.answers.filter((a, i) => s.passage.questions[i]?.correctOptionId === a.selectedOptionId).length, total: s.passage.questions.length }));
  }
}

export function partScores(lesson: number, parts: readonly LessonSetPart[], records: LessonSetRecords): Partial<Record<LessonSetPart, PartScore>> {
  const scores: Partial<Record<LessonSetPart, PartScore>> = {};
  for (const part of parts) {
    const score = partScore(lesson, part, records);
    if (score) scores[part] = score;
  }
  return scores;
}

/** Phần chưa làm đầu tiên theo thứ tự; null khi đã làm hết. */
export const nextPart = (parts: readonly LessonSetPart[], scores: Partial<Record<LessonSetPart, PartScore>>): LessonSetPart | null =>
  parts.find((part) => !scores[part]) ?? null;

/** Phần có tỷ lệ đúng thấp nhất (hòa thì phần đứng trước); dùng khi đã làm đủ để gợi ý làm lại. */
export function weakestPart(parts: readonly LessonSetPart[], scores: Partial<Record<LessonSetPart, PartScore>>): LessonSetPart | null {
  const ratio = (part: LessonSetPart) => {
    const s = scores[part];
    return s && s.total > 0 ? s.correct / s.total : 0;
  };
  let weakest: LessonSetPart | null = null;
  for (const part of parts) {
    if (scores[part] && (weakest === null || ratio(part) < ratio(weakest))) weakest = part;
  }
  return weakest;
}
