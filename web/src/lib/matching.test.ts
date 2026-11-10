import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatchingTracker, keyPairs } from './matching.ts';
import type { AnswerResult } from '../types/index.ts';
import { representativeResult, reviewMatchingPairs } from './matching-feedback.ts';
import { summarizeIncorrect } from './practice.ts';

// Hai cặp hỏi–đáp chung một điểm ngữ pháp, cặp thứ ba là từ vựng có nghĩa trùng cặp đầu.
const pairs = [
  { targetId: 'grammar-01-03', jp: 'マイさんは 学生ですか。', vi: 'はい、学生です。' },
  { targetId: 'grammar-01-03', jp: 'お仕事は？', vi: '会社員です。' },
  { targetId: 'vocab-01-05', jp: '私', vi: 'はい、学生です。' },
];

const setup = () => {
  const calls: AnswerResult[][] = [];
  let t = 0;
  const base = createMatchingTracker(pairs, () => (t += 100));
  // Giả lập cách component gọi onAnswer: mỗi lần `done` xuất hiện là một lần gọi.
  const tracker = {
    start: base.start,
    resolve(l: string, r: string) {
      const out = base.resolve(l, r);
      if (out.done) calls.push(out.done);
      return out.matched;
    },
  };
  return { calls, tracker };
};

test('khóa theo chỉ số cặp nên targetId trùng vẫn phân biệt được từng cặp', () => {
  assert.deepEqual(keyPairs(pairs).map((p) => p.targetId), ['0', '1', '2']);
  const { tracker } = setup();
  // Cùng targetId thật nhưng khác chỉ số: ghép chéo là sai.
  assert.equal(tracker.resolve('0', '1'), false);
  assert.equal(tracker.resolve('1', '1'), true);
});

test('ghép đúng hết: onAnswer một lần, targetId thật, không có userAnswer', () => {
  const { calls, tracker } = setup();
  tracker.start();
  for (const k of ['1', '0', '2']) {
    assert.equal(calls.length, 0);
    tracker.resolve(k, k);
  }
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0]!.map((r) => r.targetId), ['grammar-01-03', 'grammar-01-03', 'vocab-01-05']);
  assert.deepEqual(calls[0]!.map((r) => r.targetType), ['grammar', 'grammar', 'vocab']);
  assert.ok(calls[0]!.every((r) => r.isCorrect && r.userAnswer === undefined && r.elapsedMs >= 1));
});

test('sai rồi đúng: chỉ cặp sai bị tính sai, userAnswer ghi lần ghép nhầm, cặp cùng nghĩa/cùng đích không bị kéo theo', () => {
  const { calls, tracker } = setup();
  // Từ của cặp 1 bị ghép với nghĩa của cặp 2 (nghĩa trùng cặp 0): chỉ từ cặp 1 sai.
  assert.equal(tracker.resolve('1', '2'), false);
  tracker.resolve('2', '2');
  tracker.resolve('0', '0');
  assert.equal(calls.length, 0);
  tracker.resolve('1', '1');
  assert.equal(calls.length, 1);
  const [r2, r0, r1] = calls[0]!;
  assert.equal(r2!.isCorrect, true);
  assert.equal(r2!.targetId, 'vocab-01-05');
  assert.equal(r0!.isCorrect, true);
  assert.equal(r1!.isCorrect, false);
  assert.equal(r1!.userAnswer, 'お仕事は？ ↔ はい、学生です。');
  assert.equal(r1!.targetId, 'grammar-01-03');
});

test('hai cặp chung targetId cùng sai thì mỗi cặp chỉ mang lần nhầm của chính nó', () => {
  const { calls, tracker } = setup();
  tracker.resolve('0', '1');
  tracker.resolve('1', '0');
  for (const k of ['0', '1', '2']) tracker.resolve(k, k);
  const byTarget = calls[0]!;
  assert.equal(byTarget[0]!.userAnswer, 'マイさんは 学生ですか。 ↔ 会社員です。');
  assert.equal(byTarget[1]!.userAnswer, 'お仕事は？ ↔ はい、学生です。');
  assert.equal(byTarget[2]!.userAnswer, undefined);
});

