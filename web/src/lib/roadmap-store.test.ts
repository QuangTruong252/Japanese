import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import type { Transaction } from 'dexie';
import { db } from './db.ts';
import type {
  Calendar, ChangeSet, ComposedDay, ChangeSignal, DayTemplate, EnrollConfig, EvidenceRequest, History, Result, RoadmapEngines, SettingsChanges, Work,
} from './roadmap-contract.ts';
import { runStoreContract } from './roadmap-contract.test.ts';
import { createFixture, type FixtureId, type RoadmapFixture } from './roadmap-fixtures.ts';
import { createComposeDay } from './roadmap-daily.ts';
import { isReservedDay, previewMove, previewUndo, validateMove } from './roadmap-recovery.ts';
import { todayView } from './roadmap-main.ts';
import { resolveLaunch, selectDue } from './roadmap-study.ts';
import { createRoadmapStore, replaceRoadmap, roadmapTables, validateRoadmapBackup, type RoadmapStoreOptions } from './roadmap-store.ts';

function value<T>(result: Result<T>) {
  assert.ok(result.ok, JSON.stringify(result));
  return result.value;
}
const error = (code: string) => ({ ok: false, code });

// The real composer is W2; this one only answers for the fixture's own inputs, like the fake store.
const composerFor = (f: RoadmapFixture, calls = { n: 0 }): RoadmapEngines['composeDay'] => inputs => {
  calls.n++;
  return isDeepStrictEqual({ ...inputs, enrollment: f.inputs.enrollment }, f.inputs)
    ? { ok: true, value: structuredClone(f.preview) } : { ok: false, code: 'unavailable' };
};
const clock = (f: RoadmapFixture) => () => new Date(f.inputs.now);
const options = (f: RoadmapFixture, extra: Partial<RoadmapStoreOptions> = {}): RoadmapStoreOptions =>
  ({ composeDay: composerFor(f), now: clock(f), ...extra });

async function seed(f: RoadmapFixture) {
  await Promise.all(db.tables.map(table => table.clear()));
  if (f.history) {
    const history = f.history;
    await db.transaction('rw', roadmapTables(db), () => replaceRoadmap([history], db));
  }
}
async function open(id: FixtureId, extra: Partial<RoadmapStoreOptions> = {}, change?: (f: RoadmapFixture) => void) {
  const f = createFixture(id);
  change?.(f);
  await seed(f);
  return { f, store: createRoadmapStore(options(f, extra)) };
}
function signals(store: { subscribe(l: (s: ChangeSignal) => void): () => void }) {
  const seen: ChangeSignal[] = [];
  const stop = store.subscribe(s => seen.push(s));
  return { seen, stop };
}

runStoreContract(async f => {
  await seed(f);
  return createRoadmapStore(options(f));
});

// Study callback standing in for W7: writes FSRS rows and pendingSync through tx only.
const studyWrite = (calls: { n: number }, key = 'vocab-13-08') => async (tx: Transaction) => {
  calls.n++;
  await tx.table('reviewItems').put({ targetId: key, dueAt: new Date(0) });
  await tx.table('pendingSync').put({ id: 'sync-' + key, payload: {}, createdAt: 1 });
};
async function resumed() {
  const ctx = await open('resume');
  const day = value(await ctx.store.load(ctx.f.inputs.today));
  assert.ok(day);
  const work = day.work.find(w => w.mode === 'vocab') as Work;
  const event: EvidenceRequest = {
    enrollmentId: work.enrollmentId, workId: work.id, sessionId: work.resumeKey,
    id: 'answer-8', requestId: 'save-8', source: 'recall', at: ctx.f.inputs.now, targetIds: [work.targetIds[7]],
  };
  return { ...ctx, work, event };
}
const counts = async () => ({
  review: await db.reviewItems.count(), sync: await db.pendingSync.count(), evidence: await db.roadmapEvidence.count(),
});

test('two callers with one requestId run the study callback once and share the result', async () => {
  const { store, work, event, f } = await resumed();
  const other = createRoadmapStore(options(f));
  const live = signals(store);
  const calls = { n: 0 };
  const [a, b, c] = await Promise.all([
    store.recordEvidenceInTransaction(event, work.version, studyWrite(calls)),
    store.recordEvidenceInTransaction(event, work.version, studyWrite(calls)),
    other.recordEvidenceInTransaction(event, work.version, studyWrite(calls)),
  ]);
  assert.equal(calls.n, 1);
  assert.deepEqual(a, b);
  assert.deepEqual(a, c);
  assert.equal(value(a).version, work.version + 1);
  assert.deepEqual(await counts(), { review: 1, sync: 1, evidence: f.history!.evidence.length + 1 });
  assert.deepEqual(live.seen, [{ enrollmentId: work.enrollmentId, requestId: 'save-8' }]);
  // Replay comes before the version check and never calls the callback again.
  assert.deepEqual(await store.recordEvidenceInTransaction(event, work.version, studyWrite(calls)), a);
  assert.equal(calls.n, 1);
  assert.equal(live.seen.length, 1);
});

test('same requestId with a different payload is invalid and never reaches the callback', async () => {
  const { store, work, event } = await resumed();
  const calls = { n: 0 };
  const changed = { ...event, targetIds: [work.targetIds[8]] };
  const [a, b] = await Promise.all([
    store.recordEvidenceInTransaction(event, work.version, studyWrite(calls)),
    store.recordEvidenceInTransaction(changed, work.version, studyWrite(calls)),
  ]);
  assert.ok(a.ok);
  assert.deepEqual(b, error('invalid'));
  assert.equal(calls.n, 1);
  assert.deepEqual(await store.recordEvidenceInTransaction(changed, work.version + 1, studyWrite(calls)), error('invalid'));
  assert.equal(calls.n, 1);
});

