import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { db } from './db.ts';
import type { AssessmentRequest, Criterion, RoadmapStore } from './roadmap-contract.ts';
import { createFixture } from './roadmap-fixtures.ts';
import { createRoadmapStore, replaceRoadmap, roadmapTables } from './roadmap-store.ts';
import { saveWeeklyAssessment, weekScope } from './roadmap-weekly-write.ts';

const SAT = '2027-01-09T05:00:00Z';
const ids: Criterion[] = ['dialogue', 'grammar', 'recall', 'kanji', 'listening', 'speaking'];

async function open(joinedOn?: string) {
  const f = createFixture('week');
  const h = f.history!;
  // Tuần 1: cả selfcheck lẫn plan còn mở, chưa có đánh giá.
  h.assessments = [];
  h.evidence = h.evidence.filter(e => !e.workId.endsWith('sat-2'));
  for (const w of h.snapshots[0].work) if (w.kind === 'selfcheck') { w.status = 'pending'; w.completedIds = []; }
  if (joinedOn) h.enrollment.joinedOn = joinedOn;
  await Promise.all(db.tables.map(t => t.clear()));
  await db.transaction('rw', roadmapTables(db), () => replaceRoadmap([h], db));
  const store = createRoadmapStore({ composeDay: () => ({ ok: false, code: 'unavailable' }), now: () => new Date(SAT) });
  return { store, eid: h.enrollment.id };
}
const req = (eid: string, over: { week?: number; complete?: boolean; confirmed?: boolean; version?: number; requestId?: string } = {}): AssessmentRequest => {
  const complete = over.complete ?? true;
  return {
    id: eid + ':week-' + (over.week ?? 1), enrollmentId: eid, week: over.week ?? 1, version: over.version ?? 0,
    updatedAt: SAT, type: 'checklist', expectedVersion: over.version ?? 0, requestId: over.requestId ?? 'r1',
    payload: {
      complete, confirmed: over.confirmed ?? false,
      items: ids.map(id => ({ id, status: complete ? 'passed' : 'unchecked', note: '', targetIds: [] })),
    },
  };
};
async function statuses(store: RoadmapStore, eid: string) {
  const h = await store.history(eid);
  assert.ok(h.ok);
  const all = h.value.snapshots.flatMap(s => s.work);
  return { s: all.find(w => w.kind === 'selfcheck')!.status, p: all.find(w => w.kind === 'plan')!.status,
    n: h.value.evidence.filter(e => e.source === 'assessment').length };
}

test('9/1: đủ sáu mục hoàn thành selfcheck, xác nhận củng cố hoàn thành plan, replay không ghi đôi', async () => {
  const { store, eid } = await open();
  assert.ok((await saveWeeklyAssessment(store, req(eid), SAT)).ok);
  assert.deepEqual(await statuses(store, eid), { s: 'done', p: 'pending', n: 1 });
  assert.ok((await saveWeeklyAssessment(store, req(eid), SAT)).ok); // replay cùng request
  const r = await saveWeeklyAssessment(store, req(eid, { version: 1, confirmed: true, requestId: 'r2' }), SAT);
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepEqual(await statuses(store, eid), { s: 'done', p: 'done', n: 2 });
});

test('nháp không hoàn thành việc nào', async () => {
  const { store, eid } = await open();
  assert.ok((await saveWeeklyAssessment(store, req(eid, { complete: false }), SAT)).ok);
  assert.deepEqual(await statuses(store, eid), { s: 'pending', p: 'pending', n: 0 });
});

test('lỗi sau khi lưu assessment: thử lại cùng request làm nốt evidence', async () => {
  const { store, eid } = await open();
  let failed = false;
  const flaky: RoadmapStore = { ...store, record: async (e, v) => {
    if (!failed) { failed = true; return { ok: false, code: 'storage' }; }
    return store.record(e, v);
  } };
  const first = await saveWeeklyAssessment(flaky, req(eid), SAT);
  assert.equal(first.ok, false);
  assert.deepEqual(await statuses(store, eid), { s: 'pending', p: 'pending', n: 0 });
  assert.ok((await saveWeeklyAssessment(flaky, req(eid), SAT)).ok);
  assert.deepEqual(await statuses(store, eid), { s: 'done', p: 'pending', n: 1 });
});

test('chặn tuần tương lai và tuần trước joinedOn, kể cả khi gọi thẳng', async () => {
  const { store, eid } = await open('2027-01-18'); // tham gia giữa kỳ, tuần 3
  const future = await saveWeeklyAssessment(store, req(eid, { week: 9 }), SAT);
  assert.deepEqual(future, { ok: false, code: 'invalid', detail: 'week-future' });
  // 09/01 là tuần 1 nhưng joinedOn tuần 3 và "hôm nay" lúc 20/01 là tuần 3
  const before = await saveWeeklyAssessment(store, req(eid, { week: 1 }), '2027-01-20T05:00:00Z');
  assert.deepEqual(before, { ok: false, code: 'invalid', detail: 'week-before-join' });
  const own = await saveWeeklyAssessment(store, req(eid, { week: 3 }), '2027-01-20T05:00:00Z');
  assert.ok(own.ok);
  const h = await store.history(eid);
  assert.ok(h.ok && h.value.assessments.length === 1);
});

test('conflict phiên bản không ghi evidence', async () => {
  const { store, eid } = await open();
  const r = await saveWeeklyAssessment(store, req(eid, { version: 4 }), SAT);
  assert.equal(r.ok, false);
  assert.equal((await statuses(store, eid)).n, 0);
});

test('weekScope theo múi giờ của lần tham gia', async () => {
  const e = createFixture('week').history!.enrollment;
  assert.equal(weekScope(e, 1, '2027-01-03T20:00:00Z'), 'ok'); // đã là 04/01 ở Bangkok
  assert.equal(weekScope(e, 1, '2027-01-03T16:00:00Z'), 'future'); // 03/01 trước ngày bắt đầu
});
