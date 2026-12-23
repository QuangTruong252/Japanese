import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHECKPOINT_PASS_RATIO,
  getLessonCompletionState,
  isCheckpointPassed,
  resolveLessonNextStep,
} from './lesson-progress.ts';
import { LAST_LESSON } from './lesson-range.ts';

test('isCheckpointPassed kiểm tra đúng ngưỡng 80% và các biên', () => {
  assert.equal(CHECKPOINT_PASS_RATIO, 0.8);
  assert.equal(isCheckpointPassed(undefined), false);
  assert.equal(isCheckpointPassed({ correct: 0, total: 0 }), false);
  assert.equal(isCheckpointPassed({ correct: 7, total: 10 }), false);
  assert.equal(isCheckpointPassed({ correct: 8, total: 10 }), true);
  assert.equal(isCheckpointPassed({ correct: 10, total: 10 }), true);
});

test('getLessonCompletionState trả về completed khi <= learnedThroughLesson', () => {
  assert.equal(
    getLessonCompletionState({
      lesson: 3,
      vocabLearned: 0,
      vocabTotal: 20,
      practiceDone: 0,
      learnedThroughLesson: 3,
    }),
    'completed',
  );
  assert.equal(
    getLessonCompletionState({
      lesson: 2,
      vocabLearned: 0,
      vocabTotal: 0,
      practiceDone: 0,
      learnedThroughLesson: 3,
    }),
    'completed',
  );
});

test('getLessonCompletionState trả về completed khi đủ từ vựng và qua chốt bài', () => {
  assert.equal(
    getLessonCompletionState({
      lesson: 5,
      vocabLearned: 20,
      vocabTotal: 20,
      practiceDone: 6,
      checkpointScore: { correct: 8, total: 10 },
      learnedThroughLesson: 0,
    }),
    'completed',
  );
});

test('getLessonCompletionState trả về awaiting-checkpoint khi đủ từ vựng nhưng chưa qua chốt bài', () => {
  assert.equal(
    getLessonCompletionState({
      lesson: 5,
      vocabLearned: 20,
      vocabTotal: 20,
      practiceDone: 6,
      checkpointScore: undefined,
      learnedThroughLesson: 0,
    }),
    'awaiting-checkpoint',
  );
  assert.equal(
    getLessonCompletionState({
      lesson: 5,
      vocabLearned: 25,
      vocabTotal: 20,
      practiceDone: 6,
      checkpointScore: { correct: 7, total: 10 },
      learnedThroughLesson: 0,
    }),
    'awaiting-checkpoint',
  );
});

test('getLessonCompletionState trả về in-progress khi mới học dở từ vựng, bài tập hoặc đã thử chốt bài', () => {
  assert.equal(
    getLessonCompletionState({
      lesson: 5,
      vocabLearned: 1,
      vocabTotal: 20,
      practiceDone: 0,
      learnedThroughLesson: 0,
    }),
    'in-progress',
  );
  assert.equal(
    getLessonCompletionState({
      lesson: 5,
      vocabLearned: 0,
      vocabTotal: 20,
      practiceDone: 2,
      learnedThroughLesson: 0,
    }),
    'in-progress',
  );
  assert.equal(
    getLessonCompletionState({
      lesson: 5,
      vocabLearned: 0,
      vocabTotal: 20,
      practiceDone: 0,
      checkpointScore: { correct: 5, total: 10 },
      learnedThroughLesson: 0,
    }),
    'in-progress',
  );
});

test('getLessonCompletionState trả về not-started khi chưa có hoạt động nào', () => {
  assert.equal(
    getLessonCompletionState({
      lesson: 5,
      vocabLearned: 0,
      vocabTotal: 20,
      practiceDone: 0,
      learnedThroughLesson: 0,
    }),
    'not-started',
  );
  assert.equal(
    getLessonCompletionState({
      lesson: 5,
      vocabLearned: 0,
      vocabTotal: 0,
      practiceDone: 0,
      learnedThroughLesson: 0,
    }),
    'not-started',
  );
});