test('validation failures reject before the callback and write nothing', async () => {
  const { store, work, event, f } = await resumed();
  const calls = { n: 0 };
  const run = (e: EvidenceRequest, version = work.version) =>
    store.recordEvidenceInTransaction(e, version, studyWrite(calls));
  const live = signals(store);
  assert.deepEqual(await run({ ...event, requestId: 'stale' }, work.version - 1), error('conflict'));
  assert.deepEqual(await run({ ...event, requestId: 'dup-target', targetIds: [work.targetIds[0]] }), error('invalid'));
  assert.deepEqual(await run({ ...event, requestId: 'foreign', targetIds: ['vocab-99-99'] }), error('invalid'));
  assert.deepEqual(await run({ ...event, requestId: 'manual', source: 'manual' }), error('invalid'));
  assert.deepEqual(await run({ ...event, requestId: 'old-id', id: f.history!.evidence[0].id }), error('invalid'));
  assert.deepEqual(await run({ ...event, requestId: 'lost', workId: 'nope' }), error('invalid'));
  assert.deepEqual(await run({ ...event, requestId: '  ' }), error('invalid'));
  assert.equal(calls.n, 0);
  assert.deepEqual(await counts(), { review: 0, sync: 0, evidence: f.history!.evidence.length });
  assert.deepEqual(live.seen, []);
});

test('a throw after the callback rolls back study data, evidence and signal, and the same request can retry', async () => {
  const { store, work, event, f } = await resumed();
  const live = signals(store);
  const before = await counts();
  const calls = { n: 0 };
  const quota = async (tx: Transaction) => { await studyWrite(calls)(tx); throw new Error('QuotaExceededError'); };
  assert.deepEqual(await store.recordEvidenceInTransaction(event, work.version, quota), error('storage'));
  assert.deepEqual(await counts(), before);
  assert.equal(value(await store.load(f.inputs.today))?.work.find(w => w.id === work.id)?.version, work.version);
  assert.deepEqual(live.seen, []);
  const saved = await store.recordEvidenceInTransaction(event, work.version, studyWrite(calls));
  assert.equal(value(saved).version, work.version + 1);
  assert.equal(calls.n, 2);
  assert.deepEqual(await counts(), { review: 1, sync: 1, evidence: before.evidence + 1 });
  assert.equal(live.seen.length, 1);
});

test('a failure while W4 writes its own rows rolls back what the callback already wrote', async () => {
  const { store, work, event } = await resumed();
  const clash = async (tx: Transaction) => {
    await studyWrite({ n: 0 })(tx);
    // The evidence insert that follows the callback now violates the primary key.
    await tx.table('roadmapEvidence').add({ id: event.id, workId: work.id, enrollmentId: work.enrollmentId, seq: 1e6 });
  };
  const before = await counts();
  assert.deepEqual(await store.recordEvidenceInTransaction(event, work.version, clash), error('storage'));
  assert.deepEqual(await counts(), before);
});

test('record refuses recall, session and their undo; the helper reverses FSRS with the evidence', async () => {
  const { store, work, event } = await resumed();
  assert.deepEqual(await store.record(event, work.version), error('invalid'));
  assert.deepEqual(await store.record({ ...event, requestId: 'ses', id: 'ses', source: 'session' }, work.version), error('invalid'));
  const calls = { n: 0 };
  const saved = value(await store.recordEvidenceInTransaction(event, work.version, studyWrite(calls)));
  const undo: EvidenceRequest = {
    enrollmentId: work.enrollmentId, workId: work.id, id: 'undo-8', requestId: 'undo-8', source: 'undo',
    reverses: event.id, at: event.at, targetIds: event.targetIds,
  };
  assert.deepEqual(await store.record(undo, saved.version), error('invalid'));
  assert.equal(calls.n, 1);
  const reverse = async (tx: Transaction) => { calls.n++; await tx.table('reviewItems').delete('vocab-13-08'); };
  const undone = value(await store.recordEvidenceInTransaction(undo, saved.version, reverse));
  assert.equal(undone.completedIds.length, 7);
  assert.equal(undone.version, saved.version + 1);
  assert.equal(await db.reviewItems.count(), 0);
  const again = { ...undo, id: 'undo-again', requestId: 'undo-again' };
  assert.deepEqual(await store.recordEvidenceInTransaction(again, undone.version, reverse), error('conflict'));
});

test('manual evidence goes through record and bumps work and day versions together', async () => {
  const { store, f } = await open('week');
  const day = value(await store.load(f.inputs.today));
  assert.ok(day);
  const plan = day.work.find(w => w.kind === 'plan') as Work;
  assert.deepEqual([plan.mode, plan.status, plan.targetIds], ['checklist', 'pending', []]);
  const mark: EvidenceRequest = {
    enrollmentId: plan.enrollmentId, workId: plan.id, id: 'manual-1', requestId: 'manual-1',
    source: 'manual', at: f.inputs.now, targetIds: [],
  };
  const done = value(await store.record(mark, plan.version));
  assert.equal(done.status, 'done');
  assert.equal(value(await store.load(f.inputs.today))?.daily.version, day.daily.version + 1);
  const undo: EvidenceRequest = { ...mark, id: 'u', requestId: 'u', source: 'undo', reverses: 'manual-1' };
  const undone = value(await store.record(undo, done.version));
  assert.equal(undone.status, 'pending');
  assert.equal(value(await store.load(f.inputs.today))?.daily.version, day.daily.version + 2);
  assert.deepEqual(await store.record({ ...undo, id: 'u2', requestId: 'u2' }, undone.version), error('conflict'));
});

