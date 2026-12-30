import type { LessonSetPart, LessonSetResult } from '../types/index.ts';
import { db } from './db.ts';
import { latestResults, parseLessonSet } from './lesson-set-core.ts';
import { LAST_N5_LESSON } from './lesson-range.ts';
import type { createClient } from './supabase/client.ts';

type Supabase = ReturnType<typeof createClient>;

export type LessonSetSyncResult = 'ok' | 'unsupported' | 'error';

const MISSING_CODES = new Set(['PGRST205', 'PGRST202', '42P01', '42883']);
const isMissing = (error: { code?: string }) => !!error.code && MISSING_CODES.has(error.code);
const CHECK_VIOLATION_CODE = '23514';
const LEGACY_PARTS = new Set<LessonSetPart>(['vocab', 'grammar', 'dictation', 'comprehension', 'translation', 'reading']);

interface ResultRow {
  lesson: number;
  part: string;
  session_id: string;
  correct: number;
  total: number;
  completed_at: string;
}

const timeOf = (r: { completedAt: string }) => Date.parse(r.completedAt);
const key = (r: { lesson: number; part: string }) => `${r.lesson}:${r.part}`;

function fromRow(raw: ResultRow): LessonSetResult | null {
  const ref = parseLessonSet(raw);
  const ok = Number.isInteger(raw.correct) && Number.isInteger(raw.total) && raw.correct >= 0 && raw.total > 0 && raw.correct <= raw.total;
  if (!ref || !ok || typeof raw.session_id !== 'string' || !Number.isFinite(Date.parse(raw.completed_at))) return null;
  return { ...ref, sessionId: raw.session_id, correct: raw.correct, total: raw.total, completedAt: raw.completed_at };
}

const pushable = (r: LessonSetResult) => r.total > 0 && r.correct >= 0 && r.correct <= r.total;

async function readLocalResults(): Promise<LessonSetResult[]> {
  const mine = (s: { lessonSet?: unknown }) => !!s.lessonSet;
  const [practice, dictation, comprehension, translation, reading] = await Promise.all([
    db.practiceSessions.filter(mine).toArray(),
    db.dictationSessions.filter(mine).toArray(),
    db.comprehensionSessions.filter(mine).toArray(),
    db.translationSessions.filter(mine).toArray(),
    db.readingSessions.filter(mine).toArray(),
  ]);
  return latestResults({ practice, dictation, comprehension, translation, reading });
}

export async function syncLessonSetResults(supabase: Supabase, isCurrent: () => boolean): Promise<LessonSetSyncResult> {
  try {
    const { data, error } = await supabase.from('lesson_set_results').select('*');
    if (error) return isMissing(error) ? 'unsupported' : 'error';
    if (!isCurrent()) return 'ok';

    const remote = ((data ?? []) as ResultRow[]).map(fromRow).filter((r): r is LessonSetResult => r !== null);
    await db.transaction('rw', db.lessonSetResults, async () => {
      if (!isCurrent()) return;
      await db.lessonSetResults.clear();
      await db.lessonSetResults.bulkPut(remote);
    });

    const remoteByKey = new Map(remote.map((r) => [key(r), r]));
    const rows = (await readLocalResults())
      .filter(pushable)
      .filter((r) => {
        const theirs = remoteByKey.get(key(r));
        return !theirs || timeOf(r) > timeOf(theirs);
      });
    if (rows.length === 0 || !isCurrent()) return 'ok';

    const isN5 = (r: LessonSetResult) => r.lesson <= LAST_N5_LESSON;
    const batches = [rows, rows.filter(isN5), rows.filter((r) => isN5(r) && LEGACY_PARTS.has(r.part))];
    let sent = -1;
    for (const batch of batches) {
      if (batch.length === 0) return 'ok';
      if (batch.length === sent) continue;
      sent = batch.length;
      const { error: pushError } = await supabase.rpc('sync_lesson_set_results', { rows: batch });
      if (!pushError) return 'ok';
      if (pushError.code !== CHECK_VIOLATION_CODE) return isMissing(pushError) ? 'unsupported' : 'error';
    }
    return 'error';
  } catch {
    return 'error';
  }
}
