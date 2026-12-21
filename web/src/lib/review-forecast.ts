export interface ForecastDay {
  date: Date;
  /** Ô đầu: số mục đến hạn ngay (dueAt <= now, kể cả quá hạn). Ô sau: số mục hẹn trong ngày đó. */
  count: number;
  /** Chỉ ô đầu: mục hẹn lát nữa trong hôm nay, chưa đến hạn nên không nằm trong `count`. */
  later: number;
}

const FORECAST_DAYS = 7;
const WEEKDAY_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** Nửa đêm địa phương của ngày thứ `offset` kể từ hôm nay; dựng bằng Date(y, m, d) nên đúng cả ngày đổi giờ. */
function dayStart(now: Date, offset: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
}

/**
 * Số mục đến hạn của 7 ngày lịch địa phương kể từ hôm nay. Ô đầu gom cả mục quá hạn nhưng
 * chỉ đếm `dueAt <= now` (cùng định nghĩa với hàng đợi ôn); mục hẹn lát nữa trong hôm nay
 * nằm ở `later`. Mục sau ngày thứ 7 không đếm.
 */
export function reviewForecast(dueDates: Date[], now: Date): ForecastDay[] {
  // ends[i] = nửa đêm kết thúc ngày i (loại trừ).
  const ends = Array.from({ length: FORECAST_DAYS }, (_, i) => dayStart(now, i + 1).getTime());
  const days = Array.from({ length: FORECAST_DAYS }, (_, i) => ({ date: dayStart(now, i), count: 0, later: 0 }));
  for (const due of dueDates) {
    const slot = ends.findIndex((end) => due.getTime() < end);
    if (slot < 0) continue;
    if (slot === 0 && due.getTime() > now.getTime()) days[0].later += 1;
    else days[slot].count += 1;
  }
  return days;
}

/** Nhãn cột: "Hôm nay" cho ô đầu, sau đó thứ viết tắt tiếng Việt. */
export function forecastDayLabel(day: ForecastDay, index: number): string {
  return index === 0 ? 'Hôm nay' : WEEKDAY_LABELS[day.date.getDay()];
}
