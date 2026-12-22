/** Từ chưa vào lịch ôn lên trước để các từ được chọn sẵn nằm ngay màn đầu; mỗi nhóm giữ thứ tự trong bài. */
export function orderForPicking<T extends { reviewItem?: unknown }>(entries: readonly T[]): T[] {
  return [...entries.filter((e) => !e.reviewItem), ...entries.filter((e) => e.reviewItem)];
}
