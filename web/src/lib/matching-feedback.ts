import type { AnswerResult, MatchingMistake, MatchingPair } from '../types/index.ts';
import { containsJapanese } from './japanese.ts';

export interface MatchingAttempt {
  jp: string;
  vi: string;
}

const SEPARATOR = ' ↔ ';
const JOINER = ' · ';
const GLUE = '\u0000';

export function parseMatchingAttempts(text: string | undefined, known: readonly string[] = []): MatchingAttempt[] {
  const attempts: MatchingAttempt[] = [];
  let source = text ?? '';
  for (const k of known) if (k.includes(JOINER)) source = source.replaceAll(k, k.replaceAll(JOINER, GLUE));
  for (const part of source.split(JOINER)) {
    const at = part.indexOf(SEPARATOR);
    if (at >= 0) attempts.push({ jp: part.slice(0, at), vi: part.slice(at + SEPARATOR.length) });
    else if (attempts.length > 0 && part) attempts[attempts.length - 1]!.vi += `${JOINER}${part}`;
  }
  return attempts.map((a) => ({ jp: a.jp.replaceAll(GLUE, JOINER), vi: a.vi.replaceAll(GLUE, JOINER) }));
}

export function parsePairAnswer(text: string | undefined): MatchingPair | null {
  const [attempt] = parseMatchingAttempts(text);
  return attempt ? { targetId: '', jp: attempt.jp, vi: attempt.vi } : null;
}

export interface PairReview {
  pair: MatchingPair;
  wrongVi: string[];
  correct: boolean;
}

export function reviewMatchingPairs(
  pairs: readonly MatchingPair[],
  userAnswer: string | undefined,
  mistakes?: readonly MatchingMistake[],
): { rows: PairReview[]; wrong: PairReview[] } {
  if (mistakes?.length) return reviewFromMistakes(pairs, mistakes);
  const viSet = new Set(pairs.map((p) => p.vi));
  const jpSet = new Set(pairs.map((p) => p.jp));
  const looksFlipped = (a: MatchingAttempt) =>
    viSet.has(a.jp) && !jpSet.has(a.jp) && (jpSet.has(a.vi) || (pairs.length === 1 && containsJapanese(a.vi)));
  const attempts = parseMatchingAttempts(userAnswer, [...viSet, ...jpSet]).map((a) => (looksFlipped(a) ? { jp: a.vi, vi: a.jp } : a));
  const rows = pairs.map((pair): PairReview => {
    const wrongVi = [...new Set(attempts.filter((a) => a.jp === pair.jp && a.vi !== pair.vi).map((a) => a.vi))];
    return { pair, wrongVi, correct: wrongVi.length === 0 };
  });
  const known = new Set(pairs.map((p) => p.jp));
  const stray = attempts
    .filter((a) => !known.has(a.jp))
    .map((a): PairReview => ({ pair: { targetId: '', jp: a.jp, vi: '' }, wrongVi: [a.vi], correct: false }));
  return { rows: [...rows, ...stray], wrong: [...rows.filter((r) => !r.correct), ...stray] };
}

function reviewFromMistakes(pairs: readonly MatchingPair[], mistakes: readonly MatchingMistake[]): { rows: PairReview[]; wrong: PairReview[] } {
  const byPair = new Map<number, Set<string>>();
  for (const { pairIndex, wrongWith } of mistakes) {
    const texts = byPair.get(pairIndex) ?? new Set<string>();
    for (const index of wrongWith) if (pairs[index]) texts.add(pairs[index]!.vi);
    byPair.set(pairIndex, texts);
  }
  const rows = pairs.map((pair, i): PairReview => ({ pair, wrongVi: [...(byPair.get(i) ?? [])], correct: !byPair.has(i) }));
  return { rows, wrong: rows.filter((r) => !r.correct) };
}

export function representativeResult(results: AnswerResult[]): AnswerResult | undefined {
  const wrong = results.filter((r) => !r.isCorrect);
  const first = wrong[0] ?? results[0];
  if (!first || wrong.length < 2) return first;
  return {
    ...first,
    userAnswer: wrong.map((r) => r.userAnswer).filter(Boolean).join(' · '),
    mistakes: wrong.flatMap((r) => r.mistakes ?? []),
  };
}
