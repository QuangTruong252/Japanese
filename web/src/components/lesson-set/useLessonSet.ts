'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { loadLessonSetRecords, type LessonSetRecordsResult } from '@/lib/lesson-set-store';
import { nextPart, partAttempts, partScores, visibleParts, weakestPart } from '@/lib/lesson-set-core';
import type { PracticeLessonSetPart, QuestionItem } from '@/types';

type PartCounts = Record<PracticeLessonSetPart, number>;
type PartPoolSizes = PartCounts;
import { useQuestionPool } from '@/lib/use-question-pool';

export function useLessonSet(lesson: number) {
  const pool = useQuestionPool([lesson]);
  const [attempt, setAttempt] = useState(0);
  const records = useLiveQuery((): Promise<LessonSetRecordsResult> => loadLessonSetRecords(lesson), [lesson, attempt]);
  const { retry: retryPool } = pool;
  const retry = useCallback(() => { setAttempt((n) => n + 1); retryPool(); }, [retryPool]);

  const current = records?.lesson === lesson ? records : undefined;
  const [sizes, setSizes] = useState<{ lesson: number; questions: QuestionItem[]; counts: PartCounts; poolSizes: PartPoolSizes } | null>(null);
  const ready = !pool.loading && !pool.error;
  useEffect(() => {
    if (!ready) return;
    let live = true;
    import('@/lib/lesson-set').then((m) => {
      if (live) setSizes({ lesson, questions: pool.questions, counts: m.partCounts(lesson, pool.questions), poolSizes: m.partPoolSizes(lesson, pool.questions) });
    });
    return () => { live = false; };
  }, [ready, lesson, pool.questions]);
  const fresh = ready && sizes?.lesson === lesson && sizes.questions === pool.questions ? sizes : null;
  const counts = fresh?.counts ?? null;
  const poolSizes = fresh?.poolSizes ?? null;
  const parts = useMemo(() => (counts ? visibleParts(counts) : []), [counts]);
  const scores = useMemo(() => (current?.value ? partScores(lesson, parts, current.value) : {}), [lesson, parts, current]);
  const attempts = useMemo(() => (current?.value ? partAttempts(lesson, parts, current.value) : {}), [lesson, parts, current]);

  return {
    pool,
    retry,
    counts,
    poolSizes,
    parts,
    scores,
    attempts,
    records: current?.value,
    ready: !!counts && !!current?.value,
    error: pool.error || !!current?.error,
    done: Object.keys(scores).length,
    next: nextPart(parts, scores),
    weakest: weakestPart(parts, scores),
  };
}
