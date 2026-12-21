import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { db } from './db.ts';
import { createFixture, type RoadmapFixture } from './roadmap-fixtures.ts';
import { createRoadmapBridge } from './roadmap-bridge.ts';
import { assignedKanji, createLinkedBridge } from './roadmap-bridge-linked.ts';
import { replaceRoadmap, roadmapTables } from './roadmap-store.ts';
import type { Work } from './roadmap-contract.ts';

const KANJI = ['kanji-日', 'kanji-本', 'kanji-人'];
const KANJI_PATH = '/hoc/13';
const EXERCISE_PATH = '/hoc/13/bai-tap';

async function setup(change?: (f: RoadmapFixture, kanji: Work, exercise: Work) => void) {
  const f = createFixture('resume');
  const h = f.history!;
  const works = h.snapshots[0].work;
  const kanji = works.find(w => w.kind === 'kanji')!;
  const exercise = works.find(w => w.id.endsWith('mon-2'))!;
  Object.assign(kanji, { mode: 'linked', lesson: 13, status: 'pending', targetIds: [...KANJI], dependsOn: [] });
  Object.assign(exercise, {
    kind: 'exercise', title: 'Bài tập', mode: 'linked', lesson: 13, status: 'pending', targetIds: [], completedIds: [],
  });
  delete exercise.resumeKey;
  h.evidence = h.evidence.filter(e => e.workId !== exercise.id);
  f.inputs.catalog.lessons[13]!.links = { kanji: '/hoc/13#kanji', exercise: '/hoc/13/bai-tap' };
  change?.(f, kanji, exercise);

  await Promise.all(db.tables.map(table => table.clear()));
  await db.transaction('rw', roadmapTables(db), () => replaceRoadmap([h], db));
  const now = () => new Date(f.inputs.now);
  const catalog = async () => f.inputs.catalog;
  const store = createRoadmapBridge({ catalog, now }).store;
  const bridge = createLinkedBridge({ store, catalog, now });
  return { f, bridge, store, kanji, exercise };
}
const value = <T>(r: { ok: true; value: T } | { ok: false; code: string; detail?: string }): T => {
  assert.ok(r.ok, JSON.stringify(r));
  return r.value;
};
const failure = (r: { ok: boolean; code?: string; detail?: string }) => {
  assert.equal(r.ok, false);
  return `${r.code}:${r.detail ?? ''}`;
};
const evidenceOf = (workId: string) => db.roadmapEvidence.where('workId').equals(workId).sortBy('seq');
const studyWrites = async () => (await db.reviewItems.count()) + (await db.pendingSync.count()) + (await db.answerHistory.count());

test('opening starts the work but never marks anything done', async () => {
  const { bridge, store, kanji } = await setup();
  const a = value(await bridge.open(kanji.id, { lesson: 13, path: KANJI_PATH }));
  assert.deepEqual(a.remaining, KANJI);
  assert.equal(a.work.status, 'active');
  assert.deepEqual(a.work.completedIds, []);
  assert.deepEqual(await evidenceOf(kanji.id), []);
  assert.equal(await studyWrites(), 0);
  // Opening twice (reload) keeps one session and still marks nothing.
  const again = value(await bridge.open(kanji.id, { lesson: 13, path: KANJI_PATH }));
  assert.equal(again.launch.resumeKey, a.launch.resumeKey);
  const enrolled = value(await store.getEnrollment())!;
  const stored = value(await store.history(enrolled.id)).snapshots[0].work.find(w => w.id === kanji.id)!;
  assert.deepEqual(stored.completedIds, []);
});

test('wrong links are blocked and leave the work untouched', async () => {
  const { bridge, store, kanji, exercise } = await setup();
  assert.equal(failure(await bridge.open('nope', { lesson: 13, path: KANJI_PATH })), 'invalid:work');
  assert.equal(failure(await bridge.open(kanji.id, { lesson: 12, path: KANJI_PATH })), 'invalid:lesson');
  assert.equal(failure(await bridge.open(kanji.id, { lesson: 13, path: EXERCISE_PATH })), 'invalid:link');
  assert.equal(failure(await bridge.open(exercise.id, { lesson: 13, path: KANJI_PATH })), 'invalid:link');
  const vocab = kanji.id.replace('mon-3', 'mon-anki');
  assert.equal((await bridge.open(vocab, { lesson: 13, path: KANJI_PATH })).ok, false);
  const enrolled = value(await store.getEnrollment())!;
  const works = value(await store.history(enrolled.id)).snapshots[0].work;
  assert.equal(works.find(w => w.id === kanji.id)!.status, 'pending');
  assert.equal(works.find(w => w.id === exercise.id)!.status, 'pending');
});

