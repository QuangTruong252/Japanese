import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Transaction } from 'dexie';
import { db } from './db.ts';
import type {
  Calendar, Catalog, DayTemplate, EnrollConfig, EvidenceRequest, History, Inputs, Plan, Result, Snapshot, Work,
} from './roadmap-contract.ts';
import { DEFAULT_SETTINGS } from './roadmap-contract.ts';
import { createComposeDay } from './roadmap-daily.ts';
import { normalizePlan } from './roadmap-plan.ts';
import { loadPlanBundle, loadRoadmapSources } from './roadmap-plan-data.ts';
import { summarize } from './roadmap-progress.ts';
import { previewMove, previewUndo, validateMove } from './roadmap-recovery.ts';
import { createRoadmapStore } from './roadmap-store.ts';
import { resolveLaunch, selectDue } from './roadmap-study.ts';

const value = <T>(r: Result<T>): T => { assert.ok(r.ok, JSON.stringify(r)); return r.value; };
const addDays = (day: string, n: number) =>
  new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) + n)).toISOString().slice(0, 10);

let sources: { plan: Plan; catalog: Catalog } | null = null;
async function real() {
  sources ??= value(await loadRoadmapSources('original'));
  return sources;
}

// Test-side stand-in for the root integration: it only assembles Inputs from stored history and the plan.
async function harness(opts: { start?: string; learnedThroughLesson?: number; missingLesson?: number } = {}) {
  let { plan, catalog } = await real();
  if (opts.missingLesson) {
    const lessons = { ...catalog.lessons };
    delete lessons[opts.missingLesson];
    catalog = { ...catalog, lessons, unsupportedLessons: [opts.missingLesson] };
    plan = value(normalizePlan(await loadPlanBundle(), catalog));
  }
  await Promise.all(db.tables.map(t => t.clear()));
  let clock = new Date(plan.start + 'T05:00:00Z');
  let calendar: Calendar | undefined;
  const newStore = () => createRoadmapStore({
    composeDay: createComposeDay(selectDue), now: () => clock,
    validateMove: (h, c) => validateMove(h, c, calendar),
  });
  const store = newStore();
  let n = 0;
  const rid = (p: string) => p + '-' + ++n;
  const weekOf = (day: string) => plan.weeks.find(w => w.days.some(d => d.day === day))!;
  const templateOf = (day: string): DayTemplate => weekOf(day).days.find(d => d.day === day)!;
  const config: EnrollConfig = {
    ...DEFAULT_SETTINGS, planId: plan.planId, revision: plan.revision, zone: plan.zone, start: opts.start ?? plan.start,
    exam: plan.exam, tentative: plan.tentative, learnedThroughLesson: opts.learnedThroughLesson ?? 12,
    enrollmentId: 'cross-1', requestId: rid('enroll'), expectedVersion: 0,
  };
  const enrollment = value(await store.enroll(config));
  const dueList = (now: string) => Array.from({ length: 24 }, (_, i) => ({
    targetId: `vocab-${String(1 + Math.floor(i / 12)).padStart(2, '0')}-${String(1 + (i % 12)).padStart(2, '0')}`,
    dueAt: addDays(now.slice(0, 10), -1) + 'T00:00:00Z', askable: true,
  }));
  const history = async () => value(await store.history(enrollment.id));
  async function open(day: string, extra: { budget?: number; quota?: number; due?: Inputs['due']; store?: typeof store } = {}) {
    clock = new Date(day + 'T05:00:00Z');
    const h = await history();
    const template = templateOf(day);
    const reviewed = (await db.reviewItems.toArray()).map(r => r.targetId);
    const reserved = [...h.snapshots.flatMap(s => s.work), ...h.unplaced].filter(w => w.mode !== 'due').flatMap(w => w.targetIds);
    const week = weekOf(day);
    const sessions = week.days.filter(d => d.day >= day && d.tasks.some(t => t.kind === 'vocab' && t.mode === 'vocab')).length;
    const target = extra.store ?? store;
    const cur = value(await target.getEnrollment())!;
    return target.ensureDay({
      enrollment: cur, template, today: day, now: clock.toISOString(), budget: extra.budget ?? template.totalMinutes,
      due: extra.due ?? dueList(clock.toISOString()), reviewBatchSize: 20, reviewMinutes: 15,
      learnedIds: reviewed, reservedIds: reserved, remainingQuota: extra.quota ?? 15, catalog, incoming: [], drafts: [],
      remainingVocabSessions: sessions, enrollmentId: cur.id, requestId: rid('ensure'), expectedVersion: cur.version,
    });
  }
  const lookup = (snap: Snapshot, id: string) => snap.work.find(w => w.templateId === id)!;
  // The calendar the root would build right before a write: stored days, approved capacity, full backlog.
  async function buildCalendar(today: string, extraCapacity: number, days = 8): Promise<Calendar> {
    const h = await history();
    const cur = value(await store.getEnrollment())!;
    calendar = {
      enrollmentId: cur.id, requestId: rid('cal'), expectedVersion: cur.version, today, exam: plan.exam, drafts: [],
      unplaced: h.unplaced,
      days: Array.from({ length: days }, (_, i) => addDays(today, i + 1)).map(day => {
        const template = templateOf(day);
        return {
          template, snapshot: h.snapshots.find(s => s.daily.day === day) ?? null,
          capacity: template.rest ? 0 : template.totalMinutes + extraCapacity,
        };
      }),
    };
    return calendar;
  }
  return {
    plan, catalog, store, newStore, enrollment, history, open, rid, templateOf, lookup, buildCalendar,
    setClock: (d: Date) => { clock = d; },
  };
}