test('two tabs create the same day once and compose once', async () => {
  const f = createFixture('start');
  await seed(f);
  const calls = { n: 0 };
  const a = createRoadmapStore({ composeDay: composerFor(f, calls), now: clock(f) });
  const b = createRoadmapStore({ composeDay: composerFor(f, calls), now: clock(f) });
  const { id, planId, zone, revision, start, exam, tentative, dailyWordCap, weekdayMinutes, saturdayMinutes } = f.inputs.enrollment;
  const config: EnrollConfig = {
    enrollmentId: id, requestId: 'enroll', expectedVersion: 0,
    planId, zone, revision, start, exam, tentative, dailyWordCap, weekdayMinutes, saturdayMinutes,
  };
  const [first, second] = await Promise.all([a.enroll(config), b.enroll({ ...config, requestId: 'enroll-b' })]);
  assert.deepEqual([first.ok, second.ok].sort(), [false, true]);
  assert.deepEqual([first, second].find(r => !r.ok), error('conflict'));
  const live = signals(a);
  const input = { ...f.inputs, enrollmentId: id, expectedVersion: 1 };
  const [x, y] = await Promise.all([a.ensureDay({ ...input, requestId: 'a' }), b.ensureDay({ ...input, requestId: 'b' })]);
  assert.deepEqual(x, y);
  assert.equal(calls.n, 1);
  assert.equal(live.seen.length, 1);
  assert.equal(await db.roadmapDays.count(), 1);
  assert.equal(await db.roadmapWork.count(), f.preview.work.length);
});

test('ensureDay persists the backlog once and refuses a second open enrollment', async () => {
  const { f, store } = await open('busy', {}, fixture => { fixture.history!.snapshots = []; });
  const input = { ...f.inputs, enrollmentId: f.inputs.enrollment.id, requestId: 'busy', expectedVersion: 1 };
  const day = value(await store.ensureDay(input));
  assert.equal(day.daily.budget, 15);
  assert.equal('unplaced' in day, false);
  const stored = value(await store.history(input.enrollmentId));
  assert.deepEqual(stored.unplaced, f.preview.unplaced);
  value(await store.ensureDay({ ...input, requestId: 'busy-again' }));
  assert.equal(value(await store.history(input.enrollmentId)).unplaced.length, 2);
  const { id, planId, zone, revision, start, exam, tentative, dailyWordCap, weekdayMinutes, saturdayMinutes } = f.inputs.enrollment;
  const config: EnrollConfig = {
    enrollmentId: 'second', requestId: 'second', expectedVersion: 0,
    planId, zone, revision, start, exam, tentative, dailyWordCap, weekdayMinutes, saturdayMinutes,
  };
  assert.deepEqual(await store.enroll(config), error('conflict'));
  value(await store.setState('ended', { enrollmentId: id, requestId: 'end', expectedVersion: 1 }));
  const next = value(await store.enroll(config));
  assert.equal(next.id, 'second');
  assert.equal(value(await store.getEnrollment())?.id, 'second');
  assert.equal(value(await store.history(id)).enrollment.state, 'ended');
  assert.equal(value(await store.load(f.inputs.today)), null);
});

test('ensureDay rejects a day that is not today in the enrollment zone', async () => {
  const preview = createFixture('start').preview;
  const { f, store } = await open('start', { composeDay: () => ({ ok: true, value: structuredClone(preview) }) });
  const { id, planId, zone, revision, start, exam, tentative, dailyWordCap, weekdayMinutes, saturdayMinutes } = f.inputs.enrollment;
  value(await store.enroll({
    enrollmentId: id, requestId: 'enroll', expectedVersion: 0,
    planId, zone, revision, start, exam, tentative, dailyWordCap, weekdayMinutes, saturdayMinutes,
  }));
  // 20:00 UTC on Jan 3 is already Jan 4 in Bangkok; Jan 3 UTC would be a wrong local day.
  const late = { ...f.inputs, enrollmentId: id, requestId: 'tz', expectedVersion: 1, now: '2027-01-03T20:00:00Z' };
  assert.ok((await store.ensureDay(late)).ok);
  const wrong = { ...f.inputs, enrollmentId: id, requestId: 'tz2', expectedVersion: 1, now: '2027-01-03T10:00:00Z' };
  assert.deepEqual(await store.ensureDay(wrong), error('invalid'));
});

function moveVocab(h: History, requestId: string): ChangeSet {
  const day = h.snapshots[0];
  const moved = day.work.slice(1);
  const after = structuredClone(day);
  after.work = day.work.slice(0, 1);
  after.daily.workIds = after.work.map(w => w.id);
  return {
    enrollmentId: h.enrollment.id, requestId, expectedVersion: h.enrollment.version,
    before: [day], after: [after], unplaced: [...h.unplaced, ...moved], warnings: [],
    moves: moved.map(w => ({ workId: w.id, from: day.daily.day, to: null, minutes: w.minutes, reason: 'test' })),
  };
}

test('apply moves work atomically, keeps targets and rejects lost work, stale days and engine failures', async () => {
  const validate = { n: 0, fail: false };
  const { store, f } = await open('busy', {
    validateMove: (_h, change) => { validate.n++; return validate.fail ? { ok: false, code: 'invalid', detail: 'rule' } : { ok: true, value: change }; },
  });
  const id = f.inputs.enrollment.id;
  const h = value(await store.history(id));
  const live = signals(store);
  const lost = moveVocab(h, 'lost');
  lost.unplaced = lost.unplaced.slice(1);
  assert.deepEqual(await store.apply(lost), error('invalid'));
  validate.fail = true;
  assert.deepEqual(await store.apply(moveVocab(h, 'rule')), { ok: false, code: 'invalid', detail: 'rule' });
  validate.fail = false;
  assert.deepEqual(value(await store.history(id)), h);
  assert.deepEqual(live.seen, []);

  const saved = value(await store.apply(moveVocab(h, 'move')));
  assert.equal(saved[0].daily.version, h.snapshots[0].daily.version + 1);
  assert.deepEqual(await store.apply(moveVocab(h, 'move')), { ok: true, value: saved });
  assert.deepEqual(live.seen, [{ enrollmentId: id, requestId: 'move' }]);
  const after = value(await store.history(id));
  assert.equal(after.snapshots[0].work.length, 1);
  assert.deepEqual(after.unplaced.map(w => w.id), h.snapshots[0].work.slice(1).map(w => w.id));
  assert.equal(await db.roadmapWork.count(), 1);
  assert.deepEqual(await store.apply(moveVocab(h, 'stale')), error('conflict'));
  const old = moveVocab(after, 'old-version');
  old.expectedVersion = 7;
  assert.deepEqual(await store.apply(old), error('conflict'));
  // lost (engine passed, coverage rejected), rule, move; stale and old-version fail before the engine.
  assert.equal(validate.n, 3);
});

