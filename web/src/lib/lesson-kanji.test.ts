import assert from 'node:assert/strict';
import test from 'node:test';
import { stripFurigana } from './japanese.ts';
import { getKanjiForLesson } from './lesson-kanji.ts';
import { getLessonVocabWords } from './lookup.ts';

test('getKanjiForLesson trả rỗng khi bài ngoài 1..25', () => {
  assert.deepEqual(getKanjiForLesson(0), { fresh: [], review: [] });
  assert.deepEqual(getKanjiForLesson(26), { fresh: [], review: [] });
  assert.deepEqual(getKanjiForLesson(1.5), { fresh: [], review: [] });
});

test('mọi bài 1..25 đều có ít nhất 1 chữ Kanji N5, không trùng và không lộ cache', () => {
  const allFresh = new Set<string>();

  for (let n = 1; n <= 25; n++) {
    const { fresh, review } = getKanjiForLesson(n);
    assert.ok(fresh.length + review.length > 0, `Bài ${n} phải có ít nhất 1 Kanji N5`);

    const headChars = new Set(
      getLessonVocabWords(n).flatMap((w) => stripFurigana(w.word).replace(/\[[^\]]*\]/g, '').match(/[\u4e00-\u9faf]/g) ?? []),
    );

    const freshSet = new Set(fresh.map((k) => k.character));
    for (const k of review) {
      assert.equal(freshSet.has(k.character), false, `Bài ${n} bị trùng ${k.character} giữa fresh và review`);
      assert.equal(allFresh.has(k.character), true, `Bài ${n}: ${k.character} trong review chưa từng xuất hiện ở bài trước`);
      assert.equal(headChars.has(k.character), true, `Bài ${n}: ${k.character} không thuộc đầu mục bài`);
    }
    for (const k of fresh) {
      assert.equal(allFresh.has(k.character), false, `Chữ ${k.character} xuất hiện trong fresh hơn 1 lần (bài ${n})`);
      assert.equal(headChars.has(k.character), true, `Bài ${n}: ${k.character} không thuộc đầu mục bài`);
      allFresh.add(k.character);
    }
  }

  const l1Before = getKanjiForLesson(1).fresh.length;
  const copy = getKanjiForLesson(1);
  copy.fresh.pop();
  assert.equal(getKanjiForLesson(1).fresh.length, l1Before);
});
