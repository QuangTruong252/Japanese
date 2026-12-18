import type { Catalog, Enrollment, Failure, Launch, Result, Work } from './roadmap-contract.ts';
import { db, type AppDatabase } from './db.ts';
import type { DexieRoadmapStore } from './roadmap-store.ts';
import { resolveLaunch } from './roadmap-study.ts';

/** Trang đang mở việc: đường dẫn thật của trang, không lấy từ URL người dùng nhập. */
export type LinkedExpect = { lesson: number; path: string };

export type LinkedAdmission = {
  enrollment: Enrollment;
  work: Work;
  launch: Launch;
  /** Phần còn phải xác nhận; rỗng khi việc không có tập đích riêng. */
  remaining: string[];
  /** Số lần xác nhận đã dùng, để mã bằng chứng không trùng sau hoàn tác. */
  attempts: number;
};

export type LinkedConfirmation = { work: Work; evidenceId: string };

export type LinkedBridgeOptions = {
  store: DexieRoadmapStore;
  catalog?: () => Promise<Catalog>;
  now?: () => Date;
  database?: AppDatabase;
};

const fail = (code: Failure['code'], detail?: string): Failure => ({ ok: false, code, detail });

// Ngày địa phương theo múi giờ của lần tham gia, không cắt từ toISOString.
function dayIn(zone: string, at: Date): string | null {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
  } catch {
    return null;
  }
}

const pathOf = (href: string) => href.split('#')[0].split('?')[0];

/** Chữ Kanji được giao: mã đích dạng `kanji-<chữ>`; mã lạ giữ nguyên để người học vẫn thấy. */
export function assignedKanji(targetIds: readonly string[]): string[] {
  return targetIds.map(id => (id.startsWith('kanji-') ? id.slice('kanji-'.length) : id));
}

