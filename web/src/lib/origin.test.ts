import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kanjiHref, originBack, writingHref } from './origin.ts';
import { LAST_LESSON } from './lesson-range.ts';

const day = encodeURIComponent('日');

test('originBack nhận các giá trị trong danh sách', () => {
  assert.deepEqual(originBack('bai-1'), { href: '/hoc/1#kanji', label: 'Bài 1' });
  assert.deepEqual(originBack('bai-25'), { href: '/hoc/25#kanji', label: 'Bài 25' });
  assert.deepEqual(originBack('so-tay'), { href: '/on-tap/so-tay', label: 'Sổ tay' });
  assert.deepEqual(originBack('kana'), { href: '/hoc/tra-cuu/kana', label: 'Bảng kana' });
  assert.deepEqual(originBack('kanji', '日'), { href: `/hoc/tra-cuu/kanji/${day}`, label: 'chữ 日' });
  assert.deepEqual(originBack('kanji.bai-1', '日'), { href: `/hoc/tra-cuu/kanji/${day}?tu=bai-1`, label: 'chữ 日' });
});

test('originBack từ chối giá trị lạ', () => {
  for (const tu of ['bai-0', `bai-${LAST_LESSON + 1}`, 'bai-01', 'bai-1x', '//evil.com', '', null]) assert.equal(originBack(tu, '日'), null);
  assert.equal(originBack('kanji'), null);
  assert.equal(originBack('kanji', '日本'), null);
});

test('originBack bỏ gốc không hợp lệ hoặc lồng', () => {
  for (const tu of ['kanji.kanji', 'kanji.kanji.bai-1', 'kanji.//evil.com']) {
    assert.equal(originBack(tu, '日')?.href, `/hoc/tra-cuu/kanji/${day}`);
  }
});

test('kanjiHref và writingHref', () => {
  assert.equal(kanjiHref('日'), `/hoc/tra-cuu/kanji/${day}`);
  assert.equal(kanjiHref('日', 'so-tay'), `/hoc/tra-cuu/kanji/${day}?tu=so-tay`);
  assert.equal(writingHref('日'), `/luyen-viet/phien?c=${day}`);
  assert.equal(writingHref('日', 'kanji.bai-1'), `/luyen-viet/phien?c=${day}&tu=kanji.bai-1`);
});

test('originBack đọc bộ lọc loc. và bỏ khóa lạ', () => {
  const list = '/hoc/tra-cuu/kanji';
  assert.deepEqual(originBack('loc.net=5&bai=1&x=2&q='), { href: `${list}?bai=1&net=5`, label: 'Tra cứu kanji' });
  assert.equal(originBack('loc.da_hoc=1&chu=%E6%97%A5')?.href, `${list}?da_hoc=1&chu=${day}`);
  for (const tu of ['loc.', 'loc.x=1']) assert.equal(originBack(tu), null);
});

test('loc. giữ nguyên từ khóa qua URL, kể cả khi đi qua trang chữ', () => {
  const q = 'a.b&c 日';
  const tu = `loc.${new URLSearchParams({ q })}`;
  const read = (href: string) => new URL(href, 'http://x').searchParams;
  const passed = read(kanjiHref('日', tu)).get('tu');
  assert.equal(read(originBack(passed)!.href).get('q'), q);
  const viaKanji = originBack(`kanji.${tu}`, '日')!.href;
  assert.equal(read(viaKanji).get('tu'), tu);
});
