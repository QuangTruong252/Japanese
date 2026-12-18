import assert from 'node:assert/strict';
import test from 'node:test';
import type { EnrollConfig, Result, RoadmapStore } from './roadmap-contract.ts';
import { createFixture, type RoadmapFixture } from './roadmap-fixtures.ts';

type StoreFactory = (fixture: RoadmapFixture) => RoadmapStore | Promise<RoadmapStore>;

function value<T>(result: Result<T>) {
  assert.ok(result.ok, JSON.stringify(result));
  return result.value;
}
const error = (code: string) => ({ ok: false, code });

export function runStoreContract(factory: StoreFactory) {
  test('preview does not enroll or persist, two callers ensure exactly one assignment', async () => {
    const f = createFixture('start');
    const store = await factory(f);
    const { today, enrollment } = f.inputs;
    const { id, planId, zone, revision, start, exam, tentative, dailyWordCap, weekdayMinutes, saturdayMinutes } = enrollment;
    const config: EnrollConfig = {
      enrollmentId: id, requestId: 'register', expectedVersion: 0,
      planId, zone, revision, start, exam, tentative, dailyWordCap, weekdayMinutes, saturdayMinutes,
    };
    assert.equal(value(await store.getEnrollment()), null);
    assert.equal(value(await store.load(today)), null);
    const enrolled = await store.enroll(config);
    assert.equal(value(enrolled).version, 1);
    assert.deepEqual(await store.enroll(config), enrolled);
    assert.deepEqual(await store.enroll({ ...config, requestId: 'other' }), error('conflict'));
    assert.equal(value(await store.load(today)), null);
    const input = { ...f.inputs, enrollmentId: id, requestId: 'first', expectedVersion: 1 };
    assert.deepEqual(await store.ensureDay({ ...input, budget: 30 }), error('unavailable'));
    let signals = 0;
    store.subscribe(() => signals++);
    const [a, b] = await Promise.all([store.ensureDay(input), store.ensureDay({ ...input, requestId: 'second' })]);
    assert.equal(signals, 1);
    assert.deepEqual(value(a), f.preview);
    assert.deepEqual(a, b);
    assert.equal(value(await store.history(id)).snapshots.length, 1);
    assert.deepEqual(await store.ensureDay({ ...input, today: '2027-01-05', requestId: 'future' }), error('invalid'));
  });

  test('settings race, replay across operations and pause leave the assigned batch intact', async () => {
    const f = createFixture('resume');
    const store = await factory(f);
    const { id } = f.inputs.enrollment;
    const changes = { dailyWordCap: 8, weekdayMinutes: 30, saturdayMinutes: 45, state: 'paused' } as const;
    const [a, b] = await Promise.all([
      store.updateSettings(id, changes, 1, 'save'),
      store.updateSettings(id, { dailyWordCap: 9 }, 1, 'race'),
    ]);
    assert.deepEqual(value(a), { ...f.inputs.enrollment, ...changes, pauses: [{ start: f.inputs.today }], version: 2 });
    assert.deepEqual(b, error('conflict'));
    assert.deepEqual(await store.setState('active', { expectedVersion: 2, enrollmentId: id, requestId: 'save' }), error('invalid'));
    assert.deepEqual(await store.updateSettings(id, { weekdayMinutes: -1 }, 2, 'bad'), error('invalid'));
    assert.equal(value(await store.setState('active', { expectedVersion: 2, enrollmentId: id, requestId: 'resume' })).version, 3);
    assert.deepEqual(value(await store.getEnrollment())?.pauses, [{ start: f.inputs.today, end: f.inputs.today }]);
    assert.deepEqual(await store.updateSettings(id, changes, 1, 'save'), a);
    assert.equal(value(await store.getEnrollment())?.version, 3);
    assert.deepEqual(value(await store.load(f.inputs.today)), f.preview);
    value(await store.setState('ended', { expectedVersion: 3, enrollmentId: id, requestId: 'end' }));
    assert.deepEqual(await store.setState('active', { expectedVersion: 4, enrollmentId: id, requestId: 'restart' }), error('invalid'));
  });
}
