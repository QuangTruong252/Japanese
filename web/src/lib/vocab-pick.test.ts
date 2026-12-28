import test from 'node:test';
import assert from 'node:assert/strict';
import { applyReview, newCard, Rating } from './fsrs.ts';
import { isNewWord, orderForPicking } from './vocab-pick.ts';

const entry = (id: number, learned = false) => ({ id, reviewItem: learned ? { fsrsCard: { reps: 1 } } : undefined });
const ids = (list: { id: number }[]) => list.map((e) => e.id);

test('orderForPicking: chưa học lên trước, giữ thứ tự trong bài, không đổi mảng vào', () => {
  const input = [entry(0, true), entry(1), entry(2, true), entry(3)];
  assert.deepEqual(ids(orderForPicking(input)), [1, 3, 0, 2]);
  assert.deepEqual(ids(input), [0, 1, 2, 3]);

  // Hoàn tác sau khi đồng bộ còn để lại mục ôn trống: từ đó vẫn phải đứng cùng nhóm từ mới.
  const undone = { id: 9, reviewItem: { fsrsCard: { reps: 0 } } };
  assert.deepEqual(ids(orderForPicking([entry(0, true), undone])), [9, 0]);
});

test('orderForPicking: còn 3 từ mới mà lấy 10 thì cả 3 đứng đầu, phần còn lại bù từ đã học', () => {
  const input = Array.from({ length: 20 }, (_, i) => entry(i, i < 17));
  assert.deepEqual(ids(orderForPicking(input).slice(0, 10)), [17, 18, 19, 0, 1, 2, 3, 4, 5, 6]);
});

test('isNewWord: chưa có mục ôn hoặc vừa hoàn tác về thẻ trắng là từ mới; đã chấm thì không, kể cả "Quên mất"', () => {
  const now = new Date('2026-12-24T00:00:00Z');
  assert.equal(isNewWord(undefined), true);
  assert.equal(isNewWord({ fsrsCard: newCard(now) }), true);
  assert.equal(isNewWord({ fsrsCard: applyReview(undefined, Rating.Good, now).card }), false);
  assert.equal(isNewWord({ fsrsCard: applyReview(undefined, Rating.Again, now).card }), false);
});
