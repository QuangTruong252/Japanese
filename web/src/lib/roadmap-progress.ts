import type {
  CriterionResult, Day, Enrollment, Evidence, History, Progress, Snapshot, Work,
} from './roadmap-contract.ts';
import { addDays, daysBetween, isDay } from './roadmap-main.ts';
import { findChecklist, isMeasured, reviewItems } from './roadmap-progress-checklist.ts';

/** Số tuần gần nhất có kết quả truy hồi được đưa vào R2. */
const RECENT_RECALL_WEEKS = 4;

/** Tuần 1 bắt đầu ở enrollment.start. Trước ngày bắt đầu hoặc sau ngày thi thì không có tuần. */
export function weekOf(enrollment: Enrollment, day: Day): number | null {
  if (!isDay(enrollment.start) || !isDay(day)) return null;
  const n = daysBetween(enrollment.start, day);
  if (n < 0 || (isDay(enrollment.exam) && day > enrollment.exam)) return null;
  return Math.floor(n / 7) + 1;
}

export const weekRange = (enrollment: Enrollment, week: number): [Day, Day] => [
  addDays(enrollment.start, (week - 1) * 7), addDays(enrollment.start, week * 7 - 1),
];

/** Chỉ báo phần trăm khi có mẫu số, làm tròn xuống để 99,6% không thành 100%. */
export const percent = (done: number, required: number): number | null =>
  required > 0 ? Math.floor((done * 100) / required) : null;

function dayFormatter(zone: string) {
  try {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
    return (ms: number): Day | null => (Number.isFinite(ms) ? f.format(ms) : null);
  } catch {
    return () => null;
  }
}
type DayOf = (ms: number) => Day | null;
const dayOfAt = (dayOf: DayOf, at: string) => dayOf(Date.parse(at));

const allExempt = (w: Work) => w.targetIds.length > 0 && w.targetIds.every(t => w.exemptIds.includes(t));
const pendingLike = (w: Work) => w.status === 'pending' || w.status === 'active' || w.status === 'blocked';

/**
 * Bằng chứng còn hiệu lực tại ngày cắt: bỏ bằng chứng và undo sau `asOf`, bỏ undo và mọi bằng chứng đã bị
 * undo đảo. Việc `done` mà mọi bằng chứng đã bị đảo hoặc chưa xảy ra tại mốc đó thì không tính là xong.
 */
function evidenceIndex(evidence: readonly Evidence[], asOf: Day, dayOf: DayOf) {
  const upTo = evidence.filter(e => {
    const d = dayOfAt(dayOf, e.at);
    return !d || d <= asOf;
  });
  const reversed = new Set<string>();
  for (const e of upTo) if (e.source === 'undo' && e.reverses) reversed.add(e.reverses);
  const total = new Map<string, number>();
  for (const e of evidence) if (e.source !== 'undo') total.set(e.workId, (total.get(e.workId) ?? 0) + 1);
  const live = new Map<string, Evidence[]>();
  for (const e of upTo) {
    if (e.source === 'undo' || reversed.has(e.id)) continue;
    live.set(e.workId, [...(live.get(e.workId) ?? []), e]);
  }
  return {
    done: (w: Work) => w.status === 'done' && (!total.get(w.id) || !!live.get(w.id)?.length),
    live: (id: string) => live.get(id) ?? [],
  };
}

/** Điểm đầu tiên sau `from` mà ngày địa phương đổi; nhị phân trên mili giây. */
function nextMidnight(from: number, to: number, dayOf: DayOf): number {
  const first = dayOf(from);
  let lo = from;
  let hi = to;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (dayOf(mid) === first) lo = mid; else hi = mid;
  }
  return hi;
}

/**
 * Hợp các khoảng [at − activeMs, at] đã cắt theo nửa đêm địa phương, chỉ lấy phần của `day`; phiên
 * chồng nhau không bị cộng trùng.
 */
