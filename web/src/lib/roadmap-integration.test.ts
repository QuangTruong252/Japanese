import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { db } from './db.ts';
import type { Calendar, Catalog, Plan, Result, SessionDraft, Work } from './roadmap-contract.ts';
import { createComposeDay } from './roadmap-daily.ts';
import {
  buildCalendar, buildInputs, canResumeStale, keepRestOpen, openRestDays, calendarForWrite, dayBudget, reservedTargets, staleResume, checkLaunch, closeRest, dayInZone, findWork, launchReason, loadDraft, movedTo,
  planShift, resolveMapQuery, saveDraft, stateStamp, startWork, templateFor, unplacedOpen, waitingByDay, weekOfPlan,
} from './roadmap-integration.ts';
import { applyMove, createSourcesCache, readAppReads } from './roadmap-integration-data.ts';
import { loadRoadmapSources } from './roadmap-plan-data.ts';
import { defaultDraft } from './roadmap-main.ts';
import { isReservedDay, previewMove, validateMove } from './roadmap-recovery.ts';
import { createRoadmapStore } from './roadmap-store.ts';
import { selectDue } from './roadmap-study.ts';

const value = <T>(r: Result<T>): T => { assert.ok(r.ok, JSON.stringify(r)); return r.value; };
let sources: { plan: Plan; catalog: Catalog } | null = null;
async function real() { return (sources ??= value(await loadRoadmapSources('original'))); }

async function setup(schedule: 'original' | 'january' = 'original') {
  const { plan, catalog } = schedule === 'original' ? await real() : value(await loadRoadmapSources());
  await Promise.all(db.tables.map(t => t.clear()));
  let clock = new Date(plan.start + 'T05:00:00Z');
  let calendar: Calendar | undefined;
  const store = createRoadmapStore({
    composeDay: createComposeDay(selectDue), now: () => clock, validateMove: (h, c) => validateMove(h, c, calendar),
  });
  const enrollment = value(await store.enroll({
    dailyWordCap: 15, weekdayMinutes: 60, saturdayMinutes: 90, planId: plan.planId, revision: plan.revision,
    zone: plan.zone, start: plan.start, exam: plan.exam, tentative: plan.tentative, learnedThroughLesson: 12,
    enrollmentId: 'int-1', requestId: 'enroll-1', expectedVersion: 0,
  }));
  async function open(day: string) {
    clock = new Date(day + 'T05:00:00Z');
    const e = value(await store.getEnrollment())!;
    const history = value(await store.history(e.id));
    const reads = value(await readAppReads({
      now: clock, zone: e.zone, reviewBatchSize: 20, askable: async () => new Set(['vocab-01-01']),
    }));
    const inputs = value(buildInputs({ enrollment: e, plan, catalog, history, today: day, now: clock.toISOString(), reads, drafts: [] }));
    return value(await store.ensureDay({ ...inputs, enrollmentId: e.id, requestId: 'ensure-' + day, expectedVersion: e.version }));
  }
  return { plan, catalog, store, enrollment, open, setCalendar: (c: Calendar | undefined) => { calendar = c; } };
}

test('January schedule: week 1 is test, due cards, closing session; new vocabulary starts on 11 January', async () => {
  const s = await setup('january');
  const createdAt = '2027-01-02T10:00:00Z';
  await db.reviewItems.put({
    targetId: 'vocab-01-01', targetType: 'vocab', lesson: 1, incorrectCount: 0, correctCount: 1,
    dueAt: new Date('2027-01-03T00:00:00Z'), fsrsCard: {} as never, updatedAt: createdAt, createdAt, recentElapsedMs: [],
  });
  // Thứ Hai là bài kiểm tra, chưa xếp thẻ đến hạn để không gợi nhớ trước khi đo.
  const test = await s.open('2027-01-04');
  assert.deepEqual(test.work.map(w => [w.kind, w.minutes]), [['exercise', 35]]);
  assert.equal(test.outstandingDue, 1);
  const tuesdayToFriday = await s.open('2027-01-08');
  const due = tuesdayToFriday.work.find(w => w.mode === 'due');
  assert.ok(due && due.required && due.targetIds.includes('vocab-01-01'));
  assert.equal(tuesdayToFriday.work.filter(w => w.required).length, 1);
  const saturday = await s.open('2027-01-09');
  assert.deepEqual(saturday.work.filter(w => w.required).map(w => [w.kind, w.minutes]), [['exercise', 20], ['review', 25]]);
  assert.deepEqual(saturday.work.filter(w => !w.required).map(w => w.kind).sort(), ['listening', 'speaking']);
  const monday = await s.open('2027-01-11');
  // Thẻ đến hạn đã được giao từ thứ Sáu 08/01 nên thứ Hai chỉ còn từ mới bài 15.
  assert.equal(monday.work.find(w => w.mode === 'vocab')?.lesson, 15);
});