test('a manual-mode, done, moved, paused or stale-catalog work does not open here', async () => {
  const manual = await setup((_f, kanji) => { kanji.mode = 'manual'; });
  assert.equal(failure(await manual.bridge.open(manual.kanji.id, { lesson: 13, path: KANJI_PATH })), 'invalid:mode');

  const done = await setup((_f, kanji) => { Object.assign(kanji, { status: 'done', completedIds: [...KANJI] }); });
  assert.equal(failure(await done.bridge.open(done.kanji.id, { lesson: 13, path: KANJI_PATH })), 'conflict:done');

  const moved = await setup((_f, kanji) => { kanji.status = 'deferred'; });
  assert.equal((await moved.bridge.open(moved.kanji.id, { lesson: 13, path: KANJI_PATH })).ok, false);

  const revised = await setup((f) => { f.inputs.catalog.revision = 'fixture-n5-v2'; });
  assert.equal(failure(await revised.bridge.open(revised.kanji.id, { lesson: 13, path: KANJI_PATH })), 'conflict:revision');

  const noLink = await setup((f) => { f.inputs.catalog.lessons[13]!.links = {}; });
  assert.equal((await noLink.bridge.open(noLink.kanji.id, { lesson: 13, path: KANJI_PATH })).ok, false);

  const other = await setup((f, kanji) => {
    const h = f.history!;
    h.snapshots[0].daily.day = '2027-01-03';
    for (const w of h.snapshots[0].work) w.day = '2027-01-03';
    kanji.status = 'pending';
  });
  assert.ok((await other.bridge.open(other.kanji.id, { lesson: 13, path: KANJI_PATH })).ok, 'a past day opens late');
  assert.equal((await db.roadmapWork.get(other.kanji.id))!.status, 'active');

  const future = await setup((f, kanji) => {
    const h = f.history!;
    h.snapshots[0].daily.day = '2027-01-05';
    for (const w of h.snapshots[0].work) w.day = '2027-01-05';
    kanji.status = 'pending';
  });
  assert.equal(failure(await future.bridge.open(future.kanji.id, { lesson: 13, path: KANJI_PATH })), 'conflict:day');
  assert.equal((await db.roadmapWork.get(future.kanji.id))!.status, 'pending');
});

test('a started work can still be finished on a later day', async () => {
  const { bridge, kanji } = await setup((f, k) => {
    const h = f.history!;
    h.snapshots[0].daily.day = '2027-01-03';
    for (const w of h.snapshots[0].work) w.day = '2027-01-03';
    Object.assign(k, { status: 'active', resumeKey: k.id + ':session' });
  });
  const a = value(await bridge.open(kanji.id, { lesson: 13, path: KANJI_PATH }));
  assert.equal(a.launch.resumeKey, kanji.id + ':session');
});

test('confirming records one manual evidence for every remaining target and no FSRS', async () => {
  const { bridge, kanji } = await setup();
  const a = value(await bridge.open(kanji.id, { lesson: 13, path: KANJI_PATH }));
  // Double submit while the first is in flight writes once.
  const [x, y] = await Promise.all([bridge.confirm(a), bridge.confirm(a)]);
  const done = value(x);
  assert.deepEqual(value(y).evidenceId, done.evidenceId);
  assert.equal(done.work.status, 'done');
  assert.deepEqual(done.work.completedIds, KANJI);
  const events = await evidenceOf(kanji.id);
  assert.equal(events.length, 1);
  assert.equal(events[0].source, 'manual');
  assert.deepEqual(events[0].targetIds, KANJI);
  assert.equal(await studyWrites(), 0);
  // A later click on the same stale admission cannot add a second one.
  assert.equal((await bridge.confirm(a, done.work)).ok, false);
  assert.equal((await evidenceOf(kanji.id)).length, 1);
  // Reopening the finished work says it is done instead of offering another confirmation.
  assert.equal(failure(await bridge.open(kanji.id, { lesson: 13, path: KANJI_PATH })), 'conflict:done');
});

