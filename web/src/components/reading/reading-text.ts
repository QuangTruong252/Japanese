import type { ReadingGlossaryEntry } from '../../types/reading.ts';
import { parseFurigana } from '../../lib/japanese.ts';

export interface ReadingRun {
  text: string;
  entryIds: string[];
}

export type ReadingWord = ReadingRun[];

const SPACE = /^[ 　]$/;
const HONORIFIC = /^[おご]$/;

export function readingWords(sentenceId: string, jp: string, glossary: readonly ReadingGlossaryEntry[]): ReadingWord[] {
  const anchors = glossary.flatMap((entry, order) =>
    entry.anchors.filter((a) => a.sentenceId === sentenceId).map((a) => ({ entry, order, start: a.start, end: a.end })));
  const covering = (start: number, end: number): string[] => {
    const hits = anchors.filter((a) => a.start < end && a.end > start);
    hits.sort((p, q) => (p.end - p.start) - (q.end - q.start) || (p.entry.kind === 'word' ? 0 : 1) - (q.entry.kind === 'word' ? 0 : 1) || p.order - q.order);
    return [...new Set(hits.map((a) => a.entry.id))];
  };

  const words: ReadingWord[] = [[]];
  let base = '';
  let offset = 0;
  const push = (text: string, length: number) => {
    const entryIds = covering(offset, offset + length);
    const word = words[words.length - 1]!;
    const last = word[word.length - 1];
    if (last && last.entryIds.join() === entryIds.join()) last.text += text;
    else word.push({ text, entryIds });
    offset += length;
  };
  const pushBase = (text: string) => { base += text; };
  for (const segment of parseFurigana(jp)) {
    if (segment.ruby) {
      push(`${segment.base}[${segment.ruby}]`, segment.base.length);
      pushBase(segment.base);
      continue;
    }
    for (const ch of segment.base) {
      if (SPACE.test(ch)) {
        if (words[words.length - 1]!.length > 0 && !HONORIFIC.test(base)) { words.push([]); base = ''; }
        offset += ch.length;
      } else { push(ch, ch.length); pushBase(ch); }
    }
  }
  return words.filter((word) => word.length > 0);
}

export function groupSentences<T extends { group?: number }>(sentences: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (const sentence of sentences) {
    const last = rows[rows.length - 1];
    if (last && sentence.group !== undefined && last[last.length - 1]!.group === sentence.group) last.push(sentence);
    else rows.push([sentence]);
  }
  return rows;
}
