import { test } from 'node:test';
import { ALL, LEVELS } from './catalogs-all.ts';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import n5 from '../data/n5/translation.json' with { type: 'json' };
import n4 from '../data/n4/translation.json' with { type: 'json' };
import { loadLesson, loadVocab } from './lessons.ts';
import { LAST_LESSON, LAST_N5_LESSON } from './lesson-range.ts';
import { tokenizer } from './scope-check.test-helpers.ts';
import { containsKanji, stripFurigana, toKanaSentence } from './japanese.ts';

const fingerprint = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const compact = (text: string) => stripFurigana(text).replace(/[\s　]/gu, '');
const hira = (text: string) => text.replace(/[ァ-ヶ]/gu, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
const SKIPPED_POS = ['助詞', '助動詞', '記号', '接頭詞'];

const lessons = await Promise.all(Array.from({ length: LAST_LESSON }, (_, i) => loadLesson(i + 1)));
const vocab = await Promise.all(Array.from({ length: LAST_LESSON }, (_, i) => loadVocab(i + 1)));
const haystackUpTo = (limit: number) => vocab.slice(0, limit).flat()
  .flatMap((word) => [word.word, word.kana])
  .map((text) => stripFurigana(text).replace(/\[[^\]]*\]/gu, '').replace(/[〜～…\s　]/gu, ''))
  .join('|');

test('id duy nhất, câu/nghĩa nguyên văn nguồn, snapshot đổi thì buộc duyệt lại', () => {
  assert.equal(new Set(ALL.translation.items.map((sentence) => sentence.id)).size, ALL.translation.items.length);
  assert.equal(ALL.translation.items.length, n5.sentences.length + n4.sentences.length);
  for (const sentence of ALL.translation.items) {
    if (sentence.source.kind === 'grammar') {
      const { lesson, grammarId, exampleIndex } = sentence.source;
      assert.equal(sentence.id, `g-l${String(lesson).padStart(2, '0')}-${grammarId}-${exampleIndex}`);
      const grammar = lessons[lesson - 1].grammar.find((point) => point.id === grammarId);
      assert.ok(grammar, sentence.id);
      const example = grammar.examples[exampleIndex];
      assert.equal(sentence.jp, example.jp, `${sentence.id}: câu nguồn đổi, cần duyệt lại`);
      assert.equal(sentence.vi, example.translation.vi, `${sentence.id}: nghĩa nguồn đổi, cần duyệt lại`);
      assert.equal(sentence.snapshot, fingerprint({ jp: example.jp, vi: example.translation.vi, pattern: grammar.pattern, explanation: grammar.explanation }), `${sentence.id}: ngữ pháp đổi, cần duyệt lại`);
    } else {
      const { lesson, wordId } = sentence.source;
      assert.equal(sentence.id, `v-l${String(lesson).padStart(2, '0')}-${wordId}`);
      const word = vocab[lesson - 1].find((item) => item.id === wordId);
      assert.ok(word?.example, sentence.id);
      assert.equal(sentence.jp, word.example.jp, `${sentence.id}: câu nguồn đổi, cần duyệt lại`);
      assert.equal(sentence.vi, word.example.translation.vi, `${sentence.id}: nghĩa nguồn đổi, cần duyệt lại`);
      assert.equal(sentence.snapshot, fingerprint({ jp: word.example.jp, vi: word.example.translation.vi }), `${sentence.id}: ví dụ đổi, cần duyệt lại`);
    }
    assert.ok(!containsKanji(toKanaSentence(sentence.jp)), `${sentence.id}: thiếu cách đọc`);
    assert.doesNotMatch(toKanaSentence(sentence.jp), /[[\]]/u, `${sentence.id}: ngoặc tùy chọn chưa xử lý`);
  }
});

test('không trùng câu sau chuẩn hóa; ví dụ từ vựng không lặp ví dụ ngữ pháp nào', () => {
  const keys = ALL.translation.items.map((sentence) => compact(sentence.jp));
  assert.equal(new Set(keys).size, keys.length);
  const grammarKeys = new Set(lessons.flatMap((lesson) => lesson.grammar.flatMap((point) => point.examples.map((example) => compact(example.jp)))));
  for (const sentence of ALL.translation.items) {
    if (sentence.source.kind === 'vocab') assert.ok(!grammarKeys.has(compact(sentence.jp)), `${sentence.id}: trùng ví dụ ngữ pháp`);
  }
  assert.equal(LEVELS.translation.n5.items.filter((sentence) => sentence.source.kind === 'grammar').length, 379);
  assert.equal(LEVELS.translation.n5.items.filter((sentence) => sentence.source.kind === 'vocab').length, 887);
});

test('từ khóa nằm trong câu, nghĩa Việt là chuỗi con nguyên văn, ref trỏ đúng từ đã học tới mốc', () => {
  for (const sentence of ALL.translation.items) {
    assert.ok(sentence.keywords.length <= 4, sentence.id);
    let cursor = 0;
    for (const keyword of sentence.keywords) {
      const at = sentence.jp.indexOf(keyword.jp, cursor);
      assert.ok(at >= 0, `${sentence.id}: "${keyword.jp}" không có trong câu hoặc không theo thứ tự`);
      cursor = at + 1;
      if (keyword.vi !== undefined) assert.ok(sentence.vi.includes(keyword.vi), `${sentence.id}: "${keyword.vi}" không có trong nghĩa Việt`);
      const [lesson, id] = keyword.ref.split(':');
      const word = vocab[Number(lesson) - 1]?.find((item) => item.id === id);
      assert.ok(word, `${sentence.id}: ref ${keyword.ref} không có trong vocab`);
      assert.ok(Number(lesson) <= sentence.minimumLesson, `${sentence.id}: ${keyword.ref} học sau mốc câu`);
    }
  }
});

