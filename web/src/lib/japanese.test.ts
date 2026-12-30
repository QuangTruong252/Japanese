import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatOptionalBrackets,
  maxFuriganaWordEm,
  splitAfterPunctuation,
  containsKanji,
  containsJapanese,
  normalizeJapaneseInput,
  parseFurigana,
  toTypedKana,
  stripFurigana,
  toKanaSentence,
  groupFuriganaWords,
} from './japanese.ts';

test('dòng mô tả tìm kiếm: bỏ cách đọc và đổi ngoặc tùy chọn, không còn ngoặc vuông', () => {
  const plain = (s: string) => formatOptionalBrackets(stripFurigana(s));
  assert.equal(plain('N1 は 私[わたし]に N2 を くれます'), 'N1 は 私に N2 を くれます');
  assert.equal(plain('どこ[へ]も 行[い]きません'), 'どこ(へ)も 行きません');
  assert.equal(plain('Giới thiệu bản thân'), 'Giới thiệu bản thân');
});

test('parseFurigana tách kanji + ruby và giữ nguyên phần thuần', () => {
  assert.deepEqual(parseFurigana('私[わたし]は 学生[がくせい]です'), [
    { base: '私', ruby: 'わたし' },
    { base: 'は ' },
    { base: '学生', ruby: 'がくせい' },
    { base: 'です' },
  ]);
  assert.deepEqual(parseFurigana('ひらがなのみ'), [{ base: 'ひらがなのみ' }]);
  assert.deepEqual(parseFurigana(''), []);
});

test('số có cách đọc riêng nhận furigana cho cả số, số thường thì không', () => {
  assert.deepEqual(parseFurigana('2人[ふたり]'), [{ base: '2人', ruby: 'ふたり' }]);
  assert.deepEqual(parseFurigana('2 人[ふたり]'), [{ base: '2人', ruby: 'ふたり' }]);
  assert.deepEqual(parseFurigana('14日[じゅうよっか]'), [{ base: '14日', ruby: 'じゅうよっか' }]);
  assert.deepEqual(parseFurigana('3人[にん]'), [{ base: '3' }, { base: '人', ruby: 'にん' }]);
  assert.deepEqual(parseFurigana('15日[にち]'), [{ base: '15' }, { base: '日', ruby: 'にち' }]);
  assert.equal(toKanaSentence('学生[がくせい]が 2人[ふたり] います。'), 'がくせいが ふたり います。');
  assert.equal(stripFurigana('1日[ついたち]'), '1日');
});

test('parseFurigana đổi ngoặc tùy chọn ở phần thuần, giữ furigana', () => {
  assert.deepEqual(parseFurigana('どこ[へ]も'), [{ base: 'どこ(へ)も' }]);
  assert.deepEqual(parseFurigana('[どうも]ありがとう[ございます]'), [{ base: '(どうも)ありがとう(ございます)' }]);
  assert.deepEqual(parseFurigana('食[た]べます'), [{ base: '食', ruby: 'た' }, { base: 'べます' }]);
});

test('stripFurigana bỏ ruby, giữ kanji', () => {
  assert.equal(stripFurigana('食[た]べます'), '食べます');
  assert.equal(stripFurigana('何[なに]も 食[た]べません'), '何も 食べません');
});

test('normalizeJapaneseInput: romaji + full-width space + trim', () => {
  assert.equal(normalizeJapaneseInput('  watashi  '), 'わたし');
  assert.equal(normalizeJapaneseInput('わたし　は'), 'わたしは');
  assert.equal(normalizeJapaneseInput('カタカナ'), 'かたかな');
  assert.equal(normalizeJapaneseInput(''), '');
});

test('toKanaSentence: chuyển notation furigana thành kana thuần', () => {
  assert.equal(
    toKanaSentence('私[わたし]は 会社員[かいしゃいん]です。'),
    'わたしは かいしゃいんです。'
  );
  assert.equal(toKanaSentence('これは ほんです。'), 'これは ほんです。');
});

test('listening: chuỗi người học gõ khớp đáp án kana, KHÔNG khớp dạng kanji', () => {
  const jp = '私[わたし]は 会社員[かいしゃいん]です。';
  const typed = normalizeJapaneseInput('わたしはかいしゃいんです');

  assert.equal(normalizeJapaneseInput(toKanaSentence(jp)), typed);
  assert.notEqual(normalizeJapaneseInput(stripFurigana(jp)), typed);
});

test('containsKanji: phát hiện câu còn thiếu cách đọc', () => {
  assert.equal(containsKanji('わたしはがくせいです'), false);
  assert.equal(containsKanji('わたしは学生です'), true);
});

test('normalizeJapaneseInput: bỏ dấu câu ở cả hai vế', () => {
  assert.equal(normalizeJapaneseInput('わたしは、がくせいです。'), 'わたしはがくせいです');
  assert.equal(normalizeJapaneseInput('「はい」'), 'はい');
  assert.notEqual(normalizeJapaneseInput('がくせい'), normalizeJapaneseInput('がくせえ'));
});

