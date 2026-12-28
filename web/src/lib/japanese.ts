import * as wanakana from 'wanakana';

export interface FuriganaSegment {
  base: string;
  ruby?: string;
}

// Bắt chuỗi Kanji liền trước dấu ngoặc vuông chứa cách đọc
// Ví dụ: "食[た]べます" -> base: '食', ruby: 'た', base: 'べます'
const KANJI_RUN_WITH_READING = /([一-鿿㐀-䶿々〆〇ヶ]+)\[([^\]]+)\]/g;

/**
 * Phân tích chuỗi furigana notation thành các đoạn render <ruby>
 */
export function parseFurigana(text: string): FuriganaSegment[] {
  const segments: FuriganaSegment[] = [];
  let lastIndex = 0;

  const matches = text.matchAll(KANJI_RUN_WITH_READING);
  const pushPlain = (plain: string) => {
    // Ngoặc tùy chọn ("どこ[へ]も") đổi tại đây để mọi chỗ render qua Furigana đều không lộ ngoặc vuông
    if (plain) segments.push({ base: formatOptionalBrackets(plain) });
  };

  for (const match of matches) {
    const [, base, ruby] = match;
    pushPlain(text.slice(lastIndex, match.index));
    segments.push({ base: base ?? '', ruby });
    lastIndex = (match.index ?? 0) + match[0].length;
  }

  pushPlain(text.slice(lastIndex));
  return segments;
}

/**
 * Gom segment thành cụm theo dấu cách (thường hoặc toàn góc) có sẵn trong dữ liệu. Mỗi cụm
 * render không ngắt dòng, nên câu chỉ xuống dòng giữa các cụm.
 */
export function groupFuriganaWords(text: string): FuriganaSegment[][] {
  const words: FuriganaSegment[][] = [[]];
  for (const segment of parseFurigana(text)) {
    if (segment.ruby) {
      words[words.length - 1].push(segment);
      continue;
    }
    segment.base.split(/[ 　]+/).forEach((part, i) => {
      if (i > 0) words.push([]);
      if (part) words[words.length - 1].push({ base: part });
    });
  }
  return words.filter((word) => word.length > 0);
}

// Dấu câu kết thúc ý, kèm ngoặc đóng đi liền sau: chỗ ngắt dòng tự nhiên nhất trong một cụm không dấu cách.
const PUNCTUATION_BREAK = /[、。！？!?…]+[」』）)]*/g;

/**
 * Tách một cụm thành các khối nối liền nhau, ngắt ngay sau dấu câu (không ngắt khi dấu câu là cuối cụm).
 * Khối nối liền không có khoảng cách ở giữa, nên cụm rộng hơn dòng ưu tiên xuống dòng tại dấu câu thay vì
 * bị trình duyệt cắt ở chỗ bất kỳ. Phần chữ gốc và furigana của nó luôn nằm cùng một mảnh.
 */
export function splitAfterPunctuation<T extends { base: string }>(word: T[]): T[][] {
  const chunks: T[][] = [[]];
  word.forEach((piece, i) => {
    const { base } = piece;
    const cuts = new Set([...base.matchAll(PUNCTUATION_BREAK)].map((m) => m.index + m[0].length).filter((end) => end < base.length || i < word.length - 1));
    let from = 0;
    for (let end = 1; end <= base.length; end++) {
      if (!cuts.has(end) && end !== base.length) continue;
      chunks[chunks.length - 1]!.push({ ...piece, base: base.slice(from, end) });
      if (cuts.has(end)) chunks.push([]);
      from = end;
    }
  });
  return chunks.filter((chunk) => chunk.length > 0);
}

// rt cao nhất 0.62em (xem globals.css), nhân tối đa 1.5 khi người dùng phóng furigana.
const FURIGANA_EM_PER_CHAR = 0.62 * 1.5;

/**
 * Độ rộng (đơn vị em của chữ gốc) của cụm không dấu cách dài nhất, để chia cỡ chữ cho vừa ô.
 * Mỗi ký tự gốc = 1em; đoạn có furigana rộng bằng max(chữ gốc, furigana) vì <ruby> căn theo cái rộng hơn.
 */
