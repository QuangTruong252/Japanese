import { db } from './db.ts';
import { applyResults, summarizeSession } from './practice.ts';
import { buildAnswerHistory } from './weak-points.ts';
import type { AnswerResult, PracticeConfig, PracticeSession, QuestionItem, ReviewItem } from '../types/index.ts';

/**
 * Ghi kết quả cuối phiên. Phiên, lịch sử trả lời, lịch ôn và hàng đợi
 * đồng bộ phải cùng thành công hoặc cùng thất bại — nửa vời nghĩa là tiến độ học sai lệch.
 * Mọi thứ cần tính đã tính xong trước khi mở transaction; trong transaction không có await
 * nào ra ngoài Dexie.
 */
export async function savePracticeSession({
  config,
  results,
  lessonByTargetId,
  durationSeconds,
  questions,
  sessionId,
}: {
  config: PracticeConfig;
  results: AnswerResult[];
  lessonByTargetId: Map<string, number>;
  durationSeconds: number;
  questions: QuestionItem[];
  sessionId: string;
}): Promise<{ session: PracticeSession; reviewItems: ReviewItem[] }> {
  const now = new Date();
  const targetIds = [...new Set(results.map((r) => r.targetId))];
  let session = { ...summarizeSession(config, results, durationSeconds, now), id: sessionId };
  const history = buildAnswerHistory(sessionId, questions, results, now);
  // Lịch ôn mới của đúng các mục tiêu vừa làm — màn kết quả phiên ôn cần nó để nói
  // "Lần ôn kế tiếp" mà không phải đọc Dexie lần nữa.
  let updated: ReviewItem[] = [];

  await db.transaction('rw', [db.practiceSessions, db.reviewItems, db.pendingSync, db.answerHistory], async () => {
    const saved = await db.practiceSessions.get(sessionId);
    if (saved) {
      session = saved;
      updated = (await db.reviewItems.bulkGet(targetIds)).filter((item): item is ReviewItem => !!item);
      return;
    }
    const existing = (await db.reviewItems.bulkGet(targetIds)).filter(
      (item): item is NonNullable<typeof item> => item != null,
    );
    updated = applyResults(existing, results, lessonByTargetId, now);

    await db.practiceSessions.add(session);
    await db.reviewItems.bulkPut(updated);
    await db.answerHistory.bulkAdd(history);
    // Hàng đợi đồng bộ: lib/sync.ts đẩy lên Supabase và chỉ xóa khi server xác nhận.
    await db.pendingSync.add({
      id: `sync-${session.id}`,
      payload: { kind: 'practice', session, reviewItems: updated },
      createdAt: now.getTime(),
    });
  });

  return { session, reviewItems: updated };
}
