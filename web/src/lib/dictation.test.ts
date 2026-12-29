import { test } from 'node:test';
import { ALL } from './catalogs-all.ts';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import kuromoji from 'kuromoji';
import type { IpadicFeatures, Tokenizer } from 'kuromoji';
import n5 from '../data/n5/dictation.json' with { type: 'json' };
import n4 from '../data/n4/dictation.json' with { type: 'json' };
import { isDictationAnswer, localDay, selectDailyDictation } from './dictation.ts';
import { loadLesson, loadVocab } from './lessons.ts';
import { containsKanji, parseFurigana, stripFurigana, toKanaSentence } from './japanese.ts';
import { LAST_LESSON } from './lesson-range.ts';
import { fingerprint } from './scope-check.test-helpers.ts';

const audit = { vocabulary: { ...n5.vocabulary, ...n4.vocabulary }, sentences: [...n5.sentences, ...n4.sentences] };
const dicPath = path.join(path.dirname(createRequire(import.meta.url).resolve('kuromoji/package.json')), 'dict');
const tokenizer = await new Promise<Tokenizer<IpadicFeatures>>((resolve, reject) => {
  kuromoji.builder({ dicPath }).build((error, built) => error ? reject(error) : resolve(built));
});
const compact = (text: string) => stripFurigana(text).replace(/[\s　]/gu, '');
const lexicalTokens = (text: string) => tokenizer.tokenize(text)
  .filter((token) => !['助詞', '助動詞', '記号', '接頭詞'].includes(token.pos));

test('tập câu đã duyệt khớp chính xác ví dụ và mẫu ngữ pháp nguồn; thay đổi buộc rà lại', async () => {
  assert.equal(new Set(audit.sentences.map((sentence) => sentence.id)).size, audit.sentences.length);
  for (const sentence of audit.sentences) {
    if ('vocabId' in sentence) {
      const word = (await loadVocab(sentence.lesson)).find((item) => item.id === sentence.vocabId);
      assert.ok(word?.example, sentence.id);
      assert.equal(sentence.jp, word.example.jp, `${sentence.id}: câu nguồn đổi, cần duyệt lại`);
      assert.equal(sentence.vi, word.example.translation.vi, `${sentence.id}: nghĩa nguồn đổi, cần duyệt lại`);
    } else {
      const lesson = await loadLesson(sentence.lesson);
      const grammar = lesson.grammar.find((point) => point.id === sentence.grammarId);
      assert.ok(grammar, sentence.id);
      const example = grammar.examples[sentence.exampleIndex];
      assert.equal(sentence.jp, example.jp, `${sentence.id}: câu nguồn đổi, cần duyệt lại`);
      assert.equal(sentence.vi, example.translation.vi, `${sentence.id}: nghĩa nguồn đổi, cần duyệt lại`);
      assert.equal(sentence.grammarSnapshot, fingerprint({ pattern: grammar.pattern, explanation: grammar.explanation }), `${sentence.id}: ngữ pháp đổi, cần duyệt lại`);
    }
    assert.ok(!containsKanji(toKanaSentence(sentence.jp)), `${sentence.id}: thiếu cách đọc`);
    assert.doesNotMatch(toKanaSentence(sentence.jp), /[\[\]0-9０-９A-Za-z]/u, `${sentence.id}: notation hoặc số chưa kiểm đọc`);
  }
  assert.equal(ALL.dictation.items.length, audit.sentences.length);
  assert.equal(new Set(audit.sentences.map((sentence) => compact(sentence.jp))).size, audit.sentences.length);
  for (let lesson = 1; lesson <= 25; lesson++) {
    assert.ok(audit.sentences.filter((sentence) => sentence.lesson === lesson).length >= 5, `bài ${lesson} thiếu câu`);
  }
});