test('settings default old durations on read, keep the delivered day and bump versions per request', async () => {
  const { store, f } = await open('resume');
  const id = f.inputs.enrollment.id;
  const row = await db.roadmapEnrollments.get(id);
  assert.ok(row);
  await db.roadmapEnrollments.put({ ...row, weekdayMinutes: undefined, saturdayMinutes: undefined } as unknown as typeof row);
  const e = value(await store.getEnrollment());
  assert.deepEqual([e?.weekdayMinutes, e?.saturdayMinutes], [60, 90]);
  const live = signals(store);
  assert.equal(value(await store.updateSettings(id, { dailyWordCap: 5 }, 1, 'cap')).version, 2);
  assert.deepEqual(value(await store.load(f.inputs.today)), f.preview);
  assert.deepEqual(await store.updateSettings(id, { dailyWordCap: 6 }, 1, 'cap'), error('invalid'));
  assert.deepEqual(await store.updateSettings(id, { dailyWordCap: 0 }, 2, 'zero'), error('invalid'));
  assert.deepEqual(await store.updateSettings(id, { state: 'ended' } as unknown as SettingsChanges, 2, 'end'), error('invalid'));
  assert.deepEqual(await store.updateSettings('other', { dailyWordCap: 7 }, 1, 'who'), error('unavailable'));
  assert.deepEqual(live.seen, [{ enrollmentId: id, requestId: 'cap' }]);
});

test('assessments version per id, replay and conflict', async () => {
  const { store, f } = await open('week');
  const id = f.inputs.enrollment.id;
  const saved = f.history!.assessments[0];
  const next = { ...saved, version: 1, requestId: 'a1', expectedVersion: 1 };
  const result = value(await store.saveAssessment(next));
  assert.equal(result.version, 2);
  assert.deepEqual(await store.saveAssessment(next), { ok: true, value: result });
  assert.deepEqual(await store.saveAssessment({ ...next, requestId: 'a2' }), error('conflict'));
  assert.deepEqual(await store.saveAssessment({ ...next, requestId: 'a3', version: 2, expectedVersion: 1 }), error('invalid'));
  assert.deepEqual(await store.saveAssessment({ ...next, requestId: 'a4', enrollmentId: 'nobody' }), error('unavailable'));
  assert.equal(value(await store.history(id)).assessments.length, 1);
});

test('a failing read is a storage error, never an empty day', async t => {
  const { store, f } = await open('resume');
  t.mock.method(db.roadmapDays, 'get', async () => { throw new Error('IO'); });
  assert.deepEqual(await store.load(f.inputs.today), error('storage'));
  const live = signals(store);
  const ensure = await store.ensureDay({ ...f.inputs, enrollmentId: f.inputs.enrollment.id, requestId: 'x', expectedVersion: 1 });
  assert.deepEqual(ensure, error('storage'));
  assert.deepEqual(live.seen, []);
});

// ---- Regression: review of the first store drop -------------------------------------------

const realCompose = createComposeDay(selectDue);
const counted = (calls: { n: number }): RoadmapEngines['composeDay'] => inputs => { calls.n++; return realCompose(inputs); };
const tuesday: DayTemplate = {
  day: '2027-01-05', week: 1, rest: false, totalMinutes: 20,
  tasks: [{
    id: 'w01-tue-1', kind: 'speaking', title: 'Luyện nói', details: '', mode: 'manual', lesson: null,
    minutes: 20, required: true, dependsOn: [],
  }],
};
const forDay = (f: RoadmapFixture, template: DayTemplate, requestId: string) => ({
  ...f.inputs, enrollmentId: f.inputs.enrollment.id, requestId, expectedVersion: 1,
  today: template.day, now: template.day + 'T05:00:00Z', template, budget: 60, due: [], incoming: [],
});
// Real previewMove + apply: a busy 04/01 pushes its words and kanji onto the given later day.
async function reserve(day: DayTemplate, capacity: number, restDays: string[] = []) {
  const calls = { n: 0 };
  const { f, store } = await open('busy', { composeDay: counted(calls), validateMove });
  const h = value(await store.history(f.inputs.enrollment.id));
  const calendar: Calendar = {
    enrollmentId: h.enrollment.id, requestId: 'move', expectedVersion: h.enrollment.version,
    today: h.snapshots[0].daily.day, exam: '2027-01-15', drafts: [], unplaced: h.unplaced,
    days: [{ template: day, snapshot: null, capacity }],
  };
  const change = value(previewMove(h.snapshots[0], calendar, 15, { to: day.day, restDays }));
  value(await store.apply(change));
  calls.n = 0;
  return { f, store, calls };
}

