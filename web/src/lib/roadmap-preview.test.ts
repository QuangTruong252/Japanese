import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { createComposeDay } from './roadmap-daily.ts';
import { selectDue } from './roadmap-study.ts';
import type { EnsureInputs, Result } from './roadmap-contract.ts';
import { fixtureIds } from './roadmap-fixtures.ts';
import { expandedKeyOf } from './roadmap-preview-catalog.ts';
import {
  clearPreviewNamespace, hasPreviewSession, openPreviewSession, PREVIEW_NAMESPACE, type PreviewStorage,
} from './roadmap-preview.ts';

function memory(initial: Record<string, string> = {}): PreviewStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get length() { return data.size; },
    key: i => [...data.keys()][i] ?? null,
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => { data.set(k, v); },
    removeItem: k => { data.delete(k); },
  };
}
function value<T>(r: Result<T>) {
  assert.ok(r.ok, JSON.stringify(r));
  return r.value;
}
const open = async (id: string, storage = memory()) => value(await openPreviewSession(id, { storage }));

test('all 12 scenarios open with a fixed clock and isolated state', async () => {
  for (const id of fixtureIds) {
    const s = await open(id);
    assert.equal(s.scenario, id);
    assert.match(s.today, /^2027-\d\d-\d\d$/);
    assert.equal(s.now.slice(0, 10), s.today);
    const e = value(await s.store.getEnrollment());
    assert.equal(e === null, id === 'start');
  }
});

test('unknown scenario and production are rejected', async () => {
  assert.deepEqual(await openPreviewSession('nope', { storage: memory() }), { ok: false, code: 'invalid', detail: 'unknown-scenario' });
  const r = await openPreviewSession('normal', { storage: memory(), nodeEnv: 'production' });
  assert.equal(r.ok, false);
});

test('real production env wins over the nodeEnv option', async () => {
  const env = process.env as Record<string, string | undefined>;
  const saved = env.NODE_ENV;
  env.NODE_ENV = 'production';
  try {
    const r = await openPreviewSession('normal', { storage: null, nodeEnv: 'development' });
    assert.deepEqual(r, { ok: false, code: 'unavailable', detail: 'production' });
  } finally { env.NODE_ENV = saved; }
});

test('mutation survives reload, other scenarios and tabs stay separate', async () => {
  const storage = memory({ other: 'keep' });
  const a = await open('normal', storage);
  const e = value(await a.store.getEnrollment());
  assert.ok(e);
  const next = value(await a.store.updateSettings(e.id, { dailyWordCap: 10 }, e.version, 'r1'));
  assert.equal(next.dailyWordCap, 10);

  const b = await open('normal', storage);
  assert.equal(value(await b.store.getEnrollment())?.dailyWordCap, 10);
  assert.equal(b.status.recovered, false);
  assert.equal(hasPreviewSession('normal', storage), true);
  assert.equal(hasPreviewSession('busy', storage), false);
  assert.equal(value(await (await open('normal', memory())).store.getEnrollment())?.dailyWordCap, 15);
  // Replayed requestId stays idempotent after reload.
  const again = value(await b.store.updateSettings(e.id, { dailyWordCap: 10 }, e.version, 'r1'));
  assert.equal(again.version, next.version);
});

test('failed writes are replayed faithfully (error scenario, failNextWrite)', async () => {
  const storage = memory();
  const a = await open('error', storage);
  const e = value(await a.store.getEnrollment());
  assert.ok(e);
  const first = await a.store.updateSettings(e.id, { dailyWordCap: 9 }, e.version, 'x1');
  assert.equal(first.ok, false);
  const b = await open('error', storage);
  assert.equal(value(await b.store.getEnrollment())?.dailyWordCap, 15);
  value(await b.store.updateSettings(e.id, { dailyWordCap: 9 }, e.version, 'x2'));
  const c = await open('error', storage);
  assert.equal(value(await c.store.getEnrollment())?.dailyWordCap, 9);
  c.failNextWrite();
  assert.equal((await c.store.updateSettings(e.id, { dailyWordCap: 8 }, 2, 'x3')).ok, false);
  const d = await open('error', storage);
  assert.equal((await d.store.updateSettings(e.id, { dailyWordCap: 8 }, 2, 'x4')).ok, false);
});

test('start enrolls through ensureDay composer and persists', async () => {
  const storage = memory();
  const composeDay = (i: EnsureInputs) => ({ ok: false as const, code: 'unavailable' as const, detail: i.today });
  const s = value(await openPreviewSession('start', { storage, engines: { composeDay: composeDay as never } }));
  assert.equal(value(await s.store.getEnrollment()), null);
  const { enrollment } = s.inputs;
  const { id: _id, version: _v, state: _s, ...config } = enrollment;
  void _id; void _v; void _s;
  const done = value(await s.store.enroll({ ...config, enrollmentId: 'e1', requestId: 'q1', expectedVersion: 0 }));
  assert.equal(done.state, 'active');
  const again = await open('start', storage);
  assert.equal(value(await again.store.getEnrollment())?.id, done.id);
});

