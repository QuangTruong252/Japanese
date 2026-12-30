import { test } from 'node:test';
import { ALL } from './catalogs-all.ts';
import assert from 'node:assert/strict';
import type { Lesson, QuestionItem } from '../types/index.ts';
import type { Drill } from '../types/drills.ts';
import { drillToQuestions } from './drills.ts';
import { partPoolSizes } from './lesson-set.ts';
import { LAST_LESSON } from './lesson-range.ts';
import { loadLessons, loadVocabMap } from './lessons.ts';
import { generateQuestions } from './questions.ts';
import { PRACTICE_PART_QUESTIONS, isSingleParticle, selectPracticeQuestions } from './lesson-set-practice.ts';

const seeded = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

const make = (id: string, targetId: string, extra: Partial<QuestionItem> = {}): QuestionItem => ({
  id, type: 'mc', lesson: 30, auxiliaryLessons: [30], targetId, prompt: 'p', options: ['a', 'b'], answer: 'a', ...extra,
});

const patterns = Array.from({ length: 6 }, (_, i) => `grammar-30-0${i + 1}`);

test('Mẫu câu lượt 10 câu phủ các mẫu khác nhau trước khi lặp mẫu', () => {
  const drills = patterns.flatMap((target, p) => [0, 1, 2].map((n) => make(`drill-d30-fill-${p}${n}-0`, target)));
  const generated = patterns.flatMap((target, p) => [0, 1].map((n) => make(`reorder-30-${p}-${n}`, target, { type: 'reorder', answer: ['a', 'b'] })));
  for (let seed = 1; seed <= 60; seed++) {
    const picked = selectPracticeQuestions([...drills, ...generated], 30, 'grammar', seeded(seed));
    assert.equal(picked.length, PRACTICE_PART_QUESTIONS);
    assert.equal(new Set(picked.map((q) => q.targetId)).size, patterns.length, `seed ${seed}`);
  }
});

test('Mẫu câu khi có nhiều mẫu hơn 10 câu: mỗi câu một mẫu khác nhau', () => {
  const targets = Array.from({ length: 14 }, (_, i) => `grammar-30-${String(i + 1).padStart(2, '0')}`);
  const drills = targets.flatMap((target, p) => [0, 1].map((n) => make(`drill-d30-fill-${p}${n}-0`, target)));
  for (let seed = 1; seed <= 30; seed++) {
    const picked = selectPracticeQuestions(drills, 30, 'grammar', seeded(seed));
    assert.equal(new Set(picked.map((q) => q.targetId)).size, PRACTICE_PART_QUESTIONS, `seed ${seed}`);
  }
});

test('Mẫu câu: câu chưa gặp luôn được chọn trước câu đã gặp khi có lịch sử', () => {
  const drills = Array.from({ length: 14 }, (_, i) => make(`drill-d30-fill-${i}-0`, 'grammar-30-01'));
  const seen = new Set(drills.slice(0, 8).map((q) => q.id));
  const unseen = drills.slice(8).map((q) => q.id);
  for (let seed = 1; seed <= 20; seed++) {
    const picked = new Set(selectPracticeQuestions(drills, 30, 'grammar', seeded(seed), seen).map((q) => q.id));
    assert.ok(unseen.every((id) => picked.has(id)), `seed ${seed}`);
  }
});

test('Mẫu câu: mẫu chỉ có một câu drill không bị câu nhiều ô chấm trợ từ chen mất', () => {
  const particleDrills = ['e', 'wo', 'ga', 'ni', 'de', 'to', 'kara', 'made'].map((p, i) =>
    make(`drill-d30-fill-p${i}`, `particle-${p}`, { blanks: [{ targetId: `particle-${p}` }, { targetId: 'particle-wa' }] as QuestionItem['blanks'] }));
  const generated = patterns.slice(1).flatMap((target, p) => [0, 1].map((n) => make(`reorder-30-${p}-${n}`, target, { type: 'reorder', answer: ['a', 'b'] })));
  const pool = [make('drill-d30-order-01', patterns[0]!, { type: 'reorder', answer: ['a', 'b'] }), ...particleDrills, ...generated];
  for (let seed = 1; seed <= 60; seed++) {
    const picked = selectPracticeQuestions(pool, 30, 'grammar', seeded(seed));
    assert.equal(picked.length, PRACTICE_PART_QUESTIONS);
    assert.deepEqual([...new Set(picked.map((q) => q.targetId))].filter((t) => t.startsWith('grammar-')).sort(), patterns, `seed ${seed}`);
  }
});

