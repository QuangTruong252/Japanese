import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCatalog } from './roadmap-plan-catalog.ts';
import type { LessonSource } from './roadmap-plan-catalog.ts';

const lesson = (ids: string[], dialogues = 1): LessonSource => ({
  vocab: ids.map(id => ({ id, word: id })), grammar: [{ id: 'g1' }, { id: 'g2' }], dialogues,
});
const kanjiOf = (word: string) => (word.startsWith('k') ? ['人', '人', '日'] : []);

test('keeps original word indexes and separates unsupported from unavailable', async () => {
  const loaded: number[] = [];
  const c = await buildCatalog({
    numbers: [13, 14, 25, 26, 30], supported: [13, 14, 25],
    kanjiOf, load: async n => {
      loaded.push(n);
      if (n === 14) throw new Error('offline');
      return lesson(['k-a', 'b', 'k-c']);
    },
  });
  assert.deepEqual(loaded, [13, 14, 25]);
  assert.deepEqual(c.unsupportedLessons, [26, 30]);
  assert.deepEqual(c.unavailableLessons, [14]);
  assert.deepEqual(c.lessons[13]!.words.map(w => [w.targetId, w.index, w.kanjiIds.length]), [['vocab-13-01', 0, 2], ['vocab-13-02', 1, 0], ['vocab-13-03', 2, 2]]);
  assert.deepEqual(c.lessons[13]!.words[0].kanjiIds, ['kanji-人', 'kanji-日']);
  assert.deepEqual(c.lessons[13]!.grammarIds, ['grammar-13-01', 'grammar-13-02']);
  assert.equal(c.lessons[26], undefined);
});

test('links are absolute single-slash paths and only exist for real content', async () => {
  const c = await buildCatalog({ numbers: [1, 2], supported: [1, 2], kanjiOf, load: async n => (n === 1 ? lesson(['k-a']) : lesson(['b'], 0)) });
  assert.deepEqual(Object.keys(c.lessons[1]!.links).sort(), ['exercise', 'grammar', 'kanji', 'listening', 'vocab']);
  assert.deepEqual(Object.keys(c.lessons[2]!.links).sort(), ['exercise', 'grammar', 'vocab']);
  for (const l of Object.values(c.lessons)) for (const link of Object.values(l!.links)) assert.match(link, /^\/[^/]/);
});

test('revision changes when words are reordered but not when a load fails', async () => {
  const make = (ids: string[], fail = false) => buildCatalog({
    numbers: [1, 2], supported: [1, 2], kanjiOf, load: async n => { if (fail && n === 2) throw new Error('x'); return lesson(n === 1 ? ids : ['z']); },
  });
  const base = await make(['a', 'b']);
  assert.equal(base.revision, (await make(['a', 'b'])).revision);
  assert.notEqual(base.revision, (await make(['b', 'a'])).revision);
  assert.notEqual(base.revision, (await make(['a', 'b', 'c'])).revision);
});
