import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { vocabNoteLines } from './vocab-note.ts';

const notes = ['n5', 'n4'].flatMap((level) => {
  const dir = new URL(`../data/${level}/vocab/`, import.meta.url);
  return readdirSync(dir).flatMap((file) =>
    (JSON.parse(readFileSync(new URL(file, dir), 'utf8')).words as { id: string; notes?: { vi: string } }[])
      .filter((word) => word.notes)
      .map((word) => ({ at: `${level}/${file} ${word.id}`, text: word.notes!.vi })),
  );
});

test('vocabNoteLines tách nhãn, câu Nhật và lưu ý', () => {
  assert.deepEqual(vocabNoteLines('Lên xe/tàu: 電車[でんしゃ]に 乗[の]る / バスに 乗[の]る. Dùng trợ từ に.'), [
    { kind: 'example', label: 'Lên xe/tàu', phrases: ['電車[でんしゃ]に 乗[の]る', 'バスに 乗[の]る'] },
    { kind: 'text', text: 'Dùng trợ từ に.' },
  ]);
});

test('vocabNoteLines giữ nguyên câu tiếng Việt có dấu hai chấm hoặc dấu ba chấm', () => {
  const text = 'Khác もう của bài 7: もう đứng trước số lượng nghĩa là "thêm ... nữa".';
  assert.deepEqual(vocabNoteLines(text), [{ kind: 'text', text }]);
});

test('ghi chú từ vựng không mất chữ khi tách dòng', () => {
  assert.ok(notes.length > 150);
  const letters = (text: string) => text.replace(/[\s/,:.]/g, '');
  for (const { at, text } of notes) {
    const shown = vocabNoteLines(text).map((line) => (line.kind === 'text' ? line.text : line.label + line.phrases.join('')));
    assert.equal(letters(shown.join('')), letters(text), at);
  }
});

test('câu Nhật trong ghi chú viết đủ động từ, không dùng dấu thay chữ', () => {
  for (const { at, text } of notes) {
    for (const line of vocabNoteLines(text)) {
      if (line.kind === 'example') assert.doesNotMatch(line.phrases.join(' '), /[〜～]/, at);
    }
  }
});
