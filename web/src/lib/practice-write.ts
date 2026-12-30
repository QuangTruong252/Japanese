import type { Transaction } from 'dexie';
import { db, type AppDatabase } from './db.ts';
import { applyResults, summarizeSession } from './practice.ts';
import { buildAnswerHistory, type AnswerHistoryEntry } from './weak-points.ts';
import type { AnswerResult, PracticeConfig, PracticeSession, QuestionItem, ReviewItem } from '../types/index.ts';

export const PRACTICE_WRITE_TABLES = ['practiceSessions', 'reviewItems', 'pendingSync', 'answerHistory'] as const;

export type PracticeWriteInput = {
  config: PracticeConfig;
  results: AnswerResult[];
  lessonByTargetId: Map<string, number>;
  durationSeconds: number;
  questions: QuestionItem[];
  sessionId: string;
  now?: Date;
};

export type PreparedPractice = {
  session: PracticeSession;
  history: AnswerHistoryEntry[];
  results: AnswerResult[];
  lessonByTargetId: Map<string, number>;
  targetIds: string[];
  now: Date;
};

export function preparePracticeWrite(input: PracticeWriteInput): PreparedPractice {
  const now = input.now ?? new Date();
  const { results, sessionId } = input;
  return {
    session: { ...summarizeSession(input.config, results, input.durationSeconds, now), id: sessionId },
    history: buildAnswerHistory(sessionId, input.questions, results, now),
    results,
    lessonByTargetId: input.lessonByTargetId,
    targetIds: [...new Set(results.map((r) => r.targetId))],
    now,
  };
}

export async function writePracticeSession(
  tx: Transaction,
  prepared: PreparedPractice,
): Promise<{ session: PracticeSession; reviewItems: ReviewItem[] }> {
  const { history, results, lessonByTargetId, targetIds, now } = prepared;
  const { session } = prepared;
  const { practiceSessions: sessions, reviewItems: items, answerHistory, pendingSync } = tx.db as AppDatabase;

  const saved = await sessions.get(session.id);
  if (saved) {
    const current = (await items.bulkGet(targetIds)).filter((item): item is ReviewItem => !!item);
    return { session: saved, reviewItems: current };
  }
  const existing = (await items.bulkGet(targetIds)).filter((item): item is ReviewItem => item != null);
  const updated = applyResults(existing, results, lessonByTargetId, now);

  await sessions.add(session);
  await items.bulkPut(updated);
  await answerHistory.bulkAdd(history);
  await pendingSync.add({
    id: `sync-${session.id}`,
    payload: { kind: 'practice', session, reviewItems: updated },
    createdAt: now.getTime(),
  });
  return { session, reviewItems: updated };
}

export async function savePracticeSession(
  input: Omit<PracticeWriteInput, 'now'>,
): Promise<{ session: PracticeSession; reviewItems: ReviewItem[] }> {
  const prepared = preparePracticeWrite(input);
  return db.transaction('rw', [db.practiceSessions, db.reviewItems, db.pendingSync, db.answerHistory], (tx) =>
    writePracticeSession(tx, prepared),
  );
}
