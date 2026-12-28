'use client';

import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { summarizeDue } from '@/lib/due-count';
import { collectTargetIds, dueItemsWithQuestions, planReviewBatch, withDeclaredLessons } from '@/lib/review-queue';
import { DEFAULT_SETTINGS, loadSettings } from '@/lib/settings';
import { startOfLocalDay } from '@/lib/stats';
import { isCountableDue } from '@/lib/unaskable-targets';
import { useDueClock } from '@/lib/use-due-clock';
import { useQuestionPool } from '@/lib/use-question-pool';
import type { ExerciseType, PracticeConfig, QuestionItem, ReviewItem } from '@/types';

const ALL_EXERCISE_TYPES: ExerciseType[] = ['mc', 'matching', 'cloze', 'reorder', 'listening'];

export interface DueQueue {
  loading: boolean;
  error: boolean;
  retry: () => void;
  now: Date;
  dueItems: ReviewItem[];
  remainingDue: number;
  newTargetIds: string[];
  sessionTargetIds: Set<string>;
  reviewBatchSize: number;
  newLoadedToday: number;
  dailyNewLimit: number;
  limitReached: boolean;
  dueTomorrowCount: number;
  hasAnyReviewItem: boolean;
  learnedLessons: number[];
  questions: QuestionItem[];
  config: PracticeConfig;
  totalDueCount: number;
  pendingSyncCount: number;
}

export function useDueQueue(): DueQueue {
  const now = useDueClock();

  const snapshot = useLiveQuery(async () => {
    const { dailyNewLimit, reviewBatchSize, learnedThroughLesson } = loadSettings();

    const startToday = startOfLocalDay(now);
    const startTodayIso = startToday.toISOString();

    const all = await db.reviewItems.toArray();
    const pendingSyncCount = await db.pendingSync.count();

    const allDueItems = all
      .filter((item) => item.dueAt.getTime() <= now.getTime())
      .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());

    return {
      dailyNewLimit,
      reviewBatchSize,
      allDueItems,
      totalDueCount: allDueItems.filter((item) => isCountableDue(item.targetId)).length,
      pendingSyncCount,
      existingTargetIds: new Set(all.map((item) => item.targetId)),
      newLoadedToday: all.filter((item) => item.createdAt >= startTodayIso).length,
      dueTomorrowCount: summarizeDue(
        all.filter((item) => isCountableDue(item.targetId)).map((item) => item.dueAt),
        now,
      ).tomorrow,
      hasAnyReviewItem: all.length > 0,
      learnedLessons: withDeclaredLessons(
        [...new Set(all.map((item) => item.lesson))].filter((lesson) => lesson > 0),
        learnedThroughLesson,
      ),
    };
  }, [now]);

  const learnedLessons = useMemo(() => snapshot?.learnedLessons ?? [], [snapshot]);
  const { questions, loading: poolLoading, error, retry } = useQuestionPool(learnedLessons);

  const maxLearnedLesson = learnedLessons.length > 0 ? Math.max(...learnedLessons) : 0;

  const askableDueItems = useMemo(
    () => dueItemsWithQuestions(snapshot?.allDueItems ?? [], questions, {
      mode: 'due', lessons: learnedLessons, maxLearnedLesson, selectedTypes: ALL_EXERCISE_TYPES, questionCount: 0,
    }),
    [snapshot, questions, learnedLessons, maxLearnedLesson],
  );

  const plan = useMemo(() => {
    if (!snapshot) return { batchDue: [] as ReviewItem[], newTargetIds: [] as string[], remainingDue: 0 };
    return planReviewBatch(
      askableDueItems,
      collectTargetIds(questions),
      snapshot.existingTargetIds,
      Math.max(0, snapshot.dailyNewLimit - snapshot.newLoadedToday),
      snapshot.reviewBatchSize,
    );
  }, [snapshot, askableDueItems, questions]);
  const { batchDue: dueItems, newTargetIds, remainingDue } = plan;

  const sessionTargetIds = useMemo(
    () => new Set([...dueItems.map((item) => item.targetId), ...newTargetIds]),
    [dueItems, newTargetIds],
  );

  const config = useMemo<PracticeConfig>(
    () => ({
      mode: 'due',
      lessons: learnedLessons,
      maxLearnedLesson,
      selectedTypes: ALL_EXERCISE_TYPES,
      questionCount: sessionTargetIds.size,
    }),
    [learnedLessons, maxLearnedLesson, sessionTargetIds],
  );

  return {
    loading: snapshot === undefined || poolLoading,
    error,
    retry,
    now,
    dueItems,
    remainingDue,
    newTargetIds,
    sessionTargetIds,
    reviewBatchSize: snapshot?.reviewBatchSize ?? DEFAULT_SETTINGS.reviewBatchSize,
    newLoadedToday: snapshot?.newLoadedToday ?? 0,
    dailyNewLimit: snapshot?.dailyNewLimit ?? DEFAULT_SETTINGS.dailyNewLimit,
    limitReached: snapshot ? snapshot.newLoadedToday >= snapshot.dailyNewLimit : false,
    dueTomorrowCount: snapshot?.dueTomorrowCount ?? 0,
    hasAnyReviewItem: snapshot?.hasAnyReviewItem ?? false,
    learnedLessons,
    questions,
    config,
    totalDueCount: snapshot?.totalDueCount ?? 0,
    pendingSyncCount: snapshot?.pendingSyncCount ?? 0,
  };
}
