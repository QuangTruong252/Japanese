import type { AnswerResult, MatchingMistake, MatchingPair } from '../types/index.ts';
import { matchingUserAnswer, targetTypeFromId } from './practice.ts';

/** Khóa ghép là chỉ số cặp, không phải targetId: các cặp hỏi–đáp của bài tập cùng chung một điểm ngữ pháp. */
export const keyPairs = (pairs: MatchingPair[]): MatchingPair[] => pairs.map((p, i) => ({ ...p, targetId: String(i) }));

/**
 * Sổ ghi kết quả của dạng ghép cặp. Khóa là chỉ số cặp; targetId thật chỉ được khôi phục khi trả kết quả.
 * `done` chỉ có đúng một lần, ở lần ghép đúng cặp cuối cùng.
 */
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
    /** Mốc tính thời gian của cặp đầu tiên (lúc câu hiện ra). */
    start() {
      lastAt = now();
    },
    /**
     * Ghép ô trái (từ) với ô phải (nghĩa/câu đáp). Ghép sai tính là lỗi của TỪ bị gán nhầm nghĩa, dù người học chạm cột nào
     * trước: lỗi, kết quả ôn và dòng "Bạn ghép" cùng nói về một từ và một nghĩa cột phải.
     */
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
      // Câu sai kèm các lần ghép nhầm để màn kết quả không hiện "Chưa biết".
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
