import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateReviewMinutes } from './review-estimate.ts';

const many = (type: 'mc' | 'reorder', n: number) =>
  Array.from({ length: n }, (_, i) => ({ type, targetId: `t-${i}` }));

test('20 câu sắp xếp/gõ mất nhiều phút, không phải 1', () => {
  assert.equal(estimateReviewMinutes(many('reorder', 20)), 7);
});

test('20 thẻ chọn nghĩa làm tròn lên', () => {
  assert.equal(estimateReviewMinutes(many('mc', 20)), 3);
});

test('thời gian đo thật của mục thắng ước tính theo dạng', () => {
  const measured = new Map([['t-0', 60]]);
  assert.equal(estimateReviewMinutes(many('mc', 1), measured), 1);
  assert.equal(estimateReviewMinutes(many('mc', 3), new Map([['t-0', 120]])), 3);
});
