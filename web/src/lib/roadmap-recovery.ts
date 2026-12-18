import type {
  Calendar, ChangeSet, Day, DayTemplate, Failure, History, Result, SessionDraft, Snapshot, Work,
} from './roadmap-contract.ts';

const MIN_BUDGET = 5;
const MAX_BUDGET = 240;
const EXTRA_CAP = 15;
const WEEK = 7;
const MAX_WEEKEND = 120;

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const bad = (code: Failure['code'], detail?: string): Failure =>
  detail === undefined ? { ok: false, code } : { ok: false, code, detail };
const clone = <T>(value: T): T => structuredClone(value);

function stable(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  });
}

const OPEN = new Set<Work['status']>(['pending', 'active', 'blocked']);
const isOpen = (w: Work) => OPEN.has(w.status);
const isFixed = (w: Work) => w.mode === 'mock' || w.kind === 'mock' || w.kind === 'exam' || !!w.examId;
const hasProgress = (w: Work) => w.completedIds.length > 0 || w.exemptIds.length > 0;

function remaining(w: Work): string[] {
  const done = new Set([...w.completedIds, ...w.exemptIds]);
  return w.targetIds.filter(t => !done.has(t));
}

/** Minutes still needed for the unfinished part. Time already studied is never charged again. */
export function leftMinutes(w: Work): number {
  if (!isOpen(w)) return 0;
  if (!w.targetIds.length) return w.minutes;
  return Math.ceil((w.minutes * remaining(w).length) / w.targetIds.length);
}

const splittable = (w: Work) => w.mode === 'vocab' && remaining(w).length > 1;

const dayNumber = (day: Day) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / 86_400_000;
const validDay = (day: unknown): day is Day =>
  typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  new Date(dayNumber(day) * 86_400_000).toISOString().slice(0, 10) === day;

/** A future day that only holds carried-over work, written before the day itself is planned. */
export function isReservedDay(snapshot: Snapshot): boolean {
  return snapshot.daily.originalMinutes === 0 && snapshot.work.length > 0 &&
    snapshot.work.every(w => w.originId !== w.id);
}

// ---- shared relocation core ------------------------------------------------------------

// `free` is the room the day already has; `extra` is time the learner agreed to add, used last.
type Slot = { day: Day; free: number; extra: number; capacity: number };
type Mover = {
  src: Work; moved: string[]; keepRest: boolean; minutes: number; reason: string;
  /** Minutes left on the source after a partial split. */
  kept?: number;
};
type Core = {
  enrollmentId: string; requestId: string; createdAt: string; stored: Map<Day, Snapshot>;
  unplaced: Work[]; slots: Slot[]; drafts: ReadonlySet<string>;
};
type Relocated = {
  before: Snapshot[]; after: Snapshot[]; unplaced: Work[]; moves: ChangeSet['moves'];
  missing: number; placedDays: Day[];
};

const COST = (minutes: number, n: number, total: number) => (total ? Math.ceil((minutes * n) / total) : minutes);

/** Work that is running or fixed in time is never reshaped by a move. */
const guarded = (w: Work, drafts: ReadonlySet<string>) =>
  drafts.has(w.id) || isFixed(w) || (w.status === 'active' && !!w.resumeKey);

class Blocked extends Error {}

export function slotFree(snapshot: Snapshot | null, capacity: number, templateMinutes: number): number {
  const load = snapshot ? snapshot.work.reduce((n, w) => n + leftMinutes(w), 0) : 0;
  const planned = !snapshot || isReservedDay(snapshot) ? templateMinutes : 0;
  return Math.max(0, capacity - load - planned);
}

/** A piece's own id plus every work it was split from: dependsOn keeps pointing at the first id. */
function lineageOf(works: Work[]) {
  const parent = new Map<string, string>();
  const origin = new Map(works.map(w => [w.id, w.originId]));
  for (const w of works) for (const id of w.successorIds) parent.set(id, w.id);
  return (id: string): string[] => {
    const out = [id];
    for (let p = parent.get(id); p && out.length < 1000; p = parent.get(p)) out.push(p);
    // The first work of a lineage may live in a day the caller did not load; its id is the originId.
    const root = origin.get(id);
    if (root && !out.includes(root)) out.push(root);
    return out;
  };
}