type H = Awaited<ReturnType<typeof harness>>;

const leaves = (h: History) => [...h.snapshots.flatMap(s => s.work), ...h.unplaced];
// A target is owned by one place only: live work, backlog, or the finished part of a deferred source.
function ownership(h: History) {
  const seen = new Map<string, string[]>();
  for (const w of leaves(h)) {
    if (w.mode === 'due') continue;
    const ids = w.status === 'deferred' ? [...w.completedIds, ...w.exemptIds] : w.targetIds;
    // Kanji characters legitimately recur across words of different days; only words and patterns must be unique.
    for (const id of ids.filter(x => !x.startsWith('kanji-'))) seen.set(id, [...(seen.get(id) ?? []), w.id]);
  }
  return seen;
}
const duplicates = (h: History) => [...ownership(h)].filter(([, owners]) => owners.length > 1);

async function saveRecall(h: H, work: Work, ids: string[], source: 'recall' | 'session' = 'recall', tag = 'a') {
  const launch = value(resolveLaunch(work, h.catalog));
  let current = work;
  if (work.status === 'pending') {
    current = value(await h.store.startWork({
      enrollmentId: work.enrollmentId, requestId: h.rid('start'), expectedVersion: work.version, workId: work.id,
      resumeKey: launch.resumeKey,
    }));
  }
  const event: EvidenceRequest = {
    enrollmentId: work.enrollmentId, workId: work.id, sessionId: launch.resumeKey, id: `${work.id}:${tag}`,
    requestId: h.rid('save'), source, at: new Date().toISOString(), targetIds: ids,
  };
  return value(await h.store.recordEvidenceInTransaction(event, current.version, async (tx: Transaction) => {
    for (const id of ids) await tx.table('reviewItems').put({ targetId: id, dueAt: new Date(0) });
  }));
}
const day = (s: Snapshot) => s.daily.day;

test('week 1 on the real plan: two vocab sessions, one word left over, nothing delivered twice', async () => {
  const h = await harness();
  const mon = value(await h.open('2027-01-04'));
  const tue = value(await h.open('2027-01-05'));
  const wed = value(await h.open('2027-01-06'));
  const vocab = (s: Snapshot) => h.lookup(s, day(s) === '2027-01-04' ? 'w01-mon-2' : 'w01-tue-2');
  assert.equal(vocab(mon).targetIds.length, 15);
  assert.equal(vocab(tue).targetIds.length, 15);
  assert.deepEqual([...vocab(mon).targetIds, ...vocab(tue).targetIds].sort(),
    Array.from({ length: 30 }, (_, i) => 'vocab-13-' + String(i + 1).padStart(2, '0')));
  const hist = await h.history();
  assert.deepEqual(hist.unplaced.map(w => w.targetIds), [['vocab-13-31']]);
  assert.deepEqual(duplicates(hist), []);
  // Wednesday gives no new vocab and the leftover word is not silently re-issued.
  assert.ok(!wed.work.some(w => w.targetIds.includes('vocab-13-31')));
  // Kanji waits for its vocab, and it is built from words actually delivered.
  assert.equal(h.lookup(mon, 'w01-mon-3').status, 'blocked');
  for (const w of [...mon.work, ...tue.work, ...wed.work]) {
    if (w.status === 'blocked') continue;
    const r = resolveLaunch(w, h.catalog);
    assert.ok(r.ok || r.code === 'invalid' && r.detail === 'empty' || r.code === 'conflict', w.templateId + ' ' + JSON.stringify(r));
  }
});

