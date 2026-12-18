import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChangeSet, EvidenceRequest, Result } from './roadmap-contract.ts';
import { runStoreContract } from './roadmap-contract.test.ts';
import { createFakeStore } from './roadmap-fake.ts';
import { createFixture } from './roadmap-fixtures.ts';

function value<T>(result: Result<T>) {
  assert.ok(result.ok, JSON.stringify(result));
  return result.value;
}
const error = (code: string) => ({ ok: false, code });

runStoreContract(createFakeStore);

test('legacy time limits are defaulted and an ended enrollment remains readable', async () => {
  const f = createFixture('normal');
  assert.ok(f.history);
  Reflect.deleteProperty(f.history.enrollment, 'weekdayMinutes');
  Reflect.deleteProperty(f.history.enrollment, 'saturdayMinutes');
  const store = createFakeStore(f);
  const e = value(await store.getEnrollment());
  assert.ok(e);
  assert.equal(e.weekdayMinutes, 60);
  assert.equal(e.saturdayMinutes, 90);
  value(await store.setState('ended', { expectedVersion: 1, enrollmentId: e.id, requestId: 'end' }));
  assert.equal(value(await store.history(e.id)).enrollment.state, 'ended');
});

test('atomic rollback, retry, stale replay and reset do not share mutable references', async () => {
  const f = createFixture('error');
  const store = createFakeStore(f);
  const other = createFakeStore(f);
  let calls = 0;
  const commit = (input: EvidenceRequest, version: number) =>
    store.recordEvidenceInTransaction(input, version, async tx => {
      calls++;
      if (input.source === 'undo') {
        tx.reviewItems.pop();
        tx.pendingSync.pop();
      } else {
        tx.reviewItems.push(...input.targetIds);
        tx.pendingSync.push(input.id);
      }
    });
  const w = f.preview.work[1];
  const event: EvidenceRequest = {
    workId: w.id, enrollmentId: w.enrollmentId, requestId: 'answer', id: 'session:8',
    at: f.inputs.now, source: 'recall', targetIds: [w.targetIds[7]], sessionId: w.resumeKey,
  };
  const signals: unknown[] = [];
  const unsubscribe = store.subscribe(s => signals.push(s));
  const read = async () => value(await store.history(w.enrollmentId));
  const before = await read();
  f.history?.snapshots.splice(0);
  assert.deepEqual(await store.record(event, w.version), error('invalid'));
  const failed = await Promise.all([commit(event, w.version), commit(event, w.version)]);
  assert.deepEqual(failed, [error('storage'), error('storage')]);
  assert.equal(calls, 1);
  assert.deepEqual(store.readStudy(), other.readStudy());
  assert.deepEqual(await read(), before);
  assert.equal(signals.length, 0);
  const [first, concurrent] = await Promise.all([commit(event, w.version), commit(event, w.version)]);
  assert.deepEqual(first, concurrent);
  assert.equal(calls, 2);
  assert.deepEqual(store.readStudy().pendingSync, [event.id]);
  const saved = value(first);
  assert.equal(saved.completedIds.length, 8);
  assert.equal(saved.version, w.version + 1);
  saved.completedIds.length = 0;
  const loaded = value(await store.load(w.day));
  assert.ok(loaded);
  loaded.work[1].targetIds.length = 0;
  const retry = value(await commit(event, w.version));
  assert.equal(retry.completedIds.length, 8);
  assert.equal(retry.targetIds.length, 15);
  assert.equal(signals.length, 1);
  assert.deepEqual(await commit({ ...event, at: '2027-01-04T05:02:00Z' }, w.version), error('invalid'));
  assert.deepEqual(await commit({ ...event, requestId: 'stale' }, w.version), error('conflict'));
  assert.deepEqual(await commit({ ...event, requestId: 'duplicate' }, retry.version), error('invalid'));
  assert.deepEqual(await commit({ ...event, requestId: 'bad', id: 'bad', targetIds: ['unknown'] }, retry.version), error('invalid'));
  assert.equal((await read()).evidence.length, before.evidence.length + 1);
  assert.equal(calls, 2);
  assert.deepEqual(await store.record({
    ...event, requestId: 'reverse', id: 'undo', source: 'undo', reverses: event.id,
  }, retry.version), error('invalid'));
  const undone = value(await commit({
    ...event, requestId: 'reverse', id: 'undo', source: 'undo', reverses: event.id,
  }, retry.version));
  assert.deepEqual(undone.completedIds, w.completedIds);
  assert.deepEqual(store.readStudy(), other.readStudy());
  assert.deepEqual(value(await commit(event, w.version)), retry);
  assert.deepEqual((await read()).snapshots[0].work[1], undone);
  assert.deepEqual(value(await other.history(w.enrollmentId)), before);
  unsubscribe();
  store.reset();
  assert.equal(signals.length, 2);
  assert.deepEqual(await read(), before);
  assert.deepEqual(await commit(event, w.version), error('storage'));
});