function relocate(core: Core, planned: Mover[]): Relocated {
  const movers = [...planned];
  const working = new Map<Day, Snapshot>();
  const touched: Day[] = [];
  const unplacedOut = clone(core.unplaced);
  const counters = new Map<string, number>();
  const reach = new Map<string, { last: Day | null; unplaced: boolean }>();
  const moves: ChangeSet['moves'] = [];
  let missing = 0;
  const placedDays: Day[] = [];

  function touch(day: Day): Snapshot {
    let snap = working.get(day);
    if (!snap) {
      const base = core.stored.get(day);
      const slot = core.slots.find(x => x.day === day);
      snap = base ? clone(base) : {
        daily: {
          enrollmentId: core.enrollmentId, day, version: 0, budget: slot?.capacity ?? 0,
          originalMinutes: 0, workIds: [], createdAt: core.createdAt,
        },
        work: [], outstandingDue: 0,
      };
      working.set(day, snap);
      touched.push(day);
    }
    return snap;
  }

  const queued = new Set(movers.map(m => m.src.id));
  const everything = [...core.stored.values()].flatMap(x => x.work).concat(core.unplaced);
  const lineage = lineageOf(everything);
  // Open work elsewhere that waits for a moved piece must not stay before it.
  const dependentsOf = (id: string) => {
    const family = lineage(id);
    return everything.filter(w => isOpen(w) && !queued.has(w.id) && w.dependsOn.some(d => family.includes(d)));
  };
  // Live pieces of a prerequisite that this pass does not move: they fix the earliest day.
  const standing = (dep: string, self: string) => everything.filter(w =>
    w.id !== self && !queued.has(w.id) && isOpen(w) && lineage(w.id).includes(dep));

  for (let m = 0; m < movers.length; m++) {
    const mover = movers[m];
    const { src } = mover;
    const inDay = core.stored.get(src.day)?.work.some(w => w.id === src.id) ?? false;
    const row = inDay ? touch(src.day).work.find(w => w.id === src.id)! : unplacedOut.find(w => w.id === src.id);
    if (!row) continue;
    const count = mover.moved.length;
    const total = mover.minutes;
    const cum = (k: number) => (count ? Math.ceil((total * k) / count) : total);
    let minDay: Day | null = null;
    let blocked = false;
    for (const dep of src.dependsOn) {
      const r = reach.get(dep);
      if (r?.unplaced) blocked = true;
      if (r?.last && (!minDay || r.last > minDay)) minDay = r.last;
      for (const piece of standing(dep, src.id)) {
        if (!core.stored.get(piece.day)?.work.some(w => w.id === piece.id)) blocked = true;
        else if (!minDay || piece.day > minDay) minDay = piece.day;
      }
    }
    const plan: { day: Day; n: number; minutes: number }[] = [];
    let taken = 0;
    let lastDay: Day | null = null;
    const done = () => (count ? taken >= count : plan.length > 0);
    if (!blocked) {
      // Room the day already has is used before any time the learner agreed to add.
      for (const phase of ['free', 'extra'] as const) {
        for (const slot of core.slots) {
          if (done()) break;
          if (minDay && slot.day < minDay) continue;
          const room = slot[phase];
          if (room <= 0) continue;
          let n = 0;
          if (!count) n = total <= room ? 1 : 0;
          else if (splittable(src)) {
            for (let k = count - taken; k >= 1; k--) if (cum(taken + k) - cum(taken) <= room) { n = k; break; }
          } else if (total <= room) n = count;
          if (n <= 0) continue;
          const minutes = count ? cum(taken + n) - cum(taken) : total;
          slot[phase] = room - minutes;
          plan.push({ day: slot.day, n, minutes });
          taken += count ? n : 0;
          if (!lastDay || slot.day > lastDay) lastDay = slot.day;
        }
      }
    }
    plan.sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : 0));
    const placedAll = done();
    const spent = plan.reduce((n, p) => n + p.minutes, 0);
    const pieces: { day: Day | null; targets: string[]; minutes: number }[] = [];
    let offset = 0;
    for (const p of plan) {
      pieces.push({ day: p.day, targets: mover.moved.slice(offset, offset + p.n), minutes: p.minutes });
      offset += p.n;
    }
    if (!placedAll) pieces.push({ day: null, targets: mover.moved.slice(offset), minutes: Math.max(0, total - spent) });
    missing += placedAll ? 0 : Math.max(0, total - spent);
    for (const id of lineage(src.id)) {
      const old = reach.get(id);
      const last = old?.last && (!lastDay || old.last > lastDay) ? old.last : lastDay;
      reach.set(id, { last, unplaced: !placedAll || !!old?.unplaced });
    }
    // Backlog that still has no room stays exactly as saved.
    if (!inDay && !plan.length) continue;
    for (const dep of dependentsOf(src.id)) {
      if (!placedAll || (lastDay && dep.day <= lastDay)) {
        if (guarded(dep, core.drafts)) throw new Blocked(dep.id);
        queued.add(dep.id);
        movers.push({
          src: dep, moved: remaining(dep), keepRest: false, minutes: leftMinutes(dep),
          reason: 'Đi cùng phần phải học trước',
        });
      }
    }

    const childIds: string[] = [];
    for (const piece of pieces) {
      const n = (counters.get(src.originId) ?? 0) + 1;
      counters.set(src.originId, n);
      const id = src.originId + ':' + core.requestId + ':' + n;
      const { resumeKey, ...rest } = src;
      void resumeKey;
      const child: Work = {
        ...clone(rest), id, day: piece.day ?? src.day, targetIds: piece.targets,
        completedIds: [], exemptIds: [], successorIds: [], minutes: piece.minutes, version: 1,
        status: src.status === 'blocked' ? 'blocked' : 'pending',
        reason: piece.day ? mover.reason : 'Chưa có chỗ · thiếu ' + piece.minutes + ' phút',
      };
      childIds.push(id);
      if (piece.day) {
        const dest = touch(piece.day);
        dest.work.push(child);
        dest.daily.workIds.push(id);
        placedDays.push(piece.day);
      } else unplacedOut.push(child);
      moves.push({ workId: id, from: src.day, to: piece.day, minutes: piece.minutes, reason: child.reason ?? mover.reason });
    }
    row.successorIds = [...row.successorIds, ...childIds];
    if (mover.keepRest) {
      const gone = new Set(mover.moved);
      row.targetIds = row.targetIds.filter(t => !gone.has(t));
      const k = remaining(row).length;
      // Scale the source so its remaining minutes are exactly what stays.
      if (k > 0) row.minutes = Math.floor(((mover.kept ?? 0) * row.targetIds.length) / k);
    } else row.status = 'deferred';
  }

  touched.sort();
  return {
    before: touched.filter(d => core.stored.has(d)).map(d => clone(core.stored.get(d)!)),
    after: touched.map(d => working.get(d)!), unplaced: unplacedOut, moves, missing, placedDays,
  };
}

const weekend = (day: Day) => [0, 6].includes((dayNumber(day) + 4) % 7);

function buildSlots(calendar: Calendar, opts: {
  after: Day; restDays?: readonly Day[]; to?: Day; extra?: number; weekendExtra?: number; horizon?: Day;
}): Slot[] {
  const rest = new Set(opts.restDays ?? []);
  const slots: Slot[] = [];
  for (const entry of [...calendar.days].sort((a, b) => (a.template.day < b.template.day ? -1 : 1))) {
    const day = entry.template.day;
    if (day <= opts.after || day >= calendar.exam || (opts.to && day < opts.to)) continue;
    if (opts.horizon && day > opts.horizon) continue;
    const isRest = entry.template.rest;
    // A rest day carries no capacity unless the learner agreed to open it.
    if (isRest && (!rest.has(day) || entry.capacity <= 0)) continue;
    const extra = isRest ? 0 : weekend(day) ? opts.weekendExtra ?? 0 : opts.extra ?? 0;
    const free = slotFree(entry.snapshot, entry.capacity, entry.template.totalMinutes);
    if (free > 0 || extra > 0) slots.push({ day, free, extra, capacity: entry.capacity });
  }
  return slots;
}

function storedMap(snapshot: Snapshot | null, calendar: Calendar): Map<Day, Snapshot> {
  const map = new Map<Day, Snapshot>();
  for (const d of calendar.days) if (d.snapshot) map.set(d.template.day, d.snapshot);
  if (snapshot) map.set(snapshot.daily.day, snapshot);
  return map;
}

function toChange(calendar: Calendar, r: Relocated, warnings: string[], undoOf?: string): ChangeSet {
  const change: ChangeSet = {
    enrollmentId: calendar.enrollmentId, requestId: calendar.requestId,
    expectedVersion: calendar.expectedVersion,
    before: r.before, after: r.after, unplaced: r.unplaced, warnings, moves: r.moves,
  };
  if (undoOf) change.undoOf = undoOf;
  return change;
}

export type MoveOptions = {
  /** Chosen first destination day. Work never lands before it. */
  to?: Day;
  /** Rest days the learner agreed to study on. A rest day is otherwise never used. */
  restDays?: readonly Day[];
};

function nearExam(days: Day[], exam: Day) {
  return days.some(d => dayNumber(exam) - dayNumber(d) <= WEEK);
}

const missingText = (n: number) => n + ' phút chưa có chỗ';

/**
 * Pure preview of today's rebalance. `budget` is what can still be studied from now on.
 * Nothing is written: the returned ChangeSet is applied by the caller.
 */