test('dayInZone follows the zone of the plan, not the device', () => {
  const at = new Date('2027-01-03T18:30:00Z');
  assert.equal(dayInZone(at, 'Asia/Bangkok'), '2027-01-04');
  assert.equal(dayInZone(at, 'UTC'), '2027-01-03');
  assert.equal(dayInZone(at, 'Not/AZone').length, 10);
});

test('resolveMapQuery: map, week by number, day decides the week, outside the plan', async () => {
  const { plan } = await real();
  assert.deepEqual(resolveMapQuery({}, plan, 0), { kind: 'map' });
  assert.deepEqual(resolveMapQuery({ work: 'a:b' }, plan, 0), { kind: 'work', id: 'a:b' });
  const w1 = resolveMapQuery({ tuan: '1' }, plan, 0);
  assert.ok(w1.kind === 'week' && w1.week === 1 && w1.day === plan.start && w1.canonical);
  const fixed = resolveMapQuery({ tuan: '5', ngay: plan.start }, plan, 0);
  assert.ok(fixed.kind === 'week' && fixed.week === 1 && !fixed.canonical, 'day wins over a contradicting week');
  for (const query of [{ tuan: '0' }, { tuan: '49' }, { tuan: 'x' }, { ngay: '2030-01-01' }, { ngay: 'bad' }]) {
    assert.equal(resolveMapQuery(query, plan, 0).kind, 'outside', JSON.stringify(query));
  }
});

test('templateFor and weekOfPlan follow a shifted enrollment', async () => {
  const { plan } = await real();
  assert.equal(templateFor(plan, 0, plan.start)?.day, plan.start);
  const next = new Date(Date.parse(plan.start + 'T00:00:00Z') + 7 * 86400000).toISOString().slice(0, 10);
  assert.equal(templateFor(plan, 7, next)?.day, next);
  assert.equal(templateFor(plan, 7, next)?.tasks[0].id, templateFor(plan, 0, plan.start)?.tasks[0].id);
  assert.equal(weekOfPlan(plan, 7, next)?.week, 1);
  assert.equal(templateFor(plan, 0, '2020-01-01'), null);
});

test('readAppReads reads only: due cards with askable flags, learned words, new words today', async () => {
  await real();
  await Promise.all(db.tables.map(t => t.clear()));
  const mk = (targetId: string, dueAt: Date, createdAt: string) => ({
    targetId, targetType: 'vocab' as const, lesson: 1, incorrectCount: 0, correctCount: 1, dueAt,
    fsrsCard: {} as never, updatedAt: createdAt, createdAt, recentElapsedMs: [],
  });
  await db.reviewItems.bulkPut([
    mk('vocab-01-01', new Date('2027-01-03T00:00:00Z'), '2027-01-03T10:00:00Z'),
    mk('vocab-01-02', new Date('2027-01-03T00:00:00Z'), '2027-01-04T01:00:00Z'),
    mk('vocab-01-03', new Date('2027-02-01T00:00:00Z'), '2027-01-04T02:00:00Z'),
  ]);
  const before = await db.reviewItems.count();
  const reads = value(await readAppReads({
    now: new Date('2027-01-04T05:00:00Z'), zone: 'Asia/Bangkok', reviewBatchSize: 20,
    askable: async lessons => { assert.deepEqual(lessons, [1]); return new Set(['vocab-01-01']); },
  }));
  assert.deepEqual(reads.due, [
    { targetId: 'vocab-01-01', dueAt: '2027-01-03T00:00:00.000Z', askable: true },
    { targetId: 'vocab-01-02', dueAt: '2027-01-03T00:00:00.000Z', askable: false },
  ]);
  assert.equal(reads.learnedIds.length, 3);
  assert.equal(reads.newWordsToday, 2);
  assert.equal(await db.reviewItems.count(), before);
  const failed = await readAppReads({
    now: new Date('2027-01-04T05:00:00Z'), zone: 'Asia/Bangkok', reviewBatchSize: 20, askable: async () => { throw new Error('x'); },
  });
  assert.deepEqual(failed.ok ? null : failed.code, 'unavailable', 'a lesson that fails to load is not treated as nothing due');
});

