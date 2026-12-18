import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { db } from './db.ts';
import type { Calendar, ChangeSet, History, Result, Snapshot, Work } from './roadmap-contract.ts';
import { createFakeStore } from './roadmap-fake.ts';
import { createFixture } from './roadmap-fixtures.ts';
import { dayContent, dayProgress, dayRows, dayTotals } from './roadmap-main.ts';
import { previewMove, previewUndo, validateMove } from './roadmap-recovery.ts';
import { createRoadmapStore, replaceRoadmap, roadmapTables } from './roadmap-store.ts';

const value = <T>(r: Result<T>): T => {
  assert.ok(r.ok, JSON.stringify(r));
  return r.value;
};
const addDays = (day: string, n: number) =>
  new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) + n)).toISOString().slice(0, 10);

type Store = ReturnType<typeof createFakeStore> | ReturnType<typeof createRoadmapStore>;

function calendarOf(h: History, requestId: string, capacity = 60, count = 6): Calendar {
  const today = h.snapshots[0].daily.day;
  return {
    enrollmentId: h.enrollment.id, requestId, expectedVersion: h.enrollment.version, today, exam: h.enrollment.exam,
    drafts: [], unplaced: h.unplaced,
    days: Array.from({ length: count }, (_, i) => {
      const day = addDays(today, i + 1);
      return {
        template: { day, week: 1, totalMinutes: 30, rest: false, tasks: [] }, capacity,
        snapshot: h.snapshots.find(s => s.daily.day === day) ?? null,
      };
    }),
  };
}
// What the learner sees of a work: identity, order and what is left, never the version counter.
const shape = (w: Work) => ({
  id: w.id, status: w.status, targets: w.targetIds, minutes: w.minutes, depends: w.dependsOn, done: w.completedIds,
});
const todayOf = (h: History, day: string) => h.snapshots.find(s => s.daily.day === day)!;

async function dexie(f = createFixture('busy')): Promise<{ store: Store; reopen: () => Store }> {
  await Promise.all(db.tables.map(table => table.clear()));
  await db.transaction('rw', roadmapTables(db), () => replaceRoadmap([f.history!], db));
  const make = () => createRoadmapStore({ composeDay: () => ({ ok: false, code: 'unavailable' }), now: () => new Date(f.inputs.now), validateMove });
  return { store: make(), reopen: make };
}
const fake = async (): Promise<{ store: Store; reopen: () => Store }> => {
  const store = createFakeStore(createFixture('busy'), { validateMove });
  return { store, reopen: () => store };
};

for (const [name, open] of [['Dexie store', dexie], ['fake store', fake]] as const) {
  test(name + ': busy 60 → 30, apply, undo, close and reload give back the three original jobs', async () => {
    const { store, reopen } = await open();
    const id = value(await store.getEnrollment())!.id;
    const h0 = value(await store.history(id));
    const day = h0.snapshots[0].daily.day;
    const original = structuredClone(todayOf(h0, day));
    assert.deepEqual(dayProgress(original.work), { done: 0, total: 3 });

    const change = value(previewMove(original, calendarOf(h0, 'move'), 30));
    value(await store.apply(change));
    const h1 = value(await store.history(id));
    const split = todayOf(h1, day).work.find(w => w.mode === 'vocab')!;
    assert.ok(split.targetIds.length > 0 && split.targetIds.length < 15, 'words are split, not all moved');
    assert.equal(todayOf(h1, day).daily.budget, 30);

    const undo = value(previewUndo(change, { snapshots: h1.snapshots, unplaced: h1.unplaced, expectedVersion: h1.enrollment.version }, 'undo'));
    value(await store.apply(undo));
    // The same request again is a replay, not a second write.
    assert.deepEqual(value(await store.apply(undo)), value(await store.apply(undo)));

    const h2 = value(await reopen().history(id));
    const back = todayOf(h2, day);
    assert.deepEqual(back.work.map(shape), original.work.map(shape));
    assert.equal(back.daily.budget, original.daily.budget);
    assert.deepEqual(back.daily.workIds, original.daily.workIds);
    assert.equal(back.work.find(w => w.mode === 'vocab')!.targetIds.length, 15);
    // What the learner sees: 0/3, no moved row, no waiting job, kanji still waits for the words.
    const rows = dayRows({ day, week: 1, totalMinutes: 60, rest: false, tasks: [] }, back);
    assert.equal(rows.some(r => r.status === 'deferred'), false);
    assert.deepEqual(dayProgress(back.work), { done: 0, total: 3 });
    assert.equal(dayTotals(rows).required, 3);
    assert.equal(dayContent({ day, week: 1, totalMinutes: 60, rest: false, tasks: [] }, rows, h2.unplaced.length), 'list');
    assert.equal(h2.unplaced.length, 0);
    const kanji = back.work.find(w => w.id.endsWith('mon-3'))!;
    assert.deepEqual(kanji.dependsOn, original.work.find(w => w.id.endsWith('mon-3'))!.dependsOn);
    assert.equal(kanji.status, original.work.find(w => w.id.endsWith('mon-3'))!.status);
    // The trail stays: every piece of the move is a deferred row linked to the work it came from.
    const pieces = h2.snapshots.filter(s => s.daily.day !== day).flatMap(s => s.work);
    assert.ok(pieces.length > 0 && pieces.every(w => w.status === 'deferred' && w.originId !== w.id));
    for (const w of pieces) assert.ok(back.work.some(p => p.successorIds.includes(w.id)), 'linked to its origin');
    assert.equal(h2.evidence.length, h0.evidence.length);

    // Closed and reopened: a second undo of the same apply is refused, nothing doubles.
    const again = value(previewUndo(change, { snapshots: h1.snapshots, unplaced: h1.unplaced, expectedVersion: h2.enrollment.version }, 'undo-2'));
    const r = await reopen().apply(again);
    assert.equal(r.ok, false);

    // The batch opens whole and can be moved again with a fresh request.
    const second = value(previewMove(back, calendarOf(h2, 'move-2'), 30));
    assert.ok(second.moves.length > 0);
    value(await reopen().apply(second));
    const h3 = value(await reopen().history(id));
    assert.equal(new Set(h3.snapshots.flatMap(s => s.work).map(w => w.id)).size, h3.snapshots.flatMap(s => s.work).length);
    const moveTwo = value(previewUndo(second, { snapshots: h3.snapshots, unplaced: h3.unplaced, expectedVersion: h3.enrollment.version }, 'undo-3'));
    value(await reopen().apply(moveTwo));
    const h4 = value(await reopen().history(id));
    assert.deepEqual(todayOf(h4, day).work.map(shape), original.work.map(shape));
  });

  test(name + ': an undo cannot touch work of the apply it does not name, or work that changed since', async () => {
    const { store } = await open();
    const id = value(await store.getEnrollment())!.id;
    const h0 = value(await store.history(id));
    const day = h0.snapshots[0].daily.day;
    const change = value(previewMove(todayOf(h0, day), calendarOf(h0, 'move'), 30));
    value(await store.apply(change));
    const h1 = value(await store.history(id));
    const current = { snapshots: h1.snapshots, unplaced: h1.unplaced, expectedVersion: h1.enrollment.version };
    const undo = value(previewUndo(change, current, 'undo'));
    const verdict = (r: Result<unknown>) => (r.ok ? 'ok' : r.code);
    // The independent review job is not part of the move: reaching for it is refused.
    const forged: ChangeSet = structuredClone(undo);
    const review = forged.after.find(s => s.daily.day === day)!.work.find(w => w.mode === 'due')!;
    review.status = 'deferred';
    assert.notEqual(verdict(await store.apply({ ...forged, requestId: 'forged' })), 'ok');
    // Naming another request is refused.
    assert.equal(verdict(await store.apply({ ...structuredClone(undo), undoOf: 'nothing', requestId: 'u2' })), 'invalid');
    // Pieces changed since the apply: the preview refuses before anything is written.
    const moved = structuredClone(h1);
    const piece = moved.snapshots.flatMap(s => s.work).find(w => w.id.includes(':move:'))!;
    piece.completedIds = [piece.targetIds[0]];
    piece.status = 'active';
    assert.equal(previewUndo(change, { snapshots: moved.snapshots, unplaced: moved.unplaced }, 'x').ok, false);
    // Nothing of the above wrote: the genuine undo still goes through once.
    value(await store.apply(undo));
  });
}

