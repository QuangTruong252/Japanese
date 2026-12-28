import test from 'node:test';
import { ALL } from './catalogs-all.ts';
import assert from 'node:assert/strict';
import { availableTranslationSentences, isTranslationMatch, keywordChecks, normalizeVietnamese, selectTranslationItems, translationHint, translationSentence } from './translation.ts';
import { LAST_LESSON } from './lesson-range.ts';

const bread = translationSentence('g-l06-o-transitivo-0', ALL.translation.items)!;
const santos = translationSentence('g-l01-ja-arimasen-0', ALL.translation.items)!;
const lcg = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

test('selection stays inside the learned range, never repeats, and clamps to the pool', () => {
  for (const scope of [1, 6, 25]) {
    const pool = availableTranslationSentences(scope, ALL.translation.items);
    assert.ok(pool.every((s) => s.minimumLesson <= scope));
    const items = selectTranslationItems(scope, 'jp-vi', 'all', ALL.translation.items, lcg(scope));
    assert.equal(items.length, pool.length);
    assert.equal(new Set(items.map((i) => i.id)).size, items.length);
  }
  assert.equal(selectTranslationItems(6, 'jp-vi', 10, ALL.translation.items, lcg(1)).length, 10);
  assert.equal(selectTranslationItems(1, 'vi-jp', 20, ALL.translation.items, lcg(1)).length, 20);
  assert.equal(selectTranslationItems(1, 'jp-vi', 20_000, ALL.translation.items, lcg(1)).length, availableTranslationSentences(1, ALL.translation.items).length);
  assert.deepEqual(selectTranslationItems(0, 'jp-vi', 5, ALL.translation.items), []);
  assert.deepEqual(selectTranslationItems(LAST_LESSON + 1, 'jp-vi', 5, ALL.translation.items), []);
  assert.ok(selectTranslationItems(1, 'jp-vi', 10, ALL.translation.items, lcg(1)).every((i) => translationSentence(i.id, ALL.translation.items)!.minimumLesson === 1));
});

test('single direction keeps one direction; mixed splits about half and uses each source once', () => {
  assert.ok(selectTranslationItems(10, 'vi-jp', 10, ALL.translation.items, lcg(3)).every((i) => i.direction === 'vi-jp'));
  const mixed = selectTranslationItems(10, 'mixed', 11, ALL.translation.items, lcg(3));
  assert.equal(new Set(mixed.map((i) => i.id)).size, 11);
  const viJp = mixed.filter((i) => i.direction === 'vi-jp').length;
  assert.ok(viJp === 5 || viJp === 6);
  assert.notDeepEqual(selectTranslationItems(10, 'mixed', 10, ALL.translation.items, lcg(3)).map((i) => i.id), selectTranslationItems(10, 'mixed', 10, ALL.translation.items, lcg(4)).map((i) => i.id));
});

test('jp→vi grading ignores NFC form, case, edge punctuation and spacing but keeps tone marks', () => {
  const match = (text: string, sentence = bread) => isTranslationMatch(text, sentence, 'jp-vi');
  assert.ok(match('Tôi ăn bánh mì.'));
  assert.ok(match('tôi ăn bánh mì'));
  assert.ok(match('  TÔI   ĂN BÁNH MÌ!! '));
  assert.ok(match('Tôi ăn bánh mì.'.normalize('NFD')));
  assert.ok(match('"Tôi ăn bánh mì."'));
  assert.equal(match('Toi an banh mi'), false);
  assert.equal(match('Tôi ăn bánh mỳ'), false);
  assert.equal(match('Mình ăn bánh mì.'), false);
  assert.equal(match(''), false);
  assert.ok(match('Anh Santos không phải là sinh viên.', santos));
  assert.equal(match('Anh Santos phải là sinh viên.', santos), false);
  assert.equal(normalizeVietnamese('  Có. '), 'có');
});

test('vi→jp grading reuses dictation rules: kana for kanji matches, other sources do not', () => {
  const match = (text: string, sentence = bread) => isTranslationMatch(text, sentence, 'vi-jp');
  assert.ok(match('パンを 食べます。'));
  assert.ok(match('パンをたべます'));
  assert.equal(match('パンを のみます。'), false);
  assert.equal(match(santos.jp.replace(/\[[^\]]+\]/g, '')), false);
  assert.ok(match('サントスさんは がくせいじゃありません', santos));
  assert.equal(match('', santos), false);
});

test('key ideas: jp→vi matches case-insensitively on whole words, vi→jp accepts kana or source form', () => {
  assert.deepEqual(keywordChecks('Mình ăn bánh mì.', bread, 'jp-vi'), [{ text: 'bánh mì', hit: true }, { text: 'ăn', hit: true }]);
  assert.deepEqual(keywordChecks('Mình năn nỉ.', bread, 'jp-vi'), [{ text: 'bánh mì', hit: false }, { text: 'ăn', hit: false }]);
  assert.deepEqual(keywordChecks('ANH Santos đang học', santos, 'jp-vi'), [{ text: 'Anh', hit: true }, { text: 'sinh viên', hit: false }]);
  assert.deepEqual(keywordChecks('パンを のみます', bread, 'vi-jp'), [{ text: 'パン', hit: true }, { text: '食[た]べます', hit: false }]);
  assert.deepEqual(keywordChecks('パンを たべます', bread, 'vi-jp').map((k) => k.hit), [true, true]);
  assert.deepEqual(keywordChecks('パンを食べます', bread, 'vi-jp').map((k) => k.hit), [true, true]);
  assert.deepEqual(keywordChecks('', bread, 'vi-jp').map((k) => k.hit), [false, false]);
  const hand = translationSentence('v-l07-te', ALL.translation.items)!;
  assert.deepEqual(keywordChecks('えきから あるいて かえります。', hand, 'vi-jp').map((k) => k.hit), hand.keywords.map(() => false));
  assert.equal(keywordChecks('手を あらいます。', hand, 'vi-jp')[0]!.hit, true);
});

test('key ideas skip keywords that lack the direction field; sentences without keywords have no hint', () => {
  const noVi = { ...bread, keywords: [{ ref: 'x', jp: 'パン' }, { ref: 'y', jp: '食[た]べます', vi: 'ăn' }] };
  assert.deepEqual(keywordChecks('ăn', noVi, 'jp-vi'), [{ text: 'ăn', hit: true }]);
  assert.equal(keywordChecks('パン', noVi, 'vi-jp').length, 2);
  assert.deepEqual(translationHint(noVi, 'jp-vi'), { vi: 'ăn' });
  assert.deepEqual(translationHint(noVi, 'vi-jp'), { jp: 'パン' });
  assert.deepEqual(translationHint(bread, 'vi-jp'), { jp: 'パン', vi: 'bánh mì' });
  assert.deepEqual(translationHint(bread, 'jp-vi'), { vi: 'bánh mì' });
  const none = ALL.translation.items.find((s) => !s.keywords.length)!;
  assert.equal(translationHint(none, 'jp-vi'), null);
  assert.equal(translationHint(none, 'vi-jp'), null);
  assert.deepEqual(keywordChecks('x', none, 'jp-vi'), []);
});
