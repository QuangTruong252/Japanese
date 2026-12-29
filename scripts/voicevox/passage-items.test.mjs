import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { passageItems, passageLesson } from './passage-items.mjs';

const voice = { speaker: 'No.7', style: 'ノーマル' };
const passages = [
  { kind: 'dialogue', sentences: [{ id: 'd-1', jp: 'a' }] },
  { kind: 'passage', sentences: [{ id: 'p-1', jp: 'b' }, { id: 'p-2', jp: 'c' }] },
];
assert.deepEqual(passageItems(passages, voice), [
  { id: 'p-1', jp: 'b', voice },
  { id: 'p-2', jp: 'c', voice },
]);

const real = JSON.parse(readFileSync(new URL('../../web/src/data/n5/reading.json', import.meta.url), 'utf8')).passages;
assert.equal(passageItems(real, voice).length, 218);

assert.equal(passageLesson({ coverage: { vocab: { byLesson: { 2: 1, 43: 1 } }, grammar: { byLesson: { 9: 1 } } } }), 43);