test('từ vựng có bằng chứng đúng bản nguồn, dùng lần xuất hiện sớm nhất thay vì bài lặp sau', async () => {
  const allWords = (await Promise.all(Array.from({ length: LAST_LESSON }, async (_, i) =>
    (await loadVocab(i + 1)).map((word) => ({ ...word, lesson: i + 1 })),
  ))).flat();
  for (const [key, reference] of Object.entries(audit.vocabulary)) {
    const word = (await loadVocab(reference.lesson)).find((item) => item.id === reference.id);
    assert.ok(word, key);
    assert.deepEqual({ word: word.word, kana: word.kana, verbForms: word.verbForms ?? null }, {
      word: reference.word, kana: reference.kana, verbForms: 'verbForms' in reference ? reference.verbForms : null,
    }, `${key}: từ hoặc thể nguồn đổi, cần rà lại`);
    if (LATER_HOMONYMS.has(key)) continue;
    const earliest = Math.min(...allWords.filter((item) => item.word === word.word && item.kana === word.kana).map((item) => item.lesson));
    assert.equal(reference.lesson, earliest, `${key}: phải lấy lần xuất hiện sớm nhất`);
  }
  const repeated = audit.sentences.find((sentence) => sentence.id === 'l10-arimasu-imasu-0')!;
  assert.ok(repeated.vocabulary.includes('9:arimasu'));
  assert.ok(!repeated.vocabulary.includes('10:arimasu'));
});

const POTENTIAL_ENDING: Record<string, string> = { う: 'え', く: 'け', ぐ: 'げ', す: 'せ', つ: 'て', ぬ: 'ね', ぶ: 'べ', む: 'め', る: 'れ' };
const POTENTIAL_LESSON = 27;
const EXPLANATORY_N_LESSON = 26;
const HONORIFIC_LESSON = 49;
const GRAMMAR_VERB_LESSONS: Record<string, number> = { しれる: 32, れる: 37, られる: 37, せる: 48, させる: 48 };
const EASE_SUFFIX_LESSON = 44;
const LATER_HOMONYMS = new Set(['41:yaru-give', '47:doumo-seems']);
const kanjiDigits = (text: string) => text.replace(/\d/gu, (digit) => '〇一二三四五六七八九'[Number(digit)]);
const godanPotential = (basicForm: string) => {
  const ending = POTENTIAL_ENDING[basicForm.at(-1)!];
  return ending ? `${basicForm.slice(0, -1)}${ending}る` : null;
};

test('kiểm lại từng token nội dung theo danh sách từ đã duyệt của câu, cùng thể động từ', () => {
  const vocabulary = audit.vocabulary as Record<string, { word: string; kana: string; verbForms?: { masu: string } | null }>;
  const homographs: Record<string, string> = { 降りる: '降る' };
  const grammarNouns: Record<string, number> = { こと: 18, とき: 23, つもり: 31, ほう: 32, の: 38, ため: 42, ところ: 46, はず: 46 };
  for (const sentence of audit.sentences) {
    const basics = new Set(sentence.vocabulary.flatMap((reference) => {
      const word = vocabulary[reference];
      assert.ok(word, `${sentence.id}: thiếu bằng chứng ${reference}`);
      return lexicalTokens(compact(word.word).replace(/\[[^\]]*\]/gu, '')).map((token) => token.basic_form);
    }));
    for (const [noun, lesson] of Object.entries(grammarNouns)) if (sentence.minimumLesson >= lesson) basics.add(noun);
    for (const reference of sentence.vocabulary) basics.add(compact(vocabulary[reference].kana));
    if (sentence.minimumLesson >= HONORIFIC_LESSON) {
      basics.add('なる');
      for (const reference of sentence.vocabulary) {
        const masu = vocabulary[reference].verbForms?.masu;
        if (masu) basics.add(compact(masu).replace(/ます$/u, ''));
      }
    }
    const potentials = new Set([...basics].map(godanPotential).filter((form) => form !== null));
    const tokens = tokenizer.tokenize(compact(sentence.jp));
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (['助詞', '助動詞', '記号', '接頭詞'].includes(token.pos) || token.pos_detail_1 === '数' || token.pos_detail_2 === '助動詞語幹' || (token.pos === '動詞' && token.pos_detail_1 === '非自立')) continue;
      if (token.basic_form === 'ある' && tokens[i - 1]?.surface_form === 'じゃ') continue;
      const grammarVerbLesson = GRAMMAR_VERB_LESSONS[token.basic_form];
      if (grammarVerbLesson && sentence.minimumLesson >= grammarVerbLesson) continue;
      if (token.surface_form === 'が' && token.pos === '接続詞') continue;
      if (/^[一二三四五六七八九十百]+分$/u.test(token.surface_form)) continue;
      if (token.surface_form === 'ん' && token.pos_detail_1 === '非自立' && sentence.minimumLesson >= EXPLANATORY_N_LESSON) continue;
      if (['やすい', 'にくい'].includes(token.basic_form) && token.pos_detail_1 === '非自立' && sentence.minimumLesson >= EASE_SUFFIX_LESSON) continue;
      const inCompound = sentence.vocabulary.some((reference) => compact(vocabulary[reference].word).includes(token.surface_form));
      const isPotential = token.pos === '動詞' && !basics.has(token.basic_form) && sentence.minimumLesson >= POTENTIAL_LESSON && potentials.has(token.basic_form);
      const withoutHonorific = token.basic_form.replace(/^お/u, '');
      assert.ok(basics.has(token.basic_form) || basics.has(withoutHonorific) || basics.has(homographs[token.basic_form]) || inCompound || isPotential, `${sentence.id}: ${token.surface_form} (${token.basic_form}) thiếu từ vựng đã duyệt`);
      if (token.pos !== '動詞') continue;
      const next = tokens[i + 1];
      const minimumFormLesson = next?.basic_form === 'ます' ? 4
        : next?.conjugated_type === '特殊・タイ' ? 13
        : next?.surface_form === 'て' || next?.surface_form === 'で' ? 14
        : next?.conjugated_type === '特殊・ナイ' ? 17
        : next?.conjugated_type === '特殊・タ' ? 19
        : token.conjugated_form === '基本形' ? 18 : 1;
      assert.ok(sentence.minimumLesson >= minimumFormLesson, `${sentence.id}: thể của ${token.surface_form} cần bài ${minimumFormLesson}`);
    }
    assert.equal(sentence.minimumLesson, Math.max(sentence.lesson, ...sentence.vocabulary.map((reference) => Number(reference.split(':')[0]))));
  }
});

