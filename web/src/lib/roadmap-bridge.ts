import type {
  Catalog, Enrollment, EvidenceRequest, Failure, Launch, Result, Work,
} from './roadmap-contract.ts';
import { db, type AppDatabase } from './db.ts';
import { createComposeDay } from './roadmap-daily.ts';
import {
  clearRoadmapDraft, clearWriteIntent, readRoadmapDraftEntries, readWriteIntent, saveWriteIntent, writeRoadmapDraft,
  type DraftEntry, type DraftStorage, type WriteIntent,
} from './roadmap-bridge-drafts.ts';
import { trimDraftPayload } from './roadmap-bridge-session.ts';
import { createRoadmapStore, type DexieRoadmapStore } from './roadmap-store.ts';
import { matchDraft, resolveLaunch, selectDue } from './roadmap-study.ts';
import { preparePracticeWrite, writePracticeSession, type PracticeWriteInput } from './practice-write.ts';
import { writeVocabRecall, writeVocabUndo, type VocabRecallRecord } from './vocab-learning.ts';
import type { Grade } from './fsrs.ts';
import type { AnswerResult, PracticeSession, ReviewItem } from '../types/index.ts';

export type Expect = { mode: 'due' } | { mode: 'vocab'; lesson: number };

/** Một lần mở việc đã qua mọi kiểm tra: runner chỉ được ghi nhờ nó. */
export type Admission = {
  enrollment: Enrollment;
  work: Work;
  /** targetIds là phần còn phải làm, giữ thứ tự gốc. */
  launch: Launch;
  /** Thời điểm giao lô; sự kiện học trước mốc này không tính. */
  since: string;
  /** ID phiên ghi nguyên tử, ổn định khi reload và khác nhau giữa các lần chốt của cùng việc. */
  sessionId: string;
  draft: DraftEntry | null;
  /** Số lần chấm đã dùng cho từng từ, để mã sự kiện không trùng sau hoàn tác. */
  attempts: Record<string, number>;
};

export type BridgeOptions = {
  store?: DexieRoadmapStore;
  catalog?: () => Promise<Catalog>;
  now?: () => Date;
  database?: AppDatabase;
  storage?: DraftStorage | null;
};

const fail = (code: Failure['code'], detail?: string): Failure => ({ ok: false, code, detail });
const unique = (ids: readonly string[]) => [...new Set(ids)];

// Ngày địa phương theo múi giờ của lần tham gia, không cắt từ toISOString.
function dayIn(zone: string, at: Date): string | null {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
  } catch {
    return null;
  }
}

