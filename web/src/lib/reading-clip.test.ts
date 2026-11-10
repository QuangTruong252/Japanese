import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readingClipSource } from './reading-clip.ts';

const only = (...sources: string[]) => (source: string) => sources.includes(source);

test('đoạn văn: theo giọng đã chọn khi có mp3, cả hai hướng', () => {
  const both = only('reading', 'reading-male');
  assert.equal(readingClipSource('passage', 'female', 'p-1', both), 'reading');
  assert.equal(readingClipSource('passage', 'male', 'p-1', both), 'reading-male');
});

test('đoạn văn: thiếu mp3 giọng đã chọn thì dùng giọng còn lại', () => {
  assert.equal(readingClipSource('passage', 'female', 'p-1', only('reading-male')), 'reading-male');
  assert.equal(readingClipSource('passage', 'male', 'p-1', only('reading')), 'reading');
});

test('đoạn văn: thiếu cả hai thì giữ giọng đã chọn (rơi về TTS)', () => {
  assert.equal(readingClipSource('passage', 'female', 'p-1', only()), 'reading');
  assert.equal(readingClipSource('passage', 'male', 'p-1', only()), 'reading-male');
});

test('hội thoại luôn dùng dialogues, bất kể giọng đoạn văn', () => {
  assert.equal(readingClipSource('dialogue', 'male', 'l01-shoukai-1', only('reading-male')), 'dialogues');
  assert.equal(readingClipSource('dialogue', 'female', 'l01-shoukai-1', only()), 'dialogues');
});
