import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { QuestionItem } from '../types/index.ts';
import type { Drill } from '../types/drills.ts';
import { drillQuestions, drillToQuestions, isDrill } from './drills.ts';
import { loadLessons } from './lessons.ts';
import { filterExercises } from './filter.ts';
import { checkOptionAnswer } from './practice.ts';
import { practiceConfig, selectPracticeQuestions } from './lesson-set.ts';

const lessons = await loadLessons([1]);
const base = { lesson: 1, grammarIds: ['mo'], vocabIds: [], origin: 'reuse' as const };
const mai = (jp: string) => ({ speaker: 'mai', jp, vi: 'vi' });

const fill: Drill = {
  ...base, id: 'd01-fill-01', kind: 'fill',
  lines: [mai('田中[たなか]さん{0} 学生[がくせい]ですか。'), { speaker: 'tanaka', jp: 'はい、{1}です。', vi: 'vi2' }],
  blanks: [
    { choices: ['は', 'も', 'の'], answer: 'も', cueVi: 'cũng' },
    { choices: ['学生', '先生'], answer: '学生', accept: ['学生[がくせい]'] },
  ],
};
const match: Drill = {
  ...base, id: 'd01-match-01', kind: 'match', grammarIds: ['desu-ka'],
  pairs: [
    { q: mai('学生[がくせい]ですか。'), a: mai('はい、学生[がくせい]です。') },
    { q: mai('先生[せんせい]ですか。'), a: mai('いいえ、ちがいます。') },
    { q: mai('お名前[なまえ]は。'), a: mai('マイです。') },
  ],
};
const order: Drill = { ...base, id: 'd01-order-01', kind: 'order', grammarIds: ['no'], jp: 'わたしは 学生です。', vi: 'Tôi là sinh viên.', blocks: ['わたしは', '学生', 'です。'] };
const reading: Drill = {
  ...base, id: 'd01-read-01', kind: 'reading', grammarIds: ['san'], speaker: 'mai',
  jp: '今日[きょう]は 十九歳[じゅうきゅうさい]です。', target: '十九歳', answer: 'じゅうきゅうさい',
  distractors: ['じゅうくさい', 'じゅうきゅうしゃい'], vi: 'Hôm nay 19 tuổi.',
};
const questions = drillQuestions(lessons, [fill, match, order, reading]);
const byId = (id: string): QuestionItem => questions.find((q) => q.id === id)!;

test('fill: một câu mc cho mỗi chỗ trống, chỗ còn lại hiện sẵn đáp án', () => {
  assert.equal(questions.filter((q) => q.id.startsWith('drill-d01-fill-01')).length, 2);
  const q0 = byId('drill-d01-fill-01-0');
  assert.equal(q0.type, 'mc');
  const [line1, line2] = q0.prompt.split('\n');
  assert.equal(line1, '田中[たなか]さん＿＿＿ 学生[がくせい]ですか。');
  assert.equal(line2, 'はい、学生です。');
  // Người nói đi riêng ở promptLines (không ghép "マイ：" vào chữ), chỗ trống còn là ＿＿＿.
  assert.deepEqual(q0.promptLines, [
    { speaker: 'mai', jp: '田中[たなか]さん＿＿＿ 学生[がくせい]ですか。' },
    { speaker: 'tanaka', jp: 'はい、学生です。' },
  ]);
  assert.deepEqual([...q0.options!].sort(), ['の', 'は', 'も']);
  assert.equal(q0.answer, 'も');
  assert.equal(q0.targetId, 'particle-mo');
  assert.match(q0.explanationVi!, /^cũng — /);
  const q1 = byId('drill-d01-fill-01-1');
  assert.match(q1.prompt, /さんも /);
  assert.match(q1.prompt, /はい、＿＿＿です。/);
  assert.equal(q1.targetId, 'grammar-01-04');
});

test('fill: accept thành đáp án tương đương', () => {
  const q1 = byId('drill-d01-fill-01-1');
  assert.ok(checkOptionAnswer('学生', q1) && checkOptionAnswer('学生[がくせい]', q1));
  assert.ok(!checkOptionAnswer('先生', q1));
});

test('match: cột phải là câu đáp, mỗi cặp mang targetId ngữ pháp thật của bài', () => {
  const q = byId('drill-d01-match-01');
  assert.equal(q.type, 'matching');
  assert.equal(q.pairs!.length, 3);
  assert.deepEqual(q.pairs!.map((p) => p.vi), ['はい、学生[がくせい]です。', 'いいえ、ちがいます。', 'マイです。']);
  assert.ok(q.pairs!.every((p) => p.targetId === 'grammar-01-03'));
});

test('order: reorder với khối xáo khác đáp án; targetId theo điểm ngữ pháp', () => {
  const q = byId('drill-d01-order-01');
  assert.equal(q.type, 'reorder');
  assert.equal(q.prompt, 'Tôi là sinh viên.');
  assert.deepEqual(q.answer, ['わたしは', '学生', 'です。']);
  assert.deepEqual([...q.options!].sort(), [...order.blocks].sort());
  assert.notDeepEqual(q.options, q.answer);
  assert.equal(q.targetId, 'grammar-01-05');
});

