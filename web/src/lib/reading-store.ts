import type { ReadingPassage, ReadingSession } from '../types/reading.ts';
import type { ReadingData } from './catalogs.ts';
import { db } from './db.ts';
import type { ReadingScope } from './reading.ts';
import type { LessonSetRef } from '../types/index.ts';
import {
  applyReadingAction,
  createReadingSession,
  pickResumableSession,
  restartReadingSession,
  validateReadingSession,
  type ReadingAction,
  type ReadingActionRef,
  type ReadingActionResult,
} from './reading-session.ts';

export async function getReadingSession(id: string): Promise<ReadingSession | undefined> {
  return db.readingSessions.get(id);
}

export const isReadingSessionValid = (record: unknown): record is ReadingSession => validateReadingSession(record) !== null;

export async function listReadingSessions(): Promise<ReadingSession[]> {
  return db.readingSessions.orderBy('updatedAt').reverse().filter((s) => !s.lessonSet).toArray();
}

export async function findResumableSession(passageId: string): Promise<ReadingSession | undefined> {
  return pickResumableSession((await db.readingSessions.toArray()).filter((s) => !s.lessonSet), passageId);
}

export async function findLatestUnfinishedSession(): Promise<ReadingSession | undefined> {
  return (await listReadingSessions()).find((s) => !s.completedAt);
}

export async function openReadingSession(passage: ReadingPassage, scope: ReadingScope, data: ReadingData, lessonSet?: LessonSetRef): Promise<ReadingSession> {
  return db.transaction('rw', db.readingSessions, async () => {
    const sameOrigin = (await db.readingSessions.toArray()).filter((s) => s.lessonSet?.lesson === lessonSet?.lesson && s.lessonSet?.part === lessonSet?.part);
    const resumable = pickResumableSession(sameOrigin, passage.id);
    if (resumable) return resumable;
    const session = createReadingSession(passage, scope, data, new Date(), lessonSet);
    await db.readingSessions.add(session);
    return session;
  });
}

export async function restartReading(sessionId: string, data: ReadingData): Promise<ReadingSession | null> {
  return db.transaction('rw', db.readingSessions, async () => {
    const previous = await db.readingSessions.get(sessionId);
    const next = previous && validateReadingSession(previous) && restartReadingSession(previous, data);
    if (next) await db.readingSessions.add(next);
    return next ?? null;
  });
}

export async function updateReading(id: string, action: ReadingAction, ref: ReadingActionRef): Promise<ReadingActionResult | { status: 'missing' | 'invalid' }> {
  return db.transaction('rw', db.readingSessions, async () => {
    const current = await db.readingSessions.get(id);
    if (!current) return { status: 'missing' as const };
    if (!validateReadingSession(current)) return { status: 'invalid' as const };
    const result = applyReadingAction(current, action, ref);
    if (result.status === 'applied') await db.readingSessions.put(result.session);
    return result;
  });
}
