import type { ExerciseType } from '../types/index.ts';

const SECONDS_BY_TYPE: Record<ExerciseType, number> = {
  mc: 8,
  listening: 10,
  matching: 15,
  cloze: 15,
  reorder: 20,
};

export function estimateReviewMinutes(
  questions: { type: ExerciseType; targetId: string }[],
  measuredSeconds?: Map<string, number>,
): number {
  let seconds = 0;
  for (const q of questions) {
    const measured = measuredSeconds?.get(q.targetId);
    seconds += measured !== undefined ? Math.max(3, measured) : SECONDS_BY_TYPE[q.type];
  }
  return Math.max(1, Math.ceil(seconds / 60));
}
