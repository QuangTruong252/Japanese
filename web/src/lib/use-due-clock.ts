'use client';

import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';

export function useDueClock(): Date {
  const [now, setNow] = useState(() => new Date());

  const nextDueAt = useLiveQuery(async () => {
    const [review, writing] = await Promise.all([
      db.reviewItems.where('dueAt').above(now).first(),
      db.writingCards.where('dueAt').above(now).first(),
    ]);
    const times = [review?.dueAt, writing?.dueAt].filter((d): d is Date => !!d);
    return times.length ? new Date(Math.min(...times.map((d) => d.getTime()))) : null;
  }, [now]);

  useEffect(() => {
    const tick = () => setNow(new Date());

    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', tick);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', tick);
    };
  }, []);

  useEffect(() => {
    if (!nextDueAt) return;

    const delay = Math.min(
      Math.max(nextDueAt.getTime() - Date.now() + 1000, 0),
      2 ** 31 - 1
    );

    const timer = setTimeout(() => setNow(new Date()), delay);
    return () => clearTimeout(timer);
  }, [nextDueAt]);

  return now;
}
