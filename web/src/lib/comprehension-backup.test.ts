import 'fake-indexeddb/auto';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { db } from './db.ts';
import { createExportData, executeImport, executeWipeAllData, parseAndValidateImport, type ParsedImportData } from './backup.ts';
import { startComprehension, updateComprehension } from './comprehension-store.ts';
import type { ComprehensionSession } from './comprehension-session.ts';

// IndexedDB thật (fake-indexeddb): kiểm đường ghi của bảng nghe hiểu qua store, xuất/nhập sao lưu và xóa dữ liệu.
// Fixture mang dataVersion cũ nên hợp lệ độc lập với nội dung comprehension.json (phiên cũ chỉ kiểm hình dạng).
const session = (id: string, over: Partial<ComprehensionSession> = {}): ComprehensionSession => ({
  id, lessonSet: { lesson: 2, part: 'comprehension' }, dataVersion: 'cũ', items: ['c02-01', 'c02-02', 'c02-03'],
  answers: [{ choice: 'a', correct: true }, { choice: '12000', correct: false }], index: 2,
  startedAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:05:00.000Z', ...over,
});
const finished = session('done', { answers: [{ choice: 'a', correct: true }, { choice: 'b', correct: false }, { choice: '5', correct: true }], index: 3, completedAt: '2026-11-01T10:09:00.000Z' });
const inProgress = session('half');

const parsedOf = (data: Partial<ParsedImportData>): ParsedImportData => ({
  fileName: 'test.json', schemaVersion: 1, app: 'minna-n5', exportedAt: '2026-11-02T00:00:00.000Z', reviewItems: [], practiceSessions: [],
  skippedReviewItemsCount: 0, skippedSessionsCount: 0, skippedWritingCardsCount: 0, ...data,
});

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});
after(() => db.close());

test('store: lưu thật, trả lời qua updateComprehension giữ lần đầu, mở lại không tạo thêm', async () => {
  const started = await startComprehension({ ...inProgress, answers: [], index: 0 });
  assert.deepEqual(await startComprehension({ ...started, updatedAt: 'x' }), started);
  assert.equal(await db.comprehensionSessions.count(), 1);
  // Phiên cũ (dataVersion lệch) không nhận thêm câu trả lời.
  await updateComprehension(started.id, 0, { type: 'answer', choice: 'a' });
  assert.deepEqual((await db.comprehensionSessions.get(started.id))!.answers, []);
});

test('export → parse → replace giữ nguyên items, answers, index, lessonSet', async () => {
  await db.comprehensionSessions.bulkPut([finished, inProgress]);
  await db.reviewItems.clear();
  const exported = await createExportData();
  assert.equal(exported.comprehensionSessions.length, 2);
  const parsed = parseAndValidateImport(JSON.stringify(exported));
  assert.ok(parsed.ok);
  assert.equal(parsed.data.comprehensionSessions?.length, 2);

  await db.comprehensionSessions.clear();
  await db.comprehensionSessions.put(session('local-only'));
  await executeImport(parsed.data, 'replace');
  const stored = await db.comprehensionSessions.toArray();
  assert.deepEqual(stored.map((s) => s.id).sort(), ['done', 'half']);
  for (const original of [finished, inProgress]) {
    const copy = stored.find((s) => s.id === original.id)!;
    assert.deepEqual(copy.items, original.items);
    assert.deepEqual(copy.answers, original.answers);
    assert.equal(copy.index, original.index);
    assert.deepEqual(copy.lessonSet, original.lessonSet);
    assert.equal(copy.completedAt, original.completedAt);
  }
});

