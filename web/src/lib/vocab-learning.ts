import type { Transaction } from 'dexie';
import { applyReview, newCard, pushElapsedSample, Rating, type Grade } from './fsrs.ts';
import { db, type AppDatabase } from './db.ts';
import type { ReviewItem } from '../types/index.ts';

const tablesOf = (tx: Transaction | undefined) => ((tx?.db as AppDatabase | undefined) ?? db);

export function getVocabLearningTime(): number {
  return Date.now();
}

export function getVocabTargetId(lesson: number, wordIndex: number): string {
  return `vocab-${String(lesson).padStart(2, '0')}-${String(wordIndex + 1).padStart(2, '0')}`;
}

export interface VocabRecallRecord {
  next: ReviewItem;
  previous?: ReviewItem;
  syncId: string;
}

export type VocabRecallInput = { targetId: string; lesson: number; grade: Grade; elapsedMs: number };

export async function writeVocabRecall(
  tx: Transaction,
  { targetId, lesson, grade, elapsedMs }: VocabRecallInput,
): Promise<VocabRecallRecord> {
  const items = tablesOf(tx).reviewItems;
  const previous = await items.get(targetId);
  const previousUpdateMs = previous ? Date.parse(previous.updatedAt) : 0;
  const now = new Date(Math.max(Date.now(), Number.isFinite(previousUpdateMs) ? previousUpdateMs + 1 : 0));
  const iso = now.toISOString();
  const remembered = grade !== Rating.Again;
  const { card, dueAt } = applyReview(previous?.fsrsCard, grade, now);
  const next: ReviewItem = {
    targetId,
    targetType: 'vocab',
    lesson,
    correctCount: (previous?.correctCount ?? 0) + Number(remembered),
    incorrectCount: (previous?.incorrectCount ?? 0) + Number(!remembered),
    lastFailedAt: remembered ? previous?.lastFailedAt : iso,
    dueAt,
    fsrsCard: card,
    updatedAt: iso,
    createdAt: previous?.createdAt ?? iso,
    recentElapsedMs: remembered
      ? pushElapsedSample(previous?.recentElapsedMs ?? [], Math.max(0, Math.round(elapsedMs)))
      : (previous?.recentElapsedMs ?? []),
  };

  const syncId = `sync-vocab-${targetId}-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`;
  await items.put(next);
  await tablesOf(tx).pendingSync.add({
    id: syncId,
    payload: { kind: 'practice', reviewItems: [next] },
    createdAt: now.getTime(),
  });

  return { next, previous, syncId };
}

export async function saveVocabRecall(input: VocabRecallInput): Promise<VocabRecallRecord> {
  return db.transaction('rw', db.reviewItems, db.pendingSync, (tx) => writeVocabRecall(tx, input));
}

export async function writeVocabUndo(
  tx: Transaction,
  { next, previous, syncId }: VocabRecallRecord,
  { keepTrail = false }: { keepTrail?: boolean } = {},
): Promise<boolean> {
  const items = tablesOf(tx).reviewItems;
  const pending = tablesOf(tx).pendingSync;
  const current = await items.get(next.targetId);
  if (!current || current.updatedAt !== next.updatedAt) return false;

  if (!previous && !keepTrail && (await pending.get(syncId))) {
    await pending.delete(syncId);
    await items.delete(next.targetId);
    return true;
  }

  const now = new Date(Math.max(Date.now(), Date.parse(next.updatedAt) + 1));
  const iso = now.toISOString();
  const restored: ReviewItem = previous
    ? { ...previous, updatedAt: iso }
    : {
        ...next,
        correctCount: 0,
        incorrectCount: 0,
        lastFailedAt: undefined,
        fsrsCard: newCard(now),
        dueAt: now,
        recentElapsedMs: [],
        updatedAt: iso,
      };
  await items.put(restored);
  if (await pending.get(syncId)) {
    await pending.delete(syncId);
  }
  await pending.add({
    id: `sync-vocab-${next.targetId}-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    payload: { kind: 'practice', reviewItems: [restored] },
    createdAt: now.getTime(),
  });
  return true;
}

export async function undoVocabRecall(record: VocabRecallRecord): Promise<boolean> {
  return db.transaction('rw', db.reviewItems, db.pendingSync, (tx) => writeVocabUndo(tx, record));
}