test('reading: đề không lộ furigana của đoạn số, giữ furigana phần khác', () => {
  const q = byId('drill-d01-read-01');
  assert.equal(q.type, 'mc');
  assert.ok(q.prompt.includes('今日[きょう]') && q.prompt.includes('十九歳です。'));
  assert.ok(!q.prompt.includes('じゅうきゅう'));
  assert.deepEqual([...q.options!].sort(), ['じゅうきゅうさい', 'じゅうきゅうしゃい', 'じゅうくさい'].sort());
  assert.equal(q.answer, 'じゅうきゅうさい');
  assert.equal(q.targetId, 'grammar-01-06');
  assert.deepEqual(q.promptLines, [{ speaker: 'mai', jp: q.prompt }]);
  assert.equal(order.speaker, undefined);
  assert.equal(byId('drill-d01-order-01').promptLines, undefined);
});

test('mọi câu drill thuộc bài của nó, id có tiền tố drill-, bài chưa nạp bị bỏ', () => {
  assert.ok(questions.every((q) => isDrill(q) && q.lesson === 1 && q.auxiliaryLessons.join() === '1'));
  assert.deepEqual(drillQuestions(lessons, [{ ...order, lesson: 2 }]), []);
});

test('điểm ngữ pháp không thuộc bài: drillToQuestions báo lỗi, drillQuestions bỏ mục đó', () => {
  const bad = { ...order, grammarIds: ['khong-co'] };
  assert.throws(() => drillToQuestions(bad, lessons[0]!), /khong-co/);
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => { warnings.push(args.join(' ')); };
  try {
    assert.deepEqual(drillQuestions(lessons, [bad]), []);
  } finally {
    console.warn = original;
  }
  assert.equal(warnings.length, 1);
  assert.match(warnings[0]!, new RegExp(bad.id));
});

const fakeGenerated = (n: number, type: 'cloze' | 'reorder'): QuestionItem[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${type}-01-x-${i}`, type, lesson: 1, auxiliaryLessons: [1], targetId: 'grammar-01-01', prompt: 'p', answer: 'a' }));
const fakeVocab: QuestionItem[] = Array.from({ length: 12 }, (_, i) => ({ id: `mc-mean-${i}`, type: 'mc', lesson: 1, auxiliaryLessons: [1], targetId: `vocab-01-${i}`, prompt: 'p', options: ['a'], answer: 'a' }));
const fakeDrills = (n: number): QuestionItem[] =>
  Array.from({ length: n }, (_, i) => ({ ...fakeVocab[0]!, id: `drill-d01-fill-${i}-0`, targetId: 'grammar-01-04' }));
const countDrills = (qs: QuestionItem[]) => qs.filter(isDrill).length;

test('Từ vựng không lấy câu drill; Trợ từ & câu lấy cloze/reorder và drill nhưng không lấy câu từ vựng', () => {
  const pool = [...fakeVocab, ...fakeDrills(20), ...fakeGenerated(10, 'cloze')];
  const vocab = selectPracticeQuestions(pool, 1, 'vocab');
  assert.equal(vocab.length, 10);
  assert.ok(vocab.every((q) => q.id.startsWith('mc-mean-')));
  const grammar = selectPracticeQuestions(pool, 1, 'grammar');
  assert.equal(grammar.length, 10);
  assert.ok(grammar.every((q) => isDrill(q) || q.type === 'cloze'));
});

test('Trợ từ & câu: đủ drill thì ≥ 6/10, thiếu câu tự sinh thì thêm drill, thiếu drill thì lấy hết', () => {
  for (let run = 0; run < 20; run++) {
    const rich = selectPracticeQuestions([...fakeDrills(20), ...fakeGenerated(20, 'cloze')], 1, 'grammar');
    assert.equal(rich.length, 10);
    assert.equal(countDrills(rich), 6);
  }
  const fewGenerated = selectPracticeQuestions([...fakeDrills(20), ...fakeGenerated(2, 'reorder')], 1, 'grammar');
  assert.equal(fewGenerated.length, 10);
  assert.equal(countDrills(fewGenerated), 8);
  const fewDrills = selectPracticeQuestions([...fakeDrills(4), ...fakeGenerated(20, 'cloze')], 1, 'grammar');
  assert.equal(fewDrills.length, 10);
  assert.equal(countDrills(fewDrills), 4);
  assert.equal(selectPracticeQuestions(fakeGenerated(3, 'cloze'), 1, 'grammar').length, 3);
});

test('luyện tập thường không bao giờ lấy câu drill', () => {
  const pool = [...fakeVocab, ...fakeDrills(10)];
  const config = { mode: 'lesson' as const, lessons: [1], maxLearnedLesson: 1, selectedTypes: ['mc' as const, 'matching' as const], questionCount: 50 };
  assert.equal(filterExercises(pool, config, new Set()).eligibleQuestions.length, 12);
  assert.equal(filterExercises(pool, practiceConfig(1, 'grammar'), new Set()).eligibleQuestions.length, 22);
  assert.equal(filterExercises(pool, practiceConfig(1, 'vocab'), new Set()).eligibleQuestions.length, 12);
});
