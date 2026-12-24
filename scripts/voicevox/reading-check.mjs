// So cách đọc engine VOICEVOX với furigana trong dữ liệu (hàm thuần, không gọi mạng).
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFurigana, stripFurigana, toKanaSentence, wanakana } from '../../web/src/lib/japanese.ts';

/** Văn bản gửi engine: giữ chữ Hán, bỏ ngoặc tùy chọn, bỏ mọi dấu cách
 *  (dấu cách trong dữ liệu chỉ là điểm ngắt dòng; engine hiểu nó là ranh giới từ và đọc sai, vd `アメリカ 人` → ひと). */
export const speechText = (jp) => stripFurigana(jp).replace(/[[\]\s　]/gu, '');

/** Văn bản thay chữ Hán bằng furigana, dùng khi engine đọc sai chữ Hán. */
export const kanaSpeechText = (jp) => toKanaSentence(jp).replace(/[[\]\s　]/gu, '');

const VOWELS = { a: 'ア', i: 'イ', u: 'ウ', e: 'エ', o: 'オ' };
const vowelOf = (kana) => wanakana.toRomaji(kana).slice(-1);

const PARTICLE_SOUND = { ハ: 'ワ', ヘ: 'エ', ヲ: 'オ' };
const KANA = /[ァ-ヺー]/u;

/** Gộp trường âm (ー, ウ sau o, イ sau e) thành nguyên âm lặp; mỗi phần tử là { c, particle? } và giữ nguyên cờ. */
function mergeLongVowels(chars) {
  const out = [];
  for (const item of chars) {
    const v = vowelOf(out.at(-1)?.c ?? '');
    const lengthens = item.c === 'ー' ? v in VOWELS : (item.c === 'ウ' && v === 'o') || (item.c === 'イ' && v === 'e');
    out.push(lengthens ? { ...item, c: VOWELS[v] } : item);
  }
  return out;
}

const webRequire = createRequire(path.join(fileURLToPath(import.meta.url), '../../../web/package.json'));
const tokenizer = await new Promise((resolve, reject) => {
  const dicPath = path.join(path.dirname(webRequire.resolve('kuromoji/package.json')), 'dict');
  webRequire('kuromoji').builder({ dicPath }).build((error, built) => (error ? reject(error) : resolve(built)));
});

/** Cách đọc mong đợi từ câu nguồn, từng mora kèm cờ `particle`. Chỉ token từ loại 助詞 có bề mặt は/へ/を mới đọc
 *  theo âm trợ từ (ワ/エ/オ); mọi vị trí khác (từ viết kana, katakana, ruby như 母[はは]) phải đọc đúng như viết. */
export function expectedMoras(jp) {
  const units = parseFurigana(jp).flatMap(({ base, ruby }) =>
    ruby ? [{ base, kana: ruby, ruby: true }] : [...base].filter((c) => !/[s　()]/u.test(c)).map((c) => ({ base: c, kana: c })),
  );
  // kuromoji gộp こんにちは/こんばんは thành 感動詞 và では đầu câu thành 接続詞; には/とは có thể thành 助詞 gộp: は cuối token là âm trợ từ.
  const particleAt = new Set();
  for (const { pos: kind, surface_form: s, word_position } of tokenizer.tokenize(units.map((u) => u.base).join(''))) {
    const last = word_position - 1 + s.length - 1;
    if ((kind === '助詞' && (s.endsWith('は') || s === 'へ' || s === 'を')) || (['感動詞', '接続詞'].includes(kind) && s.endsWith('は'))) particleAt.add(last);
  }
  let pos = 0;
  const chars = units.flatMap(({ base, kana, ruby }) => {
    const particle = !ruby && particleAt.has(pos);
    pos += base.length;
    if (!ruby && /^[A-Za-z]$/.test(base)) return [{ c: undefined, latin: base, particle: false }];
    return [...wanakana.toKatakana(kana)].filter((c) => KANA.test(c)).map((c) => ({ c, particle }));
  });
  return mergeLongVowels(chars);
}

/** Chuẩn hóa chuỗi mora của engine: chỉ giữ kana, về katakana, gộp trường âm. */
export const normalizeReading = (text) =>
  mergeLongVowels([...wanakana.toKatakana(text)].filter((c) => KANA.test(c)).map((c) => ({ c })))
    .map(({ c }) => c)
    .join('');

/** Cách đọc chấp nhận cho token chữ Latin trong câu nguồn. */
const LATIN_READINGS = { ATM: ['エイティイエム', 'エーティーエム'], iPS: ['アイピーエス'] };

/** `moras` là chuỗi mora katakana của engine; `jp` là câu có furigana trong dữ liệu. */
export function readingMatches(jp, moras) {
  const expected = expectedMoras(jp);
  // Token Latin liền nhau (vd ATM) đổi sang các cách đọc chấp nhận ở LATIN_READINGS rồi so chính xác như kana;
  // token chưa có trong bảng thì không khớp (câu sang needs-review để người duyệt thêm vào bảng).
  let pattern = '^';
  for (let i = 0; i < expected.length; i++) {
    const { c, particle, latin } = expected[i];
    if (!latin) {
      // VOICEVOX ghi づ bằng ズ và có thể đọc どういう thành ドーユー trong hội thoại.
      if (c === 'ヅ') pattern += '[ヅズ]';
      else if (c === 'イ' && expected[i - 2]?.c === 'ド' && expected[i - 1]?.c === 'オ' && expected[i + 1]?.c === 'ウ') pattern += '[イユ]';
      else pattern += particle ? PARTICLE_SOUND[c] : c;
      continue;
    }
    let token = latin;
    while (expected[i + 1]?.latin) token += expected[++i].latin;
    const readings = LATIN_READINGS[token];
    if (!readings) return false;
    pattern += `(?:${readings.map(normalizeReading).join('|')})`;
  }
  return new RegExp(`${pattern}$`, 'u').test(normalizeReading(moras));
}

/** Trạng thái reading mới của mục đã lưu, tính lại từ `engine` đã lưu (không gọi engine). Trả null khi mục từng
 *  khớp mà giờ lệch: phải chạy lại với engine để thử fallback kana. */
export function recheckReading(old, jp) {
  if (readingMatches(jp, old.engine)) return old.reading === 'fixed-kana' ? 'fixed-kana' : 'ok';
  return old.reading === 'needs-review' ? 'needs-review' : null;
}

/** Giữ WAV cũ chỉ khi văn bản, giọng và cách đọc mong đợi đều không đổi (đổi furigana phải kiểm/sinh lại). */
export const cacheHit = (old, { text, voice, expected }) =>
  !!old && old.text === text && old.expected === expected && old.voice.speaker === voice.speaker && old.voice.style === voice.style;