test('start, partial coverage and exempt remainder update day versions and invalidate a move', async () => {
  const f = createFixture('busy');
  const store = createFakeStore(f);
  const w = f.preview.work[0];
  const enrollmentId = w.enrollmentId;
  const change: ChangeSet = {
    enrollmentId, requestId: 'move', expectedVersion: 1, before: [f.preview],
    after: [structuredClone(f.preview)], moves: [], unplaced: [], warnings: [],
  };
  const started = value(await store.startWork({
    enrollmentId, workId: w.id, requestId: 'open', expectedVersion: w.version, resumeKey: 'session',
  }));
  assert.equal(started.status, 'active');
  const answer: EvidenceRequest = {
    enrollmentId, workId: w.id, requestId: 'result', id: 'result', at: f.inputs.now,
    source: 'session', targetIds: w.targetIds.slice(0, 19),
  };
  assert.deepEqual(await store.record(answer, started.version), error('invalid'));
  const partial = value(await store.recordEvidenceInTransaction(answer, started.version, async tx => {
    tx.sessions.push(answer.id);
    tx.pendingSync.push(answer.id);
  }));
  assert.equal(partial.status, 'active');
  const last = { ...answer, requestId: 'last', id: 'last', source: 'exemption' as const, targetIds: w.targetIds.slice(19) };
  assert.deepEqual(await store.record(last, partial.version), error('invalid'));
  const done = value(await store.record({ ...last, reason: 'Đã ôn' }, partial.version));
  assert.equal(done.status, 'done');
  assert.equal(done.completedIds.length, 19);
  assert.equal(done.exemptIds.length, 1);
  assert.deepEqual(await store.apply(change), error('conflict'));
});

test('apply commits a replacement once and checks all previous versions', async () => {
  const f = createFixture('mock');
  assert.ok(f.history);
  const store = createFakeStore(f);
  const before = f.history.snapshots;
  const after = structuredClone(before);
  after[0].daily.budget += 5;
  const change = {
    enrollmentId: f.inputs.enrollment.id, requestId: 'change', expectedVersion: 1,
    before, after, moves: [], unplaced: [], warnings: [],
  };
  store.failNextWrite();
  assert.deepEqual(await store.apply(change), error('storage'));
  assert.deepEqual(value(await store.load(f.inputs.today)), before[0]);
  const saved = value(await store.apply(change));
  assert.equal(saved[0].daily.version, 2);
  assert.deepEqual(value(await store.load(f.inputs.today)), saved[0]);
  assert.deepEqual(value(await store.apply(change)), saved);
  assert.deepEqual(await store.apply({ ...change, requestId: 'again' }), error('conflict'));
});

test('assessment updates are versioned and observable without generating evidence', async () => {
  const f = createFixture('week');
  assert.ok(f.history);
  const store = createFakeStore(f);
  const a = f.history.assessments[0];
  assert.ok(a.type === 'checklist');
  a.payload.confirmed = true;
  const request = { ...a, requestId: 'confirm', expectedVersion: a.version };
  const saved = value(await store.saveAssessment(request));
  assert.equal(saved.version, 2);
  const history = value(await store.history(a.enrollmentId));
  assert.deepEqual(history.assessments, [saved]);
  assert.deepEqual(history.evidence, f.history.evidence);
  assert.deepEqual(await store.saveAssessment({ ...request, requestId: 'again' }), error('conflict'));
});

test('throw inside study discards study and sync, including concurrent and later retries', async () => {
  const f = createFixture('resume');
  const store = createFakeStore(f);
  const w = f.preview.work[1];
  const event: EvidenceRequest = {
    enrollmentId: w.enrollmentId, workId: w.id, id: '8', requestId: 'save-8',
    at: f.inputs.now, source: 'recall', targetIds: [w.targetIds[7]], sessionId: w.resumeKey,
  };
  const before = store.readStudy();
  let count = 0;
  const attempt = () => store.recordEvidenceInTransaction(event, w.version, async tx => {
    count++;
    tx.reviewItems.push(...event.targetIds);
    tx.pendingSync.push(event.id);
    await Promise.resolve();
    if (count === 1) throw new Error('transaction aborted');
  });
  assert.deepEqual(await Promise.all([attempt(), attempt()]), [error('storage'), error('storage')]);
  assert.equal(count, 1);
  assert.deepEqual(store.readStudy(), before);
  assert.deepEqual(value(await store.history(w.enrollmentId)), f.history);
  value(await attempt());
  value(await attempt());
  assert.equal(count, 2);
  assert.deepEqual(store.readStudy().reviewItems, event.targetIds);
  assert.deepEqual(store.readStudy().pendingSync, [event.id]);
});

