import Dexie, { type Transaction } from 'dexie';
import {
  db as appDb, type AppDatabase, type RoadmapRequestRow, type RoadmapDayRow, type RoadmapEnrollmentRow, type RoadmapEvidenceRow,
} from './db.ts';
import { DEFAULT_SETTINGS } from './roadmap-contract.ts';
import type {
  Assessment, ChangeSet, ChangeSignal, Enrollment, Evidence, EvidenceRequest, Failure, History, RecordEvidenceInTransaction,
  Request, Result, RoadmapEngines, RoadmapStore, Settings, Snapshot, VersionedRequest, Work,
} from './roadmap-contract.ts';

export interface DexieRoadmapStore extends RoadmapStore {
  recordEvidenceInTransaction: RecordEvidenceInTransaction<Transaction>;
}
export type RoadmapStoreOptions = {
  composeDay: RoadmapEngines['composeDay'];
  validateMove?: RoadmapEngines['validateMove'];
  now?: () => Date;
  database?: AppDatabase;
};
export type RoadmapBackup = { version: 1; histories: History[] };
type Changes = Partial<Settings & { state: Enrollment['state'] }>;

const success = <T>(value: T): Result<T> => ({ ok: true, value });
const storage: Failure = { ok: false, code: 'storage' };

// Thrown inside a transaction so Dexie aborts it; mapped back to a Failure only outside.
class Reject extends Error {
  readonly failure: Failure;
  constructor(code: Failure['code'], detail?: string) {
    super(code);
    this.failure = detail ? { ok: false, code, detail } : { ok: false, code };
  }
}
function fail(code: Failure['code'], detail?: string): never {
  throw new Reject(code, detail);
}

function fingerprint(value: unknown) {
  return JSON.stringify(value, (_, v: unknown) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    return Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  });
}

// One bus per database: stores in this page share it, and a BroadcastChannel relays committed
// signals to other tabs on the same database (a channel never echoes to itself).
type Bus = { listeners: Set<(signal: ChangeSignal) => void>; channel: BroadcastChannel | null };
const buses = new Map<string, Bus>();
function deliver(bus: Bus, signal: ChangeSignal) {
  for (const listener of [...bus.listeners]) {
    try { listener(structuredClone(signal)); }
    catch { /* An observer cannot roll back a committed write. */ }
  }
}
function busFor(name: string): Bus {
  let bus = buses.get(name);
  if (!bus) {
    bus = { listeners: new Set(), channel: null };
    const created = bus;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        created.channel = new BroadcastChannel('maipace-roadmap:' + name);
        created.channel.onmessage = event => deliver(created, event.data as ChangeSignal);
        // Node keeps the process alive for an open channel; browsers have no unref.
        (created.channel as { unref?: () => void }).unref?.();
      }
    } catch { created.channel = null; }
    buses.set(name, bus);
  }
  return bus;
}
function publish(name: string, signal: ChangeSignal) {
  const bus = busFor(name);
  deliver(bus, signal);
  try { bus.channel?.postMessage(signal); }
  catch { /* A closed channel only loses the cross-tab hint; data is already committed. */ }
}
export const announceRoadmapReset = (d: AppDatabase = appDb) => publish(d.name, { reset: true });

export const roadmapTables = (d: AppDatabase = appDb) => [
  d.roadmapEnrollments, d.roadmapDays, d.roadmapWork, d.roadmapUnplaced,
  d.roadmapEvidence, d.roadmapAssessments, d.roadmapRequests,
];
// Study data W7 may write together with roadmap evidence, drafts included.
const studyTables = (d: AppDatabase) => [
  d.reviewItems, d.pendingSync, d.practiceSessions, d.answerHistory,
  d.dictationSessions, d.translationSessions, d.comprehensionSessions, d.readingSessions,
];

function validSettings(settings: Settings) {
  return [settings.dailyWordCap, settings.weekdayMinutes, settings.saturdayMinutes]
    .every(n => Number.isSafeInteger(n) && n > 0);
}

function validSnapshot(snapshot: Snapshot, enrollmentId: string) {
  const { daily, work } = snapshot;
  return daily.enrollmentId === enrollmentId && daily.workIds.length === work.length &&
    new Set(daily.workIds).size === work.length && work.every((w, i) => {
      const covered = [...w.completedIds, ...w.exemptIds];
      return w.id === daily.workIds[i] && w.enrollmentId === enrollmentId && w.day === daily.day &&
        new Set(w.targetIds).size === w.targetIds.length && new Set(covered).size === covered.length &&
        covered.every(id => w.targetIds.includes(id));
    });
}

const inventory = (h: History) => [...h.snapshots.flatMap(s => s.work), ...h.unplaced];

function validInventory(h: History) {
  const all = inventory(h);
  const ids = new Set(all.map(w => w.id));
  const targets = new Set<string>();
  if (ids.size !== all.length) return false;
  for (const w of all) {
    if (w.enrollmentId !== h.enrollment.id || w.successorIds.some(id => !ids.has(id))) return false;
    const covered = [...w.completedIds, ...w.exemptIds];
    if (new Set(covered).size !== covered.length || covered.some(t => !w.targetIds.includes(t))) return false;
    const owned = w.status === 'deferred' ? covered : w.targetIds;
    for (const target of owned) {
      const key = JSON.stringify([w.originId, target]);
      if (targets.has(key)) return false;
      targets.add(key);
    }
  }
  return true;
}

// Deferred rows keep lineage, but only the completed/exempt portion belongs to them.
function preserved(previous: Work[], next: Work[]) {
  const byId = new Map(next.map(w => [w.id, w]));
  const coverage = (rows: Work[]) => rows.flatMap(w => {
    const ids = w.status === 'deferred' ? [...w.completedIds, ...w.exemptIds] : w.targetIds;
    return ids.map(id => JSON.stringify([w.originId, id]));
  }).sort();
  return previous.every(w => {
    const kept = byId.get(w.id);
    return kept && kept.originId === w.originId &&
      fingerprint(kept.completedIds) === fingerprint(w.completedIds) &&
      fingerprint(kept.exemptIds) === fingerprint(w.exemptIds);
  }) && fingerprint(coverage(previous)) === fingerprint(coverage(next));
}

