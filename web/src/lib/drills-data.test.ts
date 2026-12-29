import { test } from 'node:test';
import { ALL } from './catalogs-all.ts';
import assert from 'node:assert/strict';
import { LAST_N5_LESSON } from './lesson-range.ts';
import { drillToQuestions, isKanjiReading } from './drills.ts';
import {
  checkDrill, checkFill, checkMatch, checkOrder, checkReadingDrill, checkSituation, knownSentences, lessonOf, readingOf, realSentencesFrom,
} from './scope-check.test-helpers.ts';
import type { Lesson } from '../types/index.ts';
import type { Drill, FillDrill, Line } from '../types/drills.ts';

test('id duy nhất; id, bài, nhân vật, câu tiếng Nhật và nguồn gốc của mọi mục hợp lệ', async () => {
  assert.equal(new Set(ALL.drills.items.map((d) => d.id)).size, ALL.drills.items.length, 'id trùng');
  const known = await knownSentences();
  for (const drill of ALL.drills.items) {
    assert.deepEqual(await checkDrill(drill, known), []);
  }
});

test('fill: lựa chọn, chỗ trống và đáp án không mơ hồ', async () => {
  const known = await knownSentences();
  for (const drill of ALL.drills.items.filter((d): d is FillDrill => d.kind === 'fill')) checkFill(drill, known);
});

const NEED_SITUATION = ['d02-fill-01', 'd03-fill-02', 'd03-fill-04', 'd03-fill-05', 'd03-fill-09'];

test('situationVi: không rỗng, không chứa đáp án hay lựa chọn; năm ca cần dữ kiện đều có', () => {
  for (const id of NEED_SITUATION) assert.ok((ALL.drills.items.find((d) => d.id === id) as FillDrill | undefined)?.situationVi, `${id}: thiếu situationVi`);
  for (const drill of ALL.drills.items.filter((d): d is FillDrill => d.kind === 'fill')) checkSituation(drill);
});

test('mỗi bài 7, 8, 9 có ít nhất một câu đọc số', () => {
  for (const n of [7, 8, 9]) assert.ok(ALL.drills.items.some((d) => d.kind === 'reading' && d.lesson === n), `bài ${n}: chưa có câu reading`);
});

test('fill hai dòng: chỉ dòng chứa chỗ trống đang xét bị đối chiếu', () => {
  const line = (speaker: string, jp: string): Line => ({ speaker, jp, vi: '' });
  const drill = {
    id: 'd01-fill-x', kind: 'fill', lesson: 1, grammarIds: ['wa-desu'], vocabIds: [], origin: 'reuse',
    lines: [line('mai', 'マイさん{0} 学生です。'), line('tanaka', 'はい、学生です。')],
    blanks: [{ choices: ['は', 'も'], answer: 'は', cueVi: 'x' }],
  } as FillDrill;
  const known = new Set(['はい、学生です。', 'マイさんは学生です。']);
  assert.deepEqual(realSentencesFrom(drill, 0, 'も', known), []);
  assert.deepEqual(realSentencesFrom(drill, 0, 'は', known), ['マイさんは 学生です。']);
  known.add('マイさんも学生です。');
  assert.deepEqual(realSentencesFrom(drill, 0, 'も', known), ['マイさんも 学生です。']);
});

test('match: 3–5 cặp, hai vế không trùng', () => {
  for (const drill of ALL.drills.items) if (drill.kind === 'match') checkMatch(drill);
});

test('order: nối khối lại đúng câu, 3–6 khối không trùng', () => {
  for (const drill of ALL.drills.items) if (drill.kind === 'order') checkOrder(drill);
});

test('reading: target nằm trong câu, answer đúng cách đọc furigana, đáp án sai khác nhau', () => {
  for (const drill of ALL.drills.items) if (drill.kind === 'reading') checkReadingDrill(drill);
});

test('readingOf: chỉ nhận target nằm trọn trong cụm furigana', () => {
  assert.equal(readingOf('一万二千円[いちまんにせんえん]です。', '一万二千円'), 'いちまんにせんえん');
  assert.equal(readingOf('十九歳[じゅうきゅうさい]です。', '二十歳'), null);
  assert.equal(readingOf('十九歳[じゅうきゅうさい]です。', '九歳'), null);
});

const questionCount = (drills: readonly Drill[], lessons: Lesson[]): Record<number, number> => {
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

const N5_LESSONS_WITH_CHECKPOINTS = new Set(Array.from({ length: 18 }, (_, i) => i + 8));

test('số lượng: bài N5 có đề luyện đủ ≥ 12 câu, bài N4 đủ ≥ 7 câu luyện; bài đã có câu chốt thì đúng 2 câu', { skip: ALL.drills.items.length === 0 && 'drills.json chưa có nội dung' }, async () => {
  const present = [...new Set(ALL.drills.items.map((d) => d.lesson))];
  const counts = questionCount(ALL.drills.items, await Promise.all(present.map(lessonOf)));
  for (const lesson of present) {
    const checkpoints = ALL.drills.items.filter((d) => d.lesson === lesson && d.use === 'checkpoint').length;
    const practice = (counts[lesson] ?? 0) - checkpoints;
    const n4 = lesson > LAST_N5_LESSON;
    assert.ok(practice >= (n4 ? 7 : 12), `bài ${lesson}: chỉ có ${practice} câu`);
    assert.equal(checkpoints, n4 || N5_LESSONS_WITH_CHECKPOINTS.has(lesson) ? 2 : 0, `bài ${lesson}: số câu chốt`);
  }
});

test('mọi drill reading đều được nhận diện là câu chọn cách đọc kanji, drill khác thì không', () => {
  const lessonStub = (d: Drill) => ({ number: d.lesson, grammar: d.grammarIds.map((id) => ({ id })) }) as unknown as Lesson;
  for (const d of ALL.drills.items) {
    for (const q of drillToQuestions(d, lessonStub(d))) assert.equal(isKanjiReading(q), d.kind === 'reading', q.id);
  }
});
