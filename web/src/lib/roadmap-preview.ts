import type {
  Day, Failure, Inputs, Launch, Result, RoadmapEngines, RoadmapStore, StoreResult,
} from './roadmap-contract.ts';
import { createFakeStore, type FakeStore } from './roadmap-fake.ts';
import { createFixture, isFixtureId, type FixtureId } from './roadmap-fixtures.ts';
import { expandedKeyOf, previewAllowed, PREVIEW_NAMESPACE, scopeHref } from './roadmap-preview-catalog.ts';

export { PREVIEW_NAMESPACE };
const MAX_ENTRIES = 200;
const MAX_CHARS = 1_500_000;
const WRITE_OPS = [
  'enroll', 'ensureDay', 'startWork', 'record', 'apply', 'saveAssessment',
  'setState', 'updateSettings', 'failNextWrite',
] as const;
type Op = (typeof WRITE_OPS)[number];
type Entry = { op: Op; args: unknown[]; ok?: boolean };
type Saved = { v: 1; scenario: FixtureId; log: Entry[] };

export type PreviewStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
export type PreviewEngines = Partial<Pick<RoadmapEngines, 'composeDay' | 'validateMove'>>;
export type PreviewOptions = {
  engines?: PreviewEngines;
  storage?: PreviewStorage | null;
  nodeEnv?: string;
};

export type PreviewSession = {
  scenario: FixtureId;
  store: RoadmapStore;
  launch: (launch: Launch) => StoreResult<void>;
  inputs: Inputs;
  today: Day;
  now: string;
  status: { persisted: boolean; recovered: boolean };
  href(href: string): string | null;
  failNextWrite(): void;
  reset(): Promise<void>;
  exit(): void;
};

const failure = (code: Failure['code'], detail: string): Failure => ({ ok: false, code, detail });

function defaultStorage(): PreviewStorage | null {
  try { return globalThis.sessionStorage ?? null; } catch { return null; }
}

const keyOf = (id: string) => PREVIEW_NAMESPACE + ':' + id;

export function clearPreviewNamespace(storage: PreviewStorage | null = defaultStorage()) {
  if (!storage) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k?.startsWith(PREVIEW_NAMESPACE + ':')) keys.push(k);
    }
    for (const k of keys) storage.removeItem(k);
  } catch {  }
}

export function clearPreviewScenario(id: string, storage: PreviewStorage | null = defaultStorage()) {
  try { storage?.removeItem(keyOf(id)); storage?.removeItem(expandedKeyOf(id)); } catch {  }
}

const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isText = (x: unknown) => typeof x === 'string' && x.length > 0;
const hasKeys = (x: unknown, ...keys: string[]) => isObject(x) && keys.every(k => isText(x[k]));
const SHAPES: Record<Op, (a: unknown[]) => boolean> = {
  enroll: a => a.length === 1 && hasKeys(a[0], 'enrollmentId', 'requestId'),
  ensureDay: a => a.length === 1 && hasKeys(a[0], 'enrollmentId', 'requestId', 'today'),
  startWork: a => a.length === 1 && hasKeys(a[0], 'enrollmentId', 'requestId', 'workId', 'resumeKey'),
  record: a => a.length === 2 && hasKeys(a[0], 'id', 'workId', 'enrollmentId', 'requestId') && typeof a[1] === 'number',
  apply: a => a.length === 1 && hasKeys(a[0], 'enrollmentId', 'requestId'),
  saveAssessment: a => a.length === 1 && hasKeys(a[0], 'id', 'enrollmentId', 'requestId'),
  setState: a => a.length === 2 && ['active', 'paused', 'ended'].includes(a[0] as string) &&
    hasKeys(a[1], 'enrollmentId', 'requestId'),
  updateSettings: a => a.length === 4 && isText(a[0]) && isObject(a[1]) && typeof a[2] === 'number' && isText(a[3]),
  failNextWrite: a => a.length === 0,
};
function validEntry(e: unknown): e is Entry {
  if (!isObject(e) || !(WRITE_OPS as readonly unknown[]).includes(e.op) || !Array.isArray(e.args)) return false;
  return typeof e.ok === 'boolean' && SHAPES[e.op as Op](e.args);
}

function parseSaved(raw: string, id: FixtureId): Saved | null {
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    const { v, scenario, log } = data as Partial<Saved>;
    if (v !== 1 || scenario !== id || !Array.isArray(log) || log.length > MAX_ENTRIES) return null;
    return log.every(validEntry) ? { v, scenario, log } : null;
  } catch { return null; }
}

