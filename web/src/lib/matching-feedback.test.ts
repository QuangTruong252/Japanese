import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchingUserAnswer, summarizeIncorrect } from './practice.ts';
import { parseMatchingAttempts, parsePairAnswer, representativeResult, reviewMatchingPairs } from './matching-feedback.ts';

const pairs = [
  { targetId: 'a', jp: '午前[ごぜん]', vi: 'buổi sáng, sáng (AM)' },
  { targetId: 'b', jp: '七日[なのか]', vi: 'ngày mùng 7 · 7 ngày' },
  { targetId: 'c', jp: '八日[ようか]', vi: 'ngày mùng 8 · 8 ngày' },
];

test('đọc chuỗi ghép sai: vế phải chứa " · " không bị cắt, nhiều lần ghép vẫn tách đúng', () => {
  assert.deepEqual(parseMatchingAttempts('午前[ごぜん] ↔ ngày mùng 7 · 7 ngày · 八日[ようか] ↔ ngày mùng 7 · 7 ngày'), [
    { jp: '午前[ごぜん]', vi: 'ngày mùng 7 · 7 ngày' },
    { jp: '八日[ようか]', vi: 'ngày mùng 7 · 7 ngày' },
  ]);
  assert.deepEqual(parseMatchingAttempts(undefined), []);
  assert.deepEqual(parseMatchingAttempts(''), []);
  assert.deepEqual(parseMatchingAttempts('Chưa biết'), []);
});

test('chuỗi do matchingUserAnswer sinh ra đọc lại được (dữ liệu cũ cùng khuôn)', () => {
  const text = matchingUserAnswer([{ leftTargetId: 'a', rightTargetId: 'b' }, { leftTargetId: 'c', rightTargetId: 'a' }], pairs);
  assert.deepEqual(parseMatchingAttempts(text), [
    { jp: '午前[ごぜん]', vi: 'ngày mùng 7 · 7 ngày' },
    { jp: '八日[ようか]', vi: 'buổi sáng, sáng (AM)' },
  ]);
});

test('tách cặp sai và cặp đúng; cặp sai giữ nghĩa đã ghép nhầm, không trùng', () => {
  const text = '午前[ごぜん] ↔ ngày mùng 7 · 7 ngày · 午前[ごぜん] ↔ ngày mùng 7 · 7 ngày · 八日[ようか] ↔ buổi sáng, sáng (AM)';
  const { rows, wrong } = reviewMatchingPairs(pairs, text);
  assert.equal(rows.length, 3);
  assert.deepEqual(wrong.map((r) => r.pair.targetId), ['a', 'c']);
  assert.deepEqual(wrong[0]!.wrongVi, ['ngày mùng 7 · 7 ngày']);
  assert.deepEqual(rows.filter((r) => r.correct).map((r) => r.pair.targetId), ['b']);
});

test('ghép đúng hết thì không có cặp sai; một lần ghép trùng đáp án đúng không tính là sai', () => {
  assert.equal(reviewMatchingPairs(pairs, undefined).wrong.length, 0);
  assert.equal(reviewMatchingPairs(pairs, '午前[ごぜん] ↔ buổi sáng, sáng (AM)').wrong.length, 0);
});

test('dữ liệu cũ có vế trái lạ vẫn hiện như cặp sai, không mất', () => {
  const { wrong } = reviewMatchingPairs(pairs, '私[わたし] ↔ bạn');
  assert.equal(wrong.length, 1);
  assert.deepEqual(wrong[0]!.pair, { targetId: '', jp: '私[わたし]', vi: '' });
  assert.deepEqual(wrong[0]!.wrongVi, ['bạn']);
});