export function previewMove(
  snapshot: Snapshot, calendar: Calendar, budget: number, options: MoveOptions = {},
): Result<ChangeSet> {
  const today = snapshot.daily.day;
  if (!Number.isInteger(budget) || budget < MIN_BUDGET || budget > MAX_BUDGET) return bad('invalid', 'budget');
  if (!calendar.requestId || snapshot.daily.enrollmentId !== calendar.enrollmentId) return bad('invalid', 'request');
  if (today !== calendar.today || today >= calendar.exam || !validDay(today)) return bad('invalid', 'today');
  if (options.to) {
    const entry = calendar.days.find(d => d.template.day === options.to);
    if (!validDay(options.to) || options.to <= today || options.to >= calendar.exam || !entry) return bad('invalid', 'to');
    if (entry.template.rest && !options.restDays?.includes(options.to)) return bad('invalid', 'rest-day');
  }
  const drafts: SessionDraft[] = calendar.drafts;
  const protectedIds = new Set(drafts.map(d => d.workId));
  const stored = storedMap(snapshot, calendar);
  const elsewhere = [...stored.values()].flatMap(d => d.work).concat(calendar.unplaced);
  const lineage = lineageOf(elsewhere);
  const rank = (w: Work) => protectedIds.has(w.id) || (w.status === 'active' && !!w.resumeKey) ? 0 : isFixed(w) ? 1 :
    w.mode === 'due' ? 2 : w.originId !== w.id && w.required ? 3 : w.required ? 4 : 5;

  // A kept work pulls the work it depends on along, so nothing ends up before its prerequisite.
  const pinned = new Set<string>();
  const pin = (w: Work) => {
    if (pinned.has(w.id)) return;
    pinned.add(w.id);
    for (const dep of w.dependsOn) snapshot.work.filter(x => lineage(x.id).includes(dep)).forEach(pin);
  };
  snapshot.work.filter(w => isOpen(w) && rank(w) <= 2).forEach(pin);
  // A running or fixed piece on another day keeps its prerequisites here: they cannot move past it.
  for (const g of elsewhere) {
    if (isOpen(g) && guarded(g, protectedIds)) {
      for (const dep of g.dependsOn) snapshot.work.filter(x => isOpen(x) && lineage(x.id).includes(dep)).forEach(pin);
    }
  }

  const order = snapshot.work.map((w, i) => ({ w, i })).filter(x => isOpen(x.w) && rank(x.w) < 5)
    .sort((a, b) => rank(a.w) - rank(b.w) || a.i - b.i).map(x => x.w);
  let left = budget;
  const movedIds = new Set<string>();
  const movers: Mover[] = [];
  for (const w of order) {
    const cost = leftMinutes(w);
    const forced = w.dependsOn.some(d => movedIds.has(d));
    if (pinned.has(w.id) || (!forced && cost <= left)) { left -= cost; continue; }
    const rem = remaining(w);
    const k = !forced && splittable(w) ? Math.floor((left * rem.length) / cost) : 0;
    if (k >= 1) {
      const kept = COST(cost, k, rem.length);
      left -= kept;
      movers.push({ src: w, moved: rem.slice(k), keepRest: true, minutes: cost - kept, kept, reason: 'Không đủ thời gian hôm nay' });
    } else {
      movers.push({
        src: w, moved: rem, keepRest: false, minutes: cost,
        reason: forced ? 'Đi cùng phần phải học trước' : 'Không đủ thời gian hôm nay',
      });
    }
    lineage(w.id).forEach(id => movedIds.add(id));
  }
  const warnings: string[] = [];
  if (left < 0) warnings.push('Vượt ' + -left + ' phút so với thời gian còn lại');
  if (!movers.length) {
    return ok({
      enrollmentId: calendar.enrollmentId, requestId: calendar.requestId, expectedVersion: calendar.expectedVersion,
      before: [], after: [], unplaced: clone(calendar.unplaced), warnings, moves: [],
    });
  }
  const core: Core = {
    enrollmentId: calendar.enrollmentId, requestId: calendar.requestId, createdAt: snapshot.daily.createdAt,
    stored, unplaced: calendar.unplaced, drafts: protectedIds,
    slots: buildSlots(calendar, { after: today, restDays: options.restDays, to: options.to }),
  };
  let r: Relocated;
  try { r = relocate(core, movers); } catch (e) {
    if (e instanceof Blocked) return bad('conflict', 'running:' + e.message);
    throw e;
  }
  const day = r.after.find(s => s.daily.day === today);
  if (day) day.daily.budget = budget;
  if (r.missing) warnings.push(missingText(r.missing));
  if (nearExam(r.placedDays, calendar.exam)) warnings.push('Có việc dời vào tuần sát ngày thi');
  return ok(toChange(calendar, r, warnings));
}

// ---- multi-day recovery ----------------------------------------------------------------

/** An ordinary practice-exam week the caller allows to be replaced. Milestones are never listed. */
export type PracticeWeek = { week: number; start: Day; end: Day; examIds: string[]; titles: string[]; minutes: number };
export type RecoveryOptions = {
  restDays?: readonly Day[];
  /** Extra minutes the learner accepts per weekday, at most 15. Used from two missed days up. */
  extraMinutes?: number;
  /** Minutes the learner opens on weekend makeup days (Saturday, Sunday that are not rest days). */
  weekendMinutes?: number;
  /** Days that never created a debt: paused, or optional. */
  ignore?: readonly Day[];
  /** First day the learner took part. Earlier days never create debt. */
  since?: Day;
  /** Learner chose a recovery plan after four or more missed days. */
  accept?: boolean;
  /** Ordinary practice weeks that may be replaced when nothing else has room. */
  practiceWeeks?: readonly PracticeWeek[];
};
export type Backlog = {
  tier: 0 | 1 | 2 | 3;
  /** Consecutive required study days missed, counted back from yesterday. */
  missedDays: Day[];
  /** Every day with unfinished required work, including older ones. */
  allMissed: Day[];
  /** Past days that were never planned (no day, or only reserved pieces). Estimates come from the template. */
  unopened: { day: Day; minutes: number }[];
  items: Work[];
  /** Minutes still owed by stored work. */
  minutes: number;
  /** `minutes` plus the template estimate of unopened days. */
  estimated: number;
};

const debtOf = (w: Work, drafts: ReadonlySet<string>) =>
  isOpen(w) && w.required && w.mode !== 'due' && !guarded(w, drafts) && leftMinutes(w) > 0;
const owedTask = (t: DayTemplate['tasks'][number]) =>
  t.required && t.mode !== 'due' && t.mode !== 'mock' && t.kind !== 'mock' && t.kind !== 'exam' && !t.examId;

