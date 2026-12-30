import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PracticeConfig, QuestionItem } from '../types/index.ts';
import type { Drill } from '../types/drills.ts';
import { filterExercises } from './filter.ts';
import { drillToQuestions } from './drills.ts';
import { buildSession } from './practice.ts';
import { partCounts, partPoolSizes } from './lesson-set.ts';
import { selectPracticeQuestions, type PracticePart } from './lesson-set-practice.ts';
import { collectTargetIds } from './review-queue.ts';
import { availableTestCounts, buildTest } from './week0.ts';
import { taskQuestions } from './week0-launch.ts';

const make = (id: string, lesson: number, targetId: string, extra: Partial<QuestionItem> = {}): QuestionItem => ({
  id, type: 'mc', lesson, auxiliaryLessons: [lesson], targetId, prompt: 'p', options: ['a', 'b'], answer: 'a', ...extra,
});

const practiceDrills = Array.from({ length: 8 }, (_, i) => make(`drill-d03-fill-0${i}-0`, 3, `grammar-03-0${(i % 4) + 1}`));
const checkpointDrills = [
  make('drill-d03-check-01-0', 3, 'grammar-03-01', { use: 'checkpoint' }),
  make('drill-d03-check-02-0', 3, 'grammar-03-05', { use: 'checkpoint' }),
  make('drill-d03-check-03', 3, 'grammar-03-06', { use: 'checkpoint', type: 'reorder', options: ['a', 'b', 'c'], answer: ['a', 'b', 'c'] }),
];
const words = Array.from({ length: 12 }, (_, i) => make(`mc-mean-w${i}`, 3, `vocab-03-${i}`));
const pool = [...words, ...practiceDrills, ...checkpointDrills];
const withoutCheckpoint = pool.filter((q) => q.use !== 'checkpoint');
const checkpointIds = new Set(checkpointDrills.map((q) => q.id));

const lessonConfig = (selectedTypes: PracticeConfig['selectedTypes'], extra: Partial<PracticeConfig> = {}): PracticeConfig => ({
  mode: 'lesson', lessons: [3], maxLearnedLesson: 3, selectedTypes, questionCount: 100, ...extra,
});

test('drillToQuestions chuyển use sang mọi loại câu, mục thường không có use', () => {
  const lesson = { number: 3, grammar: [{ id: 'g' }] } as never;
  const base = { lesson: 3, grammarIds: ['g'], vocabIds: [], origin: 'reuse' as const };
  const line = { speaker: 'mai', jp: 'x{0}', vi: '' };
  const drills: Drill[] = [
    { ...base, id: 'd03-fill-01', kind: 'fill', lines: [line], blanks: [{ choices: ['a', 'b'], answer: 'a' }] },
    { ...base, id: 'd03-fill-02', kind: 'fill', lines: [line], blanks: [{ choices: ['a', 'b'], answer: 'a' }, { choices: ['a', 'b'], answer: 'b' }] },
    { ...base, id: 'd03-match-01', kind: 'match', pairs: [{ q: line, a: line }] },
    { ...base, id: 'd03-order-01', kind: 'order', jp: 'ab', vi: '', blocks: ['a', 'b'] },
    { ...base, id: 'd03-read-01', kind: 'reading', jp: '一', target: '一', answer: 'いち', distractors: ['に', 'さん'], vi: '' },
  ];
  for (const drill of drills) {
    for (const q of drillToQuestions({ ...drill, use: 'checkpoint' }, lesson)) assert.equal(q.use, 'checkpoint', q.id);
    for (const q of drillToQuestions(drill, lesson)) assert.equal('use' in q, false, q.id);
  }
});

