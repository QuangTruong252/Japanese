import { wanakana } from './japanese.ts';
import type { KanjiData } from '@/types/lookup';
import { getKanjiLesson } from './lookup.ts';
import { normalizeSearchText } from './search.ts';

export interface KanjiFilterOptions {
  lesson?: number | null;
  strokes?: number | null;
  onlyLearned?: boolean;
  query?: string;
}

export function matchKanjiQuery(kanji: KanjiData, rawQuery: string): boolean {
  const query = rawQuery.trim();
  if (!query) return true;

  if (kanji.character.includes(query)) {
    return true;
  }

  const normQuery = normalizeSearchText(query);
  if (normQuery) {
    if (kanji.hanviet && normalizeSearchText(kanji.hanviet).includes(normQuery)) {
      return true;
    }
    const meaningMatch = kanji.meanings.vi.some((meaning) => {
      const normMeaning = normalizeSearchText(meaning);
      return normMeaning.includes(normQuery);
    });
    if (meaningMatch) {
      return true;
    }
  }

  const queryLower = query.toLowerCase();
  const queryClean = queryLower.replace(/[.\s]/g, '');
  const queryCleanHira = wanakana.toHiragana(queryClean);
  const queryCleanKata = wanakana.toKatakana(queryClean);
  const queryCleanRomaji = wanakana.toRomaji(queryClean).toLowerCase();

  for (const on of kanji.onyomi) {
    const onLower = on.toLowerCase();
    const onClean = onLower.replace(/[.\s]/g, '');
    const onHira = wanakana.toHiragana(onClean);
    const onRomaji = wanakana.toRomaji(onClean).toLowerCase();

    if (
      onLower.includes(queryLower) ||
      onClean.includes(queryClean) ||
      onClean.includes(queryCleanKata) ||
      onHira.includes(queryCleanHira) ||
      onRomaji.includes(queryCleanRomaji)
    ) {
      return true;
    }
  }

  for (const kun of kanji.kunyomi) {
    const kunLower = kun.toLowerCase();
    const kunClean = kunLower.replace(/[.\s]/g, '');
    const kunKata = wanakana.toKatakana(kunClean);
    const kunRomaji = wanakana.toRomaji(kunClean).toLowerCase();

    if (
      kunLower.includes(queryLower) ||
      kunClean.includes(queryClean) ||
      kunClean.includes(queryCleanHira) ||
      kunKata.includes(queryCleanKata) ||
      kunRomaji.includes(queryCleanRomaji)
    ) {
      return true;
    }
  }

  return false;
}

export function kanjiQueryRank(kanji: KanjiData, rawQuery: string): number {
  const query = rawQuery.trim();
  const lower = query.toLocaleLowerCase('vi');
  if (kanji.character === query) return 0;
  const readings = kanji.hanviet?.split(', ') ?? [];
  if (readings.some((r) => r.toLocaleLowerCase('vi') === lower)) return 0;
  if (kanji.meanings.vi.some((m) => m.toLocaleLowerCase('vi') === lower)) return 0;
  const norm = normalizeSearchText(query);
  if (readings.some((r) => normalizeSearchText(r) === norm)) return 1;
  return 2;
}

export function filterKanjiWithQuery(
  list: KanjiData[],
  filters: KanjiFilterOptions,
  learnedCharSet?: Set<string>
): KanjiData[] {
  const filtered = list.filter((k) => {
    if (filters.lesson) {
      const l = getKanjiLesson(k);
      if (l !== filters.lesson) return false;
    }
    if (filters.strokes && k.strokes !== filters.strokes) {
      return false;
    }
    if (filters.onlyLearned && (!learnedCharSet || !learnedCharSet.has(k.character))) {
      return false;
    }
    if (filters.query && !matchKanjiQuery(k, filters.query)) {
      return false;
    }
    return true;
  });
  if (!filters.query?.trim()) return filtered;
  const query = filters.query;
  return filtered
    .map((k) => ({ k, rank: kanjiQueryRank(k, query) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ k }) => k);
}
