import { test } from 'node:test';
import { ALL } from './catalogs-all.ts';
import assert from 'node:assert/strict';
import type { QuestionItem } from '../types/index.ts';
import {
  CHECKPOINT_PASS_RATIO,
  CHECKPOINT_QUESTION_COUNT,
  checkpointConfig,
  isCheckpointPassed,
  selectCheckpointQuestions,
  showsPace,
} from './checkpoint.ts';
import { isDrill } from './drills.ts';
import { AVAILABLE_LESSONS, loadLessons, loadVocabMap } from './lessons.ts';
import { summarizeSession } from './practice.ts';
import { generateQuestions } from './questions.ts';
import { LAST_LESSON } from './lesson-range.ts';

const lessons = await loadLessons([...AVAILABLE_LESSONS]);
const pool = generateQuestions(lessons, await loadVocabMap([...AVAILABLE_LESSONS]), ALL.drills.items);

const isVocabGroup = (q: QuestionItem): boolean =>
  !isDrill(q) && q.type === 'mc';

const isGrammarGroup = (q: QuestionItem): boolean =>
  (isDrill(q) && q.type !== 'matching') || q.type === 'cloze' || q.type === 'reorder';

const makeMc = (id: string, lesson = 1): QuestionItem => ({
  id,
  type: 'mc',
  lesson,
  auxiliaryLessons: [lesson],
  targetId: `vocab-01-${id}`,
  prompt: 'test',
  options: ['a', 'b', 'c', 'd'],
  answer: 'a',
});

const makeCloze = (id: string, lesson = 1): QuestionItem => ({
  id,
  type: 'cloze',
  lesson,
  auxiliaryLessons: [lesson],
  targetId: `grammar-01-${id}`,
  prompt: 'test ___',
  answer: 'a',
});

test('checkpointConfig trả về cấu hình đúng cho kiểm tra chốt bài', () => {
  const cfg = checkpointConfig(5);
  assert.equal(cfg.mode, 'lesson');
  assert.deepEqual(cfg.lessons, [5]);
  assert.equal(cfg.maxLearnedLesson, 5);
  assert.deepEqual(cfg.selectedTypes, ['mc', 'cloze', 'reorder']);
  assert.equal(cfg.questionCount, CHECKPOINT_QUESTION_COUNT);
  assert.deepEqual(cfg.lessonSet, { lesson: 5, part: 'checkpoint' });
});

test('isCheckpointPassed yêu cầu từ 80% trở lên và kiểm tra biên hợp lệ', () => {
  assert.equal(CHECKPOINT_PASS_RATIO, 0.8);
  assert.equal(isCheckpointPassed(undefined), false);
  assert.equal(isCheckpointPassed({ correct: 0, total: 0 }), false);
  assert.equal(isCheckpointPassed({ correct: 9, total: 12 }), false);
  assert.equal(isCheckpointPassed({ correct: 10, total: 12 }), true);
  assert.equal(isCheckpointPassed({ correct: 12, total: 12 }), true);
  assert.equal(isCheckpointPassed({ correct: 13, total: 12 }), false);
  assert.equal(isCheckpointPassed({ correct: -1, total: 12 }), false);
  assert.equal(isCheckpointPassed({ correct: 9.5, total: 10 }), false);
});

test('selectCheckpointQuestions chọn đúng 12 câu cân bằng 5 từ vựng / 7 ngữ pháp trên mọi bài', () => {
  for (let lesson = 1; lesson <= LAST_LESSON; lesson++) {
    const picked = selectCheckpointQuestions(pool, lesson, () => 0.42);
    assert.equal(picked.length, CHECKPOINT_QUESTION_COUNT, `Bài ${lesson} phải đủ 12 câu`);
    assert.ok(picked.every((q) => q.lesson === lesson));
    assert.ok(picked.every((q) => q.type !== 'matching'), `Bài ${lesson} không được chứa matching`);

    const ids = new Set(picked.map((q) => q.id));
    assert.equal(ids.size, CHECKPOINT_QUESTION_COUNT);

    const vocabCount = picked.filter(isVocabGroup).length;
    const grammarCount = picked.filter(isGrammarGroup).length;
    assert.equal(vocabCount, 5);
    assert.equal(grammarCount, 7);
  }
});