test('chọn ổn định theo ngày/phạm vi, đủ đa dạng bài và không lặp khi bể nhỏ', () => {
  for (const scope of [1, 5, 10, 25]) {
    const first = selectDailyDictation('2026-10-27', scope, ALL.dictation);
    assert.deepEqual(first, selectDailyDictation('2026-10-27', scope, ALL.dictation));
    assert.equal(first.length, 5);
    assert.equal(new Set(first.map((sentence) => sentence.id)).size, first.length);
    assert.ok(first.every((sentence) => sentence.minimumLesson <= scope));
    if (scope >= 5) assert.equal(new Set(first.map((sentence) => sentence.lesson)).size, 5);
  }
  assert.notDeepEqual(selectDailyDictation('2026-10-27', 10, ALL.dictation), selectDailyDictation('2026-10-28', 10, ALL.dictation));
  assert.notDeepEqual(selectDailyDictation('2026-10-27', 10, ALL.dictation), selectDailyDictation('2026-10-27', 25, ALL.dictation));
  assert.deepEqual([1, 5, 10, 25].map((scope) => ALL.dictation.items.filter((sentence) => sentence.minimumLesson <= scope).length), [9, 48, 96, 218]);
});

test('mốc biên, dữ liệu chưa duyệt và thiếu cách đọc không lọt vào bộ câu', () => {
  const pool = new Set(ALL.dictation.items.map((sentence) => sentence.id));
  assert.ok(!pool.has('l01-wa-desu-0'));
  assert.ok(!pool.has('l05-doko-mo-0'));
  assert.ok(!pool.has('l10-wa-ni-arimasu-0'));
  for (let scope = 1; scope <= 25; scope++) {
    const selected = selectDailyDictation('2026-10-27', scope, ALL.dictation);
    assert.ok(selected.every((sentence) => sentence.lesson <= scope && sentence.minimumLesson <= scope));
  }
  for (const scope of [0, LAST_LESSON + 1, 1.5, NaN, Infinity]) assert.deepEqual(selectDailyDictation('2026-10-27', scope, ALL.dictation), []);
  for (const day of ['', '2026-02-30', '27/10/2026']) assert.deepEqual(selectDailyDictation(day, 10, ALL.dictation), []);
  assert.equal(localDay(new Date(2026, 9, 27, 0, 1)), '2026-10-27');
  assert.equal(localDay(new Date(2026, 9, 26, 23, 59)), '2026-10-26');
});

