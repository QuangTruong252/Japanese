import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLessonSetRecords } from './lesson-set-store.ts';

const empty = { practice: [], dictation: [], comprehension: [], translation: [], reading: [] };

test('đọc records lỗi rồi gọi lại thì đọc lại và ra dữ liệu', async () => {
  let calls = 0;
  const read = async () => { if (++calls === 1) throw new Error('idb'); return empty; };
  assert.deepEqual(await loadLessonSetRecords(3, read), { lesson: 3, error: true });
  assert.deepEqual(await loadLessonSetRecords(3, read), { lesson: 3, value: empty, error: false });
  assert.equal(calls, 2);
});