/** Counts what was missed. Review batches are never debt: only the current FSRS queue counts. */
export function assessBacklog(snapshot: Snapshot | null, calendar: Calendar, options: RecoveryOptions = {}): Backlog {
  const drafts = new Set(calendar.drafts.map(d => d.workId));
  const ignore = new Set(options.ignore ?? []);
  const items: Work[] = [];
  const unopened: Backlog['unopened'] = [];
  const stored = storedMap(snapshot, calendar);
  const study: { day: Day; missed: boolean }[] = [];
  for (const entry of calendar.days) {
    const day = entry.template.day;
    if (day >= calendar.today || ignore.has(day) || (options.since && day < options.since)) continue;
    const snap = stored.get(day);
    const planned = !!snap && !isReservedDay(snap);
    const open = (snap?.work ?? []).filter(w => debtOf(w, drafts));
    items.push(...open);
    const required = !entry.template.rest && entry.template.tasks.some(t => t.required && t.mode !== 'mock' && t.kind !== 'exam' && !t.examId);
    if (!planned && !entry.template.rest) {
      const minutes = entry.template.tasks.filter(owedTask).reduce((n, t) => n + t.minutes, 0);
      if (minutes > 0 || required) unopened.push({ day, minutes });
    }
    if (required || open.length) {
      const pendingRequired = (snap?.work ?? []).some(w => isOpen(w) && w.required && !isFixed(w));
      study.push({ day, missed: !planned || pendingRequired });
    }
  }
  items.push(...calendar.unplaced.filter(w => debtOf(w, drafts)));
  study.sort((a, b) => (a.day < b.day ? 1 : -1));
  const streak: Day[] = [];
  for (const d of study) { if (!d.missed) break; streak.push(d.day); }
  const allMissed = study.filter(d => d.missed).map(d => d.day).sort();
  const n = streak.length;
  const minutes = items.reduce((sum, w) => sum + leftMinutes(w), 0);
  return {
    tier: n === 0 ? (items.length || unopened.some(u => u.minutes > 0) ? 1 : 0) : n === 1 ? 1 : n <= 3 ? 2 : 3,
    missedDays: streak.sort(), allMissed, unopened: unopened.sort((a, b) => (a.day < b.day ? -1 : 1)), items, minutes,
    estimated: minutes + unopened.reduce((sum, u) => sum + u.minutes, 0),
  };
}

/**
 * When nothing else has room: up to two ordinary practice weeks, earliest first, that together free
 * `short` minutes. Returns what would be replaced so the learner sees which exams go before confirming.
 */
export function proposeBufferWeeks(
  weeks: readonly PracticeWeek[], today: Day, exam: Day, short: number,
): { weeks: PracticeWeek[]; titles: string[]; freed: number } | null {
  if (short <= 0) return null;
  const chosen: PracticeWeek[] = [];
  let freed = 0;
  for (const w of [...weeks].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0)).filter(x => x.start > today && x.end < exam)) {
    if (chosen.length === 2 || freed >= short) break;
    chosen.push(w);
    freed += w.minutes;
  }
  return chosen.length ? { weeks: chosen, titles: chosen.flatMap(w => w.titles), freed } : null;
}

/**
 * Proposes places for past unfinished required work and the saved backlog. One missed day looks
 * in the coming week; two or three may use agreed extra minutes; four or more need `accept`.
 */
export function previewRecovery(
  snapshot: Snapshot | null, calendar: Calendar, options: RecoveryOptions = {},
): Result<ChangeSet> {
  if (!calendar.requestId || calendar.today >= calendar.exam) return bad('invalid', 'request');
  const backlog = assessBacklog(snapshot, calendar, options);
  if (backlog.tier === 3 && !options.accept) return bad('invalid', 'choose-plan');
  const open = backlog.tier >= 2;
  const extra = open ? Math.min(EXTRA_CAP, Math.max(0, Math.floor(options.extraMinutes ?? 0))) : 0;
  const weekendExtra = open ? Math.min(MAX_WEEKEND, Math.max(0, Math.floor(options.weekendMinutes ?? 0))) : 0;
  const horizon = backlog.tier === 1 ? new Date((dayNumber(calendar.today) + WEEK) * 86_400_000).toISOString().slice(0, 10) : undefined;
  const warnings: string[] = [];
  if (backlog.unopened.length) {
    const minutes = backlog.unopened.reduce((n, u) => n + u.minutes, 0);
    warnings.push(backlog.unopened.length + ' ngày chưa lập' + (minutes ? ' · ước ' + minutes + ' phút' : '') + ' cần dựng việc trước');
  }
  const movers: Mover[] = backlog.items
    .map((w, i) => ({ w, i }))
    .sort((a, b) => (a.w.day < b.w.day ? -1 : a.w.day > b.w.day ? 1 : a.i - b.i))
    .map(({ w }) => ({ src: w, moved: remaining(w), keepRest: false, minutes: leftMinutes(w), reason: 'Học bù' }));
  const empty = (): Result<ChangeSet> => ok({
    enrollmentId: calendar.enrollmentId, requestId: calendar.requestId, expectedVersion: calendar.expectedVersion,
    before: [], after: [], unplaced: clone(calendar.unplaced), warnings, moves: [],
  });
  if (!movers.length) return empty();
  const core: Core = {
    enrollmentId: calendar.enrollmentId, requestId: calendar.requestId,
    createdAt: snapshot?.daily.createdAt ?? calendar.today + 'T00:00:00.000Z',
    stored: storedMap(snapshot, calendar), unplaced: calendar.unplaced,
    drafts: new Set(calendar.drafts.map(d => d.workId)),
    slots: buildSlots(calendar, { after: calendar.today, restDays: options.restDays, extra, weekendExtra, horizon }),
  };
  let r: Relocated;
  try { r = relocate(core, movers); } catch (e) {
    if (e instanceof Blocked) return bad('conflict', 'running:' + e.message);
    throw e;
  }
  if (!r.moves.length) {
    if (r.missing) warnings.push(missingText(r.missing));
    return empty();
  }
  if (r.missing) {
    warnings.push(missingText(r.missing));
    const buffer = options.practiceWeeks && proposeBufferWeeks(options.practiceWeeks, calendar.today, calendar.exam, r.missing);
    if (buffer) warnings.push('Có thể thay tuần ' + buffer.weeks.map(w => w.week).join(', ') + ' (bỏ ' + buffer.titles.join(', ') + ') · giải phóng ' + buffer.freed + ' phút');
  }
  if (nearExam(r.placedDays, calendar.exam)) warnings.push('Có việc dời vào tuần sát ngày thi');
  return ok(toChange(calendar, r, warnings));
}

// ---- manual makeup (R1) ------------------------------------------------------------------

export type ManualItem = {
  work: Work; left: number; backlog: boolean;
  /** Why the learner cannot pick it: a saved draft, a running session, or a fixed exam. */
  locked: 'draft' | 'running' | 'fixed' | null;
};

const pausedOn = (e: History['enrollment'], day: Day) =>
  (e.pauses ?? []).some(p => day >= p.start && (!p.end || day < p.end));

/**
 * Unfinished required work the learner may place by hand: the saved backlog and open work of earlier
 * days. Days before joining and paused days are skipped. Review batches are never listed because only
 * the current FSRS queue counts.
 */
export function manualCandidates(history: History, calendar: Calendar): ManualItem[] {
  const e = history.enrollment;
  const from = e.joinedOn ?? e.start;
  const drafts = new Set(calendar.drafts.map(d => d.workId));
  const rows: { w: Work; backlog: boolean }[] = [
    ...history.unplaced.map(w => ({ w, backlog: true })),
    ...history.snapshots
      .filter(s => s.daily.day < calendar.today && s.daily.day >= from && !pausedOn(e, s.daily.day))
      .sort((a, b) => (a.daily.day < b.daily.day ? -1 : 1))
      .flatMap(s => s.work.map(w => ({ w, backlog: false }))),
  ];
  return rows
    .filter(({ w }) => isOpen(w) && w.required && w.mode !== 'due' && leftMinutes(w) > 0)
    .map(({ w, backlog }) => ({
      work: w, left: leftMinutes(w), backlog,
      locked: drafts.has(w.id) ? 'draft' : isFixed(w) ? 'fixed' : w.status === 'active' && w.resumeKey ? 'running' : null,
    }));
}

