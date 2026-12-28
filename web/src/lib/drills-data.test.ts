import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DRILLS } from './drills-data.ts';
import { AVAILABLE_LESSONS } from './lessons.ts';
import { parseFurigana, stripFurigana } from './japanese.ts';
import { TRANSLATION_SENTENCES } from './translation-data.ts';
import { DICTATION_SENTENCES } from './dictation.ts';
import { drillToQuestions, isKanjiReading } from './drills.ts';
import { checkItem, checkSpeaker, lessonOf } from './scope-check.test-helpers.ts';
import type { Lesson } from '../types/index.ts';
import type { Drill, FillDrill, Line, ReadingDrill } from '../types/drills.ts';

const compact = (text: string) => stripFurigana(text).replace(/[ 　]/gu, '');

/** Câu `jp` của mục sau khi mọi chỗ trống đã điền; `blank`/`choice` thay riêng một chỗ để thử đáp án khác. */
const fillLines = (drill: FillDrill, blank?: number, choice?: string, only = false): string[] =>
  drill.lines.filter((line) => !only || line.jp.includes(`{${blank}}`)).map((line) => line.jp.replace(/\{(\d+)\}/gu, (_, n: string) => (Number(n) === blank ? choice! : drill.blanks[Number(n)]!.answer)));

const linesOf = (drill: Drill): Line[] =>
  drill.kind === 'fill' ? drill.lines : drill.kind === 'match' ? drill.pairs.flatMap((p) => [p.q, p.a]) : [];

const sentencesOf = (drill: Drill): string[] =>
  drill.kind === 'fill' ? fillLines(drill)
  : drill.kind === 'match' ? drill.pairs.flatMap((p) => [p.q.jp, p.a.jp])
  : [drill.jp];

/** Cách đọc của `target` suy từ furigana của `jp`; null khi `target` không nằm trọn trong các cụm furigana. */
function readingOf(jp: string, target: string): string | null {
  const start = stripFurigana(jp).indexOf(target);
  if (start < 0) return null;
  let pos = 0;
  let kana = '';
  let covered = 0;
  for (const { base, ruby } of parseFurigana(jp)) {
    const end = pos + base.length;
    if (pos >= start && end <= start + target.length) {
      kana += ruby ?? base;
      covered += base.length;
    }
    pos = end;
  }
  return covered === target.length ? kana : null;
}

// Cặp trợ từ dễ cùng đúng trong một câu; cần `cueVi` chốt ngữ cảnh.
const CONFUSABLE = [['は', 'も'], ['は', 'が'], ['の', 'は']];

/** Câu thật tạo ra khi đổi chỗ trống `i` thành `choice`; chỉ xét dòng chứa chỗ đó, các dòng khác giữ nguyên nên luôn là câu thật. */
const realSentencesFrom = (drill: FillDrill, i: number, choice: string, known: Set<string>): string[] =>
  fillLines(drill, i, choice, true).filter((text) => known.has(compact(text)));

test('id duy nhất; id, bài, nhân vật, câu tiếng Nhật và nguồn gốc của mọi mục hợp lệ', async () => {
  assert.equal(new Set(DRILLS.map((d) => d.id)).size, DRILLS.length, 'id trùng');
  for (const drill of DRILLS) {
    assert.ok(AVAILABLE_LESSONS.includes(drill.lesson), `${drill.id}: lesson không có trong app`);
    for (const line of linesOf(drill)) checkSpeaker(line.speaker, drill.id);
    if ('speaker' in drill && drill.speaker) checkSpeaker(drill.speaker, drill.id);
    await checkItem(drill, 'd', sentencesOf(drill));
  }
});