export function createLinkedBridge(options: LinkedBridgeOptions) {
  const { store } = options;
  const clock = options.now ?? (() => new Date());
  const loadCatalog = options.catalog ?? (async () => (await import('./roadmap-plan-data.ts')).loadCatalog());

  // Thử lại phải gửi đúng payload cũ (cùng at), nếu không store báo invalid.
  const stamps = new Map<string, string>();
  const stamp = (key: string) => {
    let at = stamps.get(key);
    if (!at) stamps.set(key, at = clock().toISOString());
    return at;
  };
  const database = options.database ?? db;
  // Cùng requestId đã ghi nhưng payload khác: tab khác đã ghi trước, đó là xung đột cần tải lại chứ không phải lỗi lưu tạm.
  async function overtaken<T>(res: Result<T>, id: string): Promise<Result<T>> {
    if (res.ok || res.code !== 'invalid') return res;
    let seen = false;
    try { seen = !!(await database.roadmapRequests.get(id)); } catch { /* giữ lỗi gốc */ }
    if (!seen) return res;
    stamps.delete(id);
    return fail('conflict', 'elsewhere');
  }
  const inflight = new Map<string, Promise<unknown>>();
  function once<T>(key: string, run: () => Promise<T>): Promise<T> {
    const running = inflight.get(key) as Promise<T> | undefined;
    if (running) return running;
    const p = run().finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }

  async function openUnsafe(workId: string, expect: LinkedExpect, retry: boolean): Promise<Result<LinkedAdmission>> {
    const enrolled = await store.getEnrollment();
    if (!enrolled.ok) return enrolled;
    const enrollment = enrolled.value;
    if (!enrollment) return fail('invalid', 'enrollment');
    if (enrollment.state !== 'active') return fail('conflict', enrollment.state);
    const hist = await store.history(enrollment.id);
    if (!hist.ok) return hist;

    const work = hist.value.snapshots.flatMap(s => s.work).find(w => w.id === workId);
    if (!work) return hist.value.unplaced.some(w => w.id === workId) ? fail('conflict', 'unplaced') : fail('invalid', 'work');
    if (work.enrollmentId !== enrollment.id) return fail('invalid', 'work');
    const today = dayIn(enrollment.zone, clock());
    if (!today) return fail('invalid', 'zone');
    // Việc đã bắt đầu được hoàn tất muộn; việc chưa bắt đầu chỉ mở đúng ngày của nó.
    if (work.status !== 'active' && work.day !== today) return fail('conflict', 'day');

    let catalog: Catalog;
    try { catalog = await loadCatalog(); } catch { return fail('unavailable', 'catalog'); }
    const resolved = resolveLaunch(work, catalog);
    if (!resolved.ok) return resolved;
    // Việc tự xác nhận trong chi tiết công việc (mode manual) không thuộc trang học này.
    if (resolved.value.mode !== 'linked') return fail('invalid', 'mode');
    if (work.lesson !== expect.lesson) return fail('invalid', 'lesson');
    if (pathOf(resolved.value.href) !== expect.path) return fail('invalid', 'link');

    // Catalog có thể tải qua nửa đêm: việc chưa bắt đầu phải còn đúng ngày tại lúc bắt đầu; việc active vẫn hoàn tất muộn.
    if (work.status === 'pending' && work.day !== dayIn(enrollment.zone, clock())) return fail('conflict', 'day');
    let current = work;
    if (current.status === 'pending') {
      const started = await store.startWork({
        enrollmentId: enrollment.id, requestId: 'start:' + work.id + ':' + work.version,
        expectedVersion: work.version, workId: work.id, resumeKey: resolved.value.resumeKey,
      });
      if (!started.ok) return started.code === 'conflict' && retry ? openUnsafe(workId, expect, false) : started;
      current = started.value;
    }
    const covered = new Set([...current.completedIds, ...current.exemptIds]);
    const remaining = current.targetIds.filter(id => !covered.has(id));
    if (current.targetIds.length && !remaining.length) return fail('conflict', current.completedIds.length ? 'done' : 'exempt');

    const prefix = 'man:' + work.id + ':';
    let attempts = 0;
    for (const e of hist.value.evidence) {
      const n = e.id.startsWith(prefix) ? Number(e.id.slice(prefix.length)) : NaN;
      if (Number.isInteger(n)) attempts = Math.max(attempts, n);
    }
    return {
      ok: true,
      value: {
        enrollment, work: current, remaining, attempts,
        launch: { ...resolved.value, targetIds: remaining, resumeKey: current.resumeKey ?? resolved.value.resumeKey },
      },
    };
  }

  return {
    /** Kiểm quyền, bài, trang, ngày, catalog và trạng thái. Chỉ bắt đầu việc, không bao giờ đánh dấu đã xong. */
    async open(workId: string, expect: LinkedExpect): Promise<Result<LinkedAdmission>> {
      try { return await openUnsafe(workId, expect, true); } catch { return fail('storage'); }
    },

    /** Người học tự xác nhận đã làm xong toàn bộ phần còn lại. Không chạm FSRS; nhấn hai lần chỉ ghi một. */
    confirm(a: LinkedAdmission, work: Work = a.work): Promise<Result<LinkedConfirmation>> {
      const id = 'man:' + a.work.id + ':' + (a.attempts + 1);
      return once(id, async () => {
        try {
          const saved = await store.record({
            id, requestId: id, enrollmentId: a.enrollment.id, workId: a.work.id, source: 'manual',
            sessionId: a.launch.resumeKey, at: stamp(id), targetIds: a.remaining,
          }, work.version);
          if (!saved.ok) return overtaken(saved, id);
          stamps.delete(id);
          a.attempts += 1;
          return { ok: true as const, value: { work: saved.value, evidenceId: id } };
        } catch {
          return fail('storage');
        }
      });
    },

    /** Hoàn tác lần xác nhận cuối; store từ chối nếu đã có kết quả mới hơn trên việc này. */
    undo(a: LinkedAdmission, work: Work, last: LinkedConfirmation): Promise<Result<Work>> {
      const id = 'undo:' + last.evidenceId;
      return once(id, async () => {
        try {
          const saved = await store.record({
            id, requestId: id, enrollmentId: a.enrollment.id, workId: a.work.id, source: 'undo',
            reverses: last.evidenceId, sessionId: a.launch.resumeKey, at: stamp(id), targetIds: a.remaining,
          }, work.version);
          if (!saved.ok) return overtaken(saved, id);
          stamps.delete(id);
          return saved;
        } catch {
          return fail('storage');
        }
      });
    },
  };
}

export type LinkedBridge = ReturnType<typeof createLinkedBridge>;