/** Earlier days enter the calendar as stored snapshots only: they carry no capacity and are never a target. */
function withHistory(history: History, calendar: Calendar): Calendar {
  const future = new Set(calendar.days.map(d => d.template.day));
  const past = history.snapshots.filter(s => !future.has(s.daily.day)).map(s => ({
    template: { day: s.daily.day, week: 0, totalMinutes: 0, rest: false, tasks: [] }, snapshot: s, capacity: 0,
  }));
  return { ...calendar, unplaced: history.unplaced, days: [...past, ...calendar.days] };
}

export type ManualOptions = { ids: readonly string[]; to?: Day; restDays?: readonly Day[] };

/**
 * Pure preview of placing chosen backlog or past work on later days. Nothing is written. Running,
 * fixed and drafted work is refused; work that depends on a moved piece goes along or blocks the plan.
 */
export function previewManual(history: History, calendar: Calendar, options: ManualOptions): Result<ChangeSet> {
  const { today } = calendar;
  if (!calendar.requestId || calendar.enrollmentId !== history.enrollment.id || !validDay(today) || today >= calendar.exam) {
    return bad('invalid', 'request');
  }
  if (history.enrollment.state !== 'active') return bad('invalid', 'state');
  if (calendar.expectedVersion !== history.enrollment.version) return bad('conflict', 'enrollment');
  if (options.to) {
    const entry = calendar.days.find(d => d.template.day === options.to);
    if (!validDay(options.to) || options.to <= today || options.to >= calendar.exam || !entry) return bad('invalid', 'to');
    if (entry.template.rest && !options.restDays?.includes(options.to)) return bad('invalid', 'rest-day');
  }
  const items = manualCandidates(history, calendar);
  const picked: ManualItem[] = [];
  for (const id of new Set(options.ids)) {
    const item = items.find(x => x.work.id === id);
    if (!item) return bad('invalid', 'item:' + id);
    if (item.locked === 'fixed') return bad('invalid', 'fixed:' + id);
    if (item.locked) return bad('conflict', 'running:' + id);
    picked.push(item);
  }
  const empty = (warnings: string[] = []): Result<ChangeSet> => ok({
    enrollmentId: calendar.enrollmentId, requestId: calendar.requestId, expectedVersion: calendar.expectedVersion,
    before: [], after: [], unplaced: clone(history.unplaced), warnings, moves: [],
  });
  if (!picked.length) return empty();
  const full = withHistory(history, calendar);
  const movers: Mover[] = picked.map(({ work: w }) => ({
    src: w, moved: remaining(w), keepRest: false, minutes: leftMinutes(w), reason: 'Học bù',
  }));
  const core: Core = {
    enrollmentId: calendar.enrollmentId, requestId: calendar.requestId, createdAt: calendar.today + 'T00:00:00.000Z',
    stored: storedMap(null, full), unplaced: history.unplaced, drafts: new Set(calendar.drafts.map(d => d.workId)),
    slots: buildSlots(full, { after: today, restDays: options.restDays, to: options.to }),
  };
  let r: Relocated;
  try { r = relocate(core, movers); } catch (e) {
    if (e instanceof Blocked) return bad('conflict', 'running:' + e.message);
    throw e;
  }
  const warnings: string[] = [];
  if (r.missing) warnings.push(missingText(r.missing));
  if (!r.moves.length) return empty(warnings);
  if (nearExam(r.placedDays, calendar.exam)) warnings.push('Có việc dời vào tuần sát ngày thi');
  return ok(toChange(calendar, r, warnings));
}

/**
 * The calendar sent with a write. A rest day keeps its capacity only when the learner opened it and the
 * change really moves work there; every other rest day is closed.
 */
export function manualOffered(calendar: Calendar, change: ChangeSet, opened: readonly Day[]): Calendar {
  const used = new Set(change.moves.map(m => m.to).filter((d): d is Day => !!d));
  return {
    ...calendar,
    days: calendar.days.map(d => (d.template.rest && !(opened.includes(d.template.day) && used.has(d.template.day))
      ? { ...d, capacity: 0 } : d)),
  };
}

// ---- undo -------------------------------------------------------------------------------

/**
 * Reverses an applied change. Work the apply split or deferred is put back as the row it was: the source
 * keeps its id, place in the day and target order, takes back the targets and minutes of its pieces,
 * and those pieces become deferred history. A source that changed since (finished, running) cannot be
 * merged, so its pieces go back as new pieces in its day. Each piece must still be exactly as the apply
 * left it. `current` is the stored state after the apply and `expectedVersion` the Enrollment version now.
 */