// Local calendar day in the enrollment zone, never a UTC slice.
function dayIn(zone: string, at: Date): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
  } catch {
    return fail('invalid', 'zone');
  }
}

// ---- rows <-> domain objects -------------------------------------------------------------

function enrollmentOf(row: RoadmapEnrollmentRow): Enrollment {
  const { seq, ...e } = row;
  void seq;
  // Rows saved before the duration settings existed read as the defaults.
  return {
    ...e,
    dailyWordCap: e.dailyWordCap ?? DEFAULT_SETTINGS.dailyWordCap,
    weekdayMinutes: e.weekdayMinutes ?? DEFAULT_SETTINGS.weekdayMinutes,
    saturdayMinutes: e.saturdayMinutes ?? DEFAULT_SETTINGS.saturdayMinutes,
  };
}

function dayRow(snapshot: Snapshot): RoadmapDayRow {
  const { work, ...rest } = snapshot;
  void work;
  return { ...rest, enrollmentId: snapshot.daily.enrollmentId, day: snapshot.daily.day };
}

function evidenceOf(row: RoadmapEvidenceRow): Evidence {
  const { enrollmentId, seq, ...event } = row;
  void enrollmentId; void seq;
  return event;
}

const bySeq = <T extends { seq: number }>(rows: T[]) => rows.sort((a, b) => a.seq - b.seq);
const range = (id: string) => [[id, Dexie.minKey], [id, Dexie.maxKey]] as const;

async function currentRow(d: AppDatabase) {
  const rows = await d.roadmapEnrollments.toArray();
  // An enrollment still in progress wins over finished ones, whatever order they were added in.
  const open = rows.filter(row => row.state !== 'ended');
  return (open.length ? open : rows)
    .reduce<RoadmapEnrollmentRow | undefined>((best, row) => !best || row.seq > best.seq ? row : best, undefined);
}

async function readSnapshot(d: AppDatabase, enrollmentId: string, day: string): Promise<Snapshot | null> {
  const row = await d.roadmapDays.get([enrollmentId, day]);
  if (!row) return null;
  const { enrollmentId: owner, day: key, ...rest } = row;
  void owner; void key;
  const rows = await d.roadmapWork.where('[enrollmentId+day]').equals([enrollmentId, day]).toArray();
  const byId = new Map(rows.map(w => [w.id, w]));
  const work = rest.daily.workIds.map(id => {
    const w = byId.get(id);
    if (!w) throw new Error('Roadmap day references a missing work row');
    return w;
  });
  return { ...rest, work };
}

async function readHistory(d: AppDatabase, row: RoadmapEnrollmentRow): Promise<History> {
  const id = row.id;
  const [days, works, unplaced, evidence, assessments] = await Promise.all([
    d.roadmapDays.where('[enrollmentId+day]').between(...range(id)).toArray(),
    d.roadmapWork.where('[enrollmentId+day]').between(...range(id)).toArray(),
    d.roadmapUnplaced.where('enrollmentId').equals(id).toArray(),
    d.roadmapEvidence.where('enrollmentId').equals(id).toArray(),
    d.roadmapAssessments.where('[enrollmentId+week]').between(...range(id)).toArray(),
  ]);
  const byDay = new Map<string, Work[]>();
  for (const w of works) byDay.set(w.day, [...(byDay.get(w.day) ?? []), w]);
  const snapshots = days.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0).map(({ enrollmentId, day, ...rest }) => {
    void enrollmentId;
    const rows = new Map((byDay.get(day) ?? []).map(w => [w.id, w]));
    const work = rest.daily.workIds.map(workId => {
      const w = rows.get(workId);
      if (!w) throw new Error('Roadmap day references a missing work row');
      return w;
    });
    return { ...rest, work };
  });
  return {
    enrollment: enrollmentOf(row), snapshots,
    evidence: bySeq(evidence).map(evidenceOf),
    assessments: bySeq(assessments).map(({ seq, ...a }) => { void seq; return a as Assessment; }),
    unplaced: bySeq(unplaced).map(({ seq, ...w }) => { void seq; return w; }),
  };
}

const putUnplaced = (d: AppDatabase, list: Work[], from = 0) =>
  d.roadmapUnplaced.bulkAdd(list.map((w, i) => ({ ...w, seq: from + i })));

async function writeHistory(d: AppDatabase, h: History) {
  const id = h.enrollment.id;
  await d.roadmapEnrollments.add({ ...h.enrollment, seq: (await d.roadmapEnrollments.count()) + 1 });
  await d.roadmapDays.bulkAdd(h.snapshots.map(dayRow));
  await d.roadmapWork.bulkAdd(h.snapshots.flatMap(s => s.work));
  await putUnplaced(d, h.unplaced);
  const evidenceBase = await d.roadmapEvidence.count();
  await d.roadmapEvidence.bulkAdd(h.evidence.map((e, i) => ({ ...e, enrollmentId: id, seq: evidenceBase + i + 1 })));
  const assessmentBase = await d.roadmapAssessments.count();
  await d.roadmapAssessments.bulkAdd(h.assessments.map((a, i) => ({ ...a, seq: assessmentBase + i + 1 })));
}

// ---- backup, restore, reset --------------------------------------------------------------

export async function readRoadmapHistories(d: AppDatabase = appDb): Promise<History[]> {
  return d.transaction('r', roadmapTables(d), async () => {
    const rows = bySeq(await d.roadmapEnrollments.toArray());
    return Promise.all(rows.map(row => readHistory(d, row)));
  });
}

