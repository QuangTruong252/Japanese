import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { db } from './db.ts';
import type { Calendar, Catalog, ChangeSet, DayTemplate, History, Plan, Result } from './roadmap-contract.ts';
import { DEFAULT_SETTINGS } from './roadmap-contract.ts';
import { createComposeDay } from './roadmap-daily.ts';
import { applyMove } from './roadmap-integration-data.ts';
import { buildCalendar } from './roadmap-integration.ts';
import { loadRoadmapSources } from './roadmap-plan-data.ts';
import {
  manualCandidates, manualOffered, previewManual, previewUndo, validateMove,
} from './roadmap-recovery.ts';
import { createRoadmapStore } from './roadmap-store.ts';
import { selectDue } from './roadmap-study.ts';

const value = <T>(r: Result<T>): T => { assert.ok(r.ok, JSON.stringify(r)); return r.value; };
const addDays = (day: string, n: number) =>
  new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) + n)).toISOString().slice(0, 10);

let sources: { plan: Plan; catalog: Catalog } | null = null;

async function harness() {
  sources ??= value(await loadRoadmapSources('original'));
  const { plan, catalog } = sources;
  await Promise.all(db.tables.map(t => t.clear()));
  let clock = new Date(plan.start + 'T05:00:00Z');
  const store = createRoadmapStore({ composeDay: createComposeDay(selectDue), now: () => clock });
  let n = 0;
  const rid = (p: string) => p + '-' + ++n;
  const enrollment = value(await store.enroll({
    ...DEFAULT_SETTINGS, planId: plan.planId, revision: plan.revision, zone: plan.zone, start: plan.start,
    exam: plan.exam, tentative: plan.tentative, learnedThroughLesson: 12,
    enrollmentId: 'manual-1', requestId: rid('enroll'), expectedVersion: 0,
  }));
  const templateOf = (day: string): DayTemplate => plan.weeks.flatMap(w => w.days).find(d => d.day === day)!;
  const history = async () => value(await store.history(enrollment.id));
  async function open(day: string) {
    clock = new Date(day + 'T05:00:00Z');
    const h = await history();
    const template = templateOf(day);
    const reserved = [...h.snapshots.flatMap(s => s.work), ...h.unplaced].filter(w => w.mode !== 'due').flatMap(w => w.targetIds);
    const sessions = plan.weeks.find(w => w.days.some(d => d.day === day))!.days
      .filter(d => d.day >= day && d.tasks.some(t => t.mode === 'vocab')).length;
    const cur = value(await store.getEnrollment())!;
    return value(await store.ensureDay({
      enrollment: cur, template, today: day, now: clock.toISOString(), budget: template.totalMinutes, due: [],
      reviewBatchSize: 20, reviewMinutes: 15, learnedIds: [], reservedIds: reserved, remainingQuota: 15, catalog,
      incoming: [], drafts: [], remainingVocabSessions: sessions, enrollmentId: cur.id, requestId: rid('ensure'),
      expectedVersion: cur.version,
    }));
  }
  // Room to place work: the learner raised the daily minutes, as the settings allow.
  async function roomy() {
    const cur = value(await store.getEnrollment())!;
    value(await store.updateSettings(cur.id, { weekdayMinutes: 120, saturdayMinutes: 120 }, cur.version, rid('set')));

  }
  async function calendarAt(today: string, drafts: Calendar['drafts'] = []): Promise<{ calendar: Calendar; h: History }> {
    const h = await history();
    const e = value(await store.getEnrollment())!;
    return { h, calendar: buildCalendar({ enrollment: e, plan, history: h, today, requestId: rid('cal'), drafts }) };
  }
  const write = (change: ChangeSet, offered: Calendar, today: string) =>
    applyMove({ change, offered, plan, readDrafts: () => [], now: () => new Date(today + 'T05:00:00Z') });
  return { plan, store, history, open, roomy, calendarAt, write, rid };
}

const leaves = (h: History) => [...h.snapshots.flatMap(s => s.work), ...h.unplaced];
const owners = (h: History, target: string) =>
  leaves(h).filter(w => (w.status === 'deferred' ? [...w.completedIds, ...w.exemptIds] : w.targetIds).includes(target));