export function previewUndo(
  applied: ChangeSet, current: { snapshots: Snapshot[]; unplaced: Work[]; expectedVersion?: number }, requestId: string,
): Result<ChangeSet> {
  if (!requestId || !applied.moves.length) return bad('invalid', 'undo');
  const snaps = new Map(current.snapshots.map(s => [s.daily.day, clone(s)] as const));
  const before = new Map(current.snapshots.map(s => [s.daily.day, clone(s)] as const));
  const unplaced = clone(current.unplaced);
  const all = () => [...[...snaps.values()].flatMap(s => s.work), ...unplaced];
  const committed = new Map([...applied.after.flatMap(s => s.work), ...applied.unplaced].map(w => [w.id, w] as const));
  const original = new Map(applied.before.flatMap(s => s.work).map(w => [w.id, w] as const));
  const touched = new Set<Day>();
  const moves: ChangeSet['moves'] = [];
  const counters = new Map<string, number>();
  const groups = new Map<string, { parent: Work; kids: Work[] }>();
  for (const m of applied.moves) {
    const child = all().find(w => w.id === m.workId);
    const first = committed.get(m.workId);
    if (!first) return bad('invalid', 'applied');
    // Any change since the apply (progress, a new session, a version bump) makes the old plan stale.
    if (!child || stable(child) !== stable(first) || !['pending', 'blocked'].includes(child.status) || hasProgress(child)) {
      return bad('conflict', 'progress');
    }
    const parent = all().find(w => w.successorIds.includes(child.id));
    if (!parent) return bad('unavailable', 'origin');
    const group = groups.get(parent.id) ?? { parent, kids: [] };
    group.kids.push(child);
    groups.set(parent.id, group);
  }
  const dayOf = (id: string) => [...snaps.values()].find(s => s.work.some(w => w.id === id))?.daily.day ?? null;
  for (const { parent, kids } of groups.values()) {
    const home = dayOf(parent.id);
    const first = committed.get(parent.id);
    const ids = new Set(kids.map(k => k.id));
    // The source is merged only when it is exactly as the apply left it and every live piece goes back.
    // The store bumps the version of a source it changed, so only the content is compared.
    const merge = !!first && stable({ ...parent, version: 0 }) === stable({ ...first, version: 0 }) && !isFixed(parent) && !hasProgress(parent) &&
      (parent.status === 'deferred' || (['pending', 'blocked'].includes(parent.status) && !parent.resumeKey)) &&
      all().filter(w => parent.successorIds.includes(w.id) && isOpen(w)).every(w => ids.has(w.id));
    if (merge) {
      const pieces = kids.flatMap(k => k.targetIds);
      if (parent.status === 'deferred') {
        const was = original.get(parent.id);
        parent.status = was && ['pending', 'blocked'].includes(was.status) && !was.resumeKey ? was.status : kids[0].status;
      } else {
        const want = original.get(parent.id)?.targetIds ?? [];
        const have = new Set([...parent.targetIds, ...pieces]);
        parent.targetIds = want.length === have.size && want.every(t => have.has(t)) ? [...want] : [...parent.targetIds, ...pieces];
        parent.minutes += kids.reduce((n, k) => n + k.minutes, 0);
      }
      if (home) touched.add(home);
      for (const k of kids) {
        const at = dayOf(k.id);
        if (at) touched.add(at);
        k.status = 'deferred';
        moves.push({ workId: k.id, from: k.day, to: home, minutes: k.minutes, reason: 'Hoàn tác việc dời' });
      }
      continue;
    }
    const toPlan = home ? snaps.get(home) : undefined;
    for (const child of kids) {
      const n = (counters.get(child.originId) ?? 0) + 1;
      counters.set(child.originId, n);
      const { resumeKey, ...rest } = child;
      void resumeKey;
      const piece: Work = {
        ...clone(rest), id: child.originId + ':' + requestId + ':' + n, day: parent.day,
        targetIds: remaining(child), completedIds: [], exemptIds: [], successorIds: [], version: 1,
        status: child.status === 'blocked' ? 'blocked' : 'pending', reason: 'Hoàn tác việc dời',
      };
      // Backlog goes back to backlog; a planned day gets the piece back in that day.
      if (toPlan) {
        // Right after its source, so what waits for the words still comes after them.
        const at = toPlan.work.findIndex(w => w.id === parent.id) + 1 || toPlan.work.length;
        toPlan.work.splice(at, 0, piece);
        toPlan.daily.workIds.splice(at, 0, piece.id);
        touched.add(parent.day);
      } else unplaced.push(piece);
      const from = dayOf(child.id);
      if (from) touched.add(from);
      child.status = 'deferred';
      child.successorIds = [...child.successorIds, piece.id];
      moves.push({
        workId: piece.id, from: child.day, to: toPlan ? parent.day : null, minutes: piece.minutes,
        reason: piece.reason as string,
      });
    }
  }
  // A budget the move lowered comes back when nobody changed it since.
  for (const old of applied.before) {
    const now = snaps.get(old.daily.day);
    const then = applied.after.find(x => x.daily.day === old.daily.day);
    if (now && then && now.daily.budget === then.daily.budget && old.daily.budget !== then.daily.budget) {
      now.daily.budget = old.daily.budget;
      touched.add(old.daily.day);
    }
  }
  const days = [...touched].sort();
  return ok({
    enrollmentId: applied.enrollmentId, requestId, expectedVersion: current.expectedVersion ?? applied.expectedVersion,
    before: days.filter(d => before.has(d)).map(d => before.get(d)!), after: days.map(d => snaps.get(d)!),
    unplaced, warnings: [], moves, undoOf: applied.requestId,
  });
}

// ---- validation -------------------------------------------------------------------------

const IDENTITY = ['originId', 'enrollmentId', 'templateId', 'kind', 'mode', 'title', 'required', 'lesson', 'examId', 'originalDay'] as const;

function snapshotShape(s: Snapshot, enrollmentId: string): boolean {
  const { daily, work } = s;
  return daily.enrollmentId === enrollmentId && daily.workIds.length === work.length &&
    new Set(daily.workIds).size === work.length && work.every((w, i) => {
      const covered = [...w.completedIds, ...w.exemptIds];
      return w.id === daily.workIds[i] && w.enrollmentId === enrollmentId && w.day === daily.day &&
        new Set(w.targetIds).size === w.targetIds.length && new Set(covered).size === covered.length &&
        covered.every(id => w.targetIds.includes(id));
    });
}

type MergeKind = 'reopen' | 'grow' | 'close';

/**
 * How an undo may change one stored row without creating a new one: a deferred source reopens, a kept
 * source takes its targets and minutes back, or an unstarted piece becomes deferred. Nothing else moves.
 */
function mergeKind(p: Work, n: Work): MergeKind | null {
  const same = (extra: Partial<Work>) => stable({ ...n, ...extra }) === stable(p);
  const open = ['pending', 'blocked'];
  if (p.status === 'deferred') return open.includes(n.status) && same({ status: p.status }) ? 'reopen' : null;
  if (!open.includes(p.status) || p.resumeKey) return null;
  if (n.status === 'deferred') return same({ status: p.status }) ? 'close' : null;
  if (n.status !== p.status || n.targetIds.length <= p.targetIds.length || n.minutes <= p.minutes) return null;
  return same({ targetIds: p.targetIds, minutes: p.minutes }) ? 'grow' : null;
}

/** Checks that every reopened source takes back exactly the pieces that close, no more and no less. */
function mergedUndo(
  merged: { kind: MergeKind; p: { work: Work; day: Day | null }; n: { work: Work; day: Day | null } }[],
  prev: Map<string, { work: Work; day: Day | null }>, next: Map<string, { work: Work; day: Day | null }>,
  change: ChangeSet, calendar?: Calendar,
): string | null {
  const closed = new Map(merged.filter(x => x.kind === 'close').map(x => [x.p.work.id, x] as const));
  const claimed = new Set<string>();
  for (const src of merged) {
    if (src.kind === 'close') continue;
    const { p, n } = src;
    const kids = p.work.successorIds.map(id => prev.get(id)).filter((x): x is { work: Work; day: Day | null } => !!x && isOpen(x.work));
    if (!kids.length) return 'undo:' + p.work.id;
    if (src.kind === 'grow' && hasProgress(p.work)) return 'undo:' + p.work.id;
    let pieces = 0;
    let minutes = 0;
    const got: string[] = [];
    for (const k of kids) {
      const c = closed.get(k.work.id);
      if (!c || hasProgress(k.work) || isFixed(k.work) || k.work.resumeKey || calendar?.drafts.some(d => d.workId === k.work.id) ||
        k.work.successorIds.some(id => { const x = prev.get(id); return !x || isOpen(x.work); })) return 'undo:' + k.work.id;
      claimed.add(k.work.id);
      pieces += k.work.targetIds.length;
      minutes += k.work.minutes;
      got.push(...k.work.targetIds);
      const move = change.moves.find(m => m.workId === k.work.id);
      if (!move || move.from !== k.work.day || move.to !== n.day || move.minutes !== k.work.minutes || !move.reason) return 'move:' + k.work.id;
    }
    const gain = src.kind === 'grow' ? n.work.targetIds.length - p.work.targetIds.length : remaining(p.work).length;
    const have = new Set<string>(src.kind === 'grow' ? n.work.targetIds : remaining(p.work));
    if (gain !== pieces || got.some(t => !have.has(t)) || new Set(got).size !== got.length) return 'lost-target:' + p.work.id;
    if (leftMinutes(n.work) !== (src.kind === 'grow' ? leftMinutes(p.work) : 0) + minutes) return 'minutes:' + p.work.id;
    if (n.day !== p.day) return 'relocated:' + p.work.id;
  }
  // A piece that closes must go back into a source that reopens.
  for (const id of closed.keys()) if (!claimed.has(id) || !next.has(id)) return 'undo:' + id;
  return null;
}

