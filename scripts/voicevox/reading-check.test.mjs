import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cacheHit, recheckReading, readingMatches, speechText, kanaSpeechText } from './reading-check.mjs';

test('cách viết khác nhưng cùng âm thì khớp', () => {
  assert.ok(readingMatches('高校[こうこう]', 'コオコオ'));
  assert.ok(readingMatches('英語[えいご]', 'エエゴ'));
  assert.ok(readingMatches('コーヒー', 'コオヒイ'));
  assert.ok(readingMatches('私[わたし]は', 'ワタシワ'));
});

test('đọc hội thoại N4 giữ các âm còn lại khi chấp nhận biến thể phát âm', () => {
  assert.ok(readingMatches('片[かた]づいた？', 'カタズイタ'));
  assert.ok(readingMatches('どういう 意味[いみ]ですか。', 'ドオユウイミデスカ'));
  assert.ok(readingMatches('iPS細胞[さいぼう]', 'アイピイエスサイボオ'));
  assert.ok(!readingMatches('iPS細胞[さいぼう]', 'アイエスサイボオ'));
  assert.ok(!readingMatches('どういう 意味[いみ]ですか。', 'ドオユウイメデスカ'));
});

test('engine đọc khác furigana thì không khớp', () => {
  assert.ok(!readingMatches('日本[にほん]', 'ニッポン'));
  assert.ok(!readingMatches('暇[ひま]', 'イトマ'));
  assert.ok(!readingMatches('アメリカ 人[じん]', 'アメリカヒト'));
});

test('văn bản gửi engine bỏ furigana, ngoặc tùy chọn và dấu cách', () => {
  assert.equal(speechText('アメリカ 人[じん]です。'), 'アメリカ人です。');
  assert.equal(speechText('どこ[へ]も 行[い]きません'), 'どこへも行きません');
  assert.equal(kanaSpeechText('日本[にほん]の 人[ひと]'), 'にほんのひと');
});

test('âm trợ từ chỉ áp cho kana ngoài furigana', () => {
  assert.ok(!readingMatches('母[はは]', 'ワワ'));
  assert.ok(readingMatches('母[はは]', 'ハハ'));
  assert.ok(!readingMatches('部屋[へや]', 'エヤ'));
  assert.ok(readingMatches('部屋[へや]', 'ヘヤ'));
  assert.ok(readingMatches('私[わたし]は', 'ワタシワ'));
  assert.ok(readingMatches('東京[とうきょう]へ 行[い]きます', 'トオキョオエイキマス'));
});

test('cache chỉ giữ khi văn bản, giọng và cách đọc mong đợi đều không đổi', () => {
  const voice = { speaker: 'A', style: 'x' };
  const old = { text: '日本', expected: 'にほん', voice };
  assert.ok(cacheHit(old, { text: '日本', expected: 'にほん', voice: { ...voice } }));
  assert.ok(!cacheHit(old, { text: '日本', expected: 'にっぽん', voice }));
  assert.ok(!cacheHit(old, { text: '日本です', expected: 'にほん', voice }));
  assert.ok(!cacheHit(old, { text: '日本', expected: 'にほん', voice: { speaker: 'A', style: 'y' } }));
  assert.ok(!cacheHit(undefined, { text: '日本', expected: 'にほん', voice }));
});

test('chỉ token trợ từ は/へ/を mới đọc ワ/エ/オ, vị trí khác đọc đúng như viết', () => {
  assert.ok(!readingMatches('ハンサム', 'ワンサム'));
  assert.ok(readingMatches('ハンサム', 'ハンサム'));
  assert.ok(!readingMatches('この 部屋[へや]は きれいです。', 'コノヘヤハキレイデス'));
  assert.ok(readingMatches('この 部屋[へや]は きれいです。', 'コノヘヤワキレイデス'));
  assert.ok(readingMatches('これを ください', 'コレオクダサイ'));
  assert.ok(!readingMatches('これを ください', 'コレヲクダサイ'));
});

test('recheckReading tính lại từ engine đã lưu, chỉ đòi engine khi mục từng khớp mà nay lệch', () => {
  assert.equal(recheckReading({ engine: 'ワタシワ', reading: 'ok' }, '私[わたし]は'), 'ok');
  assert.equal(recheckReading({ engine: 'ニホン', reading: 'fixed-kana' }, '日本[にほん]'), 'fixed-kana');
  assert.equal(recheckReading({ engine: 'ニホン', reading: 'needs-review' }, '日本[にほん]'), 'ok');
  assert.equal(recheckReading({ engine: 'ワンサム', reading: 'ok' }, 'ハンサム'), null);
  assert.equal(recheckReading({ engine: 'ニッポン', reading: 'needs-review' }, '日本[にほん]'), 'needs-review');
});

test('は cuối token trợ từ gộp hoặc lời chào đọc ワ; は đầu từ vẫn là ハ', () => {
  assert.ok(readingMatches('では', 'デワ'));
  assert.ok(readingMatches('には', 'ニワ'));
  assert.ok(readingMatches('こんにちは', 'コンニチワ'));
  assert.ok(!readingMatches('こんにちは', 'コンニチハ'));
  assert.ok(!readingMatches('ハンサム', 'ワンサム'));
  assert.ok(!readingMatches('はい', 'ワイ'));
  assert.ok(readingMatches('はい', 'ハイ'));
});

test('token Latin chỉ khớp cách đọc trong bảng, phần kana vẫn so chính xác', () => {
  const jp = 'ATMで お 金[かね]を 下[お]ろします。';
  assert.ok(readingMatches(jp, 'エイティイエムデオカネオオロシマス'));
  assert.ok(readingMatches(jp, 'エーティーエムデオカネオオロシマス'));
  assert.ok(!readingMatches(jp, 'エイティイエムデオカナオオロシマス'));
  assert.ok(!readingMatches(jp, 'デオカナオオロシマスデオカネオオロシマス'));
  assert.ok(!readingMatches(jp, 'デオカネオオロシマス'));
  assert.ok(!readingMatches('CDを 買[か]います。', 'シイディイオカイマス'));
});