test('R1 flow: enroll, open today, start with resumeKey, replay, manual confirm, move and undo check', async () => {
  const s = await setup();
  const snapshot = await s.open(s.plan.start);
  const vocab = snapshot.work.find(w => w.mode === 'vocab' && w.status === 'pending');
  assert.ok(vocab, 'a vocab task is handed out on day one');

  // Stale day: the same work seen on another day cannot be launched.
  const e = value(await s.store.getEnrollment())!;
  const stale = checkLaunch({ work: vocab, enrollment: e, today: '2027-01-05', catalog: s.catalog, drafts: [] });
  assert.equal(stale.ok ? null : stale.detail, 'day');
  assert.equal(checkLaunch({ work: vocab, enrollment: { ...e, state: 'paused' }, today: s.plan.start, catalog: s.catalog, drafts: [] }).ok, false);
  assert.equal(checkLaunch({ work: vocab, enrollment: { ...e, id: 'other' }, today: s.plan.start, catalog: s.catalog, drafts: [] }).ok, false);

  const went: string[] = [];
  const run = () => startWork({
    store: s.store, work: vocab, today: s.plan.start, catalog: s.catalog, readDrafts: () => [],
    go: launch => { went.push(launch.href); return { ok: true, value: undefined }; },
  });
  const launched = value(await run());
  assert.match(launched.href, /\/hoc\/13\/tu-vung\?work=/);
  const after = findWork(value(await s.store.history(e.id)), vocab.id)!;
  assert.equal(after.status, 'active');
  assert.equal(after.resumeKey, launched.resumeKey, 'the resumeKey given to the runner is the one stored');

  // A second click is a resume: it must reuse the stored key and not write again.
  const again = value(await startWork({
    store: s.store, work: after, today: s.plan.start, catalog: s.catalog, readDrafts: () => [],
    go: launch => { went.push(launch.href); return { ok: true, value: undefined }; },
  }));
  assert.equal(again.resumeKey, launched.resumeKey);
  assert.equal(findWork(value(await s.store.history(e.id)), vocab.id)!.version, after.version);
  assert.equal(went.length, 2);

  // A runner that cannot open still leaves the work active, never half-started without a key.
  const blocked = await startWork({
    store: s.store, work: after, today: s.plan.start, catalog: s.catalog, readDrafts: () => [],
    go: () => ({ ok: false, code: 'unavailable', detail: 'preview-runner-blocked' }),
  });
  assert.equal(blocked.ok, false);
  assert.match(launchReason(blocked.ok ? { ok: false, code: 'invalid' } : blocked), /Bản thử/);

  // Draft that does not match the stored resumeKey blocks opening before the runner writes anything.
  const mismatched = checkLaunch({
    work: after, enrollment: e, today: s.plan.start, catalog: s.catalog,
    drafts: [{ resumeKey: 'other-key', workId: after.id, targetIds: after.targetIds, position: 1, answers: [] }],
  });
  assert.equal(mismatched.ok ? null : mismatched.detail, 'draft');

  // Move: the calendar used to validate is the one built now, rest days closed unless the change uses them.
  const history = value(await s.store.history(e.id));
  const day = history.snapshots.find(x => x.daily.day === s.plan.start)!;
  const calendar = buildCalendar({ enrollment: e, plan: s.plan, history, today: s.plan.start, requestId: 'move:' + stateStamp(history), drafts: [] });
  assert.ok(calendar.days.every(d => d.template.day > s.plan.start));
  assert.ok(calendar.days.some(d => d.template.rest && d.capacity > 0), 'panel may offer a rest day');
  const preview = value(previewMove(day, calendar, 15));
  const closed = closeRest(calendar, preview);
  assert.ok(closed.days.filter(d => d.template.rest).every(d => d.capacity === 0));
  s.setCalendar(closed);
  const applied = await s.store.apply(preview);
  s.setCalendar(undefined);
  assert.ok(applied.ok, JSON.stringify(applied));
  const moved = value(await s.store.history(e.id));
  assert.notEqual(stateStamp(moved), stateStamp(history), 'a committed move gives the next calendar a new request id');
  assert.ok(movedTo(moved, s.plan.start) !== null || unplacedOpen(moved) > 0 || preview.moves.length === 0);
  assert.equal(typeof waitingByDay(moved), 'object');
});