test('reset clears only this scenario and returns to the fixture', async () => {
  const storage = memory({ other: 'keep' });
  const busy = await open('busy', storage);
  const a = await open('normal', storage);
  const e = value(await a.store.getEnrollment());
  assert.ok(e);
  value(await a.store.updateSettings(e.id, { dailyWordCap: 10 }, e.version, 'r1'));
  value(await busy.store.updateSettings('fixture-busy', { dailyWordCap: 11 }, 1, 'b1'));
  let signals = 0;
  a.store.subscribe(s => { if ('reset' in s) signals++; });
  await a.reset();
  assert.equal(signals, 1);
  assert.equal(value(await a.store.getEnrollment())?.dailyWordCap, 15);
  assert.equal(hasPreviewSession('normal', storage), false);
  assert.equal(hasPreviewSession('busy', storage), true);
  assert.equal(storage.getItem('other'), 'keep');
  assert.equal(value(await (await open('normal', storage)).store.getEnrollment())?.dailyWordCap, 15);
  value(await a.store.updateSettings(e.id, { dailyWordCap: 12 }, e.version, 'r2'));
  assert.equal(value(await (await open('normal', storage)).store.getEnrollment())?.dailyWordCap, 12);
});

test('replay that disagrees with the recorded outcome is recovered, not trusted', async () => {
  const key = PREVIEW_NAMESPACE + ':normal';
  const entry = (extra: object) => JSON.stringify({
    v: 1, scenario: 'normal',
    log: [{ op: 'updateSettings', args: ['wrong', {}, 1, 'req'], ...extra }],
  });
  // No recorded outcome, or an outcome the replay cannot reproduce.
  for (const bad of [entry({}), entry({ ok: true })]) {
    const storage = memory({ [key]: bad });
    const s = await open('normal', storage);
    assert.equal(s.status.recovered, true, bad);
    assert.equal(hasPreviewSession('normal', storage), false);
  }
  // A recorded failure that replays as a failure is faithful.
  const storage = memory({ [key]: entry({ ok: false }) });
  const s = await open('normal', storage);
  assert.equal(s.status.recovered, false);
  // Per-op argument shapes.
  for (const args of [[], ['a'], [{}], [1, {}, 1, 'r']]) {
    const bad = JSON.stringify({ v: 1, scenario: 'normal', log: [{ op: 'updateSettings', args, ok: true }] });
    assert.equal((await open('normal', memory({ [key]: bad }))).status.recovered, true);
  }
});

test('writes still in flight are not persisted past an unfinished entry', async () => {
  const storage = memory();
  const s = await open('normal', storage);
  const e = value(await s.store.getEnrollment());
  assert.ok(e);
  const pending = s.store.updateSettings(e.id, { dailyWordCap: 7 }, e.version, 'p1');
  assert.equal(hasPreviewSession('normal', storage), false);
  await pending;
  assert.equal(hasPreviewSession('normal', storage), true);
});

test('reset discards writes issued before it, in memory and in storage', async () => {
  const storage = memory();
  const s = await open('normal', storage);
  const e = value(await s.store.getEnrollment());
  assert.ok(e);
  const late = s.store.updateSettings(e.id, { dailyWordCap: 7 }, e.version, 'late1');
  await s.reset();
  await late;
  assert.equal(value(await s.store.getEnrollment())?.dailyWordCap, 15);
  assert.equal(hasPreviewSession('normal', storage), false);
  assert.equal(value(await (await open('normal', storage)).store.getEnrollment())?.dailyWordCap, 15);
});

test('corrupt storage falls back to the fixture and flags recovery', async () => {
  const key = PREVIEW_NAMESPACE + ':normal';
  for (const bad of [
    '{not json', 'null', '[]', '{"v":2,"scenario":"normal","log":[]}',
    '{"v":1,"scenario":"busy","log":[]}', '{"v":1,"scenario":"normal","log":[{"op":"drop","args":[]}]}',
    '{"v":1,"scenario":"normal","log":[{"op":"enroll","args":"x"}]}',
    '{"v":1,"scenario":"normal","log":[{"op":"enroll","args":[null]}]}',
  ]) {
    const storage = memory({ [key]: bad });
    const s = await open('normal', storage);
    assert.equal(s.status.recovered, true, bad);
    assert.equal(value(await s.store.getEnrollment())?.dailyWordCap, 15);
  }
});

test('storage that throws or is missing keeps the session in memory only', async () => {
  const broken: PreviewStorage = {
    length: 0, key: () => null,
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('quota'); },
    removeItem: () => { throw new Error('blocked'); },
  };
  for (const storage of [broken, null]) {
    const s = value(await openPreviewSession('normal', { storage }));
    assert.equal(s.status.persisted, false);
    const e = value(await s.store.getEnrollment());
    assert.ok(e);
    value(await s.store.updateSettings(e.id, { dailyWordCap: 10 }, e.version, 'm1'));
    await s.reset();
    s.exit();
  }
});