test('undo reverses the confirmation and the learner can confirm again', async () => {
  const { bridge, kanji } = await setup();
  const a = value(await bridge.open(kanji.id, { lesson: 13, path: KANJI_PATH }));
  const first = value(await bridge.confirm(a));
  const undone = value(await bridge.undo(a, first.work, first));
  assert.equal(undone.status, 'active');
  assert.deepEqual(undone.completedIds, []);
  const again = value(await bridge.confirm(a, undone));
  assert.notEqual(again.evidenceId, first.evidenceId);
  assert.equal(again.work.status, 'done');
  assert.deepEqual((await evidenceOf(kanji.id)).map(e => e.source), ['manual', 'undo', 'manual']);
  // Repeating an undo that already happened is a replay, and an outdated version is a conflict.
  assert.equal((await bridge.undo(a, first.work, first)).ok, true);
  assert.equal((await evidenceOf(kanji.id)).length, 3);
  assert.equal(failure(await bridge.undo(a, undone, again)), 'conflict:');
});

test('a linked work with no targets is confirmed and undone with an empty target set', async () => {
  const { bridge, exercise } = await setup();
  const a = value(await bridge.open(exercise.id, { lesson: 13, path: EXERCISE_PATH }));
  assert.deepEqual(a.remaining, []);
  assert.equal(a.work.status, 'active');
  const done = value(await bridge.confirm(a));
  assert.equal(done.work.status, 'done');
  const events = await evidenceOf(exercise.id);
  assert.deepEqual(events.map(e => [e.source, e.targetIds]), [['manual', []]]);
  const back = value(await bridge.undo(a, done.work, done));
  assert.equal(back.status, 'active');
});

test('a storage failure rolls back and the retry reuses the same request', async () => {
  const { bridge, kanji } = await setup();
  const a = value(await bridge.open(kanji.id, { lesson: 13, path: KANJI_PATH }));
  const boom = () => { throw new Error('quota'); };
  db.roadmapEvidence.hook('creating', boom);
  const failed = await bridge.confirm(a);
  db.roadmapEvidence.hook('creating').unsubscribe(boom);
  assert.equal(failed.ok, false);
  assert.deepEqual(await evidenceOf(kanji.id), []);
  const retried = value(await bridge.confirm(a));
  assert.equal(retried.work.status, 'done');
  assert.equal((await evidenceOf(kanji.id)).length, 1);
});

test('the learner sees which Kanji were assigned', () => {
  assert.deepEqual(assignedKanji(KANJI), ['日', '本', '人']);
  assert.deepEqual(assignedKanji([]), []);
});

test('crossing midnight while the catalog loads still opens the day\'s pending linked work late, and an active one finishes late', async () => {
  const { f, store, kanji } = await setup();
  let now = new Date('2027-01-04T16:59:59.999Z'); // 23:59:59 in Asia/Bangkok
  const slow = createLinkedBridge({
    store, now: () => now, catalog: async () => { now = new Date('2027-01-04T17:00:00.001Z'); return f.inputs.catalog; },
  });
  assert.ok((await slow.open(kanji.id, { lesson: 13, path: KANJI_PATH })).ok);
  assert.equal((await db.roadmapWork.get(kanji.id))!.status, 'active');

  const started = await setup((_f, k) => { Object.assign(k, { status: 'active', resumeKey: k.id + ':session' }); });
  now = new Date('2027-01-04T16:59:59.999Z');
  const late = createLinkedBridge({
    store: started.store, now: () => now, catalog: async () => { now = new Date('2027-01-04T17:00:00.001Z'); return started.f.inputs.catalog; },
  });
  assert.ok((await late.open(started.kanji.id, { lesson: 13, path: KANJI_PATH })).ok);
});

test('two tabs confirming one linked work with different clocks: the late tab gets a conflict and nothing is written twice', async () => {
  const { f, store, kanji } = await setup();
  const catalog = async () => f.inputs.catalog;
  const tabA = createLinkedBridge({ store, catalog, now: () => new Date(f.inputs.now) });
  const tabB = createLinkedBridge({ store, catalog, now: () => new Date('2027-01-04T17:20:00.000Z') });
  const a = value(await tabA.open(kanji.id, { lesson: 13, path: KANJI_PATH }));
  const b = value(await tabB.open(kanji.id, { lesson: 13, path: KANJI_PATH }));
  const done = value(await tabA.confirm(a));
  assert.equal(failure(await tabB.confirm(b)), 'conflict:elsewhere');
  const undone = value(await tabA.undo(a, done.work, done));
  assert.equal(failure(await tabB.undo(b, undone, done)), 'conflict:elsewhere');
  assert.deepEqual((await evidenceOf(kanji.id)).map(e => e.source), ['manual', 'undo']);
});