test('unplaced work for today is counted by original day, never as a rest day', async () => {
  const s = await setup();
  const snap = await s.open(s.plan.start);
  const base = value(await s.store.history(s.enrollment.id));
  const parked: Work = { ...snap.work[0], id: 'parked', originId: snap.work[0].originId, status: 'pending', required: true };
  const fake = { ...base, unplaced: [parked] };
  assert.deepEqual(waitingByDay(fake), { [parked.originalDay]: 1 });
  assert.equal(unplacedOpen(fake), 1);
  assert.deepEqual(waitingByDay(null), {});
});

test('buildInputs: quota, budget by weekday, reserved targets and no day outside the plan', async () => {
  const { plan, catalog } = await real();
  const enrollment = { id: 'x', planId: plan.planId, revision: plan.revision, zone: plan.zone, start: plan.start,
    exam: plan.exam, tentative: true, state: 'active' as const, version: 1, dailyWordCap: 15, weekdayMinutes: 45, saturdayMinutes: 120 };
  const reads = { due: [], learnedIds: ['vocab-13-01'], newWordsToday: 6, reviewBatchSize: 20 };
  const mon = value(buildInputs({ enrollment, plan, catalog, history: null, today: plan.start, now: plan.start + 'T05:00:00Z', reads, drafts: [] }));
  assert.equal(mon.budget, 45);
  assert.equal(mon.remainingQuota, 9);
  assert.deepEqual(mon.learnedIds, ['vocab-13-01']);
  assert.ok(mon.remainingVocabSessions >= 1);
  const sat = value(buildInputs({ enrollment, plan, catalog, history: null, today: '2027-01-09', now: '2027-01-09T05:00:00Z', reads, drafts: [] }));
  assert.equal(sat.budget, 120);
  const out = buildInputs({ enrollment, plan, catalog, history: null, today: '2027-12-30', now: '2027-12-30T05:00:00Z', reads, drafts: [] });
  assert.equal(out.ok, false);
  assert.equal(planShift(plan, enrollment), 0);
});

test('draft survives the settings page, and a broken draft falls back', () => {
  const memory = new Map<string, string>();
  const slot = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k) };
  const fallback = defaultDraft('2027-01-04');
  assert.deepEqual(loadDraft(slot, fallback), fallback);
  const edited = { ...fallback, dailyWordCap: 20 };
  saveDraft(slot, edited);
  assert.deepEqual(loadDraft(slot, fallback), edited);
  memory.set([...memory.keys()][0], '{"dailyWordCap":-1}');
  assert.deepEqual(loadDraft(slot, fallback), fallback);
  assert.deepEqual(loadDraft(null, fallback), fallback);
});

async function movable() {
  const s = await setup();
  await s.open(s.plan.start);
  const e = value(await s.store.getEnrollment())!;
  const history = value(await s.store.history(e.id));
  const day = history.snapshots.find(x => x.daily.day === s.plan.start)!;
  const offered = buildCalendar({ enrollment: e, plan: s.plan, history, today: s.plan.start, requestId: 'move:' + stateStamp(history), drafts: [] });
  const change = value(previewMove(day, offered, 15));
  const now = () => new Date(s.plan.start + 'T05:00:00Z');
  return { s, e, history, offered, change, now };
}

