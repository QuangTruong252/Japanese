import assert from 'node:assert/strict';
import test from 'node:test';
import { bookmarkId, mergeBookmarks, validateBookmarkItem } from './bookmarks.ts';
import { LAST_LESSON } from './lesson-range.ts';

test('bookmarkId ghép kind và targetId', () => {
  assert.equal(bookmarkId('vocab', 'vocab-01-01'), 'vocab:vocab-01-01');
  assert.equal(bookmarkId('kanji', '食'), 'kanji:食');
});

test('validateBookmarkItem chấp nhận bản ghi hợp lệ và chuẩn hóa id', () => {
  const valid = validateBookmarkItem({
    id: 'old-id',
    kind: 'grammar',
    targetId: '  wa-desu  ',
    lesson: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
  });
  assert.deepEqual(valid, {
    id: 'grammar:wa-desu',
    kind: 'grammar',
    targetId: 'wa-desu',
    lesson: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
  });
});

test('validateBookmarkItem từ chối dữ liệu sai', () => {
  assert.equal(validateBookmarkItem(null), null);
  assert.equal(validateBookmarkItem({ kind: 'unknown', targetId: 'x', lesson: 1, createdAt: '2026-12-01T10:00:00.000Z' }), null);
  assert.equal(validateBookmarkItem({ kind: 'vocab', targetId: '   ', lesson: 1, createdAt: '2026-12-01T10:00:00.000Z' }), null);
  assert.equal(validateBookmarkItem({ kind: 'vocab', targetId: 'x', lesson: -1, createdAt: '2026-12-01T10:00:00.000Z' }), null);
  assert.equal(validateBookmarkItem({ kind: 'vocab', targetId: 'x', lesson: LAST_LESSON + 1, createdAt: '2026-12-01T10:00:00.000Z' }), null);
  assert.equal(validateBookmarkItem({ kind: 'vocab', targetId: 'x', lesson: 1.5, createdAt: '2026-12-01T10:00:00.000Z' }), null);
  assert.equal(validateBookmarkItem({ kind: 'vocab', targetId: 'x', lesson: 1, createdAt: 'not-a-date' }), null);
});

test('mergeBookmarks giữ bản mới hơn theo createdAt và sắp xếp mới nhất trước', () => {
  const a = { id: 'vocab:v1', kind: 'vocab' as const, targetId: 'v1', lesson: 1, createdAt: '2026-12-01T09:00:00.000Z' };
  const aNewer = { id: 'vocab:v1', kind: 'vocab' as const, targetId: 'v1', lesson: 1, createdAt: '2026-12-02T09:00:00.000Z' };
  const b = { id: 'kanji:食', kind: 'kanji' as const, targetId: '食', lesson: 3, createdAt: '2026-12-01T12:00:00.000Z' };

  const merged = mergeBookmarks([a, b], [aNewer]);
  assert.deepEqual(merged, [aNewer, b]);
});