function activeMsOn(day: Day, evidence: readonly Evidence[], dayOf: DayOf): number | null {
  const spans: [number, number][] = [];
  for (const e of evidence) {
    if (e.source === 'undo' || typeof e.activeMs !== 'number' || !Number.isFinite(e.activeMs) || e.activeMs < 0) continue;
    const end = Date.parse(e.at);
    let from = end - e.activeMs;
    if (!dayOf(end) || !dayOf(from)) continue;
    for (let guard = 0; guard < 8 && dayOf(from) !== dayOf(end); guard++) {
      const cut = nextMidnight(from, end, dayOf);
      if (dayOf(from) === day) spans.push([from, cut]);
      from = cut;
    }
    if (dayOf(end) === day) spans.push([from, end]);
  }
  if (!spans.length) return null;
  spans.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [from, to] = spans[0];
  for (const [s, e] of spans.slice(1)) {
    if (s > to) { total += to - from; from = s; to = e; } else to = Math.max(to, e);
  }
  return total + (to - from);
}

function pickSnapshot(snapshots: readonly Snapshot[], day: Day): Snapshot | null {
  let best: Snapshot | null = null;
  for (const s of snapshots) {
    if (s.daily.day === day && (!best || s.daily.version >= best.daily.version)) best = s;
  }
  return best;
}

/** Truy hồi lần đầu đúng/tổng của các tuần gần nhất; chỉ lấy số máy chấm đã lưu trong đánh giá. */
function recallSkills(history: History, week: number | null): Progress['skills'] {
  const { enrollment } = history;
  const weeks = [...new Set(history.assessments.filter(a => a.type === 'checklist').map(a => a.week))]
    .filter(w => w >= 1 && (week === null || w <= week)).sort((a, b) => a - b);
  const out: Progress['skills'] = [];
  for (const w of weeks.slice(-RECENT_RECALL_WEEKS)) {
    const item = findChecklist(history.assessments, w)?.payload.items.find(i => i.id === 'recall');
    if (!item || !isMeasured(item) || !item.recall) continue;
    const [from, to] = weekRange(enrollment, w);
    out.push({ skill: 'recall', correct: item.recall.correct, total: item.recall.total, direction: 'vi-ja', from, to });
  }
  return out;
}

/** Mục cần ôn của lần tự đánh giá hoàn tất gần nhất (không muộn hơn tuần hiện tại). */
function reinforceOf(history: History, week: number | null, confirmedOnly: boolean): CriterionResult[] {
  const weeks = [...new Set(history.assessments.filter(a => a.type === 'checklist').map(a => a.week))]
    .filter(w => week === null || w <= week).sort((a, b) => b - a);
  for (const w of weeks) {
    const a = findChecklist(history.assessments, w);
    if (a?.payload.complete) return !confirmedOnly || a.payload.confirmed ? reviewItems(a.payload.items) : [];
  }
  return [];
}

/** Chỉ mục đã được người học xác nhận, để lịch ôn dùng. summarize.reinforce chưa đòi xác nhận. */
export function confirmedReinforce(history: History, asOf: Day): CriterionResult[] {
  return reinforceOf(history, weekOf(history.enrollment, asOf), true);
}

export type DayKind = 'before' | 'ended' | 'paused' | 'waiting' | 'unassigned' | 'rest' | 'noRequired' | 'working';

/** Phân biệt “không có mẫu số” theo lý do để hiển thị đúng chữ, không bao giờ thành 100%. */
export function dayKind(history: History, asOf: Day): DayKind {
  const { enrollment: e } = history;
  if (isDay(e.start) && asOf < e.start) return 'before';
  if (e.state === 'ended' || (isDay(e.exam) && asOf > e.exam)) return 'ended';
  const pauses = e.pauses ?? [];
  if (pauses.some(p => asOf >= p.start && (!p.end || asOf < p.end)) || (e.state === 'paused' && !pauses.length)) {
    return 'paused';
  }
  const snap = pickSnapshot(history.snapshots, asOf);
  const working = !!snap?.work.some(w => w.required && !allExempt(w) && w.status !== 'deferred');
  // Việc bắt buộc của ngày này còn nằm trong hàng chờ xếp thì không phải ngày nghỉ.
  if (!working && history.unplaced.some(w => w.originalDay === asOf && w.required && pendingLike(w) && !allExempt(w))) {
    return 'waiting';
  }
  if (!snap) return 'unassigned';
  if (!snap.work.length) return 'rest';
  return working ? 'working' : 'noRequired';
}