export function maxFuriganaWordEm(text: string): number {
  let max = 0;
  for (const word of groupFuriganaWords(text)) {
    const em = word.reduce(
      (sum, { base, ruby }) => sum + Math.max([...base].length, ruby ? [...ruby].length * FURIGANA_EM_PER_CHAR : 0),
      0,
    );
    max = Math.max(max, em);
  }
  return max;
}

/**
 * Xóa bỏ furigana để lấy văn bản thuần (dùng cho tiêu đề, accessibility, câu hỏi trắc nghiệm đọc)
 */
export function stripFurigana(text: string): string {
  return text.replace(KANJI_RUN_WITH_READING, '$1');
}

/**
 * Ngoặc vuông không đứng sau chữ Hán không phải furigana mà là phần tùy chọn trong mẫu câu
 * ("どこ[へ]も" = どこも/どこへも). Đổi sang ngoặc tròn để Furigana không in thô.
 */
export function formatOptionalBrackets(text: string): string {
  return text.replace(/(?<![一-鿿㐀-䶿々〆〇ヶ])\[([^\]]+)\]/g, '($1)');
}

export function unwrapOptionalBrackets(text: string): string {
  return text.replace(/(?<![一-鿿㐀-䶿々〆〇ヶ])\[([^\]]+)\]/g, '$1');
}

/** Ký tự Hán — dùng để kiểm câu đã kana hóa hết chưa */
const KANJI_CHAR = /[一-鿿㐀-䶿々〆ヶ]/;

const ELLIPSIS = /\.{2,}/g;

/** Dấu câu bỏ qua khi chấm: người chép chính tả gõ hay không gõ đều được */
const SKIPPED_PUNCTUATION = /[。、．，！？!?「」『』・…‥]/g;

/**
 * Chuyển câu notation furigana thành chuỗi kana thuần.
 * "私[わたし]は 会社員[かいしゃいん]です。" -> "わたしは かいしゃいんです。"
 * Không phân tích hình thái: chỉ thay mỗi cụm Kanji[đọc] bằng chính phần đọc.
 */
export function toKanaSentence(text: string): string {
  return text.replace(KANJI_RUN_WITH_READING, '$2');
}

/** Còn chữ Hán nghĩa là câu thiếu cách đọc — không đoán, loại khỏi bể câu hỏi nghe */
export function containsKanji(text: string): boolean {
  return KANJI_CHAR.test(text);
}

/** Có kana hoặc chữ Hán: dùng để chọn font Nhật cho chuỗi có thể là tiếng Việt */
export function containsJapanese(text: string): boolean {
  return containsKanji(text) || [...text].some((ch) => wanakana.isKana(ch));
}

/**
 * Chuẩn hóa input câu trả lời người dùng:
 * - Chuyển Romaji sang Hiragana qua wanakana
 * - Chuyển full-width sang half-width hoặc ngược lại
 * - Xóa khoảng trắng thừa (cả dấu cách tiếng Nhật \u3000 lẫn Latin)
 */
export function normalizeJapaneseInput(input: string): string {
  if (!input) return '';
  const trimmed = input
    .normalize('NFKC')
    .trim()
    .replace(/[\s\u3000]+/g, '')
    .replace(ELLIPSIS, '')
    .replace(SKIPPED_PUNCTUATION, '');
  return wanakana.toHiragana(trimmed, { useObsoleteKana: false });
}

/**
 * Chuyển romaji sang hiragana NGAY TRONG LÚC GÕ, giữ nguyên phụ âm chưa đủ cặp
 * ("h" vẫn là "h", "ha" thành "は"). Dùng cho ô nhập controlled của React.
 *
 * Không dùng `wanakana.bind()` cho ô nhập controlled: bind ghi thẳng vào DOM node,
 * còn React render lại từ state của nó và ghi đè ngược — state đọng lại ở "h" trong
 * khi màn hình hiện "は", và bài bị chấm sai.
 */
export function toTypedKana(input: string): string {
  // NFKC gộp full-width ASCII về half-width ("ｈａ" -> "ha") và nửa-rộng katakana về
  // đủ-rộng. wanakana không tự làm bước này, nên IME ở chế độ chữ La-tinh đủ-rộng sẽ
  // không bao giờ chuyển được thành kana.
  return wanakana.toKana(input.normalize('NFKC'), { IMEMode: 'toHiragana' });
}

export { wanakana };
