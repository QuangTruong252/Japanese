'use client';

import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { summarizeDue, type DueSummary } from '@/lib/due-count';
import { reviewForecast, type ForecastDay } from '@/lib/review-forecast';

/**
 * Số thẻ đến hạn + lịch 7 ngày cho mọi nơi hiển thị (huy hiệu nav, thẻ Hôm nay, biểu đồ).
 * Chỉ đọc cột dueAt qua index tới hết ngày thứ 7, nên rẻ dù bảng lớn.
 */
export function useDueSummary(now: Date): DueSummary & { forecast: ForecastDay[]; loading: boolean } {
  const dueDates = useLiveQuery(
    () => {
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
      return db.reviewItems.where('dueAt').below(end).keys() as Promise<Date[]>;
    },
    [now],
  );
  return useMemo(() => {
    const dates = dueDates ?? [];
    return { ...summarizeDue(dates, now), forecast: reviewForecast(dates, now), loading: dueDates === undefined };
  }, [dueDates, now]);
}