test('applyMove: writes with a calendar rebuilt at write time, retry replays, stale day and fresh draft are refused', async () => {
  const m = await movable();
  const args = { change: m.change, offered: m.offered, plan: m.s.plan, readDrafts: () => [], now: m.now };

  // Crossing midnight since the panel was opened: no guess, report conflict and write nothing.
  const late = await applyMove({ ...args, now: () => new Date(Date.parse(m.s.plan.start + 'T00:00:00Z') + 2 * 86400000) });
  assert.deepEqual([late.ok, late.ok ? '' : late.code, late.ok ? '' : late.detail], [false, 'conflict', 'day']);

  // A draft created after the preview protects the work it belongs to.
  const moved = m.change.before[0]?.work.find(w => w.status === 'pending');
  if (moved) {
    const draft: SessionDraft = { resumeKey: 'k', workId: moved.id, targetIds: [], position: 1, answers: [] };
    const blocked = await applyMove({ ...args, readDrafts: () => [draft] });
    assert.equal(blocked.ok, false);
  }
  assert.equal(stateStamp(value(await m.s.store.history(m.e.id))), stateStamp(m.history), 'refusals write nothing');

  assert.ok((await applyMove(args)).ok);
  const after = stateStamp(value(await m.s.store.history(m.e.id)));
  // Same request again (retry after a lost reply) replays instead of moving twice.
  assert.ok((await applyMove(args)).ok);
  assert.equal(stateStamp(value(await m.s.store.history(m.e.id))), after);
});

test('applyMove: two overlapping applies keep their own validators, exactly one wins', async () => {
  const m = await movable();
  const other = { ...m.change, requestId: m.change.requestId + '-b' };
  const base = { offered: m.offered, plan: m.s.plan, readDrafts: () => [], now: m.now };
  const results = await Promise.all([applyMove({ ...base, change: m.change }), applyMove({ ...base, change: other })]);
  assert.equal(results.filter(r => r.ok).length, 1);
  assert.equal(results.find(r => !r.ok)?.ok, false);
});

test('calendarForWrite opens only the rest days the panel offered and the change uses', async () => {
  const m = await movable();
  const rest = m.offered.days.find(d => d.template.rest && d.capacity > 0)!;
  const change = { ...m.change, moves: [{ workId: 'x', from: m.s.plan.start, to: rest.template.day, minutes: 5, reason: 'r' }] };
  const opened = value(calendarForWrite({ offered: m.offered, history: m.history, plan: m.s.plan, change, now: m.now(), drafts: [] }));
  assert.equal(opened.days.find(d => d.template.day === rest.template.day)!.capacity, rest.capacity);
  const notOffered = { ...m.offered, days: m.offered.days.map(d => (d.template.day === rest.template.day ? { ...d, capacity: 0 } : d)) };
  const closed = value(calendarForWrite({ offered: notOffered, history: m.history, plan: m.s.plan, change, now: m.now(), drafts: [] }));
  assert.equal(closed.days.find(d => d.template.day === rest.template.day)!.capacity, 0);
});

test('sources cache drops failures and catalogs with unavailable lessons so the next read reloads', async () => {
  const { plan, catalog } = await real();
  let calls = 0;
  const outcomes: Result<{ plan: Plan; catalog: Catalog }>[] = [
    { ok: false, code: 'unavailable' },
    { ok: true, value: { plan, catalog: { ...catalog, unavailableLessons: [13] } } },
    { ok: true, value: { plan, catalog } },
    { ok: true, value: { plan, catalog } },
  ];
  const cache = createSourcesCache(async () => outcomes[calls++]);
  assert.equal((await cache.get()).ok, false);
  assert.equal((await cache.get()).ok, true);
  const healed = await cache.get();
  assert.ok(healed.ok && healed.value.catalog.unavailableLessons.length === 0);
  await cache.get();
  assert.equal(calls, 3, 'a good result is cached');
  cache.reset();
  await cache.get();
  assert.equal(calls, 4, 'reset forces a reload');
});

