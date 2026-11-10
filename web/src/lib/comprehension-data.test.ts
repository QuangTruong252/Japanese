import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { COMPREHENSION_ITEMS } from './comprehension-data.ts';
import { hasClip } from './audio-clip.ts';
import audioIndex from '../data/n5/audio-index.json' with { type: 'json' };
import { validateIllustrationAsset } from './illustrations.ts';
import { stripFurigana } from './japanese.ts';
import { checkItem, checkSpeaker, lessonOf } from './scope-check.test-helpers.ts';
import type { ComprehensionItem } from '../types/drills.ts';
import { loadVocabMap } from './lessons.ts';
import characters from '../data/n5/characters.json' with { type: 'json' };

const PUBLIC_DIR = path.resolve(import.meta.dirname, '../../public');

const DIGITS = '〇一二三四五六七八九';
const UNITS: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };

/** Số kanji dưới 1 億 (一万二千, 二十, 三百五十) → số; NaN khi không phải số kanji. */
function kanjiToNumber(text: string): number {
  if (!/^[〇一二三四五六七八九十百千万]+$/u.test(text)) return NaN;
  // Dưới 1 万: 〇–九 ghép chữ số liền nhau, 十/百/千 nhân với chữ số đứng trước (mặc định 1).
  const section = (s: string) => {
    let sum = 0;
    let digit = 0;
    for (const ch of s) {
      if (DIGITS.includes(ch)) digit = digit * 10 + DIGITS.indexOf(ch);
      else {
        sum += (digit || 1) * UNITS[ch]!;
        digit = 0;
      }
    }
    return sum + digit;
  };
  const [high, low] = text.includes('万') ? text.split('万') as [string, string] : [null, text];
  return (high === null ? 0 : (high === '' ? 1 : section(high)) * 10000) + section(low);
}

/** Mọi (số, hậu tố) đọc được trong các câu thoại. */
function numbersIn(jps: string[]): { value: number; unit: string }[] {
  return jps.flatMap((jp) => [...stripFurigana(jp).matchAll(/([〇一二三四五六七八九十百千万]+)(歳|円)/gu)]
    .map((m) => ({ value: kanjiToNumber(m[1]!), unit: m[2]! })));
}

/** Câu thoại (jp) mà mục phát; `dialogue` lấy từ hội thoại có sẵn. */
async function linesOf(item: ComprehensionItem): Promise<{ speaker: string; jp: string }[]> {
  const { source } = item;
  if (source.kind === 'lines') return source.lines;
  const lesson = Number(/^l(\d{2})-/u.exec(source.dialogueId)?.[1]);
  const dialogue = ((await lessonOf(lesson)).dialogues ?? []).find((d) => d.id === source.dialogueId);
  assert.ok(dialogue, `${item.id}: không có hội thoại ${source.dialogueId}`);
  assert.ok(source.from >= 1 && source.from <= source.to && source.to <= dialogue.lines.length, `${item.id}: dòng ${source.from}-${source.to} ngoài hội thoại`);
  return dialogue.lines.slice(source.from - 1, source.to);
}

const listeningIds = new Set((audioIndex as { listening?: string[] }).listening ?? []);

test('id duy nhất; id, bài, nhân vật, câu tiếng Nhật và nguồn gốc của mọi mục hợp lệ', async () => {
  assert.equal(new Set(COMPREHENSION_ITEMS.map((i) => i.id)).size, COMPREHENSION_ITEMS.length, 'id trùng');
  for (const item of COMPREHENSION_ITEMS) {
    const lines = await linesOf(item);
    for (const line of lines) checkSpeaker(line.speaker, item.id);
    const optionTexts = (item.options ?? []).flatMap((o) => (o.kind === 'text' ? [o.jp] : []));
    // Câu của hội thoại có sẵn đã do dialogues.test kiểm; ở đây chỉ kiểm câu soạn riêng và lựa chọn chữ.
    const own = item.source.kind === 'lines' ? [...lines.map((l) => l.jp), ...optionTexts] : optionTexts;
    await checkItem(item, 'c', own, { matchSource: false, vocabIn: [...lines.map((l) => l.jp), ...optionTexts] });
  }
});

test('lựa chọn và đáp án khớp với mode', () => {
  for (const item of COMPREHENSION_ITEMS) {
    assert.ok(item.questionVi.trim(), `${item.id}: thiếu questionVi`);
    if (item.mode === 'number') {
      assert.equal(item.options, undefined, `${item.id}: number không có options`);
      assert.equal(item.answerId, undefined, `${item.id}: number không có answerId`);
      assert.ok(item.answerNumber, `${item.id}: thiếu answerNumber`);
      assert.ok(Number.isInteger(item.answerNumber.value) && item.answerNumber.value > 0 && item.answerNumber.value <= 99_999_999, `${item.id}: value không hợp lệ`);
      continue;
    }
    assert.equal(item.answerNumber, undefined, `${item.id}: ${item.mode} không có answerNumber`);
    const options = item.options ?? [];
    assert.ok(options.length >= 2 && options.length <= 4, `${item.id}: cần 2–4 lựa chọn`);
    assert.equal(new Set(options.map((o) => o.id)).size, options.length, `${item.id}: id lựa chọn trùng`);
    assert.ok(options.some((o) => o.id === item.answerId), `${item.id}: answerId không thuộc options`);
    for (const option of options) {
      assert.equal(option.kind, item.mode, `${item.id}: lựa chọn ${option.id} khác mode`);
      if (option.kind !== 'picture') continue;
      assert.doesNotThrow(() => validateIllustrationAsset(option.image), `${item.id}: tranh ${option.id} không hợp lệ`);
      assert.ok(option.image.alt.vi.trim(), `${item.id}: tranh ${option.id} thiếu alt`);
      assert.ok(existsSync(path.join(PUBLIC_DIR, option.image.src)), `${item.id}: thiếu file ${option.image.src}`);
    }
  }
});