test('ensureDay with the real composer and two callers composes once and stores one day', async () => {
  const calls = { n: 0 };
  const f = createFixture('normal');
  f.history!.snapshots = [];
  f.history!.evidence = [];
  await seed(f);
  const a = createRoadmapStore({ composeDay: counted(calls), now: clock(f) });
  const b = createRoadmapStore({ composeDay: counted(calls), now: clock(f) });
  const live = signals(a);
  const input = { ...f.inputs, enrollmentId: f.inputs.enrollment.id, expectedVersion: 1 };
  const [x, y] = await Promise.all([a.ensureDay({ ...input, requestId: 'a' }), b.ensureDay({ ...input, requestId: 'b' })]);
  assert.deepEqual(x, y);
  assert.ok(value(x).work.length >= 2);
  assert.equal(calls.n, 1);
  assert.equal(live.seen.length, 1);
  assert.equal(await db.roadmapDays.count(), 1);
  assert.equal(await db.roadmapWork.count(), value(x).work.length);
});

test('a reserved day is completed by ensureDay: template work added, carried work kept once', async () => {
  const { f, store, calls } = await reserve(tuesday, 60);
  const id = f.inputs.enrollment.id;
  const reservedDay = value(await store.load(tuesday.day));
  assert.ok(reservedDay && isReservedDay(reservedDay));
  const live = signals(store);
  const input = forDay(f, tuesday, 'tue-a');
  const [x, y] = await Promise.all([store.ensureDay(input), store.ensureDay({ ...input, requestId: 'tue-b' })]);
  assert.deepEqual(x, y);
  assert.equal(calls.n, 1);
  assert.equal(live.seen.length, 1);
  const day = value(x);
  assert.equal(day.daily.originalMinutes, 20);
  assert.equal(day.daily.version, reservedDay.daily.version + 1);
  assert.equal(day.work.length, reservedDay.work.length + 1);
  assert.ok(day.work.some(w => w.templateId === 'w01-tue-1'));
  for (const w of reservedDay.work) assert.deepEqual(day.work.find(x => x.id === w.id), w);
  assert.deepEqual(value(await store.load(tuesday.day)), day);
  const h = value(await store.history(id));
  assert.equal(h.snapshots.length, 2);
  assert.equal(await db.roadmapWork.where('[enrollmentId+day]').equals([id, tuesday.day]).count(), day.work.length);
  // Completed once; asking again changes nothing.
  assert.deepEqual(await store.ensureDay({ ...input, requestId: 'tue-c' }), { ok: true, value: day });
  assert.equal(calls.n, 1);
  assert.equal(live.seen.length, 1);
});

test('a real rest day that holds carried work is final and is not composed again', async () => {
  const rest: DayTemplate = { day: '2027-01-05', week: 1, rest: true, totalMinutes: 0, tasks: [] };
  const { f, store, calls } = await reserve(rest, 40, [rest.day]);
  const stored = value(await store.load(rest.day));
  assert.ok(stored && stored.daily.originalMinutes === 0 && stored.work.length > 0);
  const live = signals(store);
  const result = await store.ensureDay(forDay(f, rest, 'rest'));
  assert.deepEqual(result, { ok: true, value: stored });
  assert.equal(calls.n, 0);
  assert.deepEqual(live.seen, []);
});

test('exempting part of an unstarted batch keeps it pending so it can still be launched', async () => {
  const { f, store } = await open('normal');
  const day = value(await store.load(f.inputs.today));
  const due = day!.work.find(w => w.mode === 'due') as Work;
  assert.equal(due.status, 'pending');
  const exempt = (n: number, targets: string[]): EvidenceRequest => ({
    enrollmentId: due.enrollmentId, workId: due.id, id: 'ex-' + n, requestId: 'ex-' + n, source: 'exemption',
    at: f.inputs.now, targetIds: targets, reason: 'Đã ôn ở phiên khác',
  });
  const undo = (n: number, reverses: string, targets: string[]): EvidenceRequest => ({
    enrollmentId: due.enrollmentId, workId: due.id, id: 'u-' + n, requestId: 'u-' + n, source: 'undo',
    at: f.inputs.now, reverses, targetIds: targets,
  });
  const launchable = (w: Work, remaining: number) => {
    const launch = resolveLaunch(w, f.inputs.catalog);
    assert.ok(launch.ok, JSON.stringify(launch));
    assert.equal(launch.value.targetIds.length, remaining);
  };
  const [t0, t1] = due.targetIds;
  const one = value(await store.record(exempt(1, [t0]), due.version));
  assert.deepEqual([one.status, one.resumeKey], ['pending', undefined]);
  launchable(one, due.targetIds.length - 1);
  const two = value(await store.record(exempt(2, [t1]), one.version));
  assert.equal(two.status, 'pending');
  const back = value(await store.record(undo(1, 'ex-2', [t1]), two.version));
  assert.deepEqual([back.status, back.exemptIds], ['pending', [t0]]);
  launchable(back, due.targetIds.length - 1);
  const none = value(await store.record(undo(2, 'ex-1', [t0]), back.version));
  assert.equal(none.status, 'pending');
  launchable(none, due.targetIds.length);
  // Once a session really starts, the work is active with a resumeKey and stays that way.
  const started = value(await store.startWork({
    enrollmentId: due.enrollmentId, requestId: 'start', expectedVersion: none.version, workId: due.id, resumeKey: 'k',
  }));
  const after = value(await store.record(exempt(3, [t0]), started.version));
  assert.deepEqual([after.status, after.resumeKey], ['active', 'k']);
  launchable(after, due.targetIds.length - 1);
});

test('merging a finished history never hides the enrollment in progress', async () => {
  const { f, store } = await open('busy');
  const id = f.inputs.enrollment.id;
  const week = createFixture('week').history!;
  week.enrollment.state = 'ended';
  await db.transaction('rw', roadmapTables(db), async () => {
    const { mergeRoadmap } = await import('./roadmap-store.ts');
    assert.deepEqual(await mergeRoadmap([week], db), { added: 1, skipped: 0 });
  });
  assert.equal(value(await store.getEnrollment())?.id, id);
  assert.ok(value(await store.load(f.inputs.today)));
  assert.equal(value(await store.updateSettings(id, { dailyWordCap: 9 }, 1, 'cap')).version, 2);
  assert.equal(value(await store.history('fixture-week')).enrollment.state, 'ended');
});