test('merge: giữ phiên chỉ có trên máy, phiên dài hơn thắng bản ngắn hơn, bản mâu thuẫn bị bỏ', async () => {
  const shorter = session('half', { answers: [{ choice: 'a', correct: true }], index: 1 });
  const conflict = session('conflict', { answers: [{ choice: 'z', correct: false }], index: 1 });
  await db.comprehensionSessions.bulkPut([shorter, conflict, session('local-only')]);
  await executeImport(parsedOf({ comprehensionSessions: [inProgress, finished, { ...conflict, answers: [{ choice: 'a', correct: true }] }] }), 'merge');
  const byId = new Map((await db.comprehensionSessions.toArray()).map((s) => [s.id, s]));
  assert.deepEqual([...byId.keys()].sort(), ['conflict', 'done', 'half', 'local-only']);
  assert.deepEqual(byId.get('half')!.answers, inProgress.answers);
  assert.deepEqual(byId.get('conflict')!.answers, conflict.answers);
  assert.deepEqual(byId.get('done')!.answers, finished.answers);
});

test('backup cũ thiếu trường comprehensionSessions không động vào bảng; mảng rỗng khi thay thế thì xóa bảng', async () => {
  await db.comprehensionSessions.put(inProgress);
  await executeImport(parsedOf({}), 'replace');
  assert.equal(await db.comprehensionSessions.count(), 1);
  await executeImport(parsedOf({ comprehensionSessions: [] }), 'merge');
  assert.equal(await db.comprehensionSessions.count(), 1);
  await executeImport(parsedOf({ comprehensionSessions: [] }), 'replace');
  assert.equal(await db.comprehensionSessions.count(), 0);
});

test('xóa toàn bộ dữ liệu xóa luôn bảng nghe hiểu', async () => {
  await db.comprehensionSessions.bulkPut([finished, inProgress]);
  assert.equal(await db.comprehensionSessions.count(), 2);
  await executeWipeAllData();
  assert.equal(await db.comprehensionSessions.count(), 0);
});

test('phiên tự do (không lessonSet, có scope) đi qua xuất/nhập sao lưu nguyên vẹn; thiếu scope thì bị loại', async () => {
  const free = session('free', { lessonSet: undefined, scope: 3 });
  await db.comprehensionSessions.bulkPut([free, finished]);
  const exported = await createExportData();
  const parsed = parseAndValidateImport(JSON.stringify(exported));
  assert.ok(parsed.ok);
  assert.equal(parsed.data.comprehensionSessions?.length, 2);
  await executeImport(parsed.data, 'replace');
  const copy = (await db.comprehensionSessions.get('free'))!;
  assert.equal(copy.lessonSet, undefined);
  assert.equal(copy.scope, 3);
  assert.deepEqual(copy.items, free.items);

  const orphan = parseAndValidateImport(JSON.stringify({ app: 'minna-n5', schemaVersion: 1, comprehensionSessions: [{ ...free, scope: undefined }, finished] }));
  assert.ok(orphan.ok);
  assert.deepEqual(orphan.data.comprehensionSessions?.map((x) => x.id), ['done']);
});

test('export → parse → replace/merge giữ nguyên optionOrder', async () => {
  const ordered = session('ordered', { optionOrder: { 'c02-01': ['b', 'a'], 'c02-02': ['c', 'a', 'b'] } });
  await db.comprehensionSessions.put(ordered);
  const exported = await createExportData();
  const parsed = parseAndValidateImport(JSON.stringify(exported));
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.data.comprehensionSessions?.[0]?.optionOrder, ordered.optionOrder);

  await db.comprehensionSessions.clear();
  await executeImport(parsed.data, 'replace');
  assert.deepEqual((await db.comprehensionSessions.get('ordered'))?.optionOrder, ordered.optionOrder);

  const progressed = { ...ordered, answers: [...ordered.answers, { choice: 'a', correct: true }], index: 3, completedAt: '2026-11-01T10:10:00.000Z' };
  await executeImport(parsedOf({ comprehensionSessions: [progressed] }), 'merge');
  assert.deepEqual((await db.comprehensionSessions.get('ordered'))?.optionOrder, ordered.optionOrder);
});