/**
 * Business check before any write. Stale versions are `conflict`; everything that could lose,
 * duplicate or misplace work is `invalid`.
 *
 * Pass the current `calendar` to also check today, the exam day, rest days, running drafts and day
 * capacity with the same rules the preview used. Without it the history alone cannot know today.
 * The calendar must be the one read at write time, with `capacity` already including time the
 * learner agreed to add and 0 on rest days they did not open.
 */
export function validateMove(history: History, change: ChangeSet, calendar?: Calendar): Result<ChangeSet> {
  const e = history.enrollment;
  const reject = (detail: string) => bad('invalid', detail);
  if (change.enrollmentId !== e.id || !change.requestId) return reject('request');
  if (e.state !== 'active') return reject('state');
  if (e.version !== change.expectedVersion) return bad('conflict', 'enrollment');
  if (calendar && (calendar.enrollmentId !== e.id)) return reject('calendar');
  if (change.undoOf !== undefined && (typeof change.undoOf !== 'string' || !change.undoOf)) return reject('undo');
  if (!Array.isArray(change.before) || !Array.isArray(change.after) || !Array.isArray(change.unplaced) ||
    !Array.isArray(change.moves)) return reject('shape');

  const stored = new Map(history.snapshots.map(s => [s.daily.day, s] as const));
  const afterDays = new Set(change.after.map(s => s.daily.day));
  if (!afterDays.size || afterDays.size !== change.after.length) return reject('days');
  const beforeDays = new Set(change.before.map(s => s.daily.day));
  if (beforeDays.size !== change.before.length || [...beforeDays].some(d => !afterDays.has(d))) return reject('days');
  for (const s of change.before) if (stable(stored.get(s.daily.day)) !== stable(s)) return bad('conflict', 'stale-day');
  for (const s of change.after) {
    if (!validDay(s.daily.day) || 'unplaced' in s || !snapshotShape(s, e.id)) return reject('snapshot');
    if (!beforeDays.has(s.daily.day) && stored.has(s.daily.day)) return bad('conflict', 'stale-day');
    if (s.daily.day < e.start || s.daily.day >= e.exam) return reject('day-range');
    const old = stored.get(s.daily.day);
    if (old && (s.daily.version !== old.daily.version || s.daily.originalMinutes !== old.daily.originalMinutes ||
      s.daily.createdAt !== old.daily.createdAt)) return reject('daily');
  }
  if (change.unplaced.some(w => w.enrollmentId !== e.id)) return reject('unplaced');

  type Loc = { work: Work; day: Day | null; index: number };
  const prev = new Map<string, Loc>();
  for (const s of history.snapshots) s.work.forEach((w, index) => prev.set(w.id, { work: w, day: s.daily.day, index }));
  history.unplaced.forEach((w, index) => prev.set(w.id, { work: w, day: null, index }));
  const entries: Loc[] = [];
  const merged = new Map(stored);
  for (const s of change.after) merged.set(s.daily.day, s);
  for (const [day, s] of merged) s.work.forEach((w, index) => entries.push({ work: w, day, index }));
  change.unplaced.forEach((w, index) => entries.push({ work: w, day: null, index }));
  const next = new Map(entries.map(x => [x.work.id, x] as const));
  if (next.size !== entries.length) return reject('duplicate-id');

  // Every earlier work survives in the same place with the same history.
  const changed: Work[] = [];
  const joins: { kind: MergeKind; p: Loc; n: Loc }[] = [];
  for (const [id, p] of prev) {
    const n = next.get(id);
    if (!n) return reject('lost:' + id);
    if ((p.day === null) !== (n.day === null) || (p.day !== null && p.day !== n.day)) return reject('relocated:' + id);
    if (n.work.day !== p.work.day || n.work.version !== p.work.version) {
      return n.work.version !== p.work.version ? bad('conflict', 'stale-work') : reject('day:' + id);
    }
    for (const key of IDENTITY) if (stable(n.work[key]) !== stable(p.work[key])) return reject('identity:' + id);
    if (stable(n.work.completedIds) !== stable(p.work.completedIds) ||
      stable(n.work.exemptIds) !== stable(p.work.exemptIds) || stable(n.work.dependsOn) !== stable(p.work.dependsOn)) {
      return reject('progress:' + id);
    }
    const kind = change.undoOf ? mergeKind(p.work, n.work) : null;
    if (kind) {
      if (p.work.status !== 'deferred' && ((calendar?.drafts.some(d => d.workId === id)) || p.work.resumeKey)) return reject('running:' + id);
      joins.push({ kind, p, n });
      continue;
    }
    const pt = new Set(p.work.targetIds);
    if (!n.work.targetIds.every(t => pt.has(t))) return reject('targets:' + id);
    if (stable(n.work) === stable(p.work)) continue;
    const w = p.work;
    if (!isOpen(w) || isFixed(w)) return reject('immutable:' + id);
    if ((w.status === 'active' && w.resumeKey) || calendar?.drafts.some(d => d.workId === id)) return reject('running:' + id);
    if (n.work.status !== w.status && n.work.status !== 'deferred') return reject('status:' + id);
    const rest = { ...n.work, status: w.status, targetIds: w.targetIds, successorIds: w.successorIds, minutes: w.minutes, reason: w.reason };
    if (stable(rest) !== stable(w)) return reject('fields:' + id);
    if (n.work.successorIds.length <= w.successorIds.length ||
      !w.successorIds.every((s, i) => n.work.successorIds[i] === s)) return reject('successors:' + id);
    changed.push(n.work);
  }

  // Each new work is a child of exactly one changed parent and has exactly one move row.
  const children = [...next.values()].filter(x => !prev.has(x.work.id));
  const closing = new Map(joins.filter(x => x.kind === 'close').map(x => [x.p.work.id, x] as const));
  if (children.length + closing.size !== change.moves.length || new Set(change.moves.map(m => m.workId)).size !== change.moves.length) {
    return reject('moves');
  }
  const mergeFail = mergedUndo(joins, prev, next, change, calendar);
  if (mergeFail) return reject(mergeFail);
  const childOf = new Map<string, Work>();
  for (const parent of changed) {
    const old = prev.get(parent.id)!.work;
    for (const id of parent.successorIds.slice(old.successorIds.length)) {
      if (!next.has(id) || prev.has(id) || childOf.has(id)) return reject('successor:' + id);
      childOf.set(id, old);
    }
  }
  const predecessor = (w: Work) => [...prev.values()].find(x => x.work.successorIds.includes(w.id))?.work;
  const ancestorDays = (w: Work): Day[] => {
    const days: Day[] = [];
    for (let up = predecessor(w); up && days.length < 1000; up = predecessor(up)) days.push(up.day);
    return days;
  };
  const covered = new Map<string, Set<string>>();
  for (const { work: c } of children) {
    const parent = childOf.get(c.id);
    const move = change.moves.find(m => m.workId === c.id);
    if (!parent || !move) return reject('orphan:' + c.id);
    if (!Number.isInteger(c.minutes) || c.minutes < 0) return reject('minutes:' + c.id);
    const room = new Set(remaining(parent));
    for (const key of IDENTITY) if (stable(c[key]) !== stable(parent[key])) return reject('identity:' + c.id);
    if (c.completedIds.length || c.exemptIds.length || c.successorIds.length || !['pending', 'blocked'].includes(c.status) ||
      !c.targetIds.every(t => room.has(t)) || stable(c.dependsOn) !== stable(parent.dependsOn)) return reject('child:' + c.id);
    const seen = covered.get(parent.id) ?? new Set<string>();
    for (const t of c.targetIds) { if (seen.has(t)) return reject('duplicate-target:' + t); seen.add(t); }
    covered.set(parent.id, seen);
    const here = next.get(c.id)!.day;
    if (move.from !== parent.day || move.to !== here || move.minutes !== c.minutes || !move.reason) return reject('move:' + c.id);
    if (here !== null) {
      if (here !== c.day) return reject('child-day:' + c.id);
      if (here < e.start || here >= e.exam) return reject('exam-day:' + c.id);
      if (calendar && !change.undoOf && (here <= calendar.today || here >= calendar.exam)) return reject('past-day:' + c.id);
      if (change.undoOf) {
        if (hasProgress(parent) || !['pending', 'blocked'].includes(parent.status) || !ancestorDays(parent).includes(here)) return reject('undo:' + c.id);
      } else if (here <= parent.day) return reject('direction:' + c.id);
    } else if (change.undoOf) {
      // Back to the backlog only when the work it came from was backlog too.
      const up = predecessor(parent);
      if (!up || prev.get(up.id)!.day !== null || hasProgress(parent)) return reject('undo:' + c.id);
    }
  }
  // Moved work keeps every target exactly once; whole or partial moves leave no gap.
  for (const parent of changed) {
    const old = prev.get(parent.id)!.work;
    const moved = covered.get(parent.id) ?? new Set<string>();
    const kept = new Set(parent.status === 'deferred' ? [...parent.completedIds, ...parent.exemptIds] : parent.targetIds);
    const need = remaining(old);
    if (!old.targetIds.length ? moved.size !== 0 : need.some(t => !kept.has(t) && !moved.has(t))) return reject('lost-target:' + parent.id);
    if ([...moved].some(t => kept.has(t) && !new Set([...old.completedIds, ...old.exemptIds]).has(t))) return reject('duplicate-target:' + parent.id);
    if (!parent.successorIds.some(id => childOf.has(id))) return reject('no-child:' + parent.id);
    // Time owed is split, never invented or lost; a unit with no targets has exactly one piece.
    const kids = children.map(x => x.work).filter(k => childOf.get(k.id) === old);
    if (leftMinutes(parent) + kids.reduce((n, k) => n + k.minutes, 0) !== leftMinutes(old)) return reject('minutes:' + parent.id);
    if (!remaining(old).length ? kids.length !== 1 || kids[0].targetIds.length > 0
      : kids.some(k => !k.targetIds.length) || (old.mode !== 'vocab' && kids.length !== 1)) return reject('children:' + parent.id);
  }
  if (calendar && !change.undoOf) {
    const load = new Map<Day, number>();
    for (const c of children) if (c.day) load.set(c.day, (load.get(c.day) ?? 0) + c.work.minutes);
    for (const [day, minutes] of load) {
      const entry = calendar.days.find(d => d.template.day === day);
      if (!entry) return reject('calendar-day:' + day);
      if (entry.template.rest && entry.capacity <= 0) return reject('rest-day:' + day);
      if (minutes > slotFree(entry.snapshot, entry.capacity, entry.template.totalMinutes)) return reject('capacity:' + day);
    }
  }
  // A target belongs to one piece per origin.
  const owner = new Set<string>();
  for (const { work: w } of next.values()) {
    const owned = w.status === 'deferred' ? [...w.completedIds, ...w.exemptIds] : w.targetIds;
    for (const t of owned) {
      const key = stable([w.originId, t]);
      if (owner.has(key)) return reject('duplicate-target:' + t);
      owner.add(key);
    }
  }
  // Graphs must be acyclic, and no piece may sit before what it depends on.
  const state = new Map<string, number>();
  const cyclic = (id: string, edges: (w: Work) => string[]): boolean => {
    const s = state.get(id);
    if (s === 1) return true;
    if (s === 2) return false;
    state.set(id, 1);
    const w = next.get(id)?.work;
    const loops = !!w && edges(w).some(x => next.has(x) && cyclic(x, edges));
    state.set(id, 2);
    return loops;
  };
  for (const id of next.keys()) if (cyclic(id, w => w.successorIds)) return reject('cycle');
  state.clear();
  for (const id of next.keys()) if (cyclic(id, w => w.dependsOn)) return reject('cycle');
  const pieces = (id: string, seen = new Set<string>()): Loc[] => {
    const x = next.get(id);
    if (!x || seen.has(id)) return [];
    seen.add(id);
    return [...(x.work.status === 'deferred' ? [] : [x]), ...x.work.successorIds.flatMap(s => pieces(s, seen))];
  };
  for (const { work: w, day, index } of next.values()) {
    if (!isOpen(w)) continue;
    for (const dep of w.dependsOn) {
      for (const piece of pieces(dep)) {
        if (day === null) continue;
        if (piece.day === null) return reject('dependency:' + w.id);
        if (piece.day > day || (piece.day === day && piece.index >= index)) return reject('dependency:' + w.id);
      }
    }
  }
  return ok(change);
}