// Replay results are local bookkeeping and are deliberately not part of a backup.
export async function clearRoadmap(d: AppDatabase = appDb) {
  for (const table of roadmapTables(d)) await table.clear();
}

/** Call inside a transaction that includes roadmapTables(). Histories must come from validateRoadmapBackup. */
export async function replaceRoadmap(histories: History[], d: AppDatabase = appDb) {
  await clearRoadmap(d);
  for (const h of histories) await writeHistory(d, h);
}

/** Adds histories that do not collide with local data and would not create a second open enrollment. */
export async function mergeRoadmap(histories: History[], d: AppDatabase = appDb) {
  const local = await d.roadmapEnrollments.toArray();
  const taken = {
    work: new Set([...(await d.roadmapWork.toCollection().primaryKeys()), ...(await d.roadmapUnplaced.toCollection().primaryKeys())]),
    evidence: new Set(await d.roadmapEvidence.toCollection().primaryKeys()),
    assessment: new Set(await d.roadmapAssessments.toCollection().primaryKeys()),
  };
  const enrollments = new Set(local.map(e => e.id));
  let open = local.some(e => e.state !== 'ended');
  let added = 0;
  for (const h of histories) {
    const workIds = inventory(h).map(w => w.id);
    const clash = enrollments.has(h.enrollment.id) || (open && h.enrollment.state !== 'ended') ||
      workIds.some(id => taken.work.has(id)) || h.evidence.some(e => taken.evidence.has(e.id)) ||
      h.assessments.some(a => taken.assessment.has(a.id));
    if (clash) continue;
    await writeHistory(d, h);
    enrollments.add(h.enrollment.id);
    workIds.forEach(id => taken.work.add(id));
    h.evidence.forEach(e => taken.evidence.add(e.id));
    h.assessments.forEach(a => taken.assessment.add(a.id));
    open ||= h.enrollment.state !== 'ended';
    added++;
  }
  return { added, skipped: histories.length - added };
}

const MODES = ['due', 'vocab', 'manual', 'checklist', 'mock', 'linked'];
const STATUSES = ['pending', 'active', 'done', 'deferred', 'skipped', 'blocked'];
const SOURCES = ['recall', 'session', 'manual', 'assessment', 'exemption', 'undo'];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isVersion = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 1;
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string');

function isWork(v: unknown): v is Work {
  return isObj(v) && [v.id, v.originId, v.enrollmentId, v.templateId].every(isText) &&
    isDay(v.day) && isDay(v.originalDay) && typeof v.kind === 'string' && typeof v.title === 'string' &&
    MODES.includes(v.mode as string) && STATUSES.includes(v.status as string) &&
    (v.lesson === null || typeof v.lesson === 'number') && typeof v.required === 'boolean' && isCount(v.minutes) &&
    [v.targetIds, v.completedIds, v.exemptIds, v.dependsOn, v.successorIds].every(isTexts) && isVersion(v.version);
}
function isSnapshot(v: unknown): v is Snapshot {
  if (!isObj(v) || !isObj(v.daily) || !Array.isArray(v.work) || !isCount(v.outstandingDue)) return false;
  const d = v.daily;
  return isText(d.enrollmentId) && isDay(d.day) && isVersion(d.version) && isCount(d.budget) &&
    isCount(d.originalMinutes) && isTexts(d.workIds) && typeof d.createdAt === 'string' && v.work.every(isWork);
}
function isEvidence(v: unknown): v is Evidence {
  return isObj(v) && isText(v.id) && isText(v.workId) && typeof v.at === 'string' && !Number.isNaN(Date.parse(v.at)) &&
    SOURCES.includes(v.source as string) && isTexts(v.targetIds) && (v.reverses === undefined || isText(v.reverses));
}
const CRITERIA = ['dialogue', 'grammar', 'recall', 'kanji', 'listening', 'speaking'];
const maybeNumber = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v));
function isPayload(type: unknown, p: unknown): boolean {
  if (!isObj(p)) return false;
  if (type === 'exam') return ['pending', 'attended', 'absent'].includes(p.attendance as string);
  if (type === 'checklist') {
    return typeof p.complete === 'boolean' && typeof p.confirmed === 'boolean' && Array.isArray(p.items) &&
      p.items.every(i => isObj(i) && CRITERIA.includes(i.id as string) &&
        ['unchecked', 'passed', 'review'].includes(i.status as string) && typeof i.note === 'string' && isTexts(i.targetIds) &&
        (i.recall === undefined || (isObj(i.recall) && isCount(i.recall.correct) && isCount(i.recall.total))));
  }
  if (type !== 'mock') return false;
  return isText(p.examId) && isDay(p.originalDay) && Number.isInteger(p.attempt) && (p.attempt as number) >= 1 &&
    typeof p.name === 'string' && ['N5', 'N4'].includes(p.level as string) && typeof p.scope === 'string' &&
    (p.takenOn === null || isDay(p.takenOn)) && ['correct', 'points'].includes(p.scoring as string) &&
    typeof p.reviewed === 'boolean' && ['draft', 'partial', 'complete', 'absent'].includes(p.status as string) &&
    Array.isArray(p.sections) && p.sections.every(x => isObj(x) && typeof x.name === 'string' && maybeNumber(x.score) &&
      maybeNumber(x.maximum) && maybeNumber(x.minutes) && typeof x.note === 'string') &&
    Array.isArray(p.mistakes) && p.mistakes.every(x => isObj(x) && typeof x.question === 'string' &&
      ['vocab', 'kanji', 'grammar', 'reading', 'listening'].includes(x.group as string) && typeof x.cause === 'string' &&
      typeof x.note === 'string' && (x.targetId === undefined || typeof x.targetId === 'string'));
}
function isAssessment(v: unknown): v is Assessment {
  return isObj(v) && isText(v.id) && isText(v.enrollmentId) && Number.isInteger(v.week) && isVersion(v.version) &&
    typeof v.updatedAt === 'string' && isPayload(v.type, v.payload);
}
function parseEnrollment(v: unknown): Enrollment | null {
  if (!isObj(v) || ![v.id, v.planId, v.revision, v.zone].every(isText) || !isDay(v.start) || !isDay(v.exam) ||
    typeof v.tentative !== 'boolean' || !['active', 'paused', 'ended'].includes(v.state as string) || !isVersion(v.version)) return null;
  const e = { ...DEFAULT_SETTINGS, ...v } as unknown as Enrollment;
  return validSettings(e) ? e : null;
}

