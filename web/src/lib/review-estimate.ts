import type { ExerciseType } from '../types/index.ts';

/** Giây ước tính mỗi dạng câu: chọn nghĩa nhanh, sắp xếp/điền gõ chậm hơn nhiều. */
const SECONDS_BY_TYPE: Record<ExerciseType, number> = {
  mc: 8,
  listening: 10,
  matching: 15,
  cloze: 15,
  reorder: 20,
};

/**
 * Ước lượng số phút của một phiên, làm tròn LÊN (20 câu gõ không bao giờ ra "1 phút").
 * `measuredSeconds` (theo targetId, từ `recentElapsedMs` thật của chính mục đó) thắng ước tính
 * theo dạng câu, nhưng chặn dưới 3 giây để một lần bấm nhầm không kéo con số về 0.
 */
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
