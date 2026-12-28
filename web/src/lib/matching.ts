import type { AnswerResult, MatchingMistake, MatchingPair } from '../types/index.ts';
import { matchingUserAnswer, targetTypeFromId } from './practice.ts';

export const keyPairs = (pairs: MatchingPair[]): MatchingPair[] => pairs.map((p, i) => ({ ...p, targetId: String(i) }));

export function createMatchingTracker(
  pairs: MatchingPair[],
  now: () => number = () => performance.now(),
) {
  const keyed = keyPairs(pairs);
  const failed = new Set<string>();
  const wrong: { leftTargetId: string; rightTargetId: string }[] = [];
  const results: AnswerResult[] = [];
  const keys: string[] = [];
  let lastAt = now();

  return {
    start() {
      lastAt = now();
    },
    resolve(leftKey: string, rightKey: string): { matched: boolean; done?: AnswerResult[] } {
      if (leftKey !== rightKey) {
        failed.add(leftKey);
        wrong.push({ leftTargetId: leftKey, rightTargetId: rightKey });
        return { matched: false };
      }
      const at = now();
      const elapsedMs = Math.max(1, Math.round(at - lastAt));
      lastAt = at;
      const realTargetId = pairs[Number(leftKey)]!.targetId;
      keys.push(leftKey);
      results.push({
        targetId: realTargetId,
        targetType: targetTypeFromId(realTargetId),
        isCorrect: !failed.has(leftKey),
        elapsedMs,
        usedHint: false,
      });
      if (results.length < pairs.length) return { matched: true };
      return {
        matched: true,
        done: results.map((r, i) => {
          if (r.isCorrect) return r;
          const mine = wrong.filter((w) => w.leftTargetId === keys[i]);
          const mistake: MatchingMistake = { pairIndex: Number(keys[i]), wrongWith: mine.map((w) => Number(w.rightTargetId)) };
          return { ...r, userAnswer: matchingUserAnswer(mine, keyed), mistakes: [mistake] };
        }),
      };
    },
  };
}