test('filterExercises bỏ câu chốt ở chế độ bài, đến hạn kể cả đường dự phòng, và khi chọn phần Mẫu câu', () => {
  const types: PracticeConfig['selectedTypes'] = ['mc', 'cloze', 'reorder', 'matching'];
  const targets = new Set(pool.map((q) => q.targetId));
  const configs: [PracticeConfig, Set<string> | undefined][] = [
    [lessonConfig(types), undefined],
    [lessonConfig(types, { lessonSet: { lesson: 3, part: 'grammar' } }), undefined],
    [lessonConfig(types, { lessonSet: { lesson: 3, part: 'particles' } }), undefined],
    [lessonConfig(types, { mode: 'due' }), targets],
  ];
  for (const [config, due] of configs) {
    const { eligibleQuestions } = filterExercises(pool, config, new Set(), due);
    assert.ok(eligibleQuestions.length > 0);
    assert.deepEqual(eligibleQuestions.filter((q) => checkpointIds.has(q.id)), [], JSON.stringify(config.lessonSet ?? config.mode));
    assert.deepEqual(buildSession(pool, config, new Set(), due).questions.filter((q) => checkpointIds.has(q.id)), []);
  }
});

test('điểm yếu, ôn đến hạn và Mẫu câu lẻ không nhận câu chốt dù targetId trùng mục tiêu đang yếu', () => {
  const due = new Set(['grammar-03-05', 'grammar-03-06']);
  const { eligibleQuestions } = filterExercises(pool, lessonConfig(['mc', 'reorder'], { mode: 'due' }), new Set(), due);
  assert.deepEqual(eligibleQuestions, []);
});

test('từng phần luyện (vocab, particles, conjugation, grammar) không chọn câu chốt', () => {
  const parts: PracticePart[] = ['vocab', 'particles', 'conjugation', 'grammar'];
  for (const part of parts) {
    for (let run = 0; run < 20; run++) {
      const picked = selectPracticeQuestions(pool, 3, part, Math.random, new Set());
      assert.deepEqual(picked.filter((q) => checkpointIds.has(q.id)), [], part);
    }
  }
});

test('số câu phần (partCounts, partPoolSizes) không đổi khi thêm câu chốt vào kho', () => {
  assert.deepEqual(partCounts(3, pool), partCounts(3, withoutCheckpoint));
  assert.deepEqual(partPoolSizes(3, pool), partPoolSizes(3, withoutCheckpoint));
  assert.equal(partPoolSizes(3, pool).grammar, 8);
});

test('Tuần 0 không lấy câu chốt: bài kiểm tra, số câu khả dụng và việc ngữ pháp', () => {
  const week0Pool = [
    ...Array.from({ length: 9 }, (_, i) => make(`drill-d0${i + 1}-fill-01-0`, i + 1, `grammar-0${i + 1}-01`)),
    ...Array.from({ length: 9 }, (_, i) => make(`drill-d0${i + 1}-check-01-0`, i + 1, `grammar-0${i + 1}-09`, { use: 'checkpoint' })),
    ...Array.from({ length: 9 }, (_, i) => make(`drill-d0${i + 1}-read-01`, i + 1, `grammar-0${i + 1}-02`, { use: 'checkpoint' })),
  ];
  const own = week0Pool.filter((q) => q.use !== 'checkpoint');
  assert.deepEqual(availableTestCounts({ pool: week0Pool, hasVoice: false }), availableTestCounts({ pool: own, hasVoice: false }));
  assert.equal(availableTestCounts({ pool: week0Pool, hasVoice: false }).reading, 0);
  const built = buildTest({ pool: week0Pool, ratings: {}, hasVoice: false });
  assert.ok(built.questions.length > 0);
  assert.ok(built.questions.every((q) => q.use !== 'checkpoint'));
  const task = { id: 'g-3', kind: 'grammar' as const, lesson: 3, targetIds: ['grammar-03-09'], minutes: 5 };
  assert.ok(taskQuestions(task, week0Pool).every((q) => q.use !== 'checkpoint'));
  assert.deepEqual(taskQuestions({ id: 'r-3', kind: 'reading', lesson: 3, targetIds: [], minutes: 5 }, week0Pool), []);
});

test('collectTargetIds không gợi ý mục mới chỉ có trong câu chốt', () => {
  assert.deepEqual(collectTargetIds(pool), collectTargetIds(withoutCheckpoint));
  assert.ok(!collectTargetIds(pool).includes('grammar-03-05'));
});
