import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPREHENSION_ITEMS } from './comprehension-data.ts';
import { DICTATION_SENTENCES } from './dictation.ts';
import { DRILL_LEVELS, DRILLS } from './drills-data.ts';
import { READING_PASSAGES } from './reading-data.ts';
import { TRANSLATION_SENTENCES, type TranslationSentence } from './translation-data.ts';
import type { DictationSentence } from './dictation.ts';
import { DEFAULT_CATALOG, dictationForLesson, partCounts, partPoolSizes, readingsForLesson, translationIdsForLesson, visibleParts, type LessonSetCatalog } from './lesson-set.ts';
import { expectedLessonPartCount, indexedPartCounts } from './lesson-parts.ts';
import { wrongKuruReadings } from './scope-check.test-helpers.ts';
import { LAST_LESSON, LAST_N5_LESSON } from './lesson-range.ts';
import type { ComprehensionItem } from '../types/drills.ts';
import type { ReadingPassage } from '../types/reading.ts';

const assertUnique = (name: string, ids: readonly string[]) => {
  const seen = new Set<string>();
  for (const id of ids) {
    assert.ok(!seen.has(id), `${name}: id trùng ${id}`);
    seen.add(id);
  }
};

test('id của năm kho duy nhất xuyên cấp', () => {
  assertUnique('drills', DRILLS.map((d) => d.id));
  assertUnique('comprehension', COMPREHENSION_ITEMS.map((d) => d.id));
  assertUnique('dictation', DICTATION_SENTENCES.map((d) => d.id));
  assertUnique('translation', TRANSLATION_SENTENCES.map((d) => d.id));
  assertUnique('reading', READING_PASSAGES.map((d) => d.id));
});

test('số phần suy từ dữ liệu: bài 1–3 là 7, 4–25 và bài N4 đã có đề luyện là 8, bài N4 còn lại là 4', () => {
  const released = new Set(DRILL_LEVELS.n4.map((drill) => drill.lesson));
  for (let lesson = 1; lesson <= LAST_LESSON; lesson++) {
    const expected = lesson <= 3 ? 7 : lesson <= LAST_N5_LESSON || released.has(lesson) ? 8 : 4;
    assert.equal(expectedLessonPartCount(lesson), expected, `bài ${lesson}`);
  }
});

test('chỉ mục phần khớp số câu thật của từng bài', () => {
  for (let lesson = 1; lesson <= LAST_LESSON; lesson++) {
    const live = partCounts(lesson, [], DEFAULT_CATALOG);
    const sized = partPoolSizes(lesson, [], DEFAULT_CATALOG);
    const indexed = indexedPartCounts(lesson);
    for (const part of ['dictation', 'comprehension', 'translation', 'reading'] as const) {
      assert.equal(indexed[part], sized[part], `bài ${lesson} ${part}`);
      assert.equal(indexed[part] > 0, live[part] > 0, `bài ${lesson} ${part} hiện`);
    }
  }
});

const sentence = (id: string, lesson: number, minimumLesson: number) =>
  ({ id, lesson, minimumLesson, jp: 'x', kana: 'x', vi: 'x' }) as DictationSentence;
const translation = (id: string, minimumLesson: number) =>
  ({ id, minimumLesson, source: { kind: 'vocab', lesson: minimumLesson, wordId: id }, jp: 'x', vi: 'x', keywords: [], snapshot: id }) as TranslationSentence;
const comprehension = (id: string, lesson: number) => ({ id, lesson }) as ComprehensionItem;
const passage = (id: string, lesson: number) =>
  ({ id, source: { kind: 'minna-dialogue', lesson }, coverage: { vocab: { byLesson: {} }, grammar: { byLesson: {} } } }) as unknown as ReadingPassage;

