'use client';

import { useCallback, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { loadLessonSetRecords, type LessonSetRecordsResult } from '@/lib/lesson-set-store';
import { nextPart, partAttempts, partCounts, partPoolSizes, partScores, visibleParts, weakestPart } from '@/lib/lesson-set';
import { useQuestionPool } from '@/lib/use-question-pool';

/** Số câu từng phần, điểm lần gần nhất và phiên dở của bài N; dùng chung cho màn Bài tập và dòng lối vào ở trang bài. */
export function useLessonSet(lesson: number) {
  const pool = useQuestionPool([lesson]);
  // Đổi `attempt` để chạy lại truy vấn records; pool có `retry` riêng.
  const [attempt, setAttempt] = useState(0);
  const records = useLiveQuery((): Promise<LessonSetRecordsResult> => loadLessonSetRecords(lesson), [lesson, attempt]);
  const { retry: retryPool } = pool;
  const retry = useCallback(() => { setAttempt((n) => n + 1); retryPool(); }, [retryPool]);

  const current = records?.lesson === lesson ? records : undefined;
  const counts = useMemo(() => (pool.loading || pool.error ? null : partCounts(lesson, pool.questions)), [lesson, pool.loading, pool.error, pool.questions]);
  const poolSizes = useMemo(() => (pool.loading || pool.error ? null : partPoolSizes(lesson, pool.questions)), [lesson, pool.loading, pool.error, pool.questions]);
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