// Walks evidence in stored order: a target must belong to its work, and an undo must reverse an earlier,
// still-effective, non-undo event of the same work with the same targets.
function evidenceChainOk(events: Evidence[], works: Map<string, Work>) {
  const seen = new Map<string, Evidence>();
  const reversed = new Set<string>();
  for (const e of events) {
    const w = works.get(e.workId);
    if (!w || e.targetIds.some(t => !w.targetIds.includes(t))) return false;
    if (e.source === 'undo') {
      const target = e.reverses === undefined ? undefined : seen.get(e.reverses);
      if (!target || target.workId !== e.workId || target.source === 'undo' || reversed.has(target.id) ||
        fingerprint([...e.targetIds].sort()) !== fingerprint([...target.targetIds].sort())) return false;
      reversed.add(target.id);
    } else if (e.reverses !== undefined || (e.source === 'manual' && e.targetIds.length && w.mode !== 'linked')) return false;
    seen.set(e.id, e);
  }
  return true;
}

function hasCycle(works: Work[]) {
  const next = new Map(works.map(w => [w.id, w.successorIds]));
  const state = new Map<string, 1 | 2>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 2) return false;
    if (state.get(id) === 1) return true;
    state.set(id, 1);
    if ((next.get(id) ?? []).some(visit)) return true;
    state.set(id, 2);
    return false;
  };
  return works.some(w => visit(w.id));
}

/** Checks shape, references, duplicate IDs and successor loops before any local data is replaced. */
export function validateRoadmapBackup(raw: unknown): { ok: true; histories: History[] } | { ok: false; detail: string } {
  const bad = (detail: string) => ({ ok: false as const, detail });
  if (!isObj(raw) || raw.version !== 1 || !Array.isArray(raw.histories)) return bad('Định dạng Lộ trình không hợp lệ.');
  const seen = { enrollment: new Set<string>(), work: new Set<string>(), evidence: new Set<string>(), assessment: new Set<string>() };
  const histories: History[] = [];
  let open = 0;
  for (const item of structuredClone(raw.histories) as unknown[]) {
    if (!isObj(item) || !Array.isArray(item.snapshots) || !Array.isArray(item.evidence) ||
      !Array.isArray(item.assessments) || !Array.isArray(item.unplaced)) return bad('Một lần tham gia Lộ trình bị thiếu dữ liệu.');
    const enrollment = parseEnrollment(item.enrollment);
    if (!enrollment || !item.snapshots.every(isSnapshot) || !item.evidence.every(isEvidence) ||
      !item.assessments.every(isAssessment) || !item.unplaced.every(isWork)) return bad('Dữ liệu Lộ trình sai định dạng.');
    const h: History = { enrollment, snapshots: item.snapshots, evidence: item.evidence, assessments: item.assessments, unplaced: item.unplaced };
    const works = inventory(h);
    const ids = new Set(works.map(w => w.id));
    const days = h.snapshots.map(s => s.daily.day);
    if (seen.enrollment.has(enrollment.id)) return bad('Trùng mã lần tham gia.');
    seen.enrollment.add(enrollment.id);
    if (enrollment.state !== 'ended' && ++open > 1) return bad('Có nhiều hơn một lần tham gia đang hoạt động.');
    if (new Set(days).size !== days.length || !h.snapshots.every(s => validSnapshot(s, enrollment.id)) ||
      h.snapshots.some(s => s.work.some(w => w.day !== s.daily.day))) return bad('Ngày đã giao không khớp việc.');
    if (!validInventory(h)) return bad('Việc hoặc mục tiêu bị trùng hay tham chiếu sai.');
    if (works.some(w => !ids.has(w.originId)) || hasCycle(works)) return bad('Việc gốc hoặc việc con bị lặp hay mất.');
    if (works.some(w => seen.work.has(w.id))) return bad('Trùng mã việc giữa các lần tham gia.');
    ids.forEach(id => seen.work.add(id));
    const evidenceIds = new Set(h.evidence.map(e => e.id));
    if (evidenceIds.size !== h.evidence.length || h.evidence.some(e => seen.evidence.has(e.id) || !ids.has(e.workId))) {
      return bad('Bằng chứng trùng mã hoặc trỏ tới việc không có.');
    }
    if (!evidenceChainOk(h.evidence, new Map(works.map(w => [w.id, w])))) return bad('Bằng chứng hoặc hoàn tác không khớp việc.');
    evidenceIds.forEach(id => seen.evidence.add(id));
    if (new Set(h.assessments.map(a => a.id)).size !== h.assessments.length ||
      h.assessments.some(a => a.enrollmentId !== enrollment.id || seen.assessment.has(a.id))) return bad('Đánh giá trùng mã hoặc sai chủ sở hữu.');
    h.assessments.forEach(a => seen.assessment.add(a.id));
    histories.push(h);
  }
  return { ok: true, histories };
}

// ---- store -------------------------------------------------------------------------------

const settled = (w: Work) => w.status === 'done' || w.status === 'skipped';
// W2 words a prerequisite wait as "Sau khi ..."; any other blocked reason (missing material) is not ours to lift.
const waitsOnDependency = (w: Work) => w.dependsOn.length > 0 && (!w.reason || w.reason.startsWith('Sau khi'));

