import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeDue } from './due-count.ts';

const NOW = new Date(2026, 9, 23, 14, 30);

test('quá hạn và đúng lúc now đều là đến hạn', () => {
  const s = summarizeDue([new Date(2026, 9, 1), new Date(2026, 9, 23, 14, 30)], NOW);
  assert.deepEqual(s, { dueNow: 2, laterToday: 0, tomorrow: 0 });
});

test('cuối ngày hôm nay là "lát nữa", không phải đến hạn', () => {
  const s = summarizeDue([new Date(2026, 9, 23, 14, 31), new Date(2026, 9, 23, 23, 59, 59, 999)], NOW);
  assert.deepEqual(s, { dueNow: 0, laterToday: 2, tomorrow: 0 });
});

test('00:00 ngày mai tính là ngày mai; ngày kia bỏ qua', () => {
  const s = summarizeDue([new Date(2026, 9, 24, 0, 0), new Date(2026, 9, 24, 23, 59), new Date(2026, 9, 25)], NOW);
  assert.deepEqual(s, { dueNow: 0, laterToday: 0, tomorrow: 2 });
});

test('mục mới không có lịch nên không xuất hiện: mảng rỗng', () => {
  assert.deepEqual(summarizeDue([], NOW), { dueNow: 0, laterToday: 0, tomorrow: 0 });
});