// ---- reading a change for display --------------------------------------------------------

export type ChangeView = {
  /** Open work left today with the minutes it still needs. */
  kept: { work: Work; left: number }[];
  moved: (ChangeSet['moves'][number] & { title: string })[];
  unplaced: (ChangeSet['moves'][number] & { title: string })[];
  beforeMinutes: number;
  afterMinutes: number;
  over: number;
  nearExam: boolean;
};

/**
 * Three groups for the confirmation sheet: today, other days, no place yet. `source` is today's
 * stored day, used when the change touches nothing.
 */
export function describeChange(change: ChangeSet, day: Day, budget: number, exam: Day, source?: Snapshot): ChangeView {
  const todayBefore = change.before.find(s => s.daily.day === day) ?? source;
  const todayAfter = change.after.find(s => s.daily.day === day) ?? source;
  const rows = [...change.after.flatMap(s => s.work), ...change.unplaced];
  const title = (id: string) => rows.find(w => w.id === id)?.title ?? '';
  const withTitle = (m: ChangeSet['moves'][number]) => ({ ...m, title: title(m.workId) });
  const kept = (todayAfter?.work ?? []).filter(isOpen).map(work => ({ work, left: leftMinutes(work) }));
  const afterMinutes = kept.reduce((n, k) => n + k.left, 0);
  const placed = change.moves.filter(m => m.to);
  return {
    kept,
    moved: placed.map(withTitle),
    unplaced: change.moves.filter(m => !m.to).map(withTitle),
    beforeMinutes: (todayBefore?.work ?? []).reduce((n, w) => n + leftMinutes(w), 0),
    afterMinutes, over: Math.max(0, afterMinutes - budget),
    nearExam: nearExam(placed.map(m => m.to as Day), exam),
  };
}