test('reserved targets include open work of earlier days, so unlearned words are not issued again', async () => {
  const s = await setup();
  const snap = await s.open(s.plan.start);
  const history = value(await s.store.history(s.enrollment.id));
  const next = '2027-01-05';
  const targets = snap.work.filter(w => ['pending', 'active', 'blocked'].includes(w.status)).flatMap(w => w.targetIds);
  assert.ok(targets.length > 0);
  const reserved = reservedTargets(history, next);
  assert.ok(targets.every(t => reserved.includes(t)), 'yesterday open work stays reserved');
  assert.ok(reservedTargets(history, s.plan.start).every(t => !snap.work.some(w => w.targetIds.includes(t))), 'today own work is not reserved against itself');
});

test('quota is the smaller of the roadmap cap and what the app-wide new limit still allows', async () => {
  const { plan, catalog } = await real();
  const enrollment = { id: 'x', planId: plan.planId, revision: plan.revision, zone: plan.zone, start: plan.start,
    exam: plan.exam, tentative: true, state: 'active' as const, version: 1, dailyWordCap: 15, weekdayMinutes: 45, saturdayMinutes: 120 };
  const base = { due: [], learnedIds: [], newWordsToday: 0, reviewBatchSize: 20 };
  const input = (globalNewRemaining?: number) => value(buildInputs({
    enrollment, plan, catalog, history: null, today: plan.start, now: plan.start + 'T05:00:00Z',
    reads: { ...base, globalNewRemaining }, drafts: [],
  }));
  assert.equal(input(1).remainingQuota, 1);
  assert.equal(input(40).remainingQuota, 15);
  assert.equal(input(undefined).remainingQuota, 15);
});

test('readAppReads counts every new item against the app limit, not only vocabulary', async () => {
  await Promise.all(db.tables.map(t => t.clear()));
  const now = new Date('2027-01-04T05:00:00Z');
  const base = { dueAt: now, createdAt: now.toISOString(), lesson: 1 } as never;
  await db.reviewItems.bulkAdd([
    { ...(base as object), id: 'a', targetId: 'grammar-01-01' }, { ...(base as object), id: 'b', targetId: 'vocab-01-01' },
  ] as never);
  const r = value(await readAppReads({ now, zone: 'Asia/Bangkok', reviewBatchSize: 20, dailyNewLimit: 3, askable: async () => new Set() }));
  assert.equal(r.globalNewRemaining, 1);
  assert.equal(r.newWordsToday, 1);
});

test('practice-phase days keep the source minutes while study days use the personal budget', async () => {
  const { plan } = await real();
  const e = { id: 'x', planId: plan.planId, revision: plan.revision, zone: plan.zone, start: plan.start, exam: plan.exam,
    tentative: true, state: 'active' as const, version: 1, dailyWordCap: 15, weekdayMinutes: 60, saturdayMinutes: 90 };
  const week = plan.weeks.find(w => w.phase === 'practice')!;
  const d = week.days.find(x => !x.rest && x.totalMinutes > 90)!;
  assert.equal(dayBudget(e, d.day, { template: d, phase: week.phase }), d.totalMinutes);
  const study = plan.weeks[0];
  assert.equal(dayBudget(e, study.days[0].day, { template: study.days[0], phase: study.phase }), 60);
  // Ngày thi thử nằm ở phase n5 nhưng đề có thời lượng cố định, nên không bị cắt về 60 phút.
  const mock = plan.weeks.flatMap(w => w.days.map(x => ({ x, phase: w.phase }))).find(({ x }) => x.day === '2027-04-04')!;
  assert.ok(mock.x.tasks.some(t => t.mode === 'mock') && mock.phase !== 'practice');
  assert.equal(dayBudget(e, mock.x.day, { template: mock.x, phase: mock.phase }), mock.x.totalMinutes);
});

test('mock exam day places every part and the scoring task without a budget warning', async () => {
  const s = await setup('january');
  const snap = await s.open('2027-04-04');
  assert.ok(snap.work.some(w => w.mode === 'mock'));
  assert.equal(snap.daily.budget, snap.daily.originalMinutes);
  const history = value(await s.store.history('int-1'));
  assert.equal(unplacedOpen(history), 0);
  assert.ok(!(snap.warnings ?? []).some(m => m.includes('vượt ngân sách')));
});

