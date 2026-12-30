'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRoadmapEnv } from '@/components/roadmap/Root';
import type { Calendar, Enrollment, Failure, History, RoadmapStore } from '@/lib/roadmap-contract';
import { buildCalendar, stateStamp } from '@/lib/roadmap-integration';

export type HistoryState =
  | { status: 'idle' | 'loading'; history: null; error: null }
  | { status: 'ready'; history: History; error: null; refreshing: boolean }
  | { status: 'error'; history: History | null; error: Failure };

export function useHistory(store: RoadmapStore, enrollmentId: string | null): HistoryState & { reload: () => void } {
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<{ key: string; history: History } | null>(null);
  const [failed, setFailed] = useState<{ key: string; error: Failure } | null>(null);
  const key = enrollmentId + ':' + tick;

  useEffect(() => {
    if (!enrollmentId) return;
    let live = true;
    store.history(enrollmentId).then(result => {
      if (!live) return;
      if (result.ok) { setData({ key, history: result.value }); setFailed(null); }
      else setFailed({ key, error: result });
    });
    return () => { live = false; };
  }, [store, enrollmentId, key]);
  useEffect(() => store.subscribe(() => setTick(n => n + 1)), [store]);
  const reload = useCallback(() => setTick(n => n + 1), []);

  if (!enrollmentId) return { status: 'idle', history: null, error: null, reload };
  const prior = data && data.history.enrollment.id === enrollmentId ? data : null;
  if (failed?.key === key) return { status: 'error', history: prior?.history ?? null, error: failed.error, reload };
  if (!prior) return { status: 'loading', history: null, error: null, reload };
  return { status: 'ready', history: prior.history, error: null, refreshing: prior.key !== key, reload };
}

export function useGuard() {
  const busy = useRef(false);
  return useCallback(async <T,>(run: () => Promise<T>): Promise<T | undefined> => {
    if (busy.current) return undefined;
    busy.current = true;
    try { return await run(); } finally { busy.current = false; }
  }, []);
}

export function useAlive() {
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  return alive;
}

export function useCalendar(enrollment: Enrollment | null, history: History | null): Calendar | null {
  const env = useRoadmapEnv();
  const { plan, today } = env;
  const stamp = history ? stateStamp(history) : '';
  return useMemo(() => {
    if (!enrollment || !history) return null;
    return buildCalendar({
      enrollment, plan, history, today, requestId: 'move:' + enrollment.id + ':' + today + ':' + stamp,
      drafts: env.readDrafts(enrollment.id),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enrollment, plan, stamp, today, env]);
}