test('fill: lựa chọn, chỗ trống và đáp án không mơ hồ', async () => {
  const known = new Set<string>([...TRANSLATION_SENTENCES, ...DICTATION_SENTENCES].map((s) => compact(s.jp)));
  for (const n of AVAILABLE_LESSONS) {
    const lesson = await lessonOf(n);
    for (const d of lesson.dialogues ?? []) d.lines.forEach((l) => known.add(compact(l.jp)));
    for (const g of lesson.grammar) g.examples.forEach((e) => known.add(compact(e.jp)));
  }
  for (const drill of DRILLS.filter((d): d is FillDrill => d.kind === 'fill')) {
    const used = new Set([...drill.lines.map((l) => l.jp).join('').matchAll(/\{(\d+)\}/gu)].map((m) => Number(m[1])));
    assert.equal(used.size, drill.blanks.length, `${drill.id}: số {n} khác số blanks`);
    assert.ok(drill.lines.length >= 1 && drill.lines.length <= 4, `${drill.id}: cần 1–4 dòng`);
    drill.blanks.forEach((blank, i) => {
      const at = `${drill.id} blank ${i}`;
      assert.ok(used.has(i), `${at}: không có {${i}} trong lines`);
      assert.ok(blank.choices.length >= 2 && blank.choices.length <= 4, `${at}: cần 2–4 lựa chọn`);
      assert.equal(new Set(blank.choices).size, blank.choices.length, `${at}: lựa chọn trùng`);
      assert.ok(blank.choices.includes(blank.answer), `${at}: answer không nằm trong choices`);
      for (const a of blank.accept ?? []) assert.ok(blank.choices.includes(a), `${at}: accept "${a}" không nằm trong choices`);
      const accepted = new Set([blank.answer, ...(blank.accept ?? [])]);
      if (CONFUSABLE.some((pair) => pair.every((p) => blank.choices.includes(p)))) assert.ok(blank.cueVi?.trim(), `${at}: cặp dễ nhầm cần cueVi`);
      for (const choice of blank.choices.filter((c) => !accepted.has(c))) {
        const real = realSentencesFrom(drill, i, choice, known);
        assert.deepEqual(real, [], `${at}: lựa chọn sai "${choice}" tạo ra câu thật`);
      }
    });
  }
});

const NEED_SITUATION = ['d02-fill-01', 'd03-fill-02', 'd03-fill-04', 'd03-fill-05', 'd03-fill-09'];

test('situationVi: không rỗng, không chứa đáp án hay lựa chọn; năm ca cần dữ kiện đều có', () => {
  for (const id of NEED_SITUATION) assert.ok((DRILLS.find((d) => d.id === id) as FillDrill | undefined)?.situationVi, `${id}: thiếu situationVi`);
  for (const drill of DRILLS.filter((d): d is FillDrill => d.kind === 'fill')) {
    if (drill.situationVi === undefined) continue;
    assert.ok(drill.situationVi.trim(), `${drill.id}: situationVi rỗng`);
    assert.doesNotMatch(drill.situationVi, /[\u3040-\u30ff\u4e00-\u9fff]/, `${drill.id}: situationVi có chữ Nhật`);
    for (const blank of drill.blanks) {
      for (const text of [blank.answer, ...(blank.accept ?? []), ...blank.choices].map(stripFurigana)) {
        assert.ok(!drill.situationVi.includes(text), `${drill.id}: situationVi chứa lựa chọn "${text}"`);
      }
    }
  }
});

test('mỗi bài 7, 8, 9 có ít nhất một câu đọc số', () => {
  for (const n of [7, 8, 9]) assert.ok(DRILLS.some((d) => d.kind === 'reading' && d.lesson === n), `bài ${n}: chưa có câu reading`);
});

test('fill hai dòng: chỉ dòng chứa chỗ trống đang xét bị đối chiếu', () => {
  const line = (speaker: string, jp: string): Line => ({ speaker, jp, vi: '' });
  const drill = {
    id: 'd01-fill-x', kind: 'fill', lesson: 1, grammarIds: ['wa-desu'], vocabIds: [], origin: 'reuse',
    lines: [line('mai', 'マイさん{0} 学生です。'), line('tanaka', 'はい、学生です。')],
    blanks: [{ choices: ['は', 'も'], answer: 'は', cueVi: 'x' }],
  } as FillDrill;
  // Dòng 2 là câu thật nhưng không chứa chỗ trống; đáp án sai ở dòng 1 không tạo câu thật.
  const known = new Set(['はい、学生です。', 'マイさんは学生です。']);
  assert.deepEqual(realSentencesFrom(drill, 0, 'も', known), []);
  // Đáp án sai mà vẫn ra câu thật thì vẫn bị bắt.
  assert.deepEqual(realSentencesFrom(drill, 0, 'は', known), ['マイさんは 学生です。']);
  known.add('マイさんも学生です。');
  assert.deepEqual(realSentencesFrom(drill, 0, 'も', known), ['マイさんも 学生です。']);
});

test('match: 3–5 cặp, hai vế không trùng', () => {
  for (const drill of DRILLS) {
    if (drill.kind !== 'match') continue;
    assert.ok(drill.pairs.length >= 3 && drill.pairs.length <= 5, `${drill.id}: cần 3–5 cặp`);
    for (const side of ['q', 'a'] as const) {
      const jps: string[] = drill.pairs.map((p) => compact(p[side].jp));
      assert.equal(new Set(jps).size, jps.length, `${drill.id}: vế ${side} trùng`);
    }
  }
});

