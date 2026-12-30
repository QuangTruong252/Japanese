export interface ForecastDay {
  date: Date;
  count: number;
  later: number;
}

const FORECAST_DAYS = 7;
const WEEKDAY_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

function dayStart(now: Date, offset: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
}

export function reviewForecast(dueDates: Date[], now: Date): ForecastDay[] {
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

export function forecastDayLabel(day: ForecastDay, index: number): string {
  return index === 0 ? 'Hôm nay' : WEEKDAY_LABELS[day.date.getDay()];
}
