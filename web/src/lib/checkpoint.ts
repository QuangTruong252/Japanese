import type { PracticeConfig, QuestionItem } from '../types/index.ts';
import { isDrill } from './drill-kind.ts';
import { isConjugation } from './filter.ts';
import { CHECKPOINT_PART } from './lesson-set-core.ts';
import { buildSession, shuffle } from './practice.ts';

export const CHECKPOINT_QUESTION_COUNT = 12;
export const CHECKPOINT_PASS_RATIO = 0.8;

const CHECKPOINT_VOCAB_TARGET = 5;
const CHECKPOINT_GRAMMAR_TARGET = 7;

export function isCheckpointPassed(score?: { correct: number; total: number }): boolean {
  if (!score) return false;
  const { correct, total } = score;
  if (!Number.isInteger(correct) || !Number.isInteger(total)) return false;
  if (total <= 0 || correct < 0 || correct > total) return false;
  return correct / total >= CHECKPOINT_PASS_RATIO;
}

/**
 * Giây/câu chỉ so sánh được giữa phiên chốt bài và bài tập tổng hợp (không `source`, không `lessonSet`).
 * Bài kiểm tra Tuần 0, luyện điểm yếu và các phần của Bài tập bài N có độ dài và loại câu khác nhau.
 */
export function showsPace(config: Pick<PracticeConfig, 'source' | 'lessonSet'> | undefined, isDue: boolean): boolean {
  if (isDue) return false;
  if (config?.lessonSet) return config.lessonSet.part === CHECKPOINT_PART;
  return !config?.source;
}

export function checkpointConfig(lesson: number): PracticeConfig {
  return {
    mode: 'lesson',
    lessons: [lesson],
    maxLearnedLesson: lesson,
    // Loại bỏ 'matching' khỏi checkpoint để mỗi thẻ = đúng 1 điểm (12 câu = 12 điểm) và không lộ feedback từng cặp giữa phiên.
    selectedTypes: ['mc', 'cloze', 'reorder'],
    questionCount: CHECKPOINT_QUESTION_COUNT,
    lessonSet: { lesson, part: CHECKPOINT_PART },
  };
}

/**
 * Chọn tối đa 12 câu tổng hợp cho Kiểm tra chốt bài: ưu tiên 5 câu từ vựng (`mc`,
 * không phải drill) và 7 câu ngữ pháp/drill (`drill-*` không phải `matching`, `cloze`, `reorder`),
 * bù chéo nếu một nhóm thiếu, giữ duy nhất theo id rồi xáo trộn.
 */
export function selectCheckpointQuestions(
  pool: QuestionItem[],
  lesson: number,
  rng: () => number = Math.random,
): QuestionItem[] {
  const dedupePool = (items: QuestionItem[]) => {
    const seen = new Set<string>();
    const out: QuestionItem[] = [];
    for (const q of items) {
      if (seen.has(q.id)) continue;
      seen.add(q.id);
      out.push(q);
    }
    return out;
  };

  const count = Math.max(pool.length, CHECKPOINT_QUESTION_COUNT);
  const vocabConfig: PracticeConfig = {
    ...checkpointConfig(lesson),
    selectedTypes: ['mc'],
    questionCount: count,
    lessonSet: { lesson, part: 'vocab' },
  };
  const grammarConfig: PracticeConfig = {
    ...checkpointConfig(lesson),
    selectedTypes: ['mc', 'cloze', 'reorder'],
    questionCount: count,
    lessonSet: { lesson, part: 'grammar' },
  };

  // Loại câu nhiều chỗ trống và câu chia thể để checkpoint luôn giữ đúng 12 thẻ = 12 điểm.
  const isCheckpointEligible = (q: QuestionItem) => !(q.blanks && q.blanks.length > 1) && !isConjugation(q);

  const vocabCandidates = buildSession(
    dedupePool(pool.filter((q) => isCheckpointEligible(q) && !isDrill(q) && q.type === 'mc')),
    vocabConfig,
    new Set(),
    undefined,
    rng,
  ).questions;

  const grammarCandidates = buildSession(
    dedupePool(
      pool.filter(
        (q) =>
          isCheckpointEligible(q) &&
          ((isDrill(q) && q.type !== 'matching') || q.type === 'cloze' || q.type === 'reorder'),
      ),
    ),
    grammarConfig,
    new Set(),
    undefined,
    rng,
  ).questions;

  const chosen: QuestionItem[] = [];
  const seen = new Set<string>();
  const addUpTo = (items: QuestionItem[], limit: number) => {
    let added = 0;
    for (const q of items) {
      if (added >= limit) break;
      if (seen.has(q.id)) continue;
      seen.add(q.id);
      chosen.push(q);
      added++;
    }
  };

  addUpTo(vocabCandidates, CHECKPOINT_VOCAB_TARGET);
  addUpTo(grammarCandidates, CHECKPOINT_GRAMMAR_TARGET);

  if (chosen.length < CHECKPOINT_QUESTION_COUNT) {
    addUpTo(vocabCandidates, CHECKPOINT_QUESTION_COUNT - chosen.length);
  }
  if (chosen.length < CHECKPOINT_QUESTION_COUNT) {
    addUpTo(grammarCandidates, CHECKPOINT_QUESTION_COUNT - chosen.length);
  }

  return shuffle(chosen, rng);
}