test('pure engine: work with no room goes back out of the waiting list, history stays', () => {
  const f = createFixture('busy');
  const h = f.history!;
  const day = h.snapshots[0].daily.day;
  // One small day only, so most of what is moved has nowhere to go.
  const change = value(previewMove(h.snapshots[0], calendarOf(h, 'tight', 10, 1), 15));
  assert.ok(change.unplaced.some(w => w.id.includes(':tight:')), 'something is waiting');
  value(validateMove(h, change));
  const applied = structuredClone(h);
  const saved = structuredClone(change.after);
  for (const s of saved) s.daily.version++;
  applied.snapshots = [...applied.snapshots.filter(s => !saved.some(x => x.daily.day === s.daily.day)), ...saved];
  applied.unplaced = structuredClone(change.unplaced);
  const undo = value(previewUndo(change, { snapshots: applied.snapshots, unplaced: applied.unplaced }, 'back'));
  const w = (s: Snapshot) => s.work.map(shape);
  const after = structuredClone(applied);
  const restored = new Set(undo.after.map(s => s.daily.day));
  after.snapshots = [...after.snapshots.filter(s => !restored.has(s.daily.day)), ...undo.after];
  after.unplaced = undo.unplaced;
  value(validateMove(applied, undo));
  assert.deepEqual(w(todayOf(after, day)), w(h.snapshots[0]));
  assert.ok(after.unplaced.every(x => x.status === 'deferred'), 'no live waiting job is left');
});

test('pure engine: a source that moved on since the apply takes its pieces back as new pieces, and only as an undo', () => {
  const f = createFixture('busy');
  const h = f.history!;
  const day = h.snapshots[0].daily.day;
  const change = value(previewMove(h.snapshots[0], calendarOf(h, 'move'), 30));
  const applied = structuredClone(h);
  applied.snapshots = [...applied.snapshots.filter(s => s.daily.day !== day), ...structuredClone(change.after)];
  for (const s of applied.snapshots) for (const w of s.work) w.version = 1;
  // The words that stayed were studied after the apply: they are no longer as the apply left them.
  const vocab = todayOf(applied, day).work.find(w => w.mode === 'vocab')!;
  vocab.completedIds = [vocab.targetIds[0]];
  const undo = value(previewUndo(change, { snapshots: applied.snapshots, unplaced: applied.unplaced }, 'late'));
  assert.ok(undo.moves.some(m => m.workId.includes(':late:')), 'pieces come back as new work');
  value(validateMove(applied, undo));
  const notUndo = structuredClone(undo);
  delete notUndo.undoOf;
  const r = validateMove(applied, notUndo);
  assert.equal(r.ok, false);
  assert.match(r.ok ? '' : r.detail ?? '', /direction|immutable/);
  // Progress is never lost: the studied word stays done.
  const kept = undo.after.find(s => s.daily.day === day)!.work.find(w => w.id === vocab.id)!;
  assert.deepEqual(kept.completedIds, vocab.completedIds);
});