test('Mẫu câu trên dữ liệu thật: mỗi lượt phủ mọi mẫu có câu của bài', async () => {
  const numbers = Array.from({ length: LAST_LESSON }, (_, i) => i + 1);
  const pool = generateQuestions(await loadLessons(numbers), await loadVocabMap(numbers), ALL.drills.items);
  for (const n of numbers) {
    const mine = pool.filter((q) => q.lesson === n);
    const prefix = `grammar-${String(n).padStart(2, '0')}-`;
    const own = (questions: QuestionItem[]) => [...new Set(questions.map((q) => q.targetId).filter((t) => t.startsWith(prefix)))].sort();
    const reachable = own(Array.from({ length: 12 }, (_, i) => selectPracticeQuestions(mine, n, 'grammar', seeded(i + 100))).flat());
    const size = Math.min(PRACTICE_PART_QUESTIONS, partPoolSizes(n, mine).grammar);
    for (let seed = 1; seed <= 12; seed++) {
      const picked = selectPracticeQuestions(mine, n, 'grammar', seeded(seed));
      assert.equal(picked.length, size, `bài ${n} seed ${seed}`);
      assert.deepEqual(own(picked), reachable, `bài ${n} seed ${seed}`);
    }
  }
});

const lesson = (grammarIds: string[]): Lesson => ({ number: 30, grammar: grammarIds.map((id) => ({ id })) }) as unknown as Lesson;
const base = { lesson: 30, vocabIds: [], origin: 'new' as const };
const speaker = (jp: string) => ({ speaker: 'mai', jp, vi: '' });

test('drill N4 có đáp án không phải trợ từ vào phần Mẫu câu và mọi mẫu của bài hỏi được', () => {
  const ids = ['g1', 'g2', 'g3', 'g4'];
  const drills: Drill[] = ids.flatMap((g, i): Drill[] => [
    { ...base, id: `d30-fill-${i}1`, kind: 'fill', grammarIds: [g], lines: [speaker('{0}')], blanks: [{ choices: ['みます', 'みました'], answer: 'みます' }] },
    { ...base, id: `d30-order-${i}1`, kind: 'order', grammarIds: [g], jp: 'abc', vi: '', blocks: ['a', 'b', 'c'] },
  ]);
  const pool = drills.flatMap((d) => drillToQuestions(d, lesson(ids), seeded(1)));
  assert.ok(pool.every((q) => q.targetId.startsWith('grammar-30-') && !isSingleParticle(q)));
  assert.equal(partPoolSizes(30, pool).grammar, 8);
  assert.equal(partPoolSizes(30, pool).particles, 0);
  const reached = new Set<string>();
  for (let seed = 1; seed <= 10; seed++) selectPracticeQuestions(pool, 30, 'grammar', seeded(seed)).forEach((q) => reached.add(q.targetId));
  assert.deepEqual([...reached].sort(), ['grammar-30-01', 'grammar-30-02', 'grammar-30-03', 'grammar-30-04']);
});

test('câu điền đáp án là trợ từ đơn chuyển sang phần Trợ từ, không vào Mẫu câu', () => {
  const drill: Drill = { ...base, id: 'd30-fill-01', kind: 'fill', grammarIds: ['g1'], lines: [speaker('{0}')], blanks: [{ choices: ['に', 'で'], answer: 'に', cueVi: 'x' }] };
  const pool = drillToQuestions(drill, lesson(['g1']), seeded(1));
  assert.equal(pool[0]!.targetId, 'particle-ni');
  assert.equal(partPoolSizes(30, pool).grammar, 0);
  assert.equal(partPoolSizes(30, pool).particles, 1);
});
