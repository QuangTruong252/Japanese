import { db as appDb, type AppDatabase } from './db.ts';
import type { Calendar, Catalog, ChangeSet, Day, Failure, Plan, Result, SessionDraft, Snapshot } from './roadmap-contract.ts';
import { createComposeDay } from './roadmap-daily.ts';
import { calendarForWrite, dayInZone, type AppReads } from './roadmap-integration.ts';
import { validateMove } from './roadmap-recovery.ts';
import { createRoadmapStore } from './roadmap-store.ts';
import { selectDue } from './roadmap-study.ts';

const failure = (code: Failure['code'], detail: string): Failure => ({ ok: false, code, detail });

/**
 * Mục tiêu mà bể câu hỏi của các bài đã học hỏi được. Nạp theo từng lần đọc: bài chưa nạp được thì báo
 * unavailable thay vì coi mọi thẻ là hỏi được hay không hỏi được.
 */
export async function loadAskable(lessons: number[]): Promise<Set<string>> {
  if (!lessons.length) return new Set();
  const [{ loadLessons, loadVocabMap }, { generateQuestions }, { collectTargetIds }] = await Promise.all([
    import('./lessons.ts'), import('./questions.ts'), import('./review-queue.ts'),
  ]);
  const [data, vocab] = await Promise.all([loadLessons(lessons), loadVocabMap(lessons)]);
  return new Set(collectTargetIds(generateQuestions(data, vocab)));
}

export type ReadOptions = {
  now: Date; zone: string; reviewBatchSize: number;
  /** Hạn mức mục mới chung của app (settings.dailyNewLimit); thiếu thì không giới hạn thêm. */
  dailyNewLimit?: number;
  database?: AppDatabase;
  askable?: (lessons: number[]) => Promise<Set<string>>;
};

/** Đọc những gì ngày cần từ dữ liệu học thật: thẻ đến hạn, từ đã học, từ mới hôm nay. Chỉ đọc. */
export async function readAppReads(options: ReadOptions): Promise<Result<AppReads>> {
  const d = options.database ?? appDb;
  try {
    const items = await d.reviewItems.toArray();
    const nowMs = options.now.getTime();
    const dueItems = items.filter(i => i.dueAt.getTime() <= nowMs);
    const lessons = [...new Set(dueItems.map(i => i.lesson))].filter(n => n > 0).sort((a, b) => a - b);
    let askable: Set<string>;
    try { askable = await (options.askable ?? loadAskable)(lessons); }
    catch { return failure('unavailable', 'catalog'); }
    const today: Day = dayInZone(options.now, options.zone);
    // Cùng định nghĩa với hàng đợi ôn của app: mọi mục tạo từ đầu ngày máy, không riêng từ vựng.
    const startOfDay = new Date(options.now.getFullYear(), options.now.getMonth(), options.now.getDate()).toISOString();
    const loadedToday = items.filter(i => new Date(i.createdAt).toISOString() >= startOfDay).length;
    return {
      ok: true,
      value: {
        due: dueItems.map(i => ({ targetId: i.targetId, dueAt: i.dueAt.toISOString(), askable: askable.has(i.targetId) })),
        learnedIds: items.filter(i => i.targetId.startsWith('vocab-')).map(i => i.targetId),
        newWordsToday: items.filter(i => i.targetId.startsWith('vocab-') &&
          dayInZone(new Date(i.createdAt), options.zone) === today).length,
        globalNewRemaining: options.dailyNewLimit === undefined ? undefined : Math.max(0, options.dailyNewLimit - loadedToday),
        reviewBatchSize: options.reviewBatchSize,
      },
    };
  } catch {
    return { ok: false, code: 'storage' };
  }
}

/**
 * Ghi một thay đổi học bù. Mỗi lần ghi có store riêng với bộ kiểm đóng gói lịch của chính lần ghi đó, nên hai lần
 * ghi chồng nhau không dùng chung trạng thái. Bộ kiểm chạy trong transaction với lịch sử vừa đọc, nháp đọc lại ngay
 * lúc đó. Tín hiệu thay đổi đi qua bus chung theo tên database nên mọi màn vẫn được báo.
 */
export function applyMove(a: {
  change: ChangeSet; offered: Calendar; plan: Plan; readDrafts: (enrollmentId: string) => SessionDraft[];
  now?: () => Date; database?: AppDatabase;
}): Promise<Result<Snapshot[]>> {
  const clock = a.now ?? (() => new Date());
  return createRoadmapStore({
    composeDay: createComposeDay(selectDue), database: a.database, now: clock,
    validateMove: (history, change) => {
      const calendar = calendarForWrite({
        offered: a.offered, history, plan: a.plan, change, now: clock(), drafts: a.readDrafts(history.enrollment.id),
      });
      return calendar.ok ? validateMove(history, change, calendar.value) : calendar;
    },
  }).apply(a.change);
}

/**
 * Bộ nhớ đệm nguồn lịch và học liệu. Lỗi hoặc catalog còn bài chưa tải được (unavailableLessons) không được giữ lại,
 * để lần đọc sau nạp lại thay vì kẹt cả phiên với một lần tải hỏng.
 */
export function createSourcesCache<T extends { catalog: Catalog }>(load: () => Promise<Result<T>>) {
  let cached: Promise<Result<T>> | null = null;
  return {
    get(): Promise<Result<T>> {
      if (cached) return cached;
      const run: Promise<Result<T>> = load().then(r => {
        if ((!r.ok || r.value.catalog.unavailableLessons.length > 0) && cached === run) cached = null;
        return r;
      });
      return (cached = run);
    },
    reset() { cached = null; },
  };
}