test('toTypedKana chuyển romaji khi gõ, giữ phụ âm chưa đủ cặp', () => {
  assert.equal(toTypedKana('h'), 'h');
  assert.equal(toTypedKana('ha'), 'は');
  assert.equal(toTypedKana('wo'), 'を');
  assert.equal(toTypedKana('watashi'), 'わたし');
  assert.equal(toTypedKana('n'), 'n');
  assert.equal(toTypedKana('nn'), 'ん');
  assert.equal(toTypedKana('は'), 'は', 'kana gõ sẵn giữ nguyên');
});

test('gõ romaji rồi chấm: chuỗi qua toTypedKana khớp đáp án kana', () => {
  assert.equal(normalizeJapaneseInput(toTypedKana('ha')), normalizeJapaneseInput('は'));
  assert.equal(normalizeJapaneseInput(toTypedKana('ｈａ')), normalizeJapaneseInput('は'));
});

test('formatOptionalBrackets: chỉ đổi ngoặc tùy chọn, giữ furigana', () => {
  assert.equal(formatOptionalBrackets('どこ[へ]も 行[い]きません'), 'どこ(へ)も 行[い]きません');
  assert.equal(formatOptionalBrackets('これから お 世話[せわ]に なります'), 'これから お 世話[せわ]に なります');
  assert.equal(formatOptionalBrackets('今[いま] −時[じ]−分[ふん]です'), '今[いま] −時[じ]−分[ふん]です');
});

test('containsJapanese nhận kana/kanji, không nhận tiếng Việt có dấu', () => {
  assert.equal(containsJapanese('いいえ'), true);
  assert.equal(containsJapanese('テレビ'), true);
  assert.equal(containsJapanese('本'), true);
  assert.equal(containsJapanese('nhân viên công ty'), false);
  assert.equal(containsJapanese('Tôi đã học'), false);
  assert.equal(containsJapanese(''), false);
});

test('groupFuriganaWords gom segment theo dấu cách của dữ liệu (luật ngắt dòng v3)', () => {
  assert.deepEqual(groupFuriganaWords('電車[でんしゃ]で 会社[かいしゃ]へ 行[い]きます。'), [
    [{ base: '電車', ruby: 'でんしゃ' }, { base: 'で' }],
    [{ base: '会社', ruby: 'かいしゃ' }, { base: 'へ' }],
    [{ base: '行', ruby: 'い' }, { base: 'きます。' }],
  ]);
  assert.equal(groupFuriganaWords('行[い]きます。').length, 1);
  assert.deepEqual(groupFuriganaWords('食[た]べます'), [[{ base: '食', ruby: 'た' }, { base: 'べます' }]]);
  assert.deepEqual(groupFuriganaWords('  はい  そうです '), [[{ base: 'はい' }], [{ base: 'そうです' }]]);
  assert.deepEqual(groupFuriganaWords('わたし　は'), [[{ base: 'わたし' }], [{ base: 'は' }]]);
  assert.deepEqual(groupFuriganaWords(''), []);
});

test('maxFuriganaWordEm: cụm dài nhất, furigana rộng hơn chữ gốc thì lấy furigana', () => {
  const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
  close(maxFuriganaWordEm('あなた'), 3);
  close(maxFuriganaWordEm('私[わたし]'), 3 * 0.93);
  close(maxFuriganaWordEm('どうぞよろしくお 願[ねが]いします'), 8);
  close(maxFuriganaWordEm(''), 0);
});

test('splitAfterPunctuation: cụm tách sau dấu câu, giữ chữ gốc với furigana, không tách ở cuối cụm', () => {
  const chunks = groupFuriganaWords('いいえ、中国人[ちゅうごくじん]じゃ ありません。 ベトナム人[じん]です。').map(splitAfterPunctuation);
  assert.deepEqual(chunks, [
    [[{ base: 'いいえ、' }], [{ base: '中国人', ruby: 'ちゅうごくじん' }, { base: 'じゃ' }]],
    [[{ base: 'ありません。' }]],
    [[{ base: 'ベトナム' }, { base: '人', ruby: 'じん' }, { base: 'です。' }]],
  ]);
  assert.deepEqual(splitAfterPunctuation([{ base: 'はい。」' }, { base: '東京', ruby: 'とうきょう' }]), [[{ base: 'はい。」' }], [{ base: '東京', ruby: 'とうきょう' }]]);
  assert.deepEqual(splitAfterPunctuation([{ base: 'あ、い。う' }]), [[{ base: 'あ、' }], [{ base: 'い。' }], [{ base: 'う' }]]);
  assert.deepEqual(splitAfterPunctuation([{ base: 'です。' }]), [[{ base: 'です。' }]]);
  assert.deepEqual(splitAfterPunctuation([]), []);
});

test('normalizeJapaneseInput: dấu ba chấm gõ hay không, kiểu nào cũng được; dấu chấm đơn giữ nguyên', () => {
  const plain = normalizeJapaneseInput('いいえまだ');
  for (const input of ['いいえ…まだ', 'いいえ‥まだ', 'いいえ...まだ', 'いいえ。。。まだ', 'いいえまだ']) assert.equal(normalizeJapaneseInput(input), plain);
  assert.notEqual(normalizeJapaneseInput('3.5'), normalizeJapaneseInput('35'));
});
