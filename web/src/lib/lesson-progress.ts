import type { PartScore } from './lesson-set-core.ts';
import { LAST_LESSON } from './lesson-range.ts';

export const CHECKPOINT_PASS_RATIO = 0.8;

/** Kiểm tra điểm bài kiểm tra chốt bài có đạt ngưỡng qua bài hay không. */
export function isCheckpointPassed(score?: PartScore): boolean {
  return Boolean(score && score.total > 0 && score.correct / score.total >= CHECKPOINT_PASS_RATIO);
}

export type LessonCompletionState = 'completed' | 'awaiting-checkpoint' | 'in-progress' | 'not-started';

/** Phân loại trạng thái hoàn thành của một bài học dựa trên từ vựng, bài tập và chốt bài. */
export function getLessonCompletionState({
  lesson,
  vocabLearned,
  vocabTotal,
  practiceDone,
  checkpointScore,
  learnedThroughLesson,
}: {
  lesson: number;
  vocabLearned: number;
  vocabTotal: number;
  practiceDone: number;
  checkpointScore?: PartScore;
  learnedThroughLesson: number;
}): LessonCompletionState {
  if (lesson <= learnedThroughLesson) return 'completed';
  if (vocabTotal > 0 && vocabLearned >= vocabTotal && isCheckpointPassed(checkpointScore)) return 'completed';
  if (vocabTotal > 0 && vocabLearned >= vocabTotal) return 'awaiting-checkpoint';
  if (vocabLearned > 0 || practiceDone > 0 || Boolean(checkpointScore)) return 'in-progress';
  return 'not-started';
}

/** Xác định bước tiếp theo (nhãn, nút CTA, đường dẫn) cho thẻ chính của màn chi tiết bài học. */
export function resolveLessonNextStep({
  lessonNum,
  vocabDraft,
  learnedCount,
  totalVocab,
  practiceDone,
  practiceTotal,
  checkpointScore,
}: {
  lessonNum: number;
  vocabDraft?: { currentWordIndex: number; totalWords: number; resumeHref: string } | null;
  learnedCount: number;
  totalVocab: number;
  practiceDone: number;
  practiceTotal: number;
  checkpointScore?: PartScore;
}): { kicker: string; ctaText: string; href: string } {
  if (vocabDraft) {
    return {
      kicker: '/ Tiếp theo /',
      ctaText: `Tiếp tục từ vựng (${vocabDraft.currentWordIndex}/${vocabDraft.totalWords})`,
      href: vocabDraft.resumeHref,
    };
  }
  if (totalVocab > 0 && learnedCount < totalVocab) {
    return {
      kicker: '/ Bước 1 · Từ vựng /',
      ctaText: learnedCount > 0 ? `Tiếp tục học từ vựng (${learnedCount}/${totalVocab})` : 'Học từ vựng',
      href: `/hoc/${lessonNum}/tu-vung`,
    };
  }
  if (practiceTotal > 0 && practiceDone < practiceTotal) {
    return {
      kicker: '/ Bước 2 · Bài tập /',
      ctaText: practiceDone > 0 ? `Tiếp tục bài tập (${practiceDone}/${practiceTotal})` : `Làm Bài tập bài ${lessonNum}`,
      href: `/hoc/${lessonNum}/bai-tap`,
    };
  }
  if (!isCheckpointPassed(checkpointScore)) {
    return {
      kicker: '/ Bước 3 · Chốt bài /',
      ctaText: checkpointScore ? 'Làm lại kiểm tra chốt bài' : 'Kiểm tra chốt bài',
      href: `/hoc/${lessonNum}/bai-tap`,
    };
  }
  return {
    kicker: '/ Hoàn thành /',
    ctaText: lessonNum < LAST_LESSON ? `Sang Bài ${lessonNum + 1}` : 'Ôn lại bài này',
    href: lessonNum < LAST_LESSON ? `/hoc/${lessonNum + 1}` : `/hoc/${lessonNum}/tu-vung`,
  };
}