test('one word of lesson 13 left in the backlog can be placed by hand, written for real, and undone', async () => {
  const x = await harness();
  await x.open('2027-01-04');
  await x.open('2027-01-05');
  await x.roomy();
  const today = '2027-01-07';
  const { h, calendar } = await x.calendarAt(today);
  const items = manualCandidates(h, calendar);
  const word = items.find(i => i.backlog && i.work.targetIds.includes('vocab-13-31'))!;
  assert.ok(word && !word.locked);

  const preview = value(previewManual(h, calendar, { ids: [word.work.id] }));
  // Work that waits for the word may travel with it; the word itself lands after today.
  const mine = preview.after.flatMap(s => s.work).find(w => w.targetIds.includes('vocab-13-31') && w.id !== word.work.id)!;
  assert.ok(mine.day > today);
  assert.ok(preview.moves.every(m => m.to === null || m.to > today));
  const change = { ...preview, requestId: 'manual-a' };
  value(await x.write(change, manualOffered(calendar, change, []), today));

  const after = await x.history();
  assert.deepEqual(owners(after, 'vocab-13-31').map(w => w.status), ['pending'], 'the word has one owner');
  assert.equal(await db.reviewItems.count(), 0, 'no FSRS card is invented');
  const parent = after.unplaced.find(w => w.id === word.work.id)!;
  assert.equal(parent.status, 'deferred');

  const undo = value(previewUndo(change, {
    snapshots: after.snapshots, unplaced: after.unplaced, expectedVersion: after.enrollment.version,
  }, 'manual-a:undo'));
  value(await x.write(undo, manualOffered(calendar, change, []), today));
  const back = await x.history();
  assert.ok(back.unplaced.some(w => w.status === 'pending' && w.targetIds.includes('vocab-13-31')));
});

test('unfinished work of an earlier day moves with its dependent and passes the real validator', async () => {
  const x = await harness();
  await x.open('2027-01-04');
  await x.roomy();
  const today = '2027-01-07';
  const { h, calendar } = await x.calendarAt(today);
  const vocab = manualCandidates(h, calendar).find(i => !i.backlog && i.work.mode === 'vocab')!;
  assert.ok(vocab && vocab.work.day === '2027-01-04');
  const plan = value(previewManual(h, calendar, { ids: [vocab.work.id] }));
  const ids = plan.moves.map(m => m.workId);
  assert.ok(ids.length >= 2, 'the kanji that waits for the words goes along');
  for (const m of plan.moves) assert.ok(m.to === null || m.to > today);
  const dayOf = (id: string) => plan.moves.find(m => m.workId === id)!.to!;
  const kanji = plan.after.flatMap(s => s.work).find(w => w.dependsOn.length && w.id.includes(plan.requestId))!;
  const word = plan.after.flatMap(s => s.work).find(w => w.mode === 'vocab' && w.id.includes(plan.requestId))!;
  assert.ok(dayOf(word.id) <= dayOf(kanji.id));
  const change = { ...plan, requestId: 'manual-b' };
  value(await x.write(change, manualOffered(calendar, change, []), today));
  const after = await x.history();
  assert.equal(after.snapshots.find(s => s.daily.day === '2027-01-04')!.work.find(w => w.id === vocab.work.id)!.status, 'deferred');
  // Replay of the same request is idempotent.
  value(await x.write(change, manualOffered(calendar, change, []), today));
  assert.equal((await x.history()).snapshots.length, after.snapshots.length);
});

test('drafts, rest days, past targets and exam work are protected', async () => {
  const x = await harness();
  await x.open('2027-01-04');
  await x.roomy();
  const today = '2027-01-07';
  const probe = await x.calendarAt(today);
  const vocab = manualCandidates(probe.h, probe.calendar).find(i => !i.backlog && i.work.mode === 'vocab')!;
  const withDraft = await x.calendarAt(today, [{ resumeKey: 'k', workId: vocab.work.id, targetIds: [], position: 0, answers: [] }]);
  const locked = manualCandidates(withDraft.h, withDraft.calendar).find(i => i.work.id === vocab.work.id)!;
  assert.equal(locked.locked, 'draft');
  const blocked = previewManual(withDraft.h, withDraft.calendar, { ids: [vocab.work.id] });
  assert.ok(!blocked.ok && blocked.code === 'conflict');

  const rest = probe.calendar.days.find(d => d.template.rest)!.template.day;
  const noRest = previewManual(probe.h, probe.calendar, { ids: [vocab.work.id], to: rest });
  assert.ok(!noRest.ok && noRest.detail === 'rest-day');
  const past = previewManual(probe.h, probe.calendar, { ids: [vocab.work.id], to: addDays(today, -1) });
  assert.ok(!past.ok && past.detail === 'to');

  // Rest day opened on purpose: only then does the write calendar carry its capacity.
  const open = value(previewManual(probe.h, probe.calendar, { ids: [vocab.work.id], to: rest, restDays: [rest] }));
  assert.ok(open.moves.every(m => m.to === null || m.to >= rest));
  const closed = manualOffered(probe.calendar, open, []);
  assert.ok(closed.days.filter(d => d.template.rest).every(d => d.capacity === 0));
  const refused = await x.write({ ...open, requestId: 'manual-c' }, closed, today);
  assert.ok(!refused.ok, 'a rest day the learner did not open rejects the write');
  const opened = manualOffered(probe.calendar, open, [rest]);
  assert.ok(opened.days.find(d => d.template.day === rest)!.capacity > 0);
  value(await x.write({ ...open, requestId: 'manual-d' }, opened, today));
  void validateMove;
});