test('lịch sử cũ bị đảo vế (`vi ↔ jp`) được đảo lại: khối sai đúng từ, "Bạn ghép" là nghĩa', () => {
  // Chạm nghĩa của 午前 trước rồi chạm 八日: bản cũ ghi theo thứ tự chạm.
  const flipped = 'buổi sáng, sáng (AM) ↔ 八日[ようか]';
  const { wrong } = reviewMatchingPairs(pairs, flipped);
  assert.equal(wrong.length, 1);
  assert.deepEqual(wrong[0]!.pair, pairs[2]);
  assert.deepEqual(wrong[0]!.wrongVi, ['buổi sáng, sáng (AM)']);
  // Vế phải chứa " · " vẫn đọc đúng khi đảo, và lẫn với chuỗi không đảo.
  const mixed = 'ngày mùng 7 · 7 ngày ↔ 午前[ごぜん] · 八日[ようか] ↔ buổi sáng, sáng (AM)';
  const review = reviewMatchingPairs(pairs, mixed);
  assert.deepEqual(review.wrong.map((r) => [r.pair.targetId, r.wrongVi]), [['a', ['ngày mùng 7 · 7 ngày']], ['c', ['buổi sáng, sáng (AM)']]]);
  // Điểm yếu chỉ có một cặp: chuỗi đảo không để chữ Việt làm "từ" của khối.
  const [stray] = reviewMatchingPairs([pairs[0]!], 'buổi sáng, sáng (AM) ↔ 八日[ようか]').wrong;
  assert.equal(stray!.pair.jp, '八日[ようか]');
  assert.deepEqual(stray!.wrongVi, ['buổi sáng, sáng (AM)']);
});

test('vế phải lạ (không phải từ của câu, không có chữ Nhật) thì không đảo: giữ stray như cũ', () => {
  const cat = [{ targetId: 'a', jp: 'cat', vi: 'meo' }];
  for (const set of [cat, [...cat, { targetId: 'b', jp: 'dog', vi: 'gau' }]]) {
    const { wrong } = reviewMatchingPairs(set, 'meo ↔ unknown');
    assert.deepEqual(wrong.map((r) => [r.pair.jp, r.wrongVi]), [['meo', ['unknown']]]);
  }
  // Nhiều cặp: vế phải có chữ Nhật nhưng không thuộc câu cũng không đảo.
  const { wrong } = reviewMatchingPairs(pairs, 'buổi sáng, sáng (AM) ↔ 私[わたし]');
  assert.deepEqual(wrong.map((r) => [r.pair.jp, r.wrongVi]), [['buổi sáng, sáng (AM)', ['私[わたし]']]]);
});

test('đáp án đúng lưu ở Điểm yếu (`jp ↔ vi`) tách lại thành cặp; chuỗi không phải cặp thì null', () => {
  assert.deepEqual(parsePairAnswer('七日[なのか] ↔ ngày mùng 7 · 7 ngày'), { targetId: '', jp: '七日[なのか]', vi: 'ngày mùng 7 · 7 ngày' });
  assert.equal(parsePairAnswer('buổi sáng'), null);
  assert.equal(parsePairAnswer(undefined), null);
});

const result = (targetId: string, isCorrect: boolean, userAnswer?: string) =>
  ({ targetId, targetType: 'vocab' as const, isCorrect, elapsedMs: 1, usedHint: false, userAnswer });

test('kết quả đại diện gộp lần ghép nhầm của mọi cặp sai để phản hồi thấy đủ', () => {
  const merged = representativeResult([
    result('a', false, '午前[ごぜん] ↔ ngày mùng 7 · 7 ngày'),
    result('b', true),
    result('c', false, '八日[ようか] ↔ buổi sáng, sáng (AM)'),
  ])!;
  assert.equal(merged.targetId, 'a');
  assert.equal(reviewMatchingPairs(pairs, merged.userAnswer).wrong.length, 2);
  // Một cặp sai hoặc đúng hết: giữ nguyên kết quả đầu tiên cần xem.
  assert.equal(representativeResult([result('a', true), result('b', true)])!.targetId, 'a');
  assert.equal(representativeResult([result('a', false, 'x ↔ y'), result('b', true)])!.userAnswer, 'x ↔ y');
  assert.equal(representativeResult([]), undefined);
});

test('màn kết quả: các cặp sai của cùng một câu ghép được gộp, không chỉ cặp cuối', () => {
  const q = { id: 'drill-x', type: 'matching' as const, lesson: 1, auxiliaryLessons: [1], targetId: 'a', prompt: 'p', answer: [], pairs };
  const { userAnswers } = summarizeIncorrect([q], [
    { ...result('a', false, '午前[ごぜん] ↔ ngày mùng 7 · 7 ngày'), questionId: 'drill-x' },
    { ...result('c', false, '八日[ようか] ↔ buổi sáng, sáng (AM)'), questionId: 'drill-x' },
  ]);
  assert.equal(reviewMatchingPairs(pairs, userAnswers['drill-x']).wrong.length, 2);
});