test('number: giá trị và hậu tố đọc được từ câu thoại', async () => {
  for (const item of COMPREHENSION_ITEMS.filter((i) => i.mode === 'number')) {
    const { value, unit } = item.answerNumber!;
    const heard = numbersIn((await linesOf(item)).map((l) => l.jp));
    assert.ok(heard.some((n) => n.value === value && n.unit === unit), `${item.id}: không nghe được ${value}${unit} trong câu thoại`);
  }
});

test('kanjiToNumber: số kanji tới 99.999.999', () => {
  const cases: [string, number][] = [['二十', 20], ['十九', 19], ['三百五十', 350], ['千', 1000], ['一万二千', 12000], ['十万', 100000], ['万', 10000], ['九千九百九十九万九千九百九十九', 99_999_999], ['二〇', 20]];
  for (const [text, value] of cases) assert.equal(kanjiToNumber(text), value, text);
  assert.ok(Number.isNaN(kanjiToNumber('円')));
  assert.deepEqual(numbersIn(['一万二千円[いちまんにせんえん]です。']), [{ value: 12000, unit: '円' }]);
});

test('clip: dialogue dùng clip hội thoại có sẵn', async () => {
  for (const item of COMPREHENSION_ITEMS) {
    if (item.source.kind !== 'dialogue') continue;
    for (let n = item.source.from; n <= item.source.to; n++) {
      assert.ok(hasClip('dialogues', `${item.source.dialogueId}-${n}`), `${item.id}: thiếu clip dialogues/${item.source.dialogueId}-${n}`);
    }
  }
});

// Clip `listening` chỉ có sau task audio (nguồn mới trong build-audio và audio-index); đến lúc đó test bỏ qua
// khi chưa có mục `lines` nào, và đỏ nếu có mục `lines` mà thiếu clip.
const linesItems = COMPREHENSION_ITEMS.filter((i) => i.source.kind === 'lines');
test('clip: lines có clip listening cho từng dòng', { skip: linesItems.length === 0 && 'chưa có mục lời thoại soạn riêng' }, () => {
  for (const item of linesItems) {
    if (item.source.kind !== 'lines') continue;
    item.source.lines.forEach((_, i) => assert.ok(listeningIds.has(`${item.id}-${i + 1}`), `${item.id}: thiếu clip listening/${item.id}-${i + 1}`));
  }
});

// Nội dung soạn dần theo bài: chỉ xét các bài đã có mục.
test('số lượng: bài nào có nghe hiểu thì có 6–8 mục', { skip: COMPREHENSION_ITEMS.length === 0 && 'comprehension.json chưa có nội dung' }, () => {
  for (const lesson of new Set(COMPREHENSION_ITEMS.map((i) => i.lesson))) {
    const count = COMPREHENSION_ITEMS.filter((i) => i.lesson === lesson).length;
    assert.ok(count >= 6 && count <= 8, `bài ${lesson}: có ${count} mục, cần 6–8`);
  }
});

test('picture: labelJp là từ vựng của chính tranh (trong phạm vi bài) hoặc tên nhân vật của chân dung', async () => {
  const vocab = await loadVocabMap(Array.from({ length: 25 }, (_, i) => i + 1));
  const wordsBySrc = new Map<string, string[]>();
  for (const [lesson, words] of vocab) {
    for (const w of words) if (w.illustration) wordsBySrc.set(`${lesson}:${w.illustration.src}`, [...(wordsBySrc.get(`${lesson}:${w.illustration.src}`) ?? []), w.word]);
  }
  const nameBySrc = new Map(Object.values(characters).map((c) => [c.avatar.src, c.name]));
  for (const item of COMPREHENSION_ITEMS.filter((i) => i.mode === 'picture')) {
    for (const option of item.options ?? []) {
      if (option.kind !== 'picture' || option.labelJp === undefined) continue;
      const own = [...vocab.keys()].filter((l) => l <= item.lesson).flatMap((l) => wordsBySrc.get(`${l}:${option.image.src}`) ?? []);
      const ok = own.includes(option.labelJp) || nameBySrc.get(option.image.src) === option.labelJp
        // トイレ（お 手洗い）: từ vựng ghi kèm cách nói lịch sự trong ngoặc, nhãn chỉ lấy dạng chính.
        || own.some((w) => w.startsWith(`${option.labelJp}（`));
      assert.ok(ok, `${item.id}: labelJp "${option.labelJp}" của tranh ${option.id} không khớp từ vựng của tranh`);
    }
  }
});
