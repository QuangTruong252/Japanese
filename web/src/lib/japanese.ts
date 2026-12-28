import * as wanakana from 'wanakana';

export interface FuriganaSegment {
  base: string;
  ruby?: string;
}

const KANJI_RUN_WITH_READING = /((?:[0-9０-９]+ ?(?=人\[(?:ひとり|ふたり)\]|日\[(?:ついたち|[^\]]+か)\]))?[一-鿿㐀-䶿々〆〇ヶ]+)\[([^\]]+)\]/g;

export function parseFurigana(text: string): FuriganaSegment[] {
  const segments: FuriganaSegment[] = [];
  let lastIndex = 0;

  const matches = text.matchAll(KANJI_RUN_WITH_READING);
  const pushPlain = (plain: string) => {
    if (plain) segments.push({ base: formatOptionalBrackets(plain) });
  };

  for (const match of matches) {
    const [, base, ruby] = match;
    pushPlain(text.slice(lastIndex, match.index));
    segments.push({ base: (base ?? '').replace(' ', ''), ruby });
    lastIndex = (match.index ?? 0) + match[0].length;
  }

  pushPlain(text.slice(lastIndex));
  return segments;
}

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

const PUNCTUATION_BREAK = /[、。！？!?…]+[」』）)]*/g;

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

const FURIGANA_EM_PER_CHAR = 0.62 * 1.5;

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

export function stripFurigana(text: string): string {
  return text.replace(KANJI_RUN_WITH_READING, '$1');
}

export function formatOptionalBrackets(text: string): string {
  return text.replace(/(?<![一-鿿㐀-䶿々〆〇ヶ])\[([^\]]+)\]/g, '($1)');
}

export function unwrapOptionalBrackets(text: string): string {
  return text.replace(/(?<![一-鿿㐀-䶿々〆〇ヶ])\[([^\]]+)\]/g, '$1');
}

const KANJI_CHAR = /[一-鿿㐀-䶿々〆ヶ]/;

const ELLIPSIS = /\.{2,}/g;

const SKIPPED_PUNCTUATION = /[。、．，！？!?「」『』・…‥]/g;

export function toKanaSentence(text: string): string {
  return text.replace(KANJI_RUN_WITH_READING, '$2');
}

export function containsKanji(text: string): boolean {
  return KANJI_CHAR.test(text);
}

export function containsJapanese(text: string): boolean {
  return containsKanji(text) || [...text].some((ch) => wanakana.isKana(ch));
}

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

export function toTypedKana(input: string): string {
  return wanakana.toKana(input.normalize('NFKC'), { IMEMode: 'toHiragana' });
}

export { wanakana };
