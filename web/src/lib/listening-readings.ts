import type { QuestionItem } from '../types/index.ts';
import { containsKanji, stripFurigana, toKanaSentence, unwrapOptionalBrackets } from './japanese.ts';
import readingsSource from '../data/n5/listening-readings.json' with { type: 'json' };

type ListeningDecision = { kana: string; accept?: string[] } | { drop: string };

const LISTENING_READINGS = readingsSource as Record<string, ListeningDecision>;

const NOT_SPOKEN = /[\[\]→／（）0-9０-９A-Za-zＡ-Ｚａ-ｚ]/;

const KANJI_DIGITS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

const toKanjiNumeral = (n: number): string | null => {
  if (n < 1 || n > 99) return null;
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return `${tens === 0 ? '' : tens === 1 ? '十' : `${KANJI_DIGITS[tens]}十`}${KANJI_DIGITS[ones]}`;
};

const withKanjiNumerals = (text: string): string =>
  text.replace(/\d+/g, (run) => toKanjiNumeral(Number(run)) ?? run);

const MONTH_COUNTER_WRITINGS = ['か月', 'ヶ月', 'ケ月'];

const writingVariants = (text: string): string[] => {
  const withCounter = text.includes('か月') ? MONTH_COUNTER_WRITINGS.map((w) => text.replaceAll('か月', w)) : [text];
  return withCounter.flatMap((variant) => [variant, variant.replaceAll('CD', 'シーディー'), variant.replaceAll('シーディー', 'CD')]);
};

const acceptedSpellings = (kana: string, kanjiForm: string, extra: string[]): string[] => {
  const spellings = [kana, kanjiForm, withKanjiNumerals(kanjiForm), ...extra];
  return [...new Set(spellings.flatMap(writingVariants))];
};

export const resolveListening = (question: QuestionItem): QuestionItem | null => {
  const decision = LISTENING_READINGS[question.id];
  if (decision) {
    if ('drop' in decision) return null;
    const explanationJp = unwrapOptionalBrackets(question.explanationJp ?? question.prompt);
    return {
      ...question,
      prompt: decision.kana,
      answer: decision.kana,
      acceptedVariants: acceptedSpellings(decision.kana, stripFurigana(explanationJp), decision.accept ?? []),
      explanationJp,
    };
  }
  const kana = toKanaSentence(question.prompt);
  return containsKanji(kana) || NOT_SPOKEN.test(kana) ? null : question;
};