test('thán từ あれ không bị gắn với động từ ある', () => {
  const sentence = ALL.translation.items.find((item) => item.id === 'v-l14-are-sorpresa')!;
  assert.ok(sentence.keywords.every((keyword) => keyword.ref !== '10:arimasu'));
});

test('kiểm lại từng token nội dung bằng kuromoji: thuộc từ đã học tới mốc, cùng thể động từ', () => {
  const grammarNouns: Record<string, number> = { の: 2, こと: 18, とき: 23 };
  const names = new Set<string>([...n5.properNames, ...n4.properNames]);
  for (const sentence of ALL.translation.items) {
    const haystack = haystackUpTo(sentence.minimumLesson);
    const tokens = tokenizer.tokenize(compact(sentence.jp));
    tokens.forEach((token, i) => {
      const inKeyword = sentence.keywords.some((keyword) => compact(keyword.jp).length > token.surface_form.length && compact(keyword.jp).includes(token.surface_form));
      if (SKIPPED_POS.includes(token.pos) || (token.pos === '動詞' && token.pos_detail_1 === '非自立')) return;
      if (token.pos === '名詞' && token.pos_detail_1 === '数') return;
      if (names.has(token.surface_form)) return;
      if (token.pos_detail_2 === '助動詞語幹') {
        const isPurposeYouNi = token.surface_form === 'よう' && tokens[i + 1]?.surface_form === 'に';
        const stemLesson = isPurposeYouNi ? 36 : token.pos_detail_1 === '接尾' ? 43 : 47;
        assert.ok(sentence.minimumLesson >= stemLesson, `${sentence.id}: ${token.surface_form} cần bài ${stemLesson}`);
        return;
      }
      if (token.pos === '名詞' && grammarNouns[token.surface_form] && !inKeyword) {
        assert.ok(sentence.minimumLesson >= grammarNouns[token.surface_form], `${sentence.id}: ${token.surface_form} cần bài ${grammarNouns[token.surface_form]}`);
        return;
      }
      if (token.pos === '形容詞' && token.basic_form === 'ない' && !inKeyword) { assert.ok(sentence.minimumLesson >= 17, sentence.id); return; }
      if (token.basic_form === 'ある' && tokens[i - 1]?.surface_form === 'じゃ') return;
      const candidates = [token.surface_form, token.basic_form, hira(token.reading ?? ''), hira(token.reading ?? '').replace(/^[おご]/u, '')].filter((text) => text && text !== '*');
      assert.ok(candidates.some((text) => haystack.includes(text)), `${sentence.id}: ${token.surface_form} (${token.basic_form}) thiếu từ vựng đã học tới bài ${sentence.minimumLesson}`);
      if (token.pos !== '動詞') return;
      const next = tokens[i + 1];
      const formLesson = next?.basic_form === 'ます' ? 4
        : next?.conjugated_type === '特殊・タイ' ? 13
        : next?.surface_form === 'て' || next?.surface_form === 'で' ? 14
        : next?.conjugated_type === '特殊・ナイ' ? 17
        : next?.conjugated_type === '特殊・タ' ? 19
        : token.conjugated_form === '基本形' ? 18 : 1;
      assert.ok(sentence.minimumLesson >= formLesson, `${sentence.id}: thể của ${token.surface_form} cần bài ${formLesson}`);
    });
    const vocabLessons = sentence.keywords.map((keyword) => Number(keyword.ref.split(':')[0]));
    assert.ok(sentence.minimumLesson >= Math.max(sentence.source.lesson, ...vocabLessons), sentence.id);
  }
});

test('dữ liệu đã commit khớp bản sinh lại từ nguồn (đổi vocab/ngữ pháp thì chạy lại scripts/build-translation.mjs)', async () => {
  const scriptUrl = pathToFileURL(path.resolve(import.meta.dirname, '../../../scripts/build-translation.mjs')).href;
  const { buildTranslation } = await import(scriptUrl) as { buildTranslation: (level: 'n5' | 'n4') => { output: unknown } };
  assert.deepEqual(JSON.parse(JSON.stringify(buildTranslation('n5').output)), n5);
  assert.deepEqual(JSON.parse(JSON.stringify(buildTranslation('n4').output)), n4);
});

test('kho N4 chỉ có câu của bài đã có đề luyện, không câu nào mở trước bài 26', () => {
  const released = new Set(LEVELS.drills.n4.items.map((drill) => drill.lesson));
  for (const sentence of LEVELS.translation.n4.items) {
    assert.ok(released.has(sentence.source.lesson), sentence.id);
    assert.ok(sentence.minimumLesson > LAST_N5_LESSON, sentence.id);
  }
});

test('số câu theo mốc bài', () => {
  const counts = [1, 5, 10, 15, 25].map((scope) => ALL.translation.items.filter((sentence) => sentence.minimumLesson <= scope).length);
  console.log('translation: số câu theo mốc 1/5/10/15/25 =', counts.join(' / '));
  assert.deepEqual(counts, [39, 289, 593, 859, 1266]);
  assert.ok(LEVELS.translation.n5.items.every((sentence) => sentence.minimumLesson >= 1 && sentence.minimumLesson <= LAST_N5_LESSON));
});