test('resolveLessonNextStep ưu tiên nháp từ vựng khi có vocabDraft', () => {
  assert.deepEqual(
    resolveLessonNextStep({
      lessonNum: 4,
      vocabDraft: { currentWordIndex: 5, totalWords: 20, resumeHref: '/hoc/4/tu-vung?resume=1' },
      learnedCount: 10,
      totalVocab: 20,
      practiceDone: 2,
      practiceTotal: 6,
      checkpointScore: { correct: 9, total: 10 },
    }),
    {
      kicker: '/ Tiếp theo /',
      ctaText: 'Tiếp tục từ vựng (5/20)',
      href: '/hoc/4/tu-vung?resume=1',
    },
  );
});

test('resolveLessonNextStep bước 1: từ vựng chưa bắt đầu hoặc đang học dở', () => {
  assert.deepEqual(
    resolveLessonNextStep({
      lessonNum: 2,
      learnedCount: 0,
      totalVocab: 20,
      practiceDone: 0,
      practiceTotal: 6,
    }),
    {
      kicker: '/ Bước 1 · Từ vựng /',
      ctaText: 'Học từ vựng',
      href: '/hoc/2/tu-vung',
    },
  );

  assert.deepEqual(
    resolveLessonNextStep({
      lessonNum: 2,
      learnedCount: 7,
      totalVocab: 20,
      practiceDone: 0,
      practiceTotal: 6,
    }),
    {
      kicker: '/ Bước 1 · Từ vựng /',
      ctaText: 'Tiếp tục học từ vựng (7/20)',
      href: '/hoc/2/tu-vung',
    },
  );
});

test('resolveLessonNextStep bước 2: bài tập khi đã đủ từ vựng', () => {
  assert.deepEqual(
    resolveLessonNextStep({
      lessonNum: 3,
      learnedCount: 20,
      totalVocab: 20,
      practiceDone: 0,
      practiceTotal: 6,
    }),
    {
      kicker: '/ Bước 2 · Bài tập /',
      ctaText: 'Làm Bài tập bài 3',
      href: '/hoc/3/bai-tap',
    },
  );

  assert.deepEqual(
    resolveLessonNextStep({
      lessonNum: 3,
      learnedCount: 20,
      totalVocab: 20,
      practiceDone: 4,
      practiceTotal: 6,
    }),
    {
      kicker: '/ Bước 2 · Bài tập /',
      ctaText: 'Tiếp tục bài tập (4/6)',
      href: '/hoc/3/bai-tap',
    },
  );
});

test('resolveLessonNextStep bước 3: kiểm tra chốt bài khi chưa làm hoặc chưa đạt', () => {
  assert.deepEqual(
    resolveLessonNextStep({
      lessonNum: 6,
      learnedCount: 20,
      totalVocab: 20,
      practiceDone: 6,
      practiceTotal: 6,
    }),
    {
      kicker: '/ Bước 3 · Chốt bài /',
      ctaText: 'Kiểm tra chốt bài',
      href: '/hoc/6/bai-tap',
    },
  );

  assert.deepEqual(
    resolveLessonNextStep({
      lessonNum: 6,
      learnedCount: 20,
      totalVocab: 20,
      practiceDone: 6,
      practiceTotal: 6,
      checkpointScore: { correct: 6, total: 10 },
    }),
    {
      kicker: '/ Bước 3 · Chốt bài /',
      ctaText: 'Làm lại kiểm tra chốt bài',
      href: '/hoc/6/bai-tap',
    },
  );
});

test('resolveLessonNextStep hoàn thành: sang bài kế tiếp hoặc ôn lại ở bài cuối', () => {
  assert.deepEqual(
    resolveLessonNextStep({
      lessonNum: 10,
      learnedCount: 20,
      totalVocab: 20,
      practiceDone: 6,
      practiceTotal: 6,
      checkpointScore: { correct: 8, total: 10 },
    }),
    {
      kicker: '/ Hoàn thành /',
      ctaText: 'Sang Bài 11',
      href: '/hoc/11',
    },
  );

  assert.deepEqual(
    resolveLessonNextStep({
      lessonNum: LAST_LESSON,
      learnedCount: 20,
      totalVocab: 20,
      practiceDone: 6,
      practiceTotal: 6,
      checkpointScore: { correct: 10, total: 10 },
    }),
    {
      kicker: '/ Hoàn thành /',
      ctaText: 'Ôn lại bài này',
      href: `/hoc/${LAST_LESSON}/tu-vung`,
    },
  );
});
