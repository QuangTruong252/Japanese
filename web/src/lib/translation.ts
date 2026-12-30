import { isDictationAnswer, type DictationSentence } from './dictation.ts';
import { containsKanji, normalizeJapaneseInput, stripFurigana, toKanaSentence } from './japanese.ts';
import { itemById } from './catalogs.ts';
import type { TranslationSentence } from './translation-data.ts';
import { isLessonNumber } from './lesson-range.ts';

export type TranslationDirection = 'jp-vi' | 'vi-jp';
export type TranslationMode = TranslationDirection | 'mixed';
export type TranslationCount = number | 'all';

export const TRANSLATION_COUNTS = [5, 10, 20] as const;

export const translationSentence = (id: string, sentences: readonly TranslationSentence[]): TranslationSentence | undefined => itemById(sentences, id);

export function availableTranslationSentences(scope: number, sentences: readonly TranslationSentence[]): TranslationSentence[] {
  if (!isLessonNumber(scope)) return [];
  return sentences.filter((sentence) => sentence.minimumLesson <= scope);
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

export function selectTranslationItems(
  scope: number,
  mode: TranslationMode,
  count: TranslationCount,
  sentences: readonly TranslationSentence[],
  random: () => number = Math.random,
): { id: string; direction: TranslationDirection }[] {
  const pool = shuffle(availableTranslationSentences(scope, sentences), random);
  const size = count === 'all' ? pool.length : Math.max(0, Math.min(Math.floor(count), pool.length));
  const picked = pool.slice(0, size);
  const directions: TranslationDirection[] = mode === 'mixed'
    ? shuffle(picked.map((_, i): TranslationDirection => (i % 2 ? 'vi-jp' : 'jp-vi')), random)
    : picked.map(() => mode);
  return picked.map((sentence, i) => ({ id: sentence.id, direction: directions[i]! }));
}

const EDGE_PUNCTUATION = /^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu;

export function normalizeVietnamese(text: string): string {
  return text.normalize('NFC').toLowerCase().replace(/\s+/gu, ' ').replace(EDGE_PUNCTUATION, '');
}

function vietnameseWords(text: string): string {
  return ` ${text.normalize('NFC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, ' ').trim()} `;
}

export function isTranslationMatch(value: string, sentence: TranslationSentence, direction: TranslationDirection): boolean {
  if (direction === 'jp-vi') {
    const answer = normalizeVietnamese(value);
    return answer !== '' && answer === normalizeVietnamese(sentence.vi);
  }
  return isDictationAnswer(value, { jp: sentence.jp } as DictationSentence);
}

export interface KeywordCheck {
  text: string;
  hit: boolean;
}

export function keywordChecks(value: string, sentence: TranslationSentence, direction: TranslationDirection): KeywordCheck[] {
  if (direction === 'jp-vi') {
    const words = vietnameseWords(value);
    return sentence.keywords.flatMap(({ vi }) => (vi ? [{ text: vi, hit: words.includes(vietnameseWords(vi)) }] : []));
  }
  const answer = normalizeJapaneseInput(value);
  return sentence.keywords.map(({ jp }) => {
    const forms = [toKanaSentence(jp), stripFurigana(jp)].map(normalizeJapaneseInput).filter((form) => form.length >= 2 || containsKanji(form));
    return { text: jp, hit: answer !== '' && forms.some((form) => answer.includes(form)) };
  });
}

export interface TranslationHint {
  jp?: string;
  vi?: string;
}

export function translationHint(sentence: TranslationSentence, direction: TranslationDirection): TranslationHint | null {
  const keyword = direction === 'jp-vi' ? sentence.keywords.find((k) => k.vi) : sentence.keywords[0];
  if (!keyword) return null;
  return direction === 'jp-vi' ? { vi: keyword.vi } : { jp: keyword.jp, ...(keyword.vi ? { vi: keyword.vi } : {}) };
}