test('order: nối khối lại đúng câu, 3–6 khối không trùng', () => {
  for (const drill of DRILLS) {
    if (drill.kind !== 'order') continue;
    assert.equal(drill.blocks.join(''), compact(drill.jp), `${drill.id}: blocks nối lại khác jp`);
    assert.ok(drill.blocks.length >= 3 && drill.blocks.length <= 6, `${drill.id}: cần 3–6 khối`);
    assert.equal(new Set(drill.blocks).size, drill.blocks.length, `${drill.id}: khối trùng`);
  }
});

test('reading: target nằm trong câu, answer đúng cách đọc furigana, đáp án sai khác nhau', () => {
  for (const drill of DRILLS.filter((d): d is ReadingDrill => d.kind === 'reading')) {
    assert.equal(readingOf(drill.jp, drill.target), drill.answer, `${drill.id}: answer lệch furigana của target`);
    assert.ok(drill.distractors.length >= 2 && drill.distractors.length <= 3, `${drill.id}: cần 2–3 đáp án sai`);
    const all = [drill.answer, ...drill.distractors];
    assert.equal(new Set(all).size, all.length, `${drill.id}: đáp án trùng`);
    for (const kana of all) assert.match(kana, /^[ぁ-ゟー]+$/u, `${drill.id}: "${kana}" phải là hiragana`);
  }
});

test('readingOf: chỉ nhận target nằm trọn trong cụm furigana', () => {
  assert.equal(readingOf('一万二千円[いちまんにせんえん]です。', '一万二千円'), 'いちまんにせんえん');
  assert.equal(readingOf('十九歳[じゅうきゅうさい]です。', '二十歳'), null);
  assert.equal(readingOf('十九歳[じゅうきゅうさい]です。', '九歳'), null);
});

/** Số câu runner nhận được từ các mục: đúng bằng số `QuestionItem` mà `drillToQuestions` sinh ra. */
const questionCount = (drills: Drill[], lessons: Lesson[]): Record<number, number> => {
  const counts: Record<number, number> = {};
  for (const d of drills) {
    const lesson = lessons.find((l) => l.number === d.lesson)!;
    counts[d.lesson] = (counts[d.lesson] ?? 0) + drillToQuestions(d, lesson).length;
  }
  return counts;
};

test('mỗi mục một câu; fill nhiều chỗ trống gộp thành 1 câu mang đủ blanks', async () => {
  const lesson1 = await lessonOf(1);
  const g = lesson1.grammar[0]!.id;
  const base = { lesson: 1, grammarIds: [g], vocabIds: [], origin: 'reuse' as const };
  const line: Line = { speaker: 'mai', jp: 'x{0}', vi: '' };
  const match = (id: string): Drill => ({ ...base, id, kind: 'match', pairs: Array.from({ length: 4 }, () => ({ q: line, a: line })) });
  assert.deepEqual(questionCount([match('d01-match-01'), match('d01-match-02'), match('d01-match-03')], [lesson1]), { 1: 3 });
  const fill: Drill = { ...base, id: 'd01-fill-01', kind: 'fill', lines: [line], blanks: [{ choices: ['は', 'も'], answer: 'は' }, { choices: ['は', 'も'], answer: 'も' }] };
  assert.deepEqual(questionCount([fill, match('d01-match-01')], [lesson1]), { 1: 2 });
  assert.equal(drillToQuestions(fill, lesson1)[0]?.blanks?.length, 2);
});

// Nội dung soạn dần theo bài: chỉ xét các bài đã có mục.
test('số lượng: bài nào có câu kiểu sách thì đủ ≥ 12 câu sau khi bung chỗ trống', { skip: DRILLS.length === 0 && 'drills.json chưa có nội dung' }, async () => {
  const present = [...new Set(DRILLS.map((d) => d.lesson))];
  const counts = questionCount(DRILLS, await Promise.all(present.map(lessonOf)));
  for (const lesson of present) assert.ok((counts[lesson] ?? 0) >= 12, `bài ${lesson}: chỉ có ${counts[lesson] ?? 0} câu`);
});

test('mọi drill reading đều được nhận diện là câu chọn cách đọc kanji, drill khác thì không', () => {
  const lessonStub = (d: Drill) => ({ number: d.lesson, grammar: d.grammarIds.map((id) => ({ id })) }) as unknown as Lesson;
  for (const d of DRILLS) {
    for (const q of drillToQuestions(d, lessonStub(d))) assert.equal(isKanjiReading(q), d.kind === 'reading', q.id);
  }
});