/**
 * Opening a reserved day may add work from that day's own plan, so new origins are free. Every origin that
 * already existed must keep exactly the same (origin, target) multiset and the same completed/exempt rows:
 * no target lost, none counted twice, none handed to a different piece's progress.
 */
function preservedOnOpen(previous: Work[], next: Work[]) {
  const owned = (rows: Work[]) => {
    const map = new Map<string, string[]>();
    for (const w of rows) {
      const ids = w.status === 'deferred' ? [...w.completedIds, ...w.exemptIds] : w.targetIds;
      map.set(w.originId, [...(map.get(w.originId) ?? []), ...ids]);
    }
    for (const ids of map.values()) ids.sort();
    return map;
  };
  const byId = new Map(next.map(w => [w.id, w]));
  const before = owned(previous);
  const after = owned(next);
  return previous.every(w => {
    const kept = byId.get(w.id);
    return kept && kept.originId === w.originId &&
      fingerprint(kept.completedIds) === fingerprint(w.completedIds) &&
      fingerprint(kept.exemptIds) === fingerprint(w.exemptIds);
  }) && [...before].every(([origin, ids]) => fingerprint(after.get(origin)) === fingerprint(ids));
}

/**
 * Keeps dependency blocking in step with the work just written, in the same transaction. A prerequisite
 * counts as met when every live piece of its origin (including the unplaced backlog) is settled; an unknown
 * prerequisite never unblocks. An unblocked work comes back to blocked only when it has no progress yet.
 */
async function refreshDependents(d: AppDatabase, changed: Work, changedDay: RoadmapDayRow) {
  const id = changed.enrollmentId;
  const [days, placed, backlog] = await Promise.all([
    d.roadmapDays.where('[enrollmentId+day]').between(...range(id)).toArray(),
    d.roadmapWork.where('[enrollmentId+day]').between(...range(id)).toArray(),
    d.roadmapUnplaced.where('enrollmentId').equals(id).toArray(),
  ]);
  const all = [...placed, ...backlog];
  const met = (dep: string) => {
    const live = all.filter(w => w.originId === dep && w.status !== 'deferred');
    return live.length > 0 && live.every(settled);
  };
  const touched = new Map<string, RoadmapDayRow>(days.map(row => [row.day, row.day === changedDay.day ? changedDay : row]));
  const bumped = new Set<string>();
  for (const w of placed) {
    if (w.id === changed.id || !waitsOnDependency(w) || !w.dependsOn.some(dep => dep === changed.originId || dep === changed.id)) continue;
    const ready = w.dependsOn.every(met);
    let next: Work | null = null;
    if (w.status === 'blocked' && ready) {
      next = { ...w, status: 'pending' };
      delete next.reason;
    } else if (w.status === 'pending' && !ready && !w.resumeKey && !w.completedIds.length && !w.exemptIds.length) {
      const waiting = all.find(x => w.dependsOn.some(dep => dep === x.originId && !met(dep)) && x.status !== 'deferred');
      next = { ...w, status: 'blocked', reason: 'Sau khi hoàn thành “' + (waiting?.title ?? 'việc trước') + '”.' };
    }
    if (!next) continue;
    next.version = w.version + 1;
    await d.roadmapWork.put(next);
    bumped.add(w.day);
  }
  for (const day of bumped) {
    // The changed work's own day was already bumped once by the write itself.
    const row = touched.get(day);
    if (row && day !== changedDay.day) { row.daily.version++; await d.roadmapDays.put(row); }
  }
}