test('an opened day can be resumed the next day when its draft still matches; new work cannot', async () => {
  const s = await setup();
  const snap = await s.open(s.plan.start);
  const work = snap.work.find(w => w.mode === 'vocab' || w.mode === 'due')!;
  const e = value(await s.store.getEnrollment())!;
  const launch = value(checkLaunch({ work, enrollment: e, today: s.plan.start, catalog: s.catalog, drafts: [] })).launch;
  value(await s.store.startWork({ enrollmentId: e.id, requestId: 'r1', expectedVersion: work.version, workId: work.id, resumeKey: launch.resumeKey }));
  const history = value(await s.store.history(e.id));
  const active = findWork(history, work.id)!;
  const draft: SessionDraft = { resumeKey: launch.resumeKey, workId: work.id, targetIds: active.targetIds.slice(0, 1), position: 1, answers: [] };
  const tomorrow = '2027-01-05';
  assert.equal(staleResume(history, tomorrow, [draft])?.id, work.id);
  assert.equal(staleResume(history, tomorrow, []), null, 'no draft, nothing to resume');
  assert.equal(canResumeStale(active, tomorrow, [draft]), true);
  assert.equal(canResumeStale(active, tomorrow, []), false);
  assert.equal(canResumeStale(active, s.plan.start, [draft]), false, 'same day is not a stale resume');
  assert.equal(canResumeStale({ ...active, status: 'pending' }, tomorrow, [draft]), false);
  const ok = checkLaunch({ work: active, enrollment: e, today: tomorrow, catalog: s.catalog, drafts: [draft] });
  assert.ok(ok.ok, JSON.stringify(ok));
  const stale = checkLaunch({ work: active, enrollment: e, today: tomorrow, catalog: s.catalog, drafts: [] });
  assert.equal(stale.ok ? null : stale.detail, 'day');
  const other = snap.work.find(w => w.id !== work.id && w.status === 'pending');
  if (other) assert.equal(checkLaunch({ work: other, enrollment: e, today: tomorrow, catalog: s.catalog, drafts: [] }).ok, false);
});

test('startWork refuses to open new work after midnight and keeps the work pending', async () => {
  const s = await setup();
  const snap = await s.open(s.plan.start);
  const e = value(await s.store.getEnrollment())!;
  const work = snap.work.find(w => w.status === 'pending' && (w.mode === 'vocab' || w.mode === 'due'))!;
  const result = await startWork({
    store: s.store, work, today: s.plan.start, catalog: s.catalog, readDrafts: () => [], go: () => ({ ok: true, value: undefined }),
    clock: () => new Date(Date.parse(s.plan.start + 'T00:00:00Z') + 2 * 86400000),
  });
  assert.deepEqual([result.ok, result.ok ? '' : result.detail], [false, 'day']);
  assert.equal(findWork(value(await s.store.history(e.id)), work.id)!.status, 'pending');
});

test('rest days open only for the set the learner chose, independent of the change moves', async () => {
  const m = await movable();
  const rests = m.offered.days.filter(d => d.template.rest && d.capacity > 0).map(d => d.template.day);
  assert.ok(rests.length > 0);
  const none = keepRestOpen(m.offered, []);
  assert.deepEqual(openRestDays(none), []);
  const one = keepRestOpen(m.offered, [rests[0]]);
  assert.deepEqual(openRestDays(one), [rests[0]]);
  // The write calendar follows the chosen set even when the change itself moves nothing into a rest day.
  const written = calendarForWrite({ offered: none, history: m.history, plan: m.s.plan, change: m.change, now: m.now(), drafts: [] });
  assert.deepEqual(openRestDays(value(written)), []);
});

test('a reserved day is recognised as unfinished so its own work is still composed', async () => {
  const m = await movable();
  value(await m.s.store.apply(m.change));
  const history = value(await m.s.store.history(m.e.id));
  const receiving = history.snapshots.filter(x => x.daily.day > m.s.plan.start);
  assert.ok(receiving.length === 0 || receiving.some(x => isReservedDay(x)), 'a move into an unopened day leaves a reservation');
});