test('kanji of one day never lists a character twice, and every kanji comes from a delivered word', async () => {
  const h = await harness();
  const mon = value(await h.open('2027-01-04'));
  const kanji = h.lookup(mon, 'w01-mon-3');
  assert.equal(new Set(kanji.targetIds).size, kanji.targetIds.length);
  const allowed = new Set(h.catalog.lessons[13]!.words.filter(w => h.lookup(mon, 'w01-mon-2').targetIds.includes(w.targetId)).flatMap(w => w.kanjiIds));
  assert.ok(kanji.targetIds.every(id => allowed.has(id)));
});

test('resume: partial vocab session survives reload with the same key, kanji opens after the last word and locks again on undo', async () => {
  const h = await harness();
  const mon = value(await h.open('2027-01-04'));
  const vocab = h.lookup(mon, 'w01-mon-2');
  const first = vocab.targetIds.slice(0, 8);
  const partial = await saveRecall(h, vocab, first, 'recall', 'a');
  assert.equal(partial.status, 'active');
  assert.equal(h.lookup(value(await h.store.load('2027-01-04'))!, 'w01-mon-3').status, 'blocked');

  // "Reload": brand new store over the same database, everything re-read.
  db.close(); await db.open();
  const again = h.newStore();
  const stored = h.lookup(value(await again.load('2027-01-04'))!, 'w01-mon-2');
  assert.equal(stored.resumeKey, partial.resumeKey);
  const launch = value(resolveLaunch(stored, h.catalog));
  assert.equal(launch.mode, 'vocab');
  assert.deepEqual(launch.targetIds, vocab.targetIds.slice(8));
  assert.equal(launch.resumeKey, partial.resumeKey);
  // Opening the same day again gives the stored assignment, never a new composition.
  const reopened = value(await h.open('2027-01-04'));
  assert.deepEqual(reopened.work.map(w => [w.id, w.targetIds]), mon.work.map(w => [w.id, w.targetIds]));

  const done = await saveRecall(h, stored, vocab.targetIds.slice(8), 'recall', 'b');
  assert.equal(done.status, 'done');
  const p = summarize(await h.history(), '2027-01-04');
  assert.equal(p.daily.done, 1);
  assert.ok(p.daily.required >= 3);
  const kanji = h.lookup(value(await again.load('2027-01-04'))!, 'w01-mon-3');
  assert.equal(kanji.status, 'pending');
  const url = new URL(value(resolveLaunch(kanji, h.catalog)).href, 'http://x');
  assert.deepEqual([url.pathname, url.hash, url.searchParams.get('work')], ['/hoc/13', '#kanji', kanji.id]);

  const undo = value(await again.recordEvidenceInTransaction({
    enrollmentId: done.enrollmentId, workId: done.id, id: done.id + ':undo', requestId: h.rid('undo'), source: 'undo',
    reverses: done.id + ':b', at: new Date().toISOString(), targetIds: vocab.targetIds.slice(8),
  }, done.version, async () => {}));
  assert.equal(undo.status, 'active');
  assert.equal(h.lookup(value(await again.load('2027-01-04'))!, 'w01-mon-3').status, 'blocked');
});

test('two stores opening the same day at once share one assignment and one backlog', async () => {
  const h = await harness();
  const other = h.newStore();
  const [a, b] = await Promise.all([h.open('2027-01-05'), h.open('2027-01-05', { store: other })]);
  assert.deepEqual(value(a).work.map(w => [w.id, w.targetIds]), value(b).work.map(w => [w.id, w.targetIds]));
  const hist = await h.history();
  assert.equal(hist.snapshots.length, 1);
  assert.deepEqual(duplicates(hist), []);
});

test('lesson 16 week (52 words): 15 + 15 delivered, 22 kept as backlog, together exactly the lesson', async () => {
  const h = await harness();
  const week = h.plan.weeks.find(w => w.lesson === 16)!;
  const [mon, tue] = week.days;
  const a = value(await h.open(mon.day));
  const b = value(await h.open(tue.day));
  const vocab = (s: Snapshot) => s.work.find(w => w.mode === 'vocab')!;
  assert.equal(vocab(a).targetIds.length, 15);
  assert.equal(vocab(b).targetIds.length, 15);
  const hist = await h.history();
  const backlog = hist.unplaced.flatMap(w => w.targetIds);
  assert.equal(backlog.length, 22);
  const lesson = h.catalog.lessons[16]!.words.map(w => w.targetId);
  assert.deepEqual([...vocab(a).targetIds, ...vocab(b).targetIds, ...backlog].sort(), [...lesson].sort());
  assert.deepEqual(duplicates(hist), []);
  // A later day of the same week must not hand the backlog out again.
  const wed = value(await h.open(week.days[2].day));
  assert.ok(!wed.work.some(w => w.mode === 'vocab' && w.targetIds.some(id => backlog.includes(id))));
  assert.deepEqual(duplicates(await h.history()), []);
});