test('selectCheckpointQuestions bù chéo cả 2 chiều và khử trùng trước khi cắt', () => {
  const synthGrammarShort: QuestionItem[] = [
    ...Array.from({ length: 12 }, (_, i) => makeMc(`v-${i + 1}`)),
    makeCloze('g-1'),
    makeCloze('g-2'),
  ];
  const pickedFromVocab = selectCheckpointQuestions(synthGrammarShort, 1, () => 0.25);
  assert.equal(pickedFromVocab.length, CHECKPOINT_QUESTION_COUNT);
  assert.equal(pickedFromVocab.filter(isVocabGroup).length, 10);
  assert.equal(pickedFromVocab.filter(isGrammarGroup).length, 2);

  const synthDupBeforeLimit: QuestionItem[] = [
    ...Array.from({ length: 12 }, () => makeMc('v-dup')),
    ...Array.from({ length: 11 }, (_, i) => makeMc(`v-${i + 1}`)),
  ];
  const pickedDup = selectCheckpointQuestions(synthDupBeforeLimit, 1, () => 0.99999);
  assert.equal(pickedDup.length, CHECKPOINT_QUESTION_COUNT);
  assert.equal(new Set(pickedDup.map((q) => q.id)).size, CHECKPOINT_QUESTION_COUNT);
});

test('chấm điểm checkpoint qua summarizeSession đúng 12 đơn vị', () => {
  const picked = selectCheckpointQuestions(pool, 2, () => 0.42);
  const results = picked.map((q, idx) => ({
    targetId: q.targetId,
    targetType: 'vocab' as const,
    isCorrect: idx < 10,
    elapsedMs: 1000,
    usedHint: false,
    questionId: q.id,
  }));
  const session = summarizeSession(checkpointConfig(2), results, 60);
  assert.equal(session.totalQuestions, 12);
  assert.equal(session.correctCount, 10);
  assert.equal(isCheckpointPassed({ correct: session.correctCount, total: session.totalQuestions }), true);
});

test('selectCheckpointQuestions bù chéo khi một nhóm thiếu và không trùng câu', () => {
  const synthetic: QuestionItem[] = [
    makeMc('v-1'),
    makeMc('v-2'),
    makeMc('v-1'),
    ...Array.from({ length: 12 }, (_, i) => makeCloze(`g-${i + 1}`)),
  ];

  const picked = selectCheckpointQuestions(synthetic, 1, () => 0.25);
  assert.equal(picked.length, CHECKPOINT_QUESTION_COUNT);
  assert.equal(new Set(picked.map((q) => q.id)).size, CHECKPOINT_QUESTION_COUNT);
  assert.equal(picked.filter(isVocabGroup).length, 2);
  assert.equal(picked.filter(isGrammarGroup).length, 10);
});

test('showsPace chỉ cho phiên chốt bài và bài tập tổng hợp', () => {
  assert.equal(showsPace({ lessonSet: { lesson: 3, part: 'checkpoint' } }, false), true);
  assert.equal(showsPace(undefined, false), true);
  assert.equal(showsPace({}, false), true);
  assert.equal(showsPace({ lessonSet: { lesson: 3, part: 'vocab' } }, false), false);
  assert.equal(showsPace({ source: 'tuan-0-test' }, false), false);
  assert.equal(showsPace({ source: 'tuan-0' }, false), false);
  assert.equal(showsPace({ source: 'weak-points' }, false), false);
  assert.equal(showsPace({}, true), false);
});

const seeded = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

const makeCheck = (id: string, targetId: string, extra: Partial<QuestionItem> = {}): QuestionItem => ({
  ...makeCloze(id), id: `drill-d01-${id}`, targetId, use: 'checkpoint', ...extra,
});

test('5 câu từ vựng của bài chốt không lấy hai chiều của cùng một từ', () => {
  const twoWays = Array.from({ length: 10 }, (_, w) => [
    { ...makeMc(`mc-mean-w${w}`), targetId: `vocab-01-${w}` },
    { ...makeMc(`mc-vi-jp-w${w}`), targetId: `vocab-01-${w}` },
  ]).flat();
  const grammar = Array.from({ length: 10 }, (_, i) => makeCloze(`g-${i}`));
  for (let seed = 1; seed <= 40; seed++) {
    const vocab = selectCheckpointQuestions([...twoWays, ...grammar], 1, seeded(seed)).filter(isVocabGroup);
    assert.equal(vocab.length, 5);
    assert.equal(new Set(vocab.map((q) => q.targetId)).size, 5, `seed ${seed}`);
  }
  for (let lesson = 1; lesson <= LAST_LESSON; lesson++) {
    const vocab = selectCheckpointQuestions(pool, lesson, seeded(lesson)).filter(isVocabGroup);
    assert.equal(new Set(vocab.map((q) => q.targetId)).size, vocab.length, `bài ${lesson}`);
  }
});