test('chạm cột phải trước rồi từ khác: lỗi tính cho TỪ bị gán nhầm nghĩa, phản hồi khớp kết quả đã chấm', () => {
  const { calls, tracker } = setup();
  // Chạm nghĩa của cặp 1 trước, rồi từ của cặp 0: từ 0 bị gán nghĩa của cặp 1.
  tracker.resolve('0', '1');
  for (const k of ['0', '1', '2']) tracker.resolve(k, k);
  const results = calls[0]!;
  assert.deepEqual(results.map((r) => r.isCorrect), [false, true, true]);
  assert.deepEqual(results[0]!.mistakes, [{ pairIndex: 0, wrongWith: [1] }]);
  assert.equal(results[0]!.userAnswer, 'マイさんは 学生ですか。 ↔ 会社員です。');
  const review = reviewMatchingPairs(pairs, results[0]!.userAnswer, results[0]!.mistakes);
  assert.deepEqual(review.wrong.map((r) => r.pair.jp), ['マイさんは 学生ですか。']);
  assert.deepEqual(review.wrong[0]!.wrongVi, ['会社員です。']);
  assert.equal(review.rows.filter((r) => r.correct).length, 2);
});

test('hai từ cùng bị ghép nhầm: mỗi từ một khối, mỗi khối chỉ có nghĩa cột phải', () => {
  const { calls, tracker } = setup();
  tracker.resolve('0', '2'); // từ 0 ↔ nghĩa của cặp 2
  tracker.resolve('1', '0'); // từ 1 ↔ nghĩa của cặp 0 (chạm nghĩa trước hay từ trước đều ra cùng kết quả)
  for (const k of ['0', '1', '2']) tracker.resolve(k, k);
  const rep = representativeResult(calls[0]!)!;
  const { wrong } = reviewMatchingPairs(pairs, rep.userAnswer, rep.mistakes);
  assert.deepEqual(wrong.map((r) => r.pair.jp), ['マイさんは 学生ですか。', 'お仕事は？']);
  assert.deepEqual(wrong[0]!.wrongVi, ['はい、学生です。']);
  assert.deepEqual(wrong[1]!.wrongVi, ['はい、学生です。']);
});

test('màn kết quả nhận cặp sai có cấu trúc theo câu', () => {
  const { calls, tracker } = setup();
  tracker.resolve('0', '1');
  for (const k of ['0', '1', '2']) tracker.resolve(k, k);
  const q = { id: 'm', type: 'matching' as const, lesson: 1, auxiliaryLessons: [1], targetId: 'x', prompt: 'p', answer: [], pairs };
  const { matchingMistakes } = summarizeIncorrect([q], calls[0]!.map((r) => ({ ...r, questionId: 'm' })));
  assert.deepEqual(matchingMistakes.m, [{ pairIndex: 0, wrongWith: [1] }]);
});

// Tái hiện ảnh QA: ことし chạm trước rồi ghép với "tháng này"; sau đó chạm "năm sau" trước rồi mới chạm ことし.
test('"Bạn ghép" luôn là nghĩa cột phải đã ghép với từ đó, kể cả khi chạm cột phải trước', () => {
  const { calls, tracker } = setup();
  tracker.resolve('0', '2'); // từ 0 ↔ nghĩa của cặp 2 (chạm từ trước)
  tracker.resolve('0', '1'); // từ 0 ↔ nghĩa của cặp 1 (chạm nghĩa trước)
  for (const k of ['0', '1', '2']) tracker.resolve(k, k);
  const rep = representativeResult(calls[0]!)!;
  const { wrong } = reviewMatchingPairs(pairs, rep.userAnswer, rep.mistakes);
  const japanese = new Set(pairs.map((p) => p.jp));
  for (const review of wrong) {
    for (const text of review.wrongVi) assert.ok(!japanese.has(text), `"Bạn ghép" hiện chữ vế trái: ${text}`);
  }
  // Từ bị ghép nhầm là từ 0 (cả hai lần đều gán nghĩa sai cho nó); chuỗi lưu lịch sử cũng nói đúng như vậy.
  assert.deepEqual(wrong.map((r) => r.pair.jp), [pairs[0]!.jp]);
  assert.deepEqual(wrong[0]!.wrongVi, [pairs[2]!.vi, pairs[1]!.vi]);
  assert.deepEqual(reviewMatchingPairs(pairs, rep.userAnswer).wrong.map((r) => r.pair.jp), [pairs[0]!.jp]);
});
