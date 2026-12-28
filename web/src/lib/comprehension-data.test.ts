import { test } from 'node:test';
import { ALL } from './catalogs-all.ts';
import assert from 'node:assert/strict';
import path from 'node:path';
import { hasClip } from './audio-clip.ts';
import audioIndex from '../data/n5/audio-index.json' with { type: 'json' };
import { checkComprehensionContent, checkComprehensionNumber, checkComprehensionOptions, kanjiToNumber, numbersIn } from './scope-check.test-helpers.ts';
import { loadVocabMap } from './lessons.ts';
import characters from '../data/n5/characters.json' with { type: 'json' };

const PUBLIC_DIR = path.resolve(import.meta.dirname, '../../public');

const listeningIds = new Set((audioIndex as { listening?: string[] }).listening ?? []);

test('id duy nhất; id, bài, nhân vật, câu tiếng Nhật và nguồn gốc của mọi mục hợp lệ', async () => {
  assert.equal(new Set(ALL.comprehension.items.map((i) => i.id)).size, ALL.comprehension.items.length, 'id trùng');
  for (const item of ALL.comprehension.items) await checkComprehensionContent(item);
});

test('lựa chọn và đáp án khớp với mode', () => {
  for (const item of ALL.comprehension.items) checkComprehensionOptions(item, PUBLIC_DIR);
});

test('number: giá trị và hậu tố đọc được từ câu thoại', async () => {
  for (const item of ALL.comprehension.items) await checkComprehensionNumber(item);
});

test('kanjiToNumber: số kanji tới 99.999.999', () => {
  const cases: [string, number][] = [['二十', 20], ['十九', 19], ['三百五十', 350], ['千', 1000], ['一万二千', 12000], ['十万', 100000], ['万', 10000], ['九千九百九十九万九千九百九十九', 99_999_999], ['二〇', 20]];
  for (const [text, value] of cases) assert.equal(kanjiToNumber(text), value, text);
  assert.ok(Number.isNaN(kanjiToNumber('円')));
  assert.deepEqual(numbersIn(['一万二千円[いちまんにせんえん]です。']), [{ value: 12000, unit: '円' }]);
});

test('clip: dialogue dùng clip hội thoại có sẵn', async () => {
  for (const item of ALL.comprehension.items) {
    if (item.source.kind !== 'dialogue') continue;
    for (let n = item.source.from; n <= item.source.to; n++) {
      assert.ok(hasClip('dialogues', `${item.source.dialogueId}-${n}`), `${item.id}: thiếu clip dialogues/${item.source.dialogueId}-${n}`);
    }
  }
});

const linesItems = ALL.comprehension.items.filter((i) => i.source.kind === 'lines');
test('clip: lines có clip listening cho từng dòng', { skip: linesItems.length === 0 && 'chưa có mục lời thoại soạn riêng' }, () => {
  for (const item of linesItems) {
    if (item.source.kind !== 'lines') continue;
    item.source.lines.forEach((_, i) => assert.ok(listeningIds.has(`${item.id}-${i + 1}`), `${item.id}: thiếu clip listening/${item.id}-${i + 1}`));
  }
});

test('số lượng: bài nào có nghe hiểu thì có 6–10 mục', { skip: ALL.comprehension.items.length === 0 && 'comprehension.json chưa có nội dung' }, () => {
  for (const lesson of new Set(ALL.comprehension.items.map((i) => i.lesson))) {
    const count = ALL.comprehension.items.filter((i) => i.lesson === lesson).length;
    assert.ok(count >= 6 && count <= 10, `bài ${lesson}: có ${count} mục, cần 6–10`);
  }
});

test('picture: labelJp là từ vựng của chính tranh (trong phạm vi bài) hoặc tên nhân vật của chân dung', async () => {
  const vocab = await loadVocabMap(Array.from({ length: 25 }, (_, i) => i + 1));
  const wordsBySrc = new Map<string, string[]>();
  for (const [lesson, words] of vocab) {
    for (const w of words) if (w.illustration) wordsBySrc.set(`${lesson}:${w.illustration.src}`, [...(wordsBySrc.get(`${lesson}:${w.illustration.src}`) ?? []), w.word]);
  }
  const nameBySrc = new Map(Object.values(characters).map((c) => [c.avatar.src, c.name]));
  for (const item of ALL.comprehension.items.filter((i) => i.mode === 'picture')) {
    for (const option of item.options ?? []) {
      if (option.kind !== 'picture' || option.labelJp === undefined) continue;
      const own = [...vocab.keys()].filter((l) => l <= item.lesson).flatMap((l) => wordsBySrc.get(`${l}:${option.image.src}`) ?? []);
      const ok = own.includes(option.labelJp) || nameBySrc.get(option.image.src) === option.labelJp
        || own.some((w) => w.startsWith(`${option.labelJp}（`));
      assert.ok(ok, `${item.id}: labelJp "${option.labelJp}" của tranh ${option.id} không khớp từ vựng của tranh`);
    }
  }
});