test('oversized log stops persisting instead of throwing', async () => {
  const storage = memory();
  const s = await open('normal', storage);
  const e = value(await s.store.getEnrollment());
  assert.ok(e);
  for (let i = 0; i < 201; i++) await s.store.updateSettings(e.id, { dailyWordCap: 5 + (i % 2) }, 99, 'r' + i);
  assert.equal(s.status.persisted, false);
  assert.equal(hasPreviewSession('normal', storage), false);
});

test('exit removes the whole test namespace and nothing else', async () => {
  const storage = memory({ other: 'keep', 'maipace.roadmap-preview.v10:x': 'keep' });
  const a = await open('normal', storage);
  const e = value(await a.store.getEnrollment());
  assert.ok(e);
  value(await a.store.updateSettings(e.id, { dailyWordCap: 10 }, e.version, 'r1'));
  value(await (await open('busy', storage)).store.updateSettings('fixture-busy', { dailyWordCap: 11 }, 1, 'b1'));
  a.exit();
  assert.deepEqual([...storage.data.keys()].sort(), ['maipace.roadmap-preview.v10:x', 'other']);
  value(await a.store.updateSettings(e.id, { dailyWordCap: 8 }, 2, 'r2'));
  assert.equal([...storage.data.keys()].some(k => k.startsWith(PREVIEW_NAMESPACE + ':')), false);
  clearPreviewNamespace(null);
});

test('runner launch and hrefs are blocked unless isolated', async () => {
  const s = await open('normal');
  const r = await s.launch({ workId: 'w', mode: 'vocab', href: '/hoc/bai-13', targetIds: [], resumeKey: 'k' });
  assert.deepEqual(r, { ok: false, code: 'unavailable', detail: 'preview-runner-blocked' });
  assert.equal(s.href('/hoc/bai-13'), null);
  assert.equal(s.href('/lo-trinh'), '/lo-trinh?scenario=normal');
});

test('preview sources never touch the real db, sync, backup or network', () => {
  const dirs = [
    ['src/lib', /^roadmap-preview.*\.ts$/],
    ['src/components/roadmap/preview', /\.tsx?$/],
  ] as const;
  for (const [dir, pattern] of dirs) for (const name of readdirSync(dir).filter(n => pattern.test(n) && !n.endsWith('.test.ts'))) {
    const text = readFileSync(dir + '/' + name, 'utf8');
    for (const banned of [
      /from '[^']*\/(?:db|sync[\w-]*|backup|roadmap-store[\w.-]*|roadmap-bridge[\w.-]*)(?:\.ts)?'/,
      /indexedDB|localStorage|fetch\(|XMLHttpRequest|sendBeacon|Dexie|dangerouslySetInnerHTML/,
    ]) assert.doesNotMatch(text, banned, dir + '/' + name);
  }
});

test('reset and exit also drop the scenario expanded-phase key, never the real one', async () => {
  const storage = memory({ 'maipace.roadmap.expanded': 'n4a' });
  const a = await open('normal', storage);
  storage.setItem(expandedKeyOf('normal'), 'n5');
  storage.setItem(expandedKeyOf('busy'), 'n4b');
  await a.reset();
  assert.equal(storage.getItem(expandedKeyOf('normal')), null);
  assert.equal(storage.getItem(expandedKeyOf('busy')), 'n4b');
  a.exit();
  assert.equal(storage.getItem(expandedKeyOf('busy')), null);
  assert.equal(storage.getItem('maipace.roadmap.expanded'), 'n4a');
});

test('start: enroll then ensureDay builds day one, survives reload, reset is clean', async () => {
  const storage = memory();
  const engines = { composeDay: createComposeDay(selectDue) };
  const s = value(await openPreviewSession('start', { storage, engines }));
  const { id: _id, version: _v, state: _s, ...config } = s.inputs.enrollment;
  void _id; void _v; void _s;
  const e = value(await s.store.enroll({ ...config, enrollmentId: 'e1', requestId: 'q1', expectedVersion: 0 }));
  const day = value(await s.store.ensureDay({
    ...s.inputs, enrollment: e, enrollmentId: e.id, requestId: 'q2', expectedVersion: e.version,
  }));
  assert.equal(day.daily.day, s.today);
  assert.equal(day.work.find(w => w.mode === 'due')?.targetIds.length, 20);
  const again = value(await openPreviewSession('start', { storage, engines }));
  assert.equal(value(await again.store.load(s.today))?.daily.day, s.today);
  await again.reset();
  assert.equal(value(await again.store.getEnrollment()), null);
  assert.equal(hasPreviewSession('start', storage), false);
});
