type ReviewedCard = { fsrsCard: { reps: number } };

/** Từ chưa chấm lần nào. Hoàn tác một từ đã đồng bộ không xóa mục ôn mà đặt thẻ về `reps = 0`, nên vẫn là từ mới. */
export function isNewWord(item: ReviewedCard | undefined): boolean {
  return !item?.fsrsCard.reps;
}

/** Từ mới lên trước để các từ được chọn sẵn nằm ngay màn đầu; mỗi nhóm giữ thứ tự trong bài. */
export function orderForPicking<T extends { reviewItem?: ReviewedCard }>(entries: readonly T[]): T[] {
  return [...entries.filter((e) => isNewWord(e.reviewItem)), ...entries.filter((e) => !isNewWord(e.reviewItem))];
}