type Group = { originalDay: Day; members: Work[]; leaves: Work[] };

function groupByOrigin(all: readonly Work[]): Group[] {
  const byOrigin = new Map<string, Work[]>();
  for (const w of all) byOrigin.set(w.originId, [...(byOrigin.get(w.originId) ?? []), w]);
  return [...byOrigin.values()].map(members => {
    const ids = new Set(members.map(m => m.id));
    // Nguồn đã dời/tách được thay bằng con; deferred mà mất con vẫn là phần chưa xong.
    const leaves = members.filter(m => !(m.status === 'deferred' && m.successorIds.some(id => ids.has(id))));
    const originalDay = members.map(m => m.originalDay).sort()[0];
    return { originalDay, members, leaves };
  });
}

/**
 * `targetWeek` cho tổng kết tuần cũ ở thời điểm hiện tại: chỉ số tuần đó, bằng chứng vẫn cắt ở `asOf`
 * nên phần hoàn thành muộn được ghi nhận. Bằng chứng sau `asOf` không bao giờ được tính.
 */
export function summarize(history: History, asOf: Day, targetWeek?: number): Progress {
  const { enrollment } = history;
  const week = targetWeek ?? weekOf(enrollment, asOf);
  const dayOf = dayFormatter(enrollment.zone);
  const index = evidenceIndex(history.evidence, asOf, dayOf);

  // Dedupe theo id; bản trong unplaced là phần còn lại đang chờ.
  const byId = new Map<string, Work>();
  for (const s of history.snapshots) for (const w of s.work) byId.set(w.id, w);
  for (const w of history.unplaced) byId.set(w.id, w);
  const all = [...byId.values()];

  const counted = (pickSnapshot(history.snapshots, asOf)?.work ?? []).filter(w => w.required && !allExempt(w));
  const open = counted.filter(w => w.status !== 'deferred');
  const deferred = counted.length - open.length;
  const skipped = open.filter(w => w.status === 'skipped').length;
  const done = open.filter(index.done).length;
  const waiting = history.unplaced.some(w => w.originalDay === asOf && w.required && pendingLike(w));
  const daily = {
    done, required: open.length, deferred, skipped,
    full: open.length > 0 && done === open.length && deferred === 0 && skipped === 0 && !waiting,
  };

  const weekly = { done: 0, required: 0, onTime: 0, late: 0, planned: 0 };
  if (week !== null) {
    const [first, last] = weekRange(enrollment, week);
    for (const g of groupByOrigin(all)) {
      const needed = g.members.some(m => m.required);
      const targets = new Set(g.members.flatMap(m => m.targetIds));
      const exempt = new Set(g.members.flatMap(m => m.exemptIds));
      const wholeExempt = targets.size > 0 && [...targets].every(t => exempt.has(t));
      if (!needed || wholeExempt || g.originalDay < first || g.originalDay > last) continue;
      weekly.planned++;
      if (g.originalDay > asOf) continue;
      weekly.required++;
      if (!g.leaves.every(w => index.done(w) || allExempt(w))) continue;
      weekly.done++;
      const days = g.members.flatMap(m => index.live(m.id)).map(e => dayOfAt(dayOf, e.at)).filter((d): d is Day => !!d);
      const finished = days.length ? days.sort().at(-1)! : g.leaves.map(w => w.day).sort().at(-1)!;
      if (finished <= g.originalDay) weekly.onTime++; else weekly.late++;
    }
  }

  const unplaced = history.unplaced
    .filter(w => pendingLike(w) && !allExempt(w))
    .sort((a, b) => a.originalDay.localeCompare(b.originalDay) || a.id.localeCompare(b.id));

  return {
    day: asOf, week, activeMs: activeMsOn(asOf, history.evidence, dayOf), daily, weekly,
    unplaced, reinforce: reinforceOf(history, week, false), skills: recallSkills(history, week),
  };
}
