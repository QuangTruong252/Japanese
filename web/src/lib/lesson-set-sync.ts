import type { LessonSetPart, LessonSetResult } from '../types/index.ts';
import { db } from './db.ts';
import { latestResults, parseLessonSet } from './lesson-set-core.ts';
import type { createClient } from './supabase/client.ts';

type Supabase = ReturnType<typeof createClient>;

/** `unsupported`: máy chủ chưa chạy migration; `error`: lỗi khác. Cả hai đều thử lại ở lượt sync sau. */
export type LessonSetSyncResult = 'ok' | 'unsupported' | 'error';

// Bảng hoặc hàm chưa có: PostgREST (PGRST205/202) hoặc Postgres (42P01/42883).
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

/** Hàng máy chủ sai dạng bị bỏ thay vì tin. */
function fromRow(raw: ResultRow): LessonSetResult | null {
  const ref = parseLessonSet(raw);
  const ok = Number.isInteger(raw.correct) && Number.isInteger(raw.total) && raw.correct >= 0 && raw.total > 0 && raw.correct <= raw.total;
  if (!ref || !ok || typeof raw.session_id !== 'string' || !Number.isFinite(Date.parse(raw.completed_at))) return null;
  return { ...ref, sessionId: raw.session_id, correct: raw.correct, total: raw.total, completedAt: raw.completed_at };
}

/** Hàng chưa hợp lệ với ràng buộc của máy chủ (vd. phiên 0 câu) không đẩy, kẻo một hàng hỏng chặn cả lô. */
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

/**
 * Điểm Bài tập bài N không đi qua hàng đợi: máy chủ giữ tối đa 225 hàng (25 bài × 9 phần), mỗi lượt kéo cả bảng vào
 * `lessonSetResults`, rồi đẩy các kết quả suy từ phiên trên máy này mà máy chủ chưa có hoặc cũ hơn. Nhờ vậy máy chủ
 * chưa migrate chỉ làm lượt này bị bỏ qua (không ACK giả), và phiên làm từ trước tự được đẩy lên khi máy chủ sẵn sàng.
 * Không ném lỗi: lỗi ở đây không được làm hỏng đồng bộ ôn tập.
 */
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

    const { error: pushError } = await supabase.rpc('sync_lesson_set_results', { rows });
    if (pushError) {
      // Máy chủ chưa chạy migration mới sẽ từ chối các phần ngoài LEGACY_PARTS bằng check violation (23514):
      // đẩy riêng các phần cũ để không chặn đồng bộ, các phần mới tự backfill khi server nâng cấp.
      if (pushError.code === CHECK_VIOLATION_CODE && rows.some((r) => !LEGACY_PARTS.has(r.part))) {
        const legacyRows = rows.filter((r) => LEGACY_PARTS.has(r.part));
        if (legacyRows.length === 0) return 'ok';
        const { error: retryError } = await supabase.rpc('sync_lesson_set_results', { rows: legacyRows });
        if (!retryError) return 'ok';
        return isMissing(retryError) ? 'unsupported' : 'error';
      }
      return isMissing(pushError) ? 'unsupported' : 'error';
    }
    return 'ok';
  } catch {
    return 'error';
  }
}