test('when every enrollment is finished the most recently added one is current', async () => {
  const { store } = await open('week', {}, f => { f.history!.enrollment.state = 'ended'; });
  const mock = createFixture('mock').history!;
  mock.enrollment.state = 'ended';
  await db.transaction('rw', roadmapTables(db), async () => {
    const { mergeRoadmap } = await import('./roadmap-store.ts');
    await mergeRoadmap([mock], db);
  });
  assert.equal(value(await store.getEnrollment())?.id, 'fixture-mock');
});

// ---- Regression: recovery and panel reviews --------------------------------------------------

async function moved(withEngine = true) {
  const calls = { n: 0 };
  const { f, store } = await open('busy', { composeDay: counted(calls), ...(withEngine ? { validateMove } : {}) });
  const id = f.inputs.enrollment.id;
  const h = value(await store.history(id));
  const calendar: Calendar = {
    enrollmentId: id, requestId: 'move', expectedVersion: h.enrollment.version, today: h.snapshots[0].daily.day,
    exam: '2027-01-15', drafts: [], unplaced: h.unplaced, days: [{ template: tuesday, snapshot: null, capacity: 60 }],
  };
  const change = value(previewMove(h.snapshots[0], calendar, 15, { to: tuesday.day }));
  value(await store.apply(change));
  const current = value(await store.history(id));
  const undo = value(previewUndo(change, current, 'undo'));
  return { f, store, calls, id, change, undo, current };
}

test('undo of a move leaves a reserved day that still completes: only live work reaches the composer, history rows stay', async () => {
  const { f, store, calls, undo, id } = await moved();
  const live = signals(store);
  value(await store.apply(undo));
  const stored = value(await store.load(tuesday.day));
  assert.ok(stored && stored.daily.originalMinutes === 0);
  assert.ok(stored.work.length > 0 && stored.work.every(w => w.status === 'deferred'));
  calls.n = 0;
  const input = forDay(f, tuesday, 'tue');
  const [x, y] = await Promise.all([store.ensureDay(input), store.ensureDay({ ...input, requestId: 'tue-2' })]);
  assert.deepEqual(x, y);
  assert.equal(calls.n, 1);
  const day = value(x);
  assert.equal(day.daily.originalMinutes, 20);
  assert.deepEqual(day.work.slice(0, 1).map(w => w.templateId), ['w01-tue-1']);
  for (const w of stored.work) assert.deepEqual(day.work.find(k => k.id === w.id), w);
  assert.deepEqual(day.daily.workIds, day.work.map(w => w.id));
  const h = value(await store.history(id));
  assert.ok(h.snapshots.find(d => d.daily.day === tuesday.day)!.work.length === day.work.length);
  assert.equal(live.seen.length, 2);
});

test('undoOf must name an earlier apply of the same enrollment, once, and touch only what it created', async () => {
  const { store, undo } = await moved(false);
  const verdict = (r: Result<unknown>) => r.ok ? 'ok' : r.code;
  const named = (undoOf: string, requestId: string) => ({ ...structuredClone(undo), undoOf, requestId });
  assert.equal(verdict(await store.apply(named('never-happened', 'u1'))), 'invalid');
  // An ID that is not an apply, e.g. a settings request, does not qualify.
  const e = value(await store.getEnrollment());
  value(await store.updateSettings(e!.id, { dailyWordCap: 9 }, 1, 'cap'));
  assert.equal(verdict(await store.apply({ ...named('cap', 'u3'), expectedVersion: 2 })), 'invalid');
  // Changing a work the move did not create is refused.
  const foreign = { ...structuredClone(undo), requestId: 'u4', expectedVersion: 2 };
  const own = foreign.after.find(d => d.daily.day === '2027-01-04')!.work[0];
  own.reason = 'edited';
  const refused = await store.apply(foreign);
  assert.deepEqual(refused, { ok: false, code: 'invalid', detail: 'undo-target:' + own.id });
  assert.ok(value(await store.apply({ ...structuredClone(undo), expectedVersion: 2 })).length > 0);
  assert.equal(verdict(await store.apply({ ...structuredClone(undo), requestId: 'again', expectedVersion: 2 })), 'conflict');
});

async function dayWithKanji(extra?: (store: ReturnType<typeof createRoadmapStore>) => Promise<void>) {
  const f = createFixture('normal');
  f.history!.snapshots = [];
  f.history!.evidence = [];
  await seed(f);
  const store = createRoadmapStore({ composeDay: realCompose, now: clock(f) });
  await extra?.(store);
  const day = value(await store.ensureDay({ ...f.inputs, enrollmentId: f.inputs.enrollment.id, requestId: 'day', expectedVersion: 1 }));
  const byMode = (m: Work['mode']) => day.work.find(w => w.mode === m) as Work;
  const kanji = day.work.find(w => w.kind === 'kanji') as Work;
  return { f, store, day, kanji, due: byMode('due'), vocab: byMode('vocab') };
}
const study = (work: Work, source: 'recall' | 'session', id: string, targets = work.targetIds): EvidenceRequest => ({
  enrollmentId: work.enrollmentId, workId: work.id, sessionId: work.id + ':s', id, requestId: id, source,
  at: '2027-01-04T05:00:00Z', targetIds: targets,
});
const begin = async (store: ReturnType<typeof createRoadmapStore>, w: Work) => value(await store.startWork({
  enrollmentId: w.enrollmentId, requestId: 'start-' + w.id, expectedVersion: w.version, workId: w.id, resumeKey: w.id + ':s',
}));
const noop = async () => {};