export function hasPreviewSession(id: FixtureId, storage: PreviewStorage | null = defaultStorage()) {
  try {
    const raw = storage?.getItem(keyOf(id));
    return raw != null && (parseSaved(raw, id)?.log.length ?? 0) > 0;
  } catch { return false; }
}

export async function openPreviewSession(
  rawScenario: string, options: PreviewOptions = {},
): Promise<Result<PreviewSession>> {
  if (!previewAllowed(options.nodeEnv)) return failure('unavailable', 'production');
  if (!isFixtureId(rawScenario)) return failure('invalid', 'unknown-scenario');
  const id: FixtureId = rawScenario;
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const fixture = createFixture(id);
  const status = { persisted: storage !== null, recovered: false };
  let log: Entry[] = [];

  const build = () => createFakeStore(createFixture(id), options.engines);
  let fake: FakeStore = build();

  function persist() {
    if (!storage || !status.persisted) return;
    try {
      const done = log.findIndex(e => e.ok === undefined);
      const saved = done < 0 ? log : log.slice(0, done);
      const text = JSON.stringify({ v: 1, scenario: id, log: saved } satisfies Saved);
      if (log.length > MAX_ENTRIES || text.length > MAX_CHARS) throw new RangeError('preview log too large');
      storage.setItem(keyOf(id), text);
    } catch {
      status.persisted = false;
      try { storage.removeItem(keyOf(id)); } catch {  }
    }
  }

  const call = (e: Entry): unknown =>
    (fake[e.op] as (...a: unknown[]) => unknown)(...structuredClone(e.args));

  let raw: string | null = null;
  try { raw = storage?.getItem(keyOf(id)) ?? null; } catch { status.persisted = false; }
  if (raw !== null) {
    const saved = parseSaved(raw, id);
    let ok = saved !== null;
    if (saved) {
      try {
        const results = await Promise.all(saved.log.map(e => Promise.resolve(call(e))));
        ok = saved.log.every((e, i) => e.op === 'failNextWrite' ||
          (isObject(results[i]) && results[i].ok === e.ok));
        if (ok) log = saved.log;
      } catch { ok = false; }
    }
    if (!ok) {
      status.recovered = true;
      fake = build();
      log = [];
      clearPreviewScenario(id, storage);
    }
  }

  const logged = <A extends unknown[], R>(op: Op, fn: (...a: A) => R) =>
    (...args: A): R => {
      const entry: Entry = { op, args: structuredClone(args) };
      const mine = log;
      mine.push(entry);
      const result = fn(...args);
      if (result instanceof Promise) {
        result.then(r => {
          if (mine !== log) return;
          entry.ok = isObject(r) && r.ok === true;
          persist();
        }, () => { entry.ok = false; persist(); });
      } else { entry.ok = true; persist(); }
      return result;
    };
  const store: RoadmapStore = {
    subscribe: l => fake.subscribe(l),
    getEnrollment: () => fake.getEnrollment(),
    history: i => fake.history(i),
    load: d => fake.load(d),
    enroll: logged('enroll', c => fake.enroll(c)),
    ensureDay: logged('ensureDay', i => fake.ensureDay(i)),
    startWork: logged('startWork', r => fake.startWork(r)),
    record: logged('record', (e, v) => fake.record(e, v)),
    apply: logged('apply', c => fake.apply(c)),
    saveAssessment: logged('saveAssessment', a => fake.saveAssessment(a)),
    setState: logged('setState', (s, r) => fake.setState(s, r)),
    updateSettings: logged('updateSettings', (e, c, v, r) => fake.updateSettings(e, c, v, r)),
  };
  const failNextWrite = logged('failNextWrite', () => fake.failNextWrite());

  const session: PreviewSession = {
    scenario: id, store, status, failNextWrite,
    launch: async () => failure('unavailable', 'preview-runner-blocked'),
    inputs: structuredClone(fixture.inputs),
    today: fixture.inputs.today,
    now: fixture.inputs.now,
    href: href => scopeHref(href, id),
    async reset() {
      log = [];
      status.persisted = storage !== null;
      clearPreviewScenario(id, storage);
      fake.reset();
    },
    exit() { status.persisted = false; clearPreviewNamespace(storage); },
  };
  return { ok: true, value: session };
}
