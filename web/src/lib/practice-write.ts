import type { Transaction } from 'dexie';
import { db, type AppDatabase } from './db.ts';
import { applyResults, summarizeSession } from './practice.ts';
import { buildAnswerHistory, type AnswerHistoryEntry } from './weak-points.ts';
import type { AnswerResult, PracticeConfig, PracticeSession, QuestionItem, ReviewItem } from '../types/index.ts';

/** Bảng mà một lần chốt phiên chạm tới; transaction bao ngoài phải có đủ các bảng này. */
export const PRACTICE_WRITE_TABLES = ['practiceSessions', 'reviewItems', 'pendingSync', 'answerHistory'] as const;

export type PracticeWriteInput = {
  config: PracticeConfig;
  results: AnswerResult[];
  lessonByTargetId: Map<string, number>;
  durationSeconds: number;
  questions: QuestionItem[];
  sessionId: string;
  /** Mốc ghi; truyền cố định khi thử lại để cùng một phiên không đổi dấu thời gian. */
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

/** Mọi thứ không cần đọc DB được tính trước, để phần trong transaction không phải await ra ngoài. */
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

/**
 * Phần ghi thật, chỉ đi qua `tx`: dùng được trong transaction của chính nó hoặc trong
 * giao dịch nguyên tử của Lộ trình. Phiên đã có thì trả lại bản đã lưu, không ghi lần hai.
 */
export async function writePracticeSession(
  tx: Transaction,
  prepared: PreparedPractice,
): Promise<{ session: PracticeSession; reviewItems: ReviewItem[] }> {
  const { history, results, lessonByTargetId, targetIds, now } = prepared;
  const { session } = prepared;
  // Bảng của chính database giao dịch này đang chạy; mọi thao tác vẫn nằm trong `tx`.
  const { practiceSessions: sessions, reviewItems: items, answerHistory, pendingSync } = tx.db as AppDatabase;

  const saved = await sessions.get(session.id);
  if (saved) {
    // Lịch ôn mới của đúng các mục tiêu vừa làm — màn kết quả phiên ôn cần nó để nói
    // "Lần ôn kế tiếp" mà không phải đọc Dexie lần nữa.
    const current = (await items.bulkGet(targetIds)).filter((item): item is ReviewItem => !!item);
    return { session: saved, reviewItems: current };
  }
  const existing = (await items.bulkGet(targetIds)).filter((item): item is ReviewItem => item != null);
  const updated = applyResults(existing, results, lessonByTargetId, now);

  await sessions.add(session);
  await items.bulkPut(updated);
  await answerHistory.bulkAdd(history);
  // Hàng đợi đồng bộ: lib/sync.ts đẩy lên Supabase và chỉ xóa khi server xác nhận.
  await pendingSync.add({
    id: `sync-${session.id}`,
    payload: { kind: 'practice', session, reviewItems: updated },
    createdAt: now.getTime(),
  });
  return { session, reviewItems: updated };
}

/**
 * Ghi kết quả cuối phiên. Phiên, lịch sử trả lời, lịch ôn và hàng đợi
 * đồng bộ phải cùng thành công hoặc cùng thất bại — nửa vời nghĩa là tiến độ học sai lệch.
 * Mọi thứ cần tính đã tính xong trước khi mở transaction; trong transaction không có await
 * nào ra ngoài Dexie.
 */
export async function savePracticeSession(
  input: Omit<PracticeWriteInput, 'now'>,
): Promise<{ session: PracticeSession; reviewItems: ReviewItem[] }> {
  const prepared = preparePracticeWrite(input);
  return db.transaction('rw', [db.practiceSessions, db.reviewItems, db.pendingSync, db.answerHistory], (tx) =>
    writePracticeSession(tx, prepared),
  );
}