export function createRoadmapStore(options: RoadmapStoreOptions): DexieRoadmapStore {
  const d = options.database ?? appDb;
  const now = options.now ?? (() => new Date());
  const scope = roadmapTables(d);

  async function read<T>(body: () => Promise<T>): Promise<Result<T>> {
    try { return success(await d.transaction('r', scope, body)); }
    catch (e) { return e instanceof Reject ? { ...e.failure } : { ...storage }; }
  }

  // One read-write transaction per operation. A recorded request is replayed before any
  // validation, a failure throws (abort) and signals go out only after commit.
  async function write<T>(
    op: string, request: Request, payload: unknown,
    body: (tx: Transaction) => Promise<{ value: T; changed: boolean; meta?: RoadmapRequestRow['meta'] }>,
    extra: ReturnType<typeof studyTables> = [],
  ): Promise<Result<T>> {
    const { enrollmentId, requestId } = request;
    if (typeof enrollmentId !== 'string' || typeof requestId !== 'string' || !enrollmentId.trim() || !requestId.trim()) {
      return { ok: false, code: 'invalid' };
    }
    const signature = fingerprint([op, enrollmentId, payload]);
    let changed = false;
    try {
      const value = await d.transaction('rw', [...scope, ...extra], async tx => {
        const seen = await d.roadmapRequests.get(requestId);
        if (seen) {
          if (seen.signature !== signature) fail('invalid');
          return seen.result as T;
        }
        const out = await body(tx);
        changed = out.changed;
        await d.roadmapRequests.add({ id: requestId, signature, result: out.value, ...(out.meta ? { meta: out.meta } : {}) });
        return out.value;
      });
      if (changed) publish(d.name, { enrollmentId, requestId });
      return success(value);
    } catch (e) {
      return e instanceof Reject ? { ...e.failure } : { ...storage };
    }
  }

  // An undo may only touch work that the apply it names created, and only if that work is still as that
  // apply left it, in the same enrollment, and only once.
  async function checkUndo(change: ChangeSet, previous: Work[]) {
    const applied = change.undoOf ? (await d.roadmapRequests.get(change.undoOf))?.meta?.applied : undefined;
    if (!applied || applied.enrollmentId !== change.enrollmentId) fail('invalid', 'undoOf');
    if (await d.roadmapRequests.get('undone:' + change.undoOf)) fail('conflict', 'undone');
    const stored = new Map(previous.map(w => [w.id, w]));
    const touched = [...change.after.flatMap(s => s.work), ...change.unplaced].filter(w => {
      const old = stored.get(w.id);
      return old && fingerprint(old) !== fingerprint(w);
    });
    if (!touched.length) fail('invalid', 'undo-empty');
    // A source the apply split or deferred may take its pieces back: it must list a piece that apply
    // created, and it must still be at the version the apply saved it with.
    const saved = new Map(((await d.roadmapRequests.get(change.undoOf!))?.result as Snapshot[] | undefined)
      ?.flatMap(s => s.work).map(w => [w.id, w.version] as const) ?? []);
    for (const w of touched) {
      const version = applied.created[w.id];
      if (version === undefined) {
        const kids = (stored.get(w.id)?.successorIds ?? []).filter(id => applied.created[id] !== undefined);
        if (!kids.length) fail('invalid', 'undo-target:' + w.id);
        if (saved.has(w.id) && stored.get(w.id)?.version !== saved.get(w.id)) fail('conflict', 'undo-stale:' + w.id);
        continue;
      }
      if (stored.get(w.id)?.version !== version) fail('conflict', 'undo-stale:' + w.id);
    }
  }

  function changeSettings(op: 'settings' | 'state', request: VersionedRequest, changes: Changes) {
    return write<Enrollment>(op, request, [request, changes], async () => {
      const row = await d.roadmapEnrollments.get(request.enrollmentId);
      if (!row || row.id !== (await currentRow(d))?.id) fail('unavailable');
      const e = enrollmentOf(row);
      if (e.version !== request.expectedVersion) fail('conflict');
      const keys = Object.keys(changes);
      if (e.state === 'ended' || !keys.length ||
        keys.some(k => !['dailyWordCap', 'weekdayMinutes', 'saturdayMinutes', 'state'].includes(k))) fail('invalid');
      if (op === 'settings' && changes.state === 'ended') fail('invalid');
      if (changes.state && changes.state !== e.state) {
        const today = dayIn(e.zone, now());
        if (changes.state === 'paused') (e.pauses ??= []).push({ start: today });
        else if (e.state === 'paused') {
          const last = e.pauses?.at(-1);
          if (last && !last.end) last.end = today;
        }
      }
      Object.assign(e, changes);
      if (!validSettings(e) || !['active', 'paused', 'ended'].includes(e.state)) fail('invalid');
      e.version++;
      await d.roadmapEnrollments.put({ ...e, seq: row.seq });
      return { value: e, changed: true };
    });
  }

  function changeWork(
    op: string, request: VersionedRequest & { workId: string },
    edit: (w: Work, ctx: { enrollment: Enrollment; evidence: Evidence[] }) => void,
    writeStudy?: (tx: Transaction) => Promise<void>,
    evidence?: EvidenceRequest,
  ) {
    return write<Work>(op, request, request, async tx => {
      const row = await d.roadmapEnrollments.get(request.enrollmentId);
      if (!row) fail('unavailable');
      const w = await d.roadmapWork.get(request.workId);
      const day = w?.enrollmentId === row.id ? await d.roadmapDays.get([w.enrollmentId, w.day]) : undefined;
      if (!w || !day || !day.daily.workIds.includes(w.id)) fail('invalid');
      if (w.version !== request.expectedVersion) fail('conflict');
      if (evidence && await d.roadmapEvidence.get(evidence.id)) fail('invalid');
      const events = (await d.roadmapEvidence.where('workId').equals(w.id).sortBy('seq')).map(evidenceOf);
      edit(w, { enrollment: enrollmentOf(row), evidence: events });
      // Exactly once, only through tx; any throw from here on rolls back the study writes too.
      if (writeStudy) await writeStudy(tx);
      if (evidence) {
        const { enrollmentId, requestId, ...event } = evidence;
        if (!requestId || enrollmentId !== w.enrollmentId) fail('invalid');
        await d.roadmapEvidence.add({ ...event, enrollmentId, seq: (await d.roadmapEvidence.count()) + 1 });
      }
      w.version++;
      day.daily.version++;
      await d.roadmapWork.put(w);
      await d.roadmapDays.put(day);
      await refreshDependents(d, w, day);
      return { value: w, changed: true };
    }, writeStudy ? studyTables(d) : []);
  }

  function evidenceEdit(input: EvidenceRequest, atomic: boolean) {
    return (w: Work, ctx: { evidence: Evidence[] }) => {
      const { requestId, enrollmentId, ...event } = input;
      if (!requestId || enrollmentId !== w.enrollmentId || !event.id?.trim() || !Number.isFinite(Date.parse(event.at)) ||
        (event.activeMs !== undefined && (!Number.isFinite(event.activeMs) || event.activeMs < 0))) fail('invalid');
      const ids = event.targetIds;
      // Recall, session and their undo move FSRS state, so only the atomic helper may carry them.
      const source = event.source === 'undo'
        ? ctx.evidence.find(e => e.id === event.reverses && e.workId === w.id)?.source
        : event.source;
      if ((source === 'recall' || source === 'session') !== atomic) fail('invalid');
      if (event.source === 'undo') {
        const last = ctx.evidence.findLast(e => e.workId === w.id && e.source !== 'undo' &&
          !ctx.evidence.some(u => u.reverses === e.id));
        if (!last || last.id !== event.reverses || !['pending', 'active', 'done'].includes(w.status)) fail('conflict');
        if (fingerprint(ids) !== fingerprint(last.targetIds)) fail('invalid');
        w.completedIds = w.completedIds.filter(id => !ids.includes(id));
        w.exemptIds = w.exemptIds.filter(id => !ids.includes(id));
        // Without a session a work stays pending even when exemptions remain; startWork sets the resumeKey.
        // A hand-confirmed linked work was active before the confirmation, so undo returns it there.
        w.status = w.resumeKey || w.completedIds.length || (last.source === 'manual' && w.mode === 'linked') ? 'active' : 'pending';
        return;
      }
      if (event.reverses || !['pending', 'active'].includes(w.status) ||
        (w.resumeKey && event.sessionId && w.resumeKey !== event.sessionId) ||
        new Set(ids).size !== ids.length || ids.some(id => !w.targetIds.includes(id) ||
          w.completedIds.includes(id) || w.exemptIds.includes(id))) fail('invalid');
      if (w.targetIds.length) {
        if (!ids.length || (w.status !== 'active' && event.source !== 'exemption')) fail('invalid');
        // A linked work has no machine result, so the learner confirms it by hand: only while it is active
        // and only for everything still left, never a partial or due/vocab answer.
        if (event.source === 'manual' && w.mode === 'linked') {
          if (ids.length !== w.targetIds.length - w.completedIds.length - w.exemptIds.length) fail('invalid');
        } else if (event.source !== 'exemption' && event.source !== (w.mode === 'vocab' ? 'recall' : 'session')) fail('invalid');
      } else if (w.mode === 'due' || w.mode === 'vocab' ||
        (event.source !== 'manual' && event.source !== 'assessment')) fail('invalid');
      if (event.source === 'exemption') {
        if (!event.reason?.trim()) fail('invalid');
        w.exemptIds.push(...ids);
        w.reason = event.reason;
      } else w.completedIds.push(...ids);
      // Exempting part of an unstarted work must not fake a session: resolveLaunch needs a resumeKey for active.
      w.status = w.completedIds.length + w.exemptIds.length === w.targetIds.length ? 'done'
        : event.source === 'exemption' ? w.status : 'active';
    };
  }

  return {
    subscribe(listener) {
      const { listeners } = busFor(d.name);
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getEnrollment() {
      return read(async () => {
        const row = await currentRow(d);
        return row ? enrollmentOf(row) : null;
      });
    },
    load(day) {
      return read(async () => {
        const row = await currentRow(d);
        return row ? readSnapshot(d, row.id, day) : null;
      });
    },
    history(enrollmentId) {
      return read(async () => {
        const row = await d.roadmapEnrollments.get(enrollmentId);
        return row ? readHistory(d, row) : fail('unavailable');
      });
    },
    enroll(raw) {
      const config = structuredClone(raw);
      return write<Enrollment>('enroll', config, config, async () => {
        const { enrollmentId, expectedVersion, requestId, ...fields } = config;
        void requestId;
        const enrollment: Enrollment = { ...fields, id: enrollmentId, state: 'active', version: 1 };
        if (expectedVersion !== 0 || !validSettings(enrollment)) fail('invalid');
        // At most one enrollment that is not ended, decided inside this transaction.
        if (await d.roadmapEnrollments.get(enrollmentId) ||
          await d.roadmapEnrollments.where('state').notEqual('ended').count()) fail('conflict');
        await d.roadmapEnrollments.add({ ...enrollment, seq: (await d.roadmapEnrollments.count()) + 1 });
        return { value: enrollment, changed: true };
      });
    },
    updateSettings(enrollmentId, changes, expectedVersion, requestId) {
      return changeSettings('settings', { enrollmentId, expectedVersion, requestId }, structuredClone(changes));
    },
    setState(state, { enrollmentId, expectedVersion, requestId }) {
      return changeSettings('state', { enrollmentId, expectedVersion, requestId }, { state });
    },
    ensureDay(raw) {
      const input = structuredClone(raw);
      return write<Snapshot>('ensure', input, input, async () => {
        const { requestId, expectedVersion, enrollmentId, ...inputs } = input;
        void requestId;
        const row = await d.roadmapEnrollments.get(enrollmentId);
        if (!row || row.state !== 'active') fail('unavailable');
        const enrollment = enrollmentOf(row);
        const { today, template, enrollment: given } = input;
        if (given.id !== enrollment.id || today !== template.day || today < enrollment.start || today > enrollment.exam ||
          dayIn(enrollment.zone, new Date(input.now)) !== today) fail('invalid');
        if (expectedVersion !== enrollment.version || given.version !== expectedVersion) fail('conflict');
        // Another tab or request may have assigned the day first; return that same assignment.
        const existing = await readSnapshot(d, enrollmentId, today);
        // A move can reserve a future day with only carried-over work and no planned minutes. A real
        // rest day also has none, but its template has no minutes either, so only a day whose template
        // plans minutes is an unfinished reservation that must still be composed.
        const reserved = existing !== null && !template.rest && template.totalMinutes > 0 &&
          existing.daily.originalMinutes === 0 && existing.work.length > 0 &&
          existing.work.every(w => w.originId !== w.id);
        if (existing && !reserved) return { value: existing, changed: false };
        // Only work still to be studied goes back to the composer; deferred, done and skipped rows are
        // history of earlier moves (also what an undo leaves behind) and are kept as they are.
        const live = reserved ? existing.work.filter(w => ['pending', 'active', 'blocked'].includes(w.status)) : [];
        const history = reserved ? existing.work.filter(w => !live.includes(w)) : [];
        const composed = options.composeDay(structuredClone({
          ...inputs, enrollment, incoming: reserved ? live : inputs.incoming,
        }));
        if (!composed.ok) return fail(composed.code, composed.detail);
        const { unplaced = [], ...snapshot } = composed.value;
        if (!validSnapshot(snapshot, enrollmentId) || snapshot.daily.day !== today) fail('invalid');
        const h = await readHistory(d, row);
        const previous = inventory(h);
        const stored = h.unplaced.length;
        if (reserved) {
          const kept = new Set([...snapshot.work, ...unplaced].map(w => w.id));
          if (live.some(w => !kept.has(w.id))) fail('invalid', 'reserved work lost');
          snapshot.work.push(...history);
          snapshot.daily.workIds = snapshot.work.map(w => w.id);
          // The reserved day keeps its identity: next version, and carried work keeps its own version.
          snapshot.daily.version = existing.daily.version + 1;
          const old = new Map(existing.work.map(w => [w.id, w]));
          for (const w of snapshot.work) {
            const prior = old.get(w.id);
            if (prior) w.version = prior.version + Number(fingerprint(prior) !== fingerprint({ ...w, version: prior.version }));
          }
          h.snapshots = h.snapshots.filter(s => s.daily.day !== today);
        }
        h.snapshots.push(snapshot);
        h.unplaced.push(...unplaced);
        if (!validInventory(h) || (reserved && !preservedOnOpen(previous, inventory(h)))) fail('invalid');
        if (reserved) await d.roadmapWork.where('[enrollmentId+day]').equals([enrollmentId, today]).delete();
        await d.roadmapDays.put(dayRow(snapshot));
        await d.roadmapWork.bulkAdd(snapshot.work);
        await putUnplaced(d, unplaced, stored);
        return { value: snapshot, changed: true };
      });
    },
    startWork(raw) {
      const request = structuredClone(raw);
      return changeWork('start', request, (w, { enrollment }) => {
        if (enrollment.state !== 'active' || !request.resumeKey ||
          !['pending', 'active'].includes(w.status) || (w.resumeKey && w.resumeKey !== request.resumeKey)) fail('invalid');
        w.status = 'active';
        w.resumeKey = request.resumeKey;
      });
    },
    record(raw, expectedVersion) {
      const input = structuredClone(raw);
      return changeWork('record', { ...input, expectedVersion }, evidenceEdit(input, false), undefined, input);
    },
    recordEvidenceInTransaction(raw, expectedVersion, writeStudy) {
      const input = structuredClone(raw);
      return changeWork('study', { ...input, expectedVersion }, evidenceEdit(input, true),
        writeStudy, input);
    },
    saveAssessment(raw) {
      const input = structuredClone(raw);
      return write<Assessment>('assessment', input, input, async () => {
        const { expectedVersion, requestId, ...assessment } = input;
        void requestId;
        if (!await d.roadmapEnrollments.get(assessment.enrollmentId)) fail('unavailable');
        if (!assessment.id || assessment.version !== expectedVersion) fail('invalid');
        const old = await d.roadmapAssessments.get(assessment.id);
        if ((old?.version ?? 0) !== expectedVersion) fail('conflict');
        if (old && (old.type !== assessment.type || old.week !== assessment.week || old.enrollmentId !== assessment.enrollmentId)) fail('invalid');
        assessment.version++;
        await d.roadmapAssessments.put({ ...assessment, seq: old?.seq ?? (await d.roadmapAssessments.count()) + 1 });
        return { value: assessment, changed: true };
      });
    },
    apply(raw) {
      const change = structuredClone(raw);
      return write<Snapshot[]>('apply', change, change, async () => {
        const row = await d.roadmapEnrollments.get(change.enrollmentId);
        if (!row) fail('unavailable');
        const h = await readHistory(d, row);
        if (h.enrollment.version !== change.expectedVersion) fail('conflict');
        const { before, after } = change;
        const days = new Set(after.map(s => s.daily.day));
        if (change.unplaced.some(w => w.enrollmentId !== change.enrollmentId) ||
          !days.size || days.size !== after.length || before.some(s => !days.has(s.daily.day)) ||
          new Set(before.map(s => s.daily.day)).size !== before.length) fail('invalid');
        for (const next of after) {
          const old = h.snapshots.find(s => s.daily.day === next.daily.day);
          const prior = before.find(s => s.daily.day === next.daily.day);
          if (fingerprint(old) !== fingerprint(prior)) fail('conflict');
          if ('unplaced' in next || !validSnapshot(next, change.enrollmentId)) fail('invalid');
        }
        if (options.validateMove) {
          const checked = options.validateMove(structuredClone(h), structuredClone(change));
          if (!checked.ok) fail(checked.code, checked.detail);
        }
        const previous = inventory(h);
        if (change.undoOf) await checkUndo(change, previous);
        const saved = structuredClone(after);
        for (const next of saved) {
          const prior = before.find(s => s.daily.day === next.daily.day);
          next.daily.version = (prior?.daily.version ?? 0) + 1;
        }
        const priorWork = new Map(previous.map(w => [w.id, w]));
        for (const item of [...saved.flatMap(s => s.work), ...change.unplaced]) {
          const old = priorWork.get(item.id);
          if (old && item.version !== old.version) fail('conflict');
          item.version = old ? old.version + Number(fingerprint(old) !== fingerprint(item)) : 1;
        }
        h.snapshots = [...h.snapshots.filter(s => !days.has(s.daily.day)), ...saved];
        h.unplaced = change.unplaced;
        if (!validInventory(h) || !preserved(previous, inventory(h))) fail('invalid');
        const id = change.enrollmentId;
        await d.roadmapWork.where('[enrollmentId+day]').anyOf([...days].map(day => [id, day])).delete();
        await d.roadmapDays.bulkPut(saved.map(dayRow));
        await d.roadmapWork.bulkAdd(saved.flatMap(s => s.work));
        await d.roadmapUnplaced.where('enrollmentId').equals(id).delete();
        await putUnplaced(d, change.unplaced);
        if (change.undoOf) await d.roadmapRequests.add({ id: 'undone:' + change.undoOf, signature: change.requestId, result: null });
        const created: Record<string, number> = {};
        for (const w of [...saved.flatMap(s => s.work), ...change.unplaced]) if (!priorWork.has(w.id)) created[w.id] = w.version;
        return { value: saved, changed: true, meta: { applied: { enrollmentId: id, created } } };
      });
    },
  };
}