const fakeN4: LessonSetCatalog = {
  dictation: [...DICTATION_SENTENCES.filter((s) => s.lesson <= LAST_N5_LESSON), sentence('n4-d-1', 26, 26), sentence('n4-d-old', 12, 26)],
  comprehension: [...COMPREHENSION_ITEMS.filter((i) => i.lesson <= LAST_N5_LESSON), comprehension('n4-c-1', 26)],
  translation: [...TRANSLATION_SENTENCES.filter((s) => s.minimumLesson <= LAST_N5_LESSON), translation('n4-t-1', 26)],
  reading: [...Array.from({ length: LAST_N5_LESSON }, (_, i) => readingsForLesson(i + 1)).flat(), passage('n4-r-1', 26)],
};

test('bài N4 có đủ năm kho thì hiện đủ phần', () => {
  const counts = partCounts(26, [], fakeN4);
  assert.deepEqual(visibleParts(counts), ['dictation', 'comprehension', 'translation', 'reading']);
  assert.equal(counts.dictation, 2);
  assert.equal(counts.comprehension, 1);
  assert.equal(counts.translation, 1);
  assert.equal(counts.reading, 1);
  assert.deepEqual(visibleParts(partCounts(27, [], fakeN4)), []);
});

test('bài 25 không lẫn nội dung bài 26, bài 26 nhận câu nguồn cũ theo mốc mở', () => {
  assert.deepEqual(dictationForLesson(25, fakeN4.dictation).map((s) => s.id).filter((id) => id.startsWith('n4-')), []);
  assert.deepEqual(dictationForLesson(26, fakeN4.dictation).map((s) => s.id).sort(), ['n4-d-1', 'n4-d-old']);
  assert.deepEqual(translationIdsForLesson(25, fakeN4.translation).filter((id) => id.startsWith('n4-')), []);
  assert.deepEqual(readingsForLesson(25, fakeN4.reading).map((p) => p.id).filter((id) => id.startsWith('n4-')), []);
});

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMPORT = /(?:^|\n)\s*(import|export)\s+(type\s+)?([^'";]*?\s+from\s+)?['"]([^'"]+)['"]/gu;

function staticJson(entries: string[]): string[] {
  const seen = new Set<string>();
  const json: string[] = [];
  const stack = [...entries];
  while (stack.length) {
    const file = stack.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (file.endsWith('.json')) {
      json.push(path.relative(appRoot, file).replaceAll('\\', '/'));
      continue;
    }
    for (const match of fs.readFileSync(file, 'utf8').matchAll(IMPORT)) {
      if (match[2] || (match[1] === 'export' && !match[3])) continue;
      const spec = match[4]!;
      const base = spec.startsWith('@/') ? path.join(appRoot, spec.slice(2)) : spec.startsWith('.') ? path.resolve(path.dirname(file), spec) : null;
      const found = base && ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((ext) => base + ext).find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
      if (found) stack.push(found);
    }
  }
  return json;
}

test('cách đọc của 来 khớp đuôi động từ trong mọi dữ liệu bài học', () => {
  const dataRoot = path.join(appRoot, 'data');
  for (const file of fs.readdirSync(dataRoot, { recursive: true, encoding: 'utf8' })) {
    if (file.endsWith('.json')) assert.deepEqual(wrongKuruReadings(fs.readFileSync(path.join(dataRoot, file), 'utf8')), [], file);
  }
  for (const wrong of ['来[こ]ませんでした', '来[き]ない', '来[く]て']) assert.equal(wrongKuruReadings(wrong).length, 1, wrong);
  assert.deepEqual(wrongKuruReadings('来[こ]ない 来[こ]られる 来[き]ます 来[き]た 来[く]る 来[く]れば'), []);
});

test('trang đầu / và /on-tap không kéo tĩnh kho câu nào', () => {
  const stores = /(drills|comprehension|dictation|translation|reading)\.json$/u;
  for (const page of ['page.tsx', 'on-tap/page.tsx']) {
    const files = staticJson([path.join(appRoot, 'app/layout.tsx'), path.join(appRoot, 'app', page)]);
    assert.deepEqual(files.filter((f) => stores.test(f)), [], page);
  }
});
