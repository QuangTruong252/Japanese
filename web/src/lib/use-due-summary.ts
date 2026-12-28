'use client';

import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { summarizeDue, type DueSummary } from '@/lib/due-count';
import { isCountableDue } from '@/lib/unaskable-targets';
import { reviewForecast, type ForecastDay } from '@/lib/review-forecast';

export function useDueSummary(now: Date): DueSummary & { forecast: ForecastDay[]; loading: boolean } {
  const dueDates = useLiveQuery(
    async () => {
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
      const range = db.reviewItems.where('dueAt').below(end);
      const [dates, targetIds] = await Promise.all([range.keys(), range.primaryKeys()]);
      return (dates as Date[]).filter((_, i) => isCountableDue(String(targetIds[i])));
    },
    [now],
  );
  return useMemo(() => {
    const dates = dueDates ?? [];
    return { ...summarizeDue(dates, now), forecast: reviewForecast(dates, now), loading: dueDates === undefined };
  }, [dueDates, now]);
}
