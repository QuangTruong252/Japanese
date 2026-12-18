import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { register } from 'node:module';
import type { ChangeSignal, Result } from './roadmap-contract.ts';
import { createFixture } from './roadmap-fixtures.ts';

// Two "tabs": each loads its own copy of db.ts, the store and backup (the ?tab=N suffix follows relative
// imports), so they hold separate Dexie connections and separate in-page listener sets on one database.
const srcRoot = new URL('../', import.meta.url).href;
register(`data:text/javascript,${encodeURIComponent(`
export const resolve = async (spec, ctx, next) => {
  const tab = /\\?tab=\\d+$/.exec(ctx.parentURL ?? '')?.[0] ?? '';
  const result = await next(spec.startsWith('@/') ? ${JSON.stringify(srcRoot)} + spec.slice(2) + '.ts' : spec, ctx);
  return tab && result.url.startsWith('file:') && !result.url.includes('node_modules') ? { ...result, url: result.url + tab } : result;
};`)}`);

const tabs = await Promise.all([1, 2].map(async (n) => {
  const store = await import(`./roadmap-store.ts?tab=${n}`) as typeof import('./roadmap-store.ts');
  const backup = await import(`./backup.ts?tab=${n}`) as typeof import('./backup.ts');
  const { db } = await import(`./db.ts?tab=${n}`) as typeof import('./db.ts');
  return { store, backup, db, created: store.createRoadmapStore({ composeDay: () => ({ ok: false, code: 'unavailable' }), now: () => new Date('2027-01-04T05:00:00Z') }) };
}));
const [a, b] = tabs as [(typeof tabs)[number], (typeof tabs)[number]];
assert.notEqual(a.db, b.db);

const listen = (s: { subscribe(l: (x: ChangeSignal) => void): () => void }) => {
  const seen: ChangeSignal[] = [];
  s.subscribe((x) => seen.push(x));
  return seen;
};
const settle = () => new Promise((r) => setTimeout(r, 60));
const value = <T,>(r: Result<T>) => { assert.ok(r.ok, JSON.stringify(r)); return r.value; };

async function seed() {
  await Promise.all(a.db.tables.map((t) => t.clear()));
  const f = createFixture('resume');
  await a.db.transaction('rw', a.store.roadmapTables(a.db), () => a.store.replaceRoadmap([f.history!], a.db));
  return f;
}

test('a committed write reaches the other tab once; replay and rejected writes stay silent', async () => {
  const f = await seed();
  const id = f.inputs.enrollment.id;
  const here = listen(a.created);
  const there = listen(b.created);
  value(await a.created.updateSettings(id, { dailyWordCap: 5 }, 1, 'cap'));
  await settle();
  assert.deepEqual(there, [{ enrollmentId: id, requestId: 'cap' }]);
  assert.deepEqual(here, [{ enrollmentId: id, requestId: 'cap' }]);
  await a.created.updateSettings(id, { dailyWordCap: 5 }, 1, 'cap');
  assert.equal((await a.created.updateSettings(id, { dailyWordCap: 0 }, 2, 'zero')).ok, false);
  assert.equal((await a.created.updateSettings(id, { dailyWordCap: 7 }, 1, 'stale')).ok, false);
  await settle();
  assert.equal(there.length, 1);
  assert.equal(here.length, 1);
  // The other tab writes back and the first one hears it.
  value(await b.created.updateSettings(id, { dailyWordCap: 6 }, 2, 'back'));
  await settle();
  assert.deepEqual(here.at(-1), { enrollmentId: id, requestId: 'back' });
});

test('wipe and restore in one tab reset the other tab', async () => {
  const f = await seed();
  const there = listen(b.created);
  await a.backup.executeWipeAllData();
  await settle();
  assert.deepEqual(there, [{ reset: true }]);
  assert.equal(value(await b.created.getEnrollment()), null);
  const parsed = a.backup.parseAndValidateImport(JSON.stringify({
    schemaVersion: 1, app: 'minna-n5', exportedAt: '2027-01-04T00:00:00.000Z', reviewItems: [], practiceSessions: [],
    roadmap: { version: 1, histories: [JSON.parse(JSON.stringify(f.history))] },
  }));
  assert.ok(parsed.ok);
  await a.backup.executeImport(parsed.data, 'replace');
  await settle();
  assert.deepEqual(there, [{ reset: true }, { reset: true }]);
  assert.equal(value(await b.created.getEnrollment())?.id, f.inputs.enrollment.id);
});
