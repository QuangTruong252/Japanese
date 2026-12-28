import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseFurigana } from './japanese.ts';
import verbsN5 from '../data/n5/verbs/verbs.json' with { type: 'json' };
import kome from '../data/n4/vocab/lesson-37.json' with { type: 'json' };

interface Forms { dictionaryKana: string; masuKana: string; teKana: string; naiKana?: string; taKana: string; nai?: string }
interface Card { id: string; word: string; meaning: { vi: string }; verbForms?: Forms }

const n5Cards = (): { lesson: number; card: Card }[] =>
  fs.readdirSync(new URL('../data/n5/vocab/', import.meta.url)).flatMap((f) => {
    const data = JSON.parse(fs.readFileSync(new URL(`../data/n5/vocab/${f}`, import.meta.url), 'utf8'));
    return (data.words as Card[]).filter((c) => c.verbForms).map((card) => ({ lesson: data.lesson as number, card }));
  });

test('米 trong các ví dụ của thẻ kome đọc là こめ', () => {
  const card = kome.words.find((w) => w.id === 'kome')!;
  const readings = parseFurigana(card.example.jp).filter((s) => s.base === '米').map((s) => s.ruby);
  assert.deepEqual(readings, ['こめ']);
  assert.ok(card.example.kana.includes('こめ') && !card.example.kana.includes('べい'));
});

test('động từ N5: 5 thể ở thẻ từ khớp dòng tra cùng bài, cùng cách đọc ます', () => {
  const rows = verbsN5.verbs;
  for (const { lesson, card } of n5Cards()) {
    const f = card.verbForms!;
    const same = rows.filter((r) => r.lesson === lesson && (r.masu === f.masuKana || f.masuKana === `としを${r.masu}`));
    if (same.length === 0) {
      assert.equal(card.id, 'irasshaimasu', `thẻ ${card.id} bài ${lesson} không có dòng tra`);
      continue;
    }
    const phraseBeforeVerb = card.id === 'toshi-o-torimasu' ? 'としを' : '';
    const row = same.find((r) => r.meaning.vi === card.meaning.vi) ?? same[0]!;
    assert.deepEqual(
      [f.dictionaryKana, f.masuKana, f.teKana, f.naiKana ?? '', f.taKana],
      [row.dictionary, row.masu, row.te, 'nai' in row ? row.nai : '', row.ta].map((form) => phraseBeforeVerb + form),
      `${card.id} bài ${lesson}`,
    );
  }
});

test('ある có thể ない ở cả thẻ lẫn bảng tra', () => {
  const rows = verbsN5.verbs.filter((r) => r.dictionary === 'ある');
  assert.equal(rows.length, 3);
  for (const r of rows) assert.equal(r.nai, 'ない');
  const cards = n5Cards().filter(({ card }) => card.verbForms!.dictionaryKana === 'ある');
  assert.equal(cards.length, 3);
  for (const { card } of cards) {
    assert.equal(card.verbForms!.naiKana, 'ない');
    assert.ok(card.verbForms!.nai?.startsWith('ない'));
  }
});