test('busy day: 15 minutes keeps the review batch, moves words and kanji, undo returns them, nothing is lost or doubled', async () => {
  const h = await harness();
  const mon = value(await h.open('2027-01-04'));
  const originalWords = h.lookup(mon, 'w01-mon-2').targetIds;
  const cal = await h.buildCalendar('2027-01-04', 60);
  const change = value(previewMove(mon, cal, 15));
  assert.ok(change.moves.length > 0);
  value(await h.store.apply(change));
  let hist = await h.history();
  assert.equal(h.lookup(hist.snapshots.find(s => s.daily.day === '2027-01-04')!, 'w01-mon-anki').status, 'pending');
  assert.deepEqual(duplicates(hist), []);
  const ownedWords = () => [...ownership(hist)].filter(([id]) => id.startsWith('vocab-13-')).map(([id]) => id);
  for (const id of originalWords) assert.ok(ownedWords().includes(id), id + ' lost after move');

  db.close(); await db.open();
  // Undo before any progress on the moved part.
  const undo = value(previewUndo(change, { snapshots: hist.snapshots, unplaced: hist.unplaced }, h.rid('undo')));
  value(await h.store.apply(undo));
  hist = await h.history();
  assert.deepEqual(duplicates(hist), []);
  for (const id of originalWords) assert.equal(ownership(hist).get(id)?.length, 1, id);
  const progress = summarize(hist, '2027-01-04');
  assert.ok(progress.daily.required >= 1);
});

test('a day that received moved work still opens with its own planned work, and the moved part appears once', async () => {
  const h = await harness();
  const mon = value(await h.open('2027-01-04'));
  value(await h.store.apply(value(previewMove(mon, await h.buildCalendar('2027-01-04', 60), 15))));
  db.close(); await db.open();
  const opened = await h.open('2027-01-05');
  assert.ok(opened.ok, 'ensureDay on a reserved day with a real plan template: ' + JSON.stringify(opened));
  const hist = await h.history();
  assert.deepEqual(duplicates(hist), []);
  assert.ok(value(opened).work.some(w => w.originId === h.lookup(mon, 'w01-mon-2').originId));
});

test('busy budget at open time: review kept, vocab and kanji become backlog, never pending beyond budget', async () => {
  const h = await harness();
  const mon = value(await h.open('2027-01-04', { budget: 15 }));
  assert.equal(mon.daily.budget, 15);
  const hist = await h.history();
  const live = mon.work.filter(w => w.status !== 'deferred').reduce((n, w) => n + w.minutes, 0);
  assert.ok(live <= 15, 'live minutes ' + live);
  assert.ok(mon.work.some(w => w.mode === 'due'));
  assert.ok(hist.unplaced.some(w => w.mode === 'vocab'));
  // Backlog counts as unfinished for the week, not as done and not as a rest day.
  const p = summarize(hist, '2027-01-04');
  assert.ok(p.unplaced.length > 0);
});

test('self-confirmed work: manual and checklist need the learner, undo restores, and nothing writes review data', async () => {
  const h = await harness();
  const wed = value(await h.open('2027-01-06'));
  const prod = h.lookup(wed, 'w01-wed-3');
  assert.equal(prod.mode, 'manual');
  const done = value(await h.store.record({
    enrollmentId: prod.enrollmentId, workId: prod.id, id: 'self-1', requestId: h.rid('r'), source: 'manual',
    at: '2027-01-06T08:00:00Z', targetIds: [],
  }, prod.version));
  assert.equal(done.status, 'done');
  const back = value(await h.store.record({
    enrollmentId: prod.enrollmentId, workId: prod.id, id: 'self-1u', requestId: h.rid('r'), source: 'undo', reverses: 'self-1',
    at: '2027-01-06T08:01:00Z', targetIds: [],
  }, done.version));
  assert.ok(['pending', 'active'].includes(back.status));
  assert.equal(await db.reviewItems.count(), 0);
  assert.equal(await db.pendingSync.count(), 0);
  // Recall cannot be faked through the plain record path.
  const bad = await h.store.record({
    enrollmentId: prod.enrollmentId, workId: prod.id, id: 'x', requestId: h.rid('r'), source: 'recall',
    at: '2027-01-06T08:02:00Z', targetIds: [],
  }, back.version);
  assert.equal(bad.ok, false);
});