export function createRoadmapBridge(options: BridgeOptions = {}) {
  const database = options.database ?? db;
  const clock = options.now ?? (() => new Date());
  // Cầu chỉ đọc lịch, bắt đầu việc và ghi phiên; không bao giờ apply lịch nên composeDay chỉ để store đủ dùng.
  const store = options.store ?? createRoadmapStore({ composeDay: createComposeDay(selectDue), database, now: clock });
  const storage = options.storage;
  const loadCatalog = options.catalog ?? (async () => (await import('./roadmap-plan-data.ts')).loadCatalog());
  const drafts = (enrollmentId: string) => readRoadmapDraftEntries(enrollmentId, storage);

  // Cùng requestId mà khác payload thì store báo invalid, nên thử lại (kể cả sau reload) phải gửi đúng
  // thời điểm và thời gian hoạt động của lần đầu. Dấu được lưu bền; bộ nhớ giữ cho phiên không có storage.
  const intents = new Map<string, WriteIntent>();
  function intentFor(enrollmentId: string, id: string, activeMs: number): WriteIntent {
    const known = intents.get(id) ?? readWriteIntent(enrollmentId, id, storage);
    if (known) {
      intents.set(id, known);
      return known;
    }
    const made = { at: clock().toISOString(), activeMs };
    intents.set(id, made);
    saveWriteIntent(enrollmentId, id, made, storage);
    return made;
  }
  // Chỉ xóa dấu bền sau khi kết quả đã được xác định; còn trong bộ nhớ để lần phát lại cùng tiến trình vẫn khớp.
  const settleIntent = (enrollmentId: string, id: string) => clearWriteIntent(enrollmentId, id, storage);
  // Cùng requestId đã có trong store mà payload khác nghĩa là tab khác đã ghi trước với dấu riêng của nó:
  // đó là xung đột cần tải lại, không phải lỗi lưu tạm. Invalid khác (không có yêu cầu nào đã ghi) giữ nguyên.
  async function overtaken<T>(res: Result<T>, enrollmentId: string, id: string): Promise<Result<T>> {
    if (res.ok || res.code !== 'invalid') return res;
    let seen = false;
    try { seen = !!(await database.roadmapRequests.get(id)); } catch { /* không đọc được thì giữ lỗi gốc */ }
    if (!seen) return res;
    intents.delete(id);
    settleIntent(enrollmentId, id);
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

  // Mục đã trả lời ở phiên khác sau lúc giao thì ghi nhận từ sự kiện đã lưu, kể cả khi nó đã đến hạn lại.
  // Mục không có sự kiện mà không còn đến hạn thì được miễn kèm lý do. Mục chưa có lịch ôn vẫn còn nợ.
  async function reconcileDue(enrollment: Enrollment, work: Work, targets: string[], since: string): Promise<Result<Work>> {
    const sinceMs = Date.parse(since);
    const events = (await database.answerHistory.where('targetId').anyOf(targets).toArray())
      .filter(e => Date.parse(e.occurredAt) >= sinceMs);
    const answered = new Map<string, { ids: Set<string>; at: number }>();
    for (const e of events) {
      const group = answered.get(e.sessionId) ?? { ids: new Set<string>(), at: 0 };
      group.ids.add(e.targetId);
      group.at = Math.max(group.at, Date.parse(e.occurredAt));
      answered.set(e.sessionId, group);
    }
    let current = work;
    const taken = new Set<string>();
    for (const [sessionId, group] of [...answered].sort((a, b) => a[1].at - b[1].at || (a[0] < b[0] ? -1 : 1))) {
      const ids = targets.filter(id => group.ids.has(id) && !taken.has(id));
      if (!ids.length) continue;
      ids.forEach(id => taken.add(id));
      const id = 'ext:' + work.id + ':' + sessionId + ':' + ids.join(',');
      const saved = await store.recordEvidenceInTransaction({
        id, requestId: id, enrollmentId: enrollment.id, workId: work.id, source: 'session',
        sessionId: current.resumeKey, at: new Date(group.at).toISOString(), targetIds: ids,
      }, current.version, async () => { /* kết quả đã nằm ở phiên gốc, không chấm lại FSRS */ });
      if (!saved.ok) return overtaken(saved, enrollment.id, id);
      current = saved.value;
    }
    const left = targets.filter(id => !taken.has(id));
    const nowMs = clock().getTime();
    const items = await database.reviewItems.bulkGet(left);
    const excused = left.filter((_, i) => items[i] && items[i]!.dueAt.getTime() > nowMs);
    if (excused.length) {
      const id = 'ex:' + work.id + ':' + excused.join(',');
      const intent = intentFor(enrollment.id, id, 0);
      const saved = await store.record({
        id, requestId: id, enrollmentId: enrollment.id, workId: work.id, source: 'exemption',
        at: intent.at, targetIds: excused, reason: 'Không còn đến hạn ôn nên không cần hỏi lại.',
      }, current.version);
      if (!saved.ok) return overtaken(saved, enrollment.id, id);
      settleIntent(enrollment.id, id);
      current = saved.value;
    }
    return { ok: true, value: current };
  }

  async function openUnsafe(workId: string, expect: Expect, retry: boolean): Promise<Result<Admission>> {
    const enrolled = await store.getEnrollment();
    if (!enrolled.ok) return enrolled;
    const enrollment = enrolled.value;
    if (!enrollment) return fail('invalid', 'enrollment');
    if (enrollment.state !== 'active') return fail('conflict', enrollment.state);
    const hist = await store.history(enrollment.id);
    if (!hist.ok) return hist;

    let found: { work: Work; since: string } | null = null;
    for (const snap of hist.value.snapshots) {
      const w = snap.work.find(x => x.id === workId);
      if (w) { found = { work: w, since: snap.daily.createdAt }; break; }
    }
    if (!found) return hist.value.unplaced.some(w => w.id === workId) ? fail('conflict', 'unplaced') : fail('invalid', 'work');
    let work = found.work;
    if (work.enrollmentId !== enrollment.id) return fail('invalid', 'work');
    const today = dayIn(enrollment.zone, clock());
    if (!today) return fail('invalid', 'zone');
    // Việc đã bắt đầu được hoàn tất muộn; việc chưa bắt đầu chỉ mở đúng ngày của nó.
    if (work.status !== 'active' && work.day !== today) return fail('conflict', 'day');

    let catalog: Catalog;
    try { catalog = await loadCatalog(); } catch { return fail('unavailable', 'catalog'); }
    const resolved = resolveLaunch(work, catalog);
    if (!resolved.ok) return resolved;
    let launch = resolved.value;
    if (launch.mode !== expect.mode) return fail('invalid', 'mode');
    if (expect.mode === 'vocab' && work.lesson !== expect.lesson) return fail('invalid', 'lesson');

    // Catalog có thể tải qua nửa đêm: việc chưa bắt đầu phải còn đúng ngày tại lúc bắt đầu phiên.
    if (work.status === 'pending' && work.day !== dayIn(enrollment.zone, clock())) return fail('conflict', 'day');
    if (work.status === 'pending') {
      const started = await store.startWork({
        enrollmentId: enrollment.id, requestId: 'start:' + work.id + ':' + work.version,
        expectedVersion: work.version, workId: work.id, resumeKey: launch.resumeKey,
      });
      if (!started.ok) return started.code === 'conflict' && retry ? openUnsafe(workId, expect, false) : started;
      work = started.value;
    }
    if (expect.mode === 'due') {
      const rec = await reconcileDue(enrollment, work, launch.targetIds, found.since);
      if (!rec.ok) return rec;
      work = rec.value;
    }
    const covered = new Set([...work.completedIds, ...work.exemptIds]);
    const remaining = work.targetIds.filter(id => !covered.has(id));
    if (!remaining.length) return fail('conflict', work.completedIds.length ? 'done' : 'exempt');
    launch = { ...launch, targetIds: remaining, resumeKey: work.resumeKey ?? launch.resumeKey };

    // Nháp cùng resumeKey mà có mục đã chốt sau khi nháp được ghi thì tỉa, giữ câu và kết quả của mục còn nợ;
    // khác resumeKey là xung đột thật.
    const owed = new Set(remaining);
    for (const entry of drafts(enrollment.id)) {
      if (entry.draft.workId !== work.id || entry.draft.resumeKey !== launch.resumeKey) continue;
      const kept = entry.draft.targetIds.filter(id => owed.has(id));
      if (kept.length === entry.draft.targetIds.length) continue;
      if (!kept.length) { clearRoadmapDraft(enrollment.id, entry.draft.resumeKey, storage); continue; }
      const payload = expect.mode === 'due' ? trimDraftPayload(entry.payload, owed) : entry.payload;
      writeRoadmapDraft(enrollment.id, {
        ...entry.draft, targetIds: kept, position: payload && expect.mode === 'due' ? (payload as { currentIndex: number }).currentIndex : 0,
        answers: entry.draft.answers.filter(a => owed.has(a.targetId)),
      }, payload, storage);
    }
    const mine = drafts(enrollment.id);
    const matched = matchDraft(work, mine.map(e => e.draft));
    if (!matched.ok) return matched;
    const draft = matched.value ? mine.find(e => e.draft.workId === work.id) ?? null : null;

    const prefix = 'v:' + launch.resumeKey + ':';
    const attempts: Record<string, number> = {};
    for (const e of hist.value.evidence) {
      if (!e.id.startsWith(prefix)) continue;
      const rest = e.id.slice(prefix.length);
      const cut = rest.lastIndexOf(':');
      const n = Number(rest.slice(cut + 1));
      if (cut > 0 && Number.isInteger(n)) attempts[rest.slice(0, cut)] = Math.max(attempts[rest.slice(0, cut)] ?? 0, n);
    }
    return {
      ok: true,
      value: {
        enrollment, work, launch, since: found.since, draft, attempts,
        sessionId: 'roadmap:' + work.id + ':' + work.version,
      },
    };
  }

  return {
    store,

    /** Kiểm quyền, bài, revision, trạng thái, tập đích còn lại và nháp; chỉ khi đạt mới bắt đầu việc. */
    async open(workId: string, expect: Expect): Promise<Result<Admission>> {
      try { return await openUnsafe(workId, expect, true); } catch { return fail('storage'); }
    },

    saveDraft(a: Admission, state: { targetIds: string[]; position: number; answers: { targetId: string; answer: string }[]; payload?: unknown }): boolean {
      return writeRoadmapDraft(a.enrollment.id, {
        resumeKey: a.launch.resumeKey, workId: a.work.id, targetIds: state.targetIds,
        position: state.position, answers: state.answers,
      }, state.payload ?? null, storage);
    },

    discardDraft(enrollmentId: string, resumeKey: string) {
      clearRoadmapDraft(enrollmentId, resumeKey, storage);
    },

    /** Bỏ mọi nháp của một việc (nháp của phiên khác đang chặn link), rồi người học mở lại. */
    async discardWorkDrafts(workId: string): Promise<void> {
      const enrolled = await store.getEnrollment();
      if (!enrolled.ok || !enrolled.value) return;
      for (const e of drafts(enrolled.value.id)) {
        if (e.draft.workId === workId) clearRoadmapDraft(e.enrollmentId, e.draft.resumeKey, storage);
      }
    },

    /**
     * Chốt phiên ôn: FSRS, lịch sử, pendingSync và bằng chứng trong một giao dịch. Mỗi mục chỉ nhận một kết quả,
     * và mục đã được trả lời ở nơi khác sau lúc giao (kể cả lúc người học đang làm) được ghi nhận mà không chấm FSRS lần hai.
     */
    async commitDue(
      a: Admission,
      input: Omit<PracticeWriteInput, 'sessionId' | 'now'> & { work?: Work },
    ): Promise<Result<{ work: Work; session: PracticeSession; reviewItems: ReviewItem[] }>> {
      const owed = new Set(a.launch.targetIds);
      const first = new Set<string>();
      const results: AnswerResult[] = input.results.filter(r => owed.has(r.targetId) && !first.has(r.targetId) && first.add(r.targetId));
      const targetIds = a.launch.targetIds.filter(id => first.has(id));
      if (!targetIds.length) return fail('invalid', 'empty');
      const id = 'ev:' + a.sessionId;
      return once(id, async () => {
        try {
          const { at, activeMs } = intentFor(a.enrollment.id, id, Math.max(0, Math.round(input.durationSeconds * 1000)));
          const whole = preparePracticeWrite({ ...input, results, sessionId: a.sessionId, now: new Date(at) });
          const evidence: EvidenceRequest = {
            id, requestId: id, enrollmentId: a.enrollment.id, workId: a.work.id, source: 'session',
            sessionId: a.launch.resumeKey, at, targetIds, activeMs,
          };
          const sinceMs = Date.parse(a.since);
          const saved = await store.recordEvidenceInTransaction(evidence, input.work?.version ?? a.work.version, async tx => {
            // Kiểm lại ngay trong giao dịch: mục vừa được ôn ở nơi khác thì không chấm FSRS thêm.
            const elsewhere = new Set(
              (await (tx.db as AppDatabase).answerHistory.where('targetId').anyOf(targetIds).toArray())
                .filter(e => e.sessionId !== a.sessionId && Date.parse(e.occurredAt) >= sinceMs)
                .map(e => e.targetId),
            );
            const fresh = results.filter(r => !elsewhere.has(r.targetId));
            if (!fresh.length) return;
            await writePracticeSession(tx, fresh.length === results.length
              ? whole
              : preparePracticeWrite({ ...input, results: fresh, sessionId: a.sessionId, now: new Date(at) }));
          });
          if (!saved.ok) return overtaken(saved, a.enrollment.id, id);
          // Đọc lại chỉ để hiển thị; lỗi đọc không được biến một lần ghi đã thành công thành "chưa lưu".
          let session: PracticeSession = whole.session;
          let reviewItems: ReviewItem[] = [];
          try {
            session = (await database.practiceSessions.get(a.sessionId)) ?? session;
            reviewItems = (await database.reviewItems.bulkGet(unique(results.map(r => r.targetId))))
              .filter((i): i is ReviewItem => !!i);
          } catch { /* giữ bản tóm tắt tính từ kết quả */ }
          clearRoadmapDraft(a.enrollment.id, a.launch.resumeKey, storage);
          settleIntent(a.enrollment.id, id);
          return { ok: true as const, value: { work: saved.value, session, reviewItems } };
        } catch {
          return fail('storage');
        }
      });
    },

    /**
     * Một lần tự chấm từ mới. Mã sự kiện theo phiên + từ + lần chấm nên nhấn hai lần chỉ ghi một.
     * Phát lại cùng lần chấm (sau reload hoặc ở bridge khác) trả bằng chứng đã có; `record` là null vì
     * thẻ trước đó không còn để hoàn tác, và FSRS không bị chấm lại.
     */
    async rateVocab(
      a: Admission, work: Work, input: { targetId: string; grade: Grade; elapsedMs: number },
    ): Promise<Result<{ work: Work; record: VocabRecallRecord | null; evidenceId: string }>> {
      const attempt = (a.attempts[input.targetId] ?? 0) + 1;
      const id = 'v:' + a.launch.resumeKey + ':' + input.targetId + ':' + attempt;
      return once(id, async () => {
        try {
          const { at, activeMs } = intentFor(a.enrollment.id, id, Math.max(0, Math.round(input.elapsedMs)));
          let record: VocabRecallRecord | null = null;
          const saved = await store.recordEvidenceInTransaction({
            id, requestId: id, enrollmentId: a.enrollment.id, workId: work.id, source: 'recall',
            sessionId: a.launch.resumeKey, at, targetIds: [input.targetId], activeMs,
          }, work.version, async tx => {
            record = await writeVocabRecall(tx, { ...input, lesson: a.work.lesson ?? 0 });
          });
          if (!saved.ok) return overtaken(saved, a.enrollment.id, id);
          settleIntent(a.enrollment.id, id);
          a.attempts[input.targetId] = attempt;
          return { ok: true as const, value: { work: saved.value, record, evidenceId: id } };
        } catch {
          return fail('storage');
        }
      });
    },

    /** Hoàn tác lần chấm cuối: đảo bằng chứng và FSRS cùng giao dịch. Phát lại cùng hoàn tác trả lại kết quả đó. */
    async undoVocab(
      a: Admission, work: Work, last: { record: VocabRecallRecord; evidenceId: string },
    ): Promise<Result<Work>> {
      const id = 'undo:' + last.evidenceId;
      return once(id, async () => {
        try {
          let stale = false;
          const { at } = intentFor(a.enrollment.id, id, 0);
          const saved = await store.recordEvidenceInTransaction({
            id, requestId: id, enrollmentId: a.enrollment.id, workId: work.id, source: 'undo',
            reverses: last.evidenceId, sessionId: a.launch.resumeKey, at, targetIds: [last.record.next.targetId],
            activeMs: 0,
          }, work.version, async tx => {
            // Sync có thể đã lấy hàng chờ để gửi, nên không xóa hẳn: ghi bản đặt lại mới hơn để thắng khi đồng bộ.
            if (!(await writeVocabUndo(tx, last.record, { keepTrail: true }))) {
              stale = true;
              throw new Error('stale');
            }
          });
          if (!saved.ok) return stale ? fail('conflict', 'stale') : overtaken(saved, a.enrollment.id, id);
          settleIntent(a.enrollment.id, id);
          return saved;
        } catch {
          return fail('storage');
        }
      });
    },
  };
}

export type RoadmapBridge = ReturnType<typeof createRoadmapBridge>;

let shared: RoadmapBridge | null = null;
/** Cầu dùng chung của trang: một store và một bảng chống ghi đúp cho cả phiên duyệt web. */
export function roadmapBridge(): RoadmapBridge {
  return shared ??= createRoadmapBridge();
}

/** Giải thích cho người học, kèm lối về Hôm nay; mã lỗi nội bộ không lộ ra giao diện. */
export function describeGateFailure(f: Failure): string {
  switch (f.detail) {
    case 'paused': return 'Lộ trình đang tạm dừng. Hãy tiếp tục lộ trình trước khi làm việc này.';
    case 'ended': return 'Lần tham gia này đã kết thúc.';
    case 'done': return 'Việc này đã hoàn thành.';
    case 'exempt': return 'Các mục của việc này không còn cần ôn.';
    case 'deferred': return 'Việc này đã được dời sang ngày khác.';
    case 'skipped': return 'Việc này đã được bỏ qua.';
    case 'day': return 'Việc này không thuộc hôm nay.';
    case 'revision': return 'Nội dung bài đã đổi so với lúc giao việc, nên liên kết cũ không còn dùng được.';
    case 'elsewhere': return 'Việc này vừa được ghi ở tab khác. Hãy tải lại trang để xem tiến độ mới.';
    case 'draft': return 'Có bản nháp của một phiên khác đang giữ việc này.';
    case 'mode': case 'lesson': return 'Liên kết không khớp với loại việc hoặc bài đã giao.';
    case 'blocked': return 'Việc này đang chờ việc khác hoàn thành.';
    case 'catalog': return 'Chưa tải được nội dung bài. Hãy thử lại.';
    default:
      return f.code === 'storage' ? 'Chưa đọc hoặc ghi được dữ liệu trên máy. Hãy thử lại.'
        : f.code === 'unavailable' ? 'Việc này chưa mở được lúc này.'
        : 'Liên kết này không còn hợp lệ.';
  }
}