test('finishing the prerequisite unlocks the kanji work in the same write, and undo locks it again', async () => {
  const { f, store, day, kanji, vocab } = await dayWithKanji();
  assert.equal(kanji.status, 'blocked');
  assert.equal(resolveLaunch(kanji, f.inputs.catalog).ok, false);
  const started = await begin(store, vocab);
  const saved = value(await store.recordEvidenceInTransaction(study(started, 'recall', 'v1'), started.version, noop));
  assert.equal(saved.status, 'done');
  const after = value(await store.load(f.inputs.today))!;
  const open = after.work.find(w => w.id === kanji.id)!;
  assert.equal(open.status, 'pending');
  assert.equal(open.reason, undefined);
  assert.equal(open.version, kanji.version + 1);
  // Start and study write bump the day once each; unlocking the dependent on the same day adds nothing.
  assert.equal(after.daily.version, day.daily.version + 2);
  const launch = resolveLaunch(open, f.inputs.catalog);
  assert.ok(launch.ok, JSON.stringify(launch));
  // Today no longer asks for attention once the review batch is done as well.
  const due = after.work.find(w => w.mode === 'due')!;
  const dueStarted = await begin(store, due);
  value(await store.recordEvidenceInTransaction(study(dueStarted, 'session', 'd1'), dueStarted.version, noop));
  const view = todayView({ enrollment: value(await store.getEnrollment()), snapshot: value(await store.load(f.inputs.today)), today: f.inputs.today, template: f.inputs.template });
  assert.equal(view.kind, 'next');
  assert.equal(view.kind === 'next' && view.work.id, kanji.id);
  // Undoing the prerequisite locks the unstarted dependent again.
  const undo: EvidenceRequest = { ...study(started, 'recall', 'v-undo'), source: 'undo', reverses: 'v1' };
  const now = value(await store.load(f.inputs.today))!.work.find(w => w.id === vocab.id)!;
  value(await store.recordEvidenceInTransaction(undo, now.version, noop));
  const again = value(await store.load(f.inputs.today))!.work.find(w => w.id === kanji.id)!;
  assert.equal(again.status, 'blocked');
  assert.match(again.reason ?? '', /^Sau khi/);
  assert.equal(resolveLaunch(again, f.inputs.catalog).ok, false);
});

test('a work blocked for missing material, or one that already started, is never unlocked or relocked', async () => {
  const { f, store, kanji, vocab } = await dayWithKanji();
  await db.roadmapWork.put({ ...kanji, reason: 'Thiếu học liệu bài 13' });
  const started = await begin(store, vocab);
  value(await store.recordEvidenceInTransaction(study(started, 'recall', 'v1'), started.version, noop));
  const still = value(await store.load(f.inputs.today))!.work.find(w => w.id === kanji.id)!;
  assert.deepEqual([still.status, still.reason], ['blocked', 'Thiếu học liệu bài 13']);
  // A dependent that has begun keeps its progress when the prerequisite is undone.
  await db.roadmapWork.put({ ...kanji, status: 'pending', reason: undefined, resumeKey: 'k', completedIds: [kanji.targetIds[0] ?? 'x'].slice(0, kanji.targetIds.length) });
  const now = value(await store.load(f.inputs.today))!.work.find(w => w.id === vocab.id)!;
  const undo: EvidenceRequest = { ...study(started, 'recall', 'v-undo'), source: 'undo', reverses: 'v1' };
  value(await store.recordEvidenceInTransaction(undo, now.version, noop));
  assert.equal(value(await store.load(f.inputs.today))!.work.find(w => w.id === kanji.id)!.status, 'pending');
});

// ---- Regression: opening a reserved day keeps old origins exact and allows new ones -----------

const tampered = (edit: (day: ComposedDay, carried: Work[]) => void): RoadmapEngines['composeDay'] => inputs => {
  const result = realCompose(inputs);
  if (result.ok) edit(result.value, result.value.work.filter(w => inputs.incoming.some(i => i.id === w.id)));
  return result;
};

test('opening a reserved day adds the day own planned origins, and an old origin changes in no way', async () => {
  const cases: [string, (day: ComposedDay, carried: Work[]) => void][] = [
    ['lost target', (_, c) => { c[0].targetIds = c[0].targetIds.slice(1); }],
    ['extra target on an old origin', (_, c) => { c[0].targetIds = [...c[0].targetIds, 'vocab-99-99']; }],
    ['target counted twice', (day, c) => {
      const copy = { ...structuredClone(c[0]), id: c[0].id + ':dup' };
      day.work.push(copy);
      day.daily.workIds.push(copy.id);
    }],
    ['progress moved onto the carried piece', (_, c) => { c[0].completedIds = [c[0].targetIds[0]]; }],
  ];
  for (const [name, edit] of cases) {
    const { f, store } = await reserve(tuesday, 60);
    const bad = createRoadmapStore({ composeDay: tampered(edit), validateMove, now: clock(f) });
    const before = value(await store.history(f.inputs.enrollment.id));
    assert.deepEqual(await bad.ensureDay(forDay(f, tuesday, 'tue-' + name)), error('invalid'), name);
    assert.deepEqual(value(await store.history(f.inputs.enrollment.id)), before, name);
  }
  // The real composer adds new origins (the Tuesday task) and keeps every old one untouched.
  const { f, store } = await reserve(tuesday, 60);
  const day = value(await store.ensureDay(forDay(f, tuesday, 'tue-ok')));
  assert.ok(day.work.some(w => w.templateId === 'w01-tue-1'));
});

