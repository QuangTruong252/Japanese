import type {
  AssessmentRequest, Day, Enrollment, EvidenceRequest, Failure, History, Result, RoadmapStore, Work,
} from './roadmap-contract.ts';
import { weekOf } from './roadmap-progress.ts';

type Assessment = Awaited<ReturnType<RoadmapStore['saveAssessment']>>;

export type WeekScope = 'ok' | 'future' | 'before-join' | 'ended';

/** Ngày địa phương theo múi giờ của lần tham gia, không theo máy. */
export function localDay(now: string, zone: string): Day {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(now));
}

/**
 * Tuần có ghi được tự kiểm tra không: không ghi tuần chưa đến (kể cả link trực tiếp) và không ghi tuần
 * trước ngày tham gia. Tuần chứa joinedOn vẫn ghi được vì đó là tuần người học bắt đầu.
 */
export function weekScope(enrollment: Enrollment, week: number, now: string): WeekScope {
  if (enrollment.state === 'ended') return 'ended';
  const today = localDay(now, enrollment.zone);
  const current = weekOf(enrollment, today);
  // Sau ngày thi không còn tuần hiện tại: mọi tuần đã qua. Trước ngày bắt đầu: mọi tuần chưa đến.
  if (current === null ? today < enrollment.start : week > current) return 'future';
  const joined = enrollment.joinedOn ? weekOf(enrollment, enrollment.joinedOn) : null;
  if (joined !== null && week < joined) return 'before-join';
  return 'ok';
}

const bad = (detail: string): Failure => ({ ok: false, code: 'invalid', detail });
const allWork = (h: History): Work[] => {
  const byId = new Map<string, Work>();
  for (const s of h.snapshots) for (const w of s.work) byId.set(w.id, w);
  for (const w of h.unplaced) byId.set(w.id, w);
  return [...byId.values()];
};

/**
 * Hoàn thành việc checklist của đúng tuần bằng evidence `assessment` có id ổn định theo (đánh giá, bản, việc):
 * thử lại sau lỗi từng phần dùng lại cùng id nên không ghi đôi, việc đã done thì bỏ qua.
 */
async function complete(
  store: RoadmapStore, a: AssessmentRequest, kind: 'selfcheck' | 'plan', now: string,
): Promise<Failure | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const h = await store.history(a.enrollmentId);
    if (!h.ok) return h;
    const open = allWork(h.value).filter(w =>
      w.enrollmentId === a.enrollmentId && w.mode === 'checklist' && w.kind === kind && w.required &&
      weekOf(h.value.enrollment, w.originalDay) === a.week && (w.status === 'pending' || w.status === 'active'));
    let stale = false;
    for (const w of open) {
      const id = 'assessment:' + a.id + ':v' + a.version + ':' + w.id;
      const request: EvidenceRequest = {
        id, requestId: id, enrollmentId: a.enrollmentId, workId: w.id, at: now, source: 'assessment', targetIds: [],
      };
      const r = await store.record(request, w.version);
      if (!r.ok) {
        if (r.code === 'conflict') stale = true; // version cũ: đọc lại rồi thử một lần nữa
        else return r;
      }
    }
    if (!stale) return null;
  }
  return { ok: false, code: 'conflict', detail: 'work-changed' };
}

/**
 * Lưu tự đánh giá tuần. Nháp chỉ lưu. Đủ sáu mục thì hoàn thành việc selfcheck; có xác nhận củng cố
 * thì hoàn thành tiếp việc plan. Assessment lưu trước; evidence lỗi trả lỗi để người học bấm lưu lại
 * (cùng request nên store phát lại, phần evidence làm tiếp).
 */
export async function saveWeeklyAssessment(
  store: RoadmapStore, a: AssessmentRequest, now: string,
): Promise<Assessment> {
  if (a.type !== 'checklist') return store.saveAssessment(a);
  const h = await store.history(a.enrollmentId);
  if (!h.ok) return h;
  const scope = weekScope(h.value.enrollment, a.week, now);
  if (scope !== 'ok') return bad('week-' + scope);
  const saved = await store.saveAssessment(a);
  if (!saved.ok) return saved;
  const { complete: done, confirmed } = a.payload;
  if (done) {
    const f = await complete(store, a, 'selfcheck', now);
    if (f) return f;
    // plan phụ thuộc selfcheck: đọc lại sau khi selfcheck xong để việc plan đã mở khóa.
    if (confirmed) {
      const g = await complete(store, a, 'plan', now);
      if (g) return g;
    }
  }
  return saved satisfies Result<unknown>;
}