test('bài có kho chốt: 2 trong 7 câu ngữ pháp lấy từ kho đó, hai mục tiêu khác nhau, còn lại câu thường', () => {
  const ordinary = [...Array.from({ length: 8 }, (_, i) => makeMc(`v-${i}`)), ...Array.from({ length: 12 }, (_, i) => makeCloze(`g-${i}`))];
  const kept = [makeCheck('check-01', 'grammar-01-A'), makeCheck('check-02', 'grammar-01-A'), makeCheck('check-03', 'grammar-01-B')];
  for (let seed = 1; seed <= 40; seed++) {
    const picked = selectCheckpointQuestions([...ordinary, ...kept], 1, seeded(seed));
    const dedicated = picked.filter((q) => q.use === 'checkpoint');
    assert.equal(picked.length, CHECKPOINT_QUESTION_COUNT);
    assert.equal(dedicated.length, 2, `seed ${seed}`);
    assert.deepEqual(dedicated.map((q) => q.targetId).sort(), ['grammar-01-A', 'grammar-01-B']);
    assert.equal(picked.filter(isVocabGroup).length, 5);
    assert.equal(picked.filter(isGrammarGroup).length, 7);
    assert.equal(picked.filter((q) => isGrammarGroup(q) && q.use !== 'checkpoint').length, 5);
  }
});

test('kho chốt thiếu thì bù bằng câu cũ; kho chốt không dùng được thì như chưa có kho', () => {
  const ordinary = [...Array.from({ length: 8 }, (_, i) => makeMc(`v-${i}`)), ...Array.from({ length: 12 }, (_, i) => makeCloze(`g-${i}`))];
  const one = selectCheckpointQuestions([...ordinary, makeCheck('check-01', 'grammar-01-A')], 1, seeded(7));
  assert.equal(one.length, CHECKPOINT_QUESTION_COUNT);
  assert.equal(one.filter((q) => q.use === 'checkpoint').length, 1);
  assert.equal(one.filter(isGrammarGroup).length, 7);
  const sameTarget = selectCheckpointQuestions([...ordinary, makeCheck('check-01', 'grammar-01-A'), makeCheck('check-02', 'grammar-01-A')], 1, seeded(7));
  assert.equal(sameTarget.filter((q) => q.use === 'checkpoint').length, 2);

  const unusable = [
    makeCheck('check-other', 'grammar-02-A', { lesson: 2, auxiliaryLessons: [2] }),
    makeCheck('check-multi', 'grammar-01-B', { blanks: [{ index: 0, targetId: 'x', choices: ['a'], answer: 'a' }, { index: 1, targetId: 'x', choices: ['a'], answer: 'a' }] }),
    makeCheck('check-match', 'grammar-01-C', { type: 'matching' }),
  ];
  for (let seed = 1; seed <= 20; seed++) {
    assert.deepEqual(
      selectCheckpointQuestions([...ordinary, ...unusable], 1, seeded(seed)).map((q) => q.id),
      selectCheckpointQuestions(ordinary, 1, seeded(seed)).map((q) => q.id),
    );
  }
});

test('bài chưa có kho chốt: chọn đúng từng câu như trước khi có kho chốt, cùng rng', () => {
  const ordinary = [...Array.from({ length: 8 }, (_, i) => makeMc(`v-${i}`)), ...Array.from({ length: 12 }, (_, i) => makeCloze(`g-${i}`))];
  assert.deepEqual(
    selectCheckpointQuestions(ordinary, 1, seeded(3)).map((q) => q.id),
    ['v-0', 'v-4', 'v-6', 'g-2', 'g-9', 'g-5', 'g-10', 'g-11', 'v-2', 'g-8', 'g-3', 'v-7'],
  );
});
