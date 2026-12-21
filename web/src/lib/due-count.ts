/**
 * Một định nghĩa duy nhất cho "đến hạn": `dueAt <= now` — đúng điều kiện hàng đợi ôn thật
 * (`useDueQueue`) dùng để nạp thẻ. Thẻ hẹn lát nữa trong hôm nay chưa vào hàng đợi nên
 * không được cộng vào con số "đến hạn"; chúng có ô riêng. Mục MỚI chưa có lịch nên không
 * bao giờ nằm trong các con số này.
 */
export interface DueSummary {
  /** `dueAt <= now`, kể cả quá hạn nhiều ngày. */
  dueNow: number;
  /** Sau `now` nhưng vẫn trong ngày địa phương hôm nay. */
  laterToday: number;
  /** Trong ngày địa phương ngày mai. */
  tomorrow: number;
}

export function summarizeDue(dueDates: Date[], now: Date): DueSummary {
  const nowMs = now.getTime();
  const tomorrowMs = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const dayAfterMs = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2).getTime();
  const summary: DueSummary = { dueNow: 0, laterToday: 0, tomorrow: 0 };
  for (const due of dueDates) {
    const t = due.getTime();
    if (t <= nowMs) summary.dueNow += 1;
    else if (t < tomorrowMs) summary.laterToday += 1;
    else if (t < dayAfterMs) summary.tomorrow += 1;
  }
  return summary;
}
