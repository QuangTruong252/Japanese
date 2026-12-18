import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import Dexie from 'dexie';
import { AppDatabase } from './db.ts';

const NAME = 'JapaneseLearningDB';
const v1 = {
  audioFiles: 'id, lesson, type', reviewItems: 'targetId, dueAt, [targetType+incorrectCount]',
  practiceSessions: 'id, createdAt', pendingSync: 'id, createdAt',
};
const v10 = {
  ...v1, writingCards: 'char, dueAt', dictationSessions: 'id, scope, updatedAt', translationSessions: 'id, updatedAt',
  readingSessions: 'id, updatedAt', answerHistory: 'id, targetId, sessionId, occurredAt',
  comprehensionSessions: 'id, updatedAt', lessonSetResults: '[lesson+part]', bookmarks: 'id, kind, lesson, createdAt',
};

async function legacy(version: number, stores: Record<string, string>, seed: (old: Dexie) => Promise<void>) {
  await Dexie.delete(NAME);
  const old = new Dexie(NAME);
  old.version(version).stores(stores);
  await old.open();
  await seed(old);
  old.close();
}

test('v10 data survives the roadmap version and the new tables start empty and writable', async () => {
  await legacy(10, v10, async old => {
    await old.table('pendingSync').put({ id: 'p1', payload: { v: 1 }, createdAt: 1 });
    await old.table('bookmarks').put({ id: 'b1', kind: 'vocab', lesson: 1, createdAt: 'x' });
  });
  const db = new AppDatabase();
  await db.open();
  assert.equal(db.verno, 11);
  assert.deepEqual(await db.pendingSync.toArray(), [{ id: 'p1', payload: { v: 1 }, createdAt: 1 }]);
  assert.equal(await db.bookmarks.count(), 1);
  for (const table of db.tables.filter(t => t.name.startsWith('roadmap'))) assert.equal(await table.count(), 0, table.name);
  await db.roadmapRequests.put({ id: 'r', signature: 's', result: null });
  assert.equal(await db.roadmapRequests.count(), 1);
  db.close();
});

test('a database from before v2 walks the old upgrades and the roadmap one', async () => {
  await legacy(1, v1, async old => {
    await old.table('reviewItems').put({ targetId: 'vocab-01-01', updatedAt: '2026-01-01T00:00:00.000Z' });
  });
  const db = new AppDatabase();
  await db.open();
  const item = await db.reviewItems.get('vocab-01-01');
  assert.deepEqual([item?.recentElapsedMs, item?.createdAt], [[], '2026-01-01T00:00:00.000Z']);
  assert.equal(await db.roadmapEnrollments.count(), 0);
  db.close();
});
