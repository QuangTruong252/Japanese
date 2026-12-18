import assert from 'node:assert/strict';
import test from 'node:test';
import type { Result, Snapshot } from './roadmap-contract.ts';
import { createFakeStore } from './roadmap-fake.ts';
import { createFixture } from './roadmap-fixtures.ts';
import { dayReader, serverSnapshot } from './roadmap-reader.ts';

function delayed() {
  const fixture = createFixture('normal');
  const store = createFakeStore(fixture);
  let reads = 0;
  let subscriptions = 0;
  const first = Promise.withResolvers<Result<Snapshot | null>>();
  const reader = dayReader({
    ...store,
    load: day => ++reads === 1 ? first.promise : store.load(day),
    subscribe(listener) {
      subscriptions++;
      const off = store.subscribe(listener);
      return () => { subscriptions--; off(); };
    },
  }, fixture.inputs.today);
  return { reader, first, subscriptions: () => subscriptions };
}

test('latest reload wins even when the first read fails later', async () => {
  const { reader, first } = delayed();
  assert.equal(reader.read(), serverSnapshot());
  const old = reader.reload();
  await reader.reload();
  const ready = reader.read();
  assert.equal(ready.status, 'ready');
  first.reject(new Error('late'));
  await old;
  assert.equal(reader.read(), ready);
});

test('unsubscribe invalidates pending reads and resubscribe refreshes once', async () => {
  const { reader, first, subscriptions } = delayed();
  let updates = 0;
  const notify = () => updates++;
  const off = reader.subscribe(notify);
  off();
  assert.equal(subscriptions(), 0);
  const stop = reader.subscribe(notify);
  assert.equal(subscriptions(), 1);
  first.resolve({ ok: true, value: null });
  await new Promise(setImmediate);
  assert.equal(reader.read().status, 'ready');
  assert.equal(updates, 1);
  const pending = reader.reload();
  stop();
  await pending;
  assert.equal(updates, 1);
  assert.equal(subscriptions(), 0);
});

test('switching store and day isolates a pending reader and never creates the preview day', async () => {
  const { reader, first } = delayed();
  let updates = 0;
  const off = reader.subscribe(() => updates++);
  off();
  const f = createFixture('resume');
  const store = createFakeStore(f);
  const next = dayReader(store, f.inputs.today);
  await next.reload();
  const state = next.read();
  assert.ok(state.status === 'ready');
  assert.equal(state.enrollment.id, f.inputs.enrollment.id);
  const future = dayReader(store, '2027-01-05');
  await future.reload();
  first.resolve({ ok: false, code: 'storage' });
  await new Promise(setImmediate);
  assert.equal(updates, 0);
  assert.equal(next.read(), state);
  assert.equal(future.read().status, 'empty');
  assert.deepEqual(await store.history(f.inputs.enrollment.id), { ok: true, value: f.history });
});

test('thrown enrollment read becomes storage and a retry can recover', async () => {
  const store = createFakeStore(createFixture('start'));
  let fail = true;
  const reader = dayReader({
    ...store,
    async getEnrollment() {
      if (fail) throw new Error('read failed');
      return store.getEnrollment();
    },
  }, '2027-01-04');
  await reader.reload();
  assert.deepEqual(reader.read(), { status: 'error', error: { ok: false, code: 'storage' } });
  fail = false;
  await reader.reload();
  assert.deepEqual(reader.read(), { status: 'empty', enrollment: null, snapshot: null });
});