test('apply still matches strictly: adding a target to existing work is refused', async () => {
  const { f, store } = await open('busy');
  const h = value(await store.history(f.inputs.enrollment.id));
  const day = h.snapshots[0];
  const after = structuredClone(day);
  after.work[0].targetIds = [...after.work[0].targetIds, 'vocab-99-99'];
  const change: ChangeSet = {
    enrollmentId: h.enrollment.id, requestId: 'grow', expectedVersion: h.enrollment.version,
    before: [day], after: [after], unplaced: h.unplaced, warnings: [], moves: [],
  };
  assert.deepEqual(await store.apply(change), error('invalid'));
});

// ---- Linked work: the learner confirms by hand, no FSRS ---------------------------------------

async function linkedDay() {
  const ctx = await dayWithKanji();
  const w = ctx.kanji;
  const linked: Work = { ...w, mode: 'linked', targetIds: ['k:1', 'k:2', 'k:3'], status: 'active', reason: undefined, resumeKey: w.id + ':s', completedIds: [], exemptIds: [] };
  await db.roadmapWork.put(linked);
  const current = value(await ctx.store.load(ctx.f.inputs.today))!.work.find(x => x.id === w.id)!;
  const manual = (id: string, targets = current.targetIds, extra: Partial<EvidenceRequest> = {}): EvidenceRequest => ({
    enrollmentId: w.enrollmentId, workId: w.id, id, requestId: id, source: 'manual',
    at: '2027-01-04T05:00:00Z', targetIds: targets, ...extra,
  });
  return { ...ctx, w: current, manual };
}

test('a linked work is confirmed by hand for exactly what is left, never partly, twice or by guess', async () => {
  const { f, store, w, manual } = await linkedDay();
  const ghost = await store.recordEvidenceInTransaction(manual('m0'), w.version, noop);
  assert.deepEqual(ghost, error('invalid'));
  if (w.targetIds.length > 1) assert.deepEqual(await store.record(manual('m-part', w.targetIds.slice(0, 1)), w.version), error('invalid'));
  assert.deepEqual(await store.record(manual('m-none', []), w.version), error('invalid'));
  assert.deepEqual(await store.record(manual('m-bad', [...w.targetIds.slice(1), 'nope']), w.version), error('invalid'));
  assert.deepEqual(await store.record(manual('m-dup', [...w.targetIds, w.targetIds[0]]), w.version), error('invalid'));
  const done = value(await store.record(manual('m1'), w.version));
  assert.equal(done.status, 'done');
  assert.deepEqual([...done.completedIds].sort(), [...w.targetIds].sort());
  // Same request replays; a new request on a finished work or with a stale version is refused.
  assert.deepEqual(await store.record(manual('m1'), w.version), { ok: true, value: done });
  assert.deepEqual(await store.record(manual('m2'), done.version), error('invalid'));
  assert.deepEqual(await store.record(manual('m3'), w.version), error('conflict'));
  assert.equal(value(await store.load(f.inputs.today))!.work.find(x => x.id === w.id)!.status, 'done');
});

test('hand confirmation covers only what remains after an exemption, and undo returns the work to active', async () => {
  const { store, w, manual } = await linkedDay();
  if (w.targetIds.length < 2) return;
  const [first, ...rest] = w.targetIds;
  const exempt = value(await store.record(manual('ex', [first], { source: 'exemption', reason: 'Đã biết' }), w.version));
  assert.equal(exempt.status, 'active');
  assert.deepEqual(await store.record(manual('m-all'), exempt.version), error('invalid'));
  const done = value(await store.record(manual('m-rest', rest), exempt.version));
  assert.equal(done.status, 'done');
  const undo = value(await store.record(manual('m-undo', rest, { source: 'undo', reverses: 'm-rest' }), done.version));
  assert.equal(undo.status, 'active');
  assert.deepEqual(undo.completedIds, []);
  assert.deepEqual(undo.exemptIds, [first]);
  assert.equal(value(await store.record(manual('m-again', rest), undo.version)).status, 'done');
});

test('hand confirmation never answers a due or vocab work, and undo of it needs the atomic path for neither', async () => {
  const { store, due, vocab } = await dayWithKanji();
  for (const work of [due, vocab]) {
    const started = await begin(store, work);
    const fake: EvidenceRequest = {
      enrollmentId: work.enrollmentId, workId: work.id, id: 'f-' + work.id, requestId: 'f-' + work.id, source: 'manual',
      at: '2027-01-04T05:00:00Z', targetIds: work.targetIds,
    };
    assert.deepEqual(await store.record(fake, started.version), error('invalid'));
  }
});

test('a linked work needs to be active, and manual evidence on targets is only restorable for linked work', async () => {
  const { store, w, manual } = await linkedDay();
  await db.roadmapWork.put({ ...w, status: 'pending', resumeKey: undefined });
  const pending = value(await store.load('2027-01-04'))!.work.find(x => x.id === w.id)!;
  assert.deepEqual(await store.record(manual('m-pending'), pending.version), error('invalid'));
  await db.roadmapWork.put({ ...pending, status: 'active', resumeKey: w.id + ':s', mode: 'checklist' });
  const other = value(await store.load('2027-01-04'))!.work.find(x => x.id === w.id)!;
  assert.deepEqual(await store.record(manual('m-mode'), other.version), error('invalid'));
});

test('restoring a backup rejects hand-made evidence on targets of a non-linked work and keeps the linked one', async () => {
  const { store, f, w, manual } = await linkedDay();
  value(await store.record(manual('m1'), w.version));
  const h = value(await store.history(f.inputs.enrollment.id));
  const ok = validateRoadmapBackup({ version: 1, histories: [h] });
  assert.ok(ok.ok, JSON.stringify(ok));
  const forged = structuredClone(h);
  for (const day of forged.snapshots) for (const x of day.work) if (x.id === w.id) x.mode = 'checklist';
  assert.equal(validateRoadmapBackup({ version: 1, histories: [forged] }).ok, false);
});