test('chấm kana và chữ Nhật; bỏ dấu cách/dấu câu nhưng không bỏ lỗi trợ từ', () => {
  const sentence = ALL.dictation.items.find((item) => item.id === 'l06-o-transitivo-0')!;
  assert.equal(isDictationAnswer(sentence.kana, sentence), true);
  assert.equal(isDictationAnswer(stripFurigana(sentence.jp), sentence), true);
  assert.equal(isDictationAnswer(sentence.kana.replace(/[\s。]/gu, ''), sentence), true);
  assert.equal(isDictationAnswer(sentence.kana.replace('を', 'に'), sentence), false);
  assert.equal(isDictationAnswer('', sentence), false);
  assert.equal(isDictationAnswer(sentence.kana.replace('ます', 'ません'), sentence), false);
});

test('IME được trộn kanji/kana giữa các cụm có cách đọc đã duyệt', () => {
  const sentence = ALL.dictation.items.find((item) => item.id === 'l01-wa-desu-1')!;
  const segments = parseFurigana(sentence.jp);
  assert.equal(segments.filter((segment) => segment.ruby).length, 2);
  const first = segments.findIndex((segment) => segment.ruby);
  const mixed = segments.map((segment, i) => i === first ? segment.ruby : segment.base).join('');
  const inverse = segments.map((segment, i) => i === first ? segment.base : segment.ruby ?? segment.base).join('');
  assert.notEqual(mixed, sentence.kana);
  assert.notEqual(mixed, stripFurigana(sentence.jp));
  for (const answer of [sentence.kana, stripFurigana(sentence.jp), mixed, inverse]) {
    assert.equal(isDictationAnswer(answer, sentence), true);
  }
  assert.equal(isDictationAnswer(mixed.replace('は', 'も'), sentence), false);
  assert.equal(isDictationAnswer(`${mixed}${mixed}`, sentence), false);
  assert.equal(isDictationAnswer(segments.slice(1).map((segment) => segment.base).join(''), sentence), false);
});

test('tham chiếu từ vựng theo đúng đơn vị học và nghĩa, không chỉ khớp token', () => {
  const byId = new Map(audit.sentences.map((sentence) => [sentence.id, sentence.vocabulary]));
  const refs = (id: string) => byId.get(id) ?? assert.fail(`thiếu câu ${id}`);
  assert.ok(refs('l22-v-kakemasu-gafas').includes('22:kakemasu-gafas') && !refs('l22-v-kakemasu-gafas').includes('7:kakemasu'));
  assert.ok(refs('l23-v-demasu-cambio').includes('23:demasu-cambio') && !refs('l23-v-demasu-cambio').includes('14:demasu'));
  assert.ok(refs('l24-v-tsurete-kimasu').includes('24:tsurete-kimasu') && !refs('l24-v-tsurete-kimasu').includes('24:tsurete-ikimasu'));
  assert.ok(refs('l11-v-too').includes('11:too'));
  assert.ok(refs('l16-v-douyatte').includes('16:douyatte'));
  assert.ok(!refs('l16-v-douyatte').some((ref) => ['8:dou', '11:yattsu'].includes(ref)));
  assert.ok(refs('l04-v-to').includes('4:ginkou') && !refs('l04-v-to').includes('1:ginkouin'));
  assert.ok(refs('l04-v-nanpun').includes('4:nanji') && !refs('l04-v-nanpun').includes('1:nansai'));
  assert.ok(refs('l12-v-waa-sugoi').every((ref) => ref !== '1:ano-hito'));
  assert.ok(!refs('l05-v-nannen').includes('1:kara-kimashita'));
  for (const sentence of audit.sentences) {
    const text = compact(sentence.jp);
    if (sentence.vocabulary.includes('1:douzo-yoroshiku')) assert.ok(text.includes('どうぞよろしく'), sentence.id);
    for (const ref of sentence.vocabulary) {
      const word = (audit.vocabulary as Record<string, { word: string; verbForms?: unknown }>)[ref];
      const plain = compact(word.word);
      if (word.verbForms || /[〜（）()／・？、]/u.test(plain) || /\[/u.test(word.word.replace(/[一-鿿々]+\[[^\]]+\]/gu, '')) || plain.length < 2) continue;
      if (/[いう]$/u.test(plain) || /[ぁ-ん]$/u.test(plain) && /[一-鿿]/u.test(plain) && /い$/u.test(plain)) continue;
      assert.ok(text.includes(plain) || text.includes(kanjiDigits(plain)), `${sentence.id}: ${ref} (${plain}) không xuất hiện nguyên vẹn`);
    }
  }
});