test('week end: four passed, two to review still completes the self-check and shows the reinforcement', async () => {
  const h = await harness();
  const sat = value(await h.open('2027-01-09'));
  const check = h.lookup(sat, 'w01-sat-2');
  value(await h.store.record({
    enrollmentId: check.enrollmentId, workId: check.id, id: 'chk', requestId: h.rid('r'), source: 'assessment',
    at: '2027-01-09T08:00:00Z', targetIds: [],
  }, check.version));
  const ids = ['dialogue', 'grammar', 'recall', 'kanji', 'listening', 'speaking'] as const;
  const items = ids.map((id, i) => ({ id, status: i < 4 ? 'passed' as const : 'review' as const, note: '', targetIds: [] }));
  value(await h.store.saveAssessment({
    id: h.enrollment.id + ':week-1', enrollmentId: h.enrollment.id, week: 1, version: 0, updatedAt: '2027-01-09T08:00:00Z',
    type: 'checklist', payload: { items, complete: true, confirmed: true },
    requestId: h.rid('a'), expectedVersion: 0,
  } as never));
  const p = summarize(await h.history(), '2027-01-09');
  assert.equal(p.week, 1);
  assert.equal(p.reinforce.length, 2);
});

test('week 14 (lesson 26) opens the lesson in the app', async () => {
  const h = await harness();
  const mon = value(await h.open('2027-04-05'));
  const vocab = h.lookup(mon, 'w14-mon-2');
  assert.equal(vocab.mode, 'vocab');
  assert.ok(vocab.targetIds.length > 0 && vocab.targetIds.every(id => id.startsWith('vocab-26-')));
  assert.ok(value(resolveLaunch(vocab, h.catalog)).href.startsWith('/hoc/26/tu-vung?work='));
});

test('week 17 (lesson 29) opens the lesson in the app', async () => {
  const h = await harness();
  const mon = value(await h.open('2027-04-26'));
  const vocab = h.lookup(mon, 'w17-mon-2');
  assert.equal(vocab.mode, 'vocab');
  assert.ok(vocab.targetIds.length > 0 && vocab.targetIds.every(id => id.startsWith('vocab-29-')));
  assert.ok(value(resolveLaunch(vocab, h.catalog)).href.startsWith('/hoc/29/tu-vung?work='));
});

test('a lesson the app does not ship: no catalog lesson, manual launch, learner confirms, no review data written', async () => {
  const h = await harness({ missingLesson: 29 });
  assert.ok(!h.catalog.lessons[29]);
  const mon = value(await h.open('2027-04-26'));
  const vocab = h.lookup(mon, 'w17-mon-2');
  assert.equal(vocab.mode, 'manual');
  assert.equal(vocab.targetIds.length, 0);
  const launch = value(resolveLaunch(vocab, h.catalog));
  assert.equal(launch.mode, 'manual');
  assert.ok(launch.href.startsWith('/lo-trinh?work='));
  const done = value(await h.store.record({
    enrollmentId: vocab.enrollmentId, workId: vocab.id, id: 'ext', requestId: h.rid('r'), source: 'manual',
    at: '2027-04-26T08:00:00Z', targetIds: [],
  }, vocab.version));
  assert.equal(done.status, 'done');
  assert.equal(await db.reviewItems.count(), 0);
  assert.deepEqual(duplicates(await h.history()), []);
});

test('a lesson that failed to load must not pin a broken day for later', async () => {
  const h = await harness();
  const broken = { ...h.catalog, unavailableLessons: [13] };
  const cur = value(await h.store.getEnrollment())!;
  const template = h.templateOf('2027-01-04');
  const r = await h.store.ensureDay({
    enrollment: cur, template, today: '2027-01-04', now: '2027-01-04T05:00:00Z', budget: 60, due: [],
    reviewBatchSize: 20, reviewMinutes: 15, learnedIds: [], reservedIds: [], remainingQuota: 15, catalog: broken,
    incoming: [], drafts: [], remainingVocabSessions: 2, enrollmentId: cur.id, requestId: 'broken-1', expectedVersion: cur.version,
  });
  if (r.ok) {
    // If a day was stored, a retry with a healthy catalog must be able to replace it.
    const retry = value(await h.open('2027-01-04'));
    assert.ok(retry.work.some(w => w.mode === 'vocab' && w.targetIds.length > 0), 'day stays blocked after catalog recovers');
  } else {
    assert.equal(r.code, 'unavailable');
    assert.equal(await db.roadmapDays.count(), 0);
  }
});
