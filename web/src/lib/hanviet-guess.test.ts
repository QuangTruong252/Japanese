import test from 'node:test';
import assert from 'node:assert/strict';
import source from '../data/hanviet-guess.json' with { type: 'json' };
import { loadHanvietGuesses } from './hanviet-guess.ts';
import { stripFurigana } from './japanese.ts';
import type { VocabWord } from '../types/index.ts';
import { AVAILABLE_LESSONS, loadVocabMap } from './lessons.ts';

const clues: [string, Record<string, string>][] = Object.entries(source.clues);
const traps: [string, string][] = Object.entries(source.traps);
const words = new Map<string, VocabWord>(
  [...(await loadVocabMap([...AVAILABLE_LESSONS]))].flatMap(([lesson, list]) => list.map((w) => [`${lesson}:${w.id}`, w] as const)),
);
const lessonOf = (key: string) => Number(key.split(':')[0]);
// Ngữ cảnh tùy chọn như `[車に〜]` không thuộc từ và không có trong âm Hán Việt.
const surface = (word: string) => stripFurigana(word).replace(/\[[^\]]*\]/g, '');
const kanji = (text: string) => (text.match(/\p{Script=Han}/gu) ?? []).join('');

test('gợi ý: từ cần đoán có thật, từ bài 26, các phần ghép đủ chữ Hán đúng thứ tự, mỗi chữ một âm', () => {
  for (const [key, parts] of clues) {
    const word = words.get(key);
    assert.ok(word, `${key}: không có từ này`);
    assert.ok(lessonOf(key) >= 26, `${key}: chỉ đoán từ bài 26`);
    const chars = kanji(surface(word.word));
    const count = Object.keys(parts).length;
    assert.ok(count >= 2 && count <= 4, `${key}: cần 2–4 phần, đang có ${count}`);
    assert.equal(Object.keys(parts).join(''), chars, `${key}: các phần không ghép lại thành từ`);
    assert.equal(word.hanviet?.split(/\s+/).length, [...chars].length, `${key}: số âm "${word.hanviet}" lệch số chữ`);
  }
});

test('gợi ý: từ đã gặp có thật, thuộc bài trước, chứa đúng phần đó và có nghĩa', () => {
  for (const [key, parts] of clues) {
    for (const [part, ref] of Object.entries(parts)) {
      const clue = words.get(ref);
      assert.ok(clue, `${key}: không có từ gợi ý ${ref}`);
      assert.ok(lessonOf(ref) < lessonOf(key), `${key}: ${ref} không thuộc bài trước`);
      assert.ok(surface(clue.word).includes(part), `${key}: ${ref} không chứa ${part}`);
      assert.ok(clue.meaning.vi.trim(), `${key}: ${ref} chưa có nghĩa`);
      // So cả phần ngữ cảnh: `慣れる[習慣に〜]` từng để lộ 習慣.
      assert.ok(!stripFurigana(clue.word).includes(surface(words.get(key)!.word)), `${key}: ${ref} chứa sẵn từ cần đoán`);
    }
  }
});

test('bẫy: từ có thật, có âm Hán Việt, câu không rỗng và không tự mang ngoặc kép hay dấu chấm cuối', () => {
  for (const [key, trap] of traps) {
    assert.ok(words.get(key)?.hanviet, `${key}: không có từ này hoặc thiếu âm Hán Việt`);
    assert.ok(trap.trim(), `${key}: câu bẫy rỗng`);
    assert.doesNotMatch(trap, /["“”]|^\s|[\s.]$/u, `${key}: giao diện đã thêm ngoặc kép và dấu chấm`);
  }
});

test('loadHanvietGuesses: chia âm theo từng phần, lấy từ và nghĩa từ bài trước', async () => {
  const { clues: zoo } = (await loadHanvietGuesses(31)).doubutsuen!;
  assert.deepEqual(zoo, [
    { part: '動物', hanviet: 'ĐỘNG VẬT', word: words.get('18:doubutsu')!.word, meaning: words.get('18:doubutsu')!.meaning.vi },
    { part: '園', hanviet: 'VIÊN', word: words.get('10:kouen')!.word, meaning: words.get('10:kouen')!.meaning.vi },
  ]);
  // 入 của 立入禁止 lấy từ một từ có ngữ cảnh trong ngoặc: hàng gợi ý chỉ hiện chính từ đó.
  const enter = Object.values(await loadHanvietGuesses(33)).flatMap((g) => g.clues ?? []).find((c) => c.part === '入');
  assert.deepEqual([enter?.word, enter?.meaning], ['入[はい]る', 'vào, đi vào']);

  const study = (await loadHanvietGuesses(4))['benkyou-shimasu'];
  assert.equal(study?.clues, undefined);
  assert.ok(study?.trap);
});