test('busy preview never changes the assigned day, new assignment persists backlog once', async () => {
  const f = createFixture('busy');
  assert.ok(f.history && f.preview.unplaced);
  const enrollmentId = f.inputs.enrollment.id;
  const input = { ...f.inputs, enrollmentId, requestId: 'ensure', expectedVersion: 1 };
  const existing = createFakeStore(f);
  assert.deepEqual(value(await existing.ensureDay(input)), f.history.snapshots[0]);
  assert.deepEqual(value(await existing.history(enrollmentId)), f.history);
  f.history.snapshots = [];
  const fresh = createFakeStore(f);
  const day = value(await fresh.ensureDay(input));
  assert.equal(day.daily.budget, 15);
  assert.equal(day.work.length, 1);
  assert.equal('unplaced' in day, false);
  value(await fresh.ensureDay({ ...input, requestId: 'again' }));
  const h = value(await fresh.history(enrollmentId));
  assert.deepEqual(h.unplaced, f.preview.unplaced);
  assert.deepEqual(h.snapshots, [day]);
});

test('apply preserves unrelated backlog, work identity and every target exactly once', async () => {
  const f = createFixture('busy');
  assert.ok(f.history && f.preview.unplaced);
  const enrollmentId = f.inputs.enrollment.id;
  const unrelated = { ...f.history.snapshots[0].work[2], id: 'old', originId: 'old', dependsOn: [] };
  f.history.unplaced.push(unrelated);
  const store = createFakeStore(f);
  const { unplaced, ...day } = f.preview;
  assert.ok(unplaced);
  const change: ChangeSet = {
    enrollmentId, expectedVersion: 1, requestId: 'apply', moves: [], warnings: [],
    before: f.history.snapshots, after: [day], unplaced: [unrelated, ...unplaced],
  };
  for (const backlog of [[], unplaced, [unrelated], [...change.unplaced, unrelated]]) {
    assert.deepEqual(await store.apply({ ...change, unplaced: backlog }), error('invalid'));
  }
  assert.deepEqual(await store.apply({ ...change, after: [f.preview] }), error('invalid'));
  const lost = structuredClone(change);
  lost.unplaced[1].targetIds.pop();
  assert.deepEqual(await store.apply(lost), error('invalid'));
  const duplicate = structuredClone(change);
  duplicate.unplaced.push({ ...duplicate.unplaced[1], id: 'copy' });
  assert.deepEqual(await store.apply(duplicate), error('invalid'));
  assert.deepEqual(value(await store.history(enrollmentId)), f.history);
  const saved = value(await store.apply(change));
  assert.deepEqual(value(await store.apply(change)), saved);
  const backlog = value(await store.history(enrollmentId)).unplaced;
  assert.deepEqual(backlog.map(w => w.id), change.unplaced.map(w => w.id));
  assert.deepEqual(backlog[0], unrelated);
  assert.equal(backlog[1].version, 2);
});

test('the fake confirms a linked work by hand like the real store: whole remainder, undoable, no FSRS', async () => {
  const f = createFixture('normal');
  const snap = f.history!.snapshots.find(s => s.work.some(w => w.mode !== 'due' && w.mode !== 'vocab'))!;
  const base = snap.work.find(w => w.mode !== 'due' && w.mode !== 'vocab')!;
  Object.assign(base, { mode: 'linked', status: 'active', targetIds: ['k:1', 'k:2'], completedIds: [], exemptIds: [], resumeKey: base.id + ':s' });
  const store = createFakeStore(f);
  const w = value(await store.load(snap.daily.day))!.work.find(x => x.id === base.id)!;
  const ev = (id: string, targetIds: string[], extra: Partial<EvidenceRequest> = {}): EvidenceRequest => ({
    workId: w.id, enrollmentId: w.enrollmentId, requestId: id, id, at: f.inputs.now, source: 'manual', targetIds, ...extra,
  });
  assert.deepEqual(await store.record(ev('p', ['k:1']), w.version), error('invalid'));
  assert.deepEqual(await store.record(ev('e', []), w.version), error('invalid'));
  assert.deepEqual(await store.record(ev('x', ['k:1', 'k:9']), w.version), error('invalid'));
  assert.deepEqual(await store.recordEvidenceInTransaction(ev('a', ['k:1', 'k:2']), w.version, async () => {}), error('invalid'));
  const done = value(await store.record(ev('m', ['k:1', 'k:2']), w.version));
  assert.equal(done.status, 'done');
  assert.deepEqual(await store.record(ev('m', ['k:1', 'k:2']), w.version), { ok: true, value: done });
  assert.deepEqual(await store.record(ev('m2', ['k:1', 'k:2']), done.version), error('invalid'));
  const undone = value(await store.record(ev('u', ['k:1', 'k:2'], { source: 'undo', reverses: 'm' }), done.version));
  assert.deepEqual([undone.status, undone.completedIds], ['active', []]);
  assert.deepEqual(store.readStudy(), createFakeStore(f).readStudy());
});
