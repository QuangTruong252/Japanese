import { DEFAULT_SETTINGS } from './roadmap-contract.ts';
import type {
  Assessment, ChangeSignal, EvidenceRequest, RecordEvidenceInTransaction, Enrollment, Failure, History, Request, Result, RoadmapEngines,
  RoadmapStore, SettingsChanges, Snapshot, VersionedRequest, Work,
} from './roadmap-contract.ts';
import type { RoadmapFixture } from './roadmap-fixtures.ts';

const success = <T>(value: T): Result<T> => ({ ok: true, value });
const invalid: Failure = { ok: false, code: 'invalid' };
const conflict: Failure = { ok: false, code: 'conflict' };
const unavailable: Failure = { ok: false, code: 'unavailable' };

function fingerprint(value: unknown) {
  return JSON.stringify(value, (_, v: unknown) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    return Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  });
}

function validSettings(settings: Enrollment) {
  return [settings.dailyWordCap, settings.weekdayMinutes, settings.saturdayMinutes]
    .every(n => Number.isSafeInteger(n) && n > 0);
}

function validSnapshot(snapshot: Snapshot, enrollmentId: string) {
  const { daily, work } = snapshot;
  return daily.enrollmentId === enrollmentId && daily.workIds.length === work.length &&
    new Set(daily.workIds).size === work.length && work.every((w, i) => {
      const covered = [...w.completedIds, ...w.exemptIds];
      return w.id === daily.workIds[i] && w.enrollmentId === enrollmentId && w.day === daily.day &&
        new Set(w.targetIds).size === w.targetIds.length && new Set(covered).size === covered.length &&
        covered.every(id => w.targetIds.includes(id));
    });
}

function inventory(h: History) {
  return [...h.snapshots.flatMap(s => s.work), ...h.unplaced];
}

function validInventory(h: History) {
  const all = inventory(h);
  const ids = new Set(all.map(w => w.id));
  const targets = new Set<string>();
  if (ids.size !== all.length) return false;
  for (const w of all) {
    if (w.enrollmentId !== h.enrollment.id || w.successorIds.some(id => !ids.has(id))) return false;
    const covered = [...w.completedIds, ...w.exemptIds];
    if (new Set(covered).size !== covered.length || covered.some(t => !w.targetIds.includes(t))) return false;
    const owned = w.status === 'deferred' ? covered : w.targetIds;
    for (const target of owned) {
      const key = JSON.stringify([w.originId, target]);
      if (targets.has(key)) return false;
      targets.add(key);
    }
  }
  return true;
}

// Deferred rows keep lineage, but only the completed/exempt portion belongs to them.
function preserved(previous: Work[], next: Work[]) {
  const byId = new Map(next.map(w => [w.id, w]));
  function coverage(rows: Work[]) {
    return rows.flatMap(w => {
      const ids = w.status === 'deferred' ? [...w.completedIds, ...w.exemptIds] : w.targetIds;
      return ids.map(id => JSON.stringify([w.originId, id]));
    }).sort();
  }
  return previous.every(w => {
    const kept = byId.get(w.id);
    return kept && kept.originId === w.originId &&
      fingerprint(kept.completedIds) === fingerprint(w.completedIds) &&
      fingerprint(kept.exemptIds) === fingerprint(w.exemptIds);
  }) && fingerprint(coverage(previous)) === fingerprint(coverage(next));
}

export type FakeStudy = { reviewItems: string[]; pendingSync: string[]; sessions: string[] };
// `applies` records what each apply created and saved, so an undo can only take back that apply's own
// pieces, once. It lives in the state so a rolled-back write leaves no trace.
type Applied = { enrollmentId: string; created: Record<string, number>; saved: Record<string, number> };
type State = {
  study: FakeStudy; current: string | null; histories: Map<string, History>;
  applies: Map<string, Applied>; undone: Set<string>;
};
export interface FakeStore extends RoadmapStore {
  recordEvidenceInTransaction: RecordEvidenceInTransaction<FakeStudy>;
  readStudy(): FakeStudy;
  reset(): void;
  failNextWrite(): void;
}

export function createFakeStore(
  fixture: RoadmapFixture,
  engines: Partial<Pick<RoadmapEngines, 'composeDay' | 'validateMove'>> = {},
): FakeStore {
  const seed = structuredClone(fixture);
  const listeners = new Set<(signal: ChangeSignal) => void>();
  const requests = new Map<string, string>();
  const caches: Map<string, unknown>[] = [];
  let state: State;
  let fail: boolean;
  let generation = 0;
  let queue = Promise.resolve();

  function notify(signal: ChangeSignal) {
    for (const listener of [...listeners]) {
      try { listener(structuredClone(signal)); }
      catch { /* An observer cannot roll back a committed write. */ }
    }
  }

  function reset() {
    const h = structuredClone(seed.history);
    if (h) {
      h.enrollment.weekdayMinutes ??= DEFAULT_SETTINGS.weekdayMinutes;
      h.enrollment.saturdayMinutes ??= DEFAULT_SETTINGS.saturdayMinutes;
    }
    generation++;
    queue = Promise.resolve();
    state = {
      study: { reviewItems: [], pendingSync: [], sessions: [] }, current: h?.enrollment.id ?? null, histories: new Map(),
      applies: new Map(), undone: new Set(),
    };
    if (h) state.histories.set(h.enrollment.id, h);
    requests.clear();
    caches.forEach(cache => cache.clear());
    fail = seed.failNextWrite;
    notify({ reset: true });
  }
  reset();

  // Each result type owns a typed replay cache. IDs are unique across all operations.
  function transaction<T>() {
    const cache = new Map<string, T>();
    caches.push(cache);
    return (
      op: string, request: Request, payload: unknown, run: (draft: State, unchanged: () => void) => Result<T> | Promise<Result<T>>,
    ): Promise<Result<T>> => {
      const { enrollmentId, requestId } = request;
      const epoch = generation;
      const execute = async (): Promise<Result<T>> => {
        if (epoch !== generation) return { ...conflict };
        if (!enrollmentId.trim() || !requestId.trim()) return { ...invalid };
        try {
          const signature = fingerprint([op, enrollmentId, payload]);
          if (requests.has(requestId)) {
            const previous = cache.get(requestId);
            return requests.get(requestId) === signature && previous !== undefined
              ? success(structuredClone(previous)) : { ...invalid };
          }
          let changed = true;
          const draft = structuredClone(state);
          const result = await run(draft, () => { changed = false; });
          if (epoch !== generation) return { ...conflict };
          if (!result.ok) return { ...result };
          if (changed && fail) {
            fail = false;
            return { ok: false, code: 'storage' };
          }
          const saved = structuredClone(result.value);
          state = structuredClone(draft);
          requests.set(requestId, signature);
          cache.set(requestId, saved);
          if (changed) notify({ enrollmentId, requestId });
          return success(structuredClone(saved));
        } catch {
          return { ok: false, code: 'storage' };
        }
      };
      // Serialize even unrelated writes while a study callback is suspended.
      const pending = queue.then(execute);
      queue = pending.then(() => undefined, () => undefined);
      return pending;
    };
  }
  const enrollmentWrite = transaction<Enrollment>();
  const dayWrite = transaction<Snapshot>();
  const workWrite = transaction<Work>();
  const moveWrite = transaction<Snapshot[]>();
  const assessmentWrite = transaction<Assessment>();

  function current() {
    return state.current ? state.histories.get(state.current) : undefined;
  }
  function settings(op: string, request: VersionedRequest, changes: SettingsChanges | { state: 'ended' }) {
    return enrollmentWrite(op, request, [request, changes], draft => {
      const e = draft.histories.get(request.enrollmentId)?.enrollment;
      if (!e || draft.current !== e.id) return unavailable;
      if (e.version !== request.expectedVersion) return conflict;
      const keys = Object.keys(changes);
      if (e.state === 'ended' || !keys.length ||
        keys.some(k => !['dailyWordCap', 'weekdayMinutes', 'saturdayMinutes', 'state'].includes(k))) return invalid;
      if (op === 'settings' && changes.state === 'ended') return invalid;
      if (changes.state && changes.state !== e.state) {
        const today = seed.inputs.today;
        if (changes.state === 'paused') (e.pauses ??= []).push({ start: today });
        else if (e.state === 'paused') {
          const last = e.pauses?.at(-1);
          if (last && !last.end) last.end = today;
        }
      }
      Object.assign(e, changes);
      if (!validSettings(e) || !['active', 'paused', 'ended'].includes(e.state)) return invalid;
      e.version++;
      return success(e);
    });
  }

  function changeWork(
    op: string, request: VersionedRequest & { workId: string },
    edit: (work: Work, history: History) => Failure | void,
    writeStudy?: (tx: FakeStudy) => Promise<void>,
    evidence?: EvidenceRequest,
  ) {
    return workWrite(op, request, request, async draft => {
      const h = draft.histories.get(request.enrollmentId);
      if (!h) return unavailable;
      const day = h.snapshots.find(s => s.daily.workIds.includes(request.workId));
      const w = day?.work.find(item => item.id === request.workId);
      if (!w || !day) return invalid;
      if (w.version !== request.expectedVersion) return conflict;
      if (evidence && [...draft.histories.values()].some(history =>
        history.evidence.some(e => e.id === evidence.id))) return invalid;
      const failure = edit(w, h);
      if (failure) return failure;
      if (writeStudy) await writeStudy(draft.study);
      if (evidence) {
        const { enrollmentId, requestId, ...event } = evidence;
        if (!requestId || enrollmentId !== w.enrollmentId) throw new Error('Invalid evidence owner');
        h.evidence.push(event);
      }
      w.version++;
      day.daily.version++;
      return success(w);
    });
  }

  const inFlight = new Map<string, { signature: string; pending: Promise<Result<Work>> }>();
  function study(input: EvidenceRequest, version: number, writeStudy: (tx: FakeStudy) => Promise<void>) {
    const id = input.requestId;
    const signature = fingerprint([input, version]);
    const existing = inFlight.get(id);
    if (existing) return existing.signature === signature
      ? existing.pending.then(result => structuredClone(result))
      : Promise.resolve<Result<Work>>({ ...invalid });
    const pending = record(input, version, writeStudy).finally(() => {
      if (inFlight.get(id)?.pending === pending) inFlight.delete(id);
    });
    inFlight.set(id, { signature, pending });
    return pending;
  }

  function record(raw: EvidenceRequest, expectedVersion: number, writeStudy?: (tx: FakeStudy) => Promise<void>) {
    const input = structuredClone(raw);
    return changeWork(writeStudy ? 'study' : 'record', { ...input, expectedVersion }, (w, h) => {
      const { requestId, enrollmentId, ...event } = input;
      if (!requestId || enrollmentId !== w.enrollmentId || !event.id) return invalid;
      const ids = event.targetIds;
      if (!event.id.trim() || !Number.isFinite(Date.parse(event.at)) ||
        (event.activeMs !== undefined && (!Number.isFinite(event.activeMs) || event.activeMs < 0))) return invalid;
      const source = event.source === 'undo'
        ? h.evidence.find(e => e.id === event.reverses && e.workId === w.id)?.source
        : event.source;
      if ((source === 'recall' || source === 'session') !== Boolean(writeStudy)) return invalid;
      if (event.source === 'undo') {
        const last = h.evidence.findLast(e => e.workId === w.id && e.source !== 'undo' &&
          !h.evidence.some(u => u.reverses === e.id));
        if (!last || last.id !== event.reverses || !['active', 'done'].includes(w.status)) return conflict;
        if (fingerprint(ids) !== fingerprint(last.targetIds)) return invalid;
        w.completedIds = w.completedIds.filter(id => !ids.includes(id));
        w.exemptIds = w.exemptIds.filter(id => !ids.includes(id));
        w.status = w.resumeKey || w.completedIds.length || w.exemptIds.length || (last.source === 'manual' && w.mode === 'linked') ? 'active' : 'pending';
      } else {
        if (event.reverses || !['pending', 'active'].includes(w.status) ||
          (w.resumeKey && event.sessionId && w.resumeKey !== event.sessionId) ||
          new Set(ids).size !== ids.length || ids.some(id => !w.targetIds.includes(id) ||
            w.completedIds.includes(id) || w.exemptIds.includes(id))) return invalid;
        if (w.targetIds.length) {
          if (!ids.length || (w.status !== 'active' && event.source !== 'exemption')) return invalid;
          if (event.source === 'manual' && w.mode === 'linked') {
            if (ids.length !== w.targetIds.length - w.completedIds.length - w.exemptIds.length) return invalid;
          } else if (event.source !== 'exemption' && event.source !== (w.mode === 'vocab' ? 'recall' : 'session')) return invalid;
        } else if (w.mode === 'due' || w.mode === 'vocab' ||
          (event.source !== 'manual' && event.source !== 'assessment')) return invalid;
        if (event.source === 'exemption') {
          if (!event.reason?.trim()) return invalid;
          w.exemptIds.push(...ids);
          w.reason = event.reason;
        } else w.completedIds.push(...ids);
        w.status = w.completedIds.length + w.exemptIds.length === w.targetIds.length ? 'done' : 'active';
      }
    }, writeStudy, input);
  }

  return {
    reset() { inFlight.clear(); reset(); },
    readStudy: () => structuredClone(state.study),
    record: (event, version) => record(event, version),
    recordEvidenceInTransaction: study,
    failNextWrite() { fail = true; },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async getEnrollment() { return success(structuredClone(current()?.enrollment ?? null)); },
    async load(day) {
      return success(structuredClone(current()?.snapshots.find(s => s.daily.day === day) ?? null));
    },
    async history(id) {
      const h = state.histories.get(id);
      return h ? success(structuredClone(h)) : { ...unavailable };
    },
    enroll(raw) {
      const config = structuredClone(raw);
      return enrollmentWrite('enroll', config, config, draft => {
        const { enrollmentId, expectedVersion, requestId, ...fields } = config;
        const enrollment: Enrollment = { ...fields, id: enrollmentId, state: 'active', version: 1 };
        if (!requestId || expectedVersion !== 0 || !validSettings(enrollment)) return invalid;
        if (draft.histories.has(enrollmentId) || (draft.current &&
          draft.histories.get(draft.current)?.enrollment.state !== 'ended')) return conflict;
        draft.current = enrollmentId;
        draft.histories.set(enrollmentId, { enrollment, snapshots: [], evidence: [], assessments: [], unplaced: [] });
        return success(enrollment);
      });
    },
    updateSettings(enrollmentId, changes, expectedVersion, requestId) {
      return settings('settings', { enrollmentId, expectedVersion, requestId }, structuredClone(changes));
    },
    setState(next, { expectedVersion, enrollmentId, requestId }) {
      return settings('state', { enrollmentId, expectedVersion, requestId }, { state: next });
    },
    ensureDay(raw) {
      const input = structuredClone(raw);
      return dayWrite('ensure', input, input, (draft, unchanged) => {
        const { requestId, expectedVersion, enrollmentId, ...inputs } = input;
        const h = draft.histories.get(enrollmentId);
        if (!h || h.enrollment.state !== 'active') return unavailable;
        const { today, template, enrollment } = input;
        if (!requestId || enrollment.id !== h.enrollment.id || today !== template.day ||
          today < h.enrollment.start || today > h.enrollment.exam) return invalid;
        if (expectedVersion !== h.enrollment.version || enrollment.version !== expectedVersion) return conflict;
        const existing = h.snapshots.find(s => s.daily.day === today);
        if (existing) {
          unchanged();
          return success(existing);
        }
        // A fixed preview cannot stand in for a composer after the user changes inputs.
        const result = engines.composeDay
          ? engines.composeDay(structuredClone({ ...inputs, enrollment: h.enrollment }))
          : fingerprint(inputs) === fingerprint(seed.inputs) && validSettings(h.enrollment) &&
            h.enrollment.dailyWordCap === enrollment.dailyWordCap &&
            h.enrollment.weekdayMinutes === enrollment.weekdayMinutes &&
            h.enrollment.saturdayMinutes === enrollment.saturdayMinutes
            ? success(structuredClone(seed.preview)) : unavailable;
        if (!result.ok) return result;
        if (!validSnapshot(result.value, input.enrollmentId) || result.value.daily.day !== today) return invalid;
        const { unplaced = [], ...snapshot } = result.value;
        h.snapshots.push(snapshot);
        h.unplaced.push(...unplaced);
        if (!validInventory(h)) return invalid;
        return success(snapshot);
      });
    },
    startWork(raw) {
      const request = structuredClone(raw);
      return changeWork('start', request, (w, h) => {
        if (h.enrollment.state !== 'active' || !request.resumeKey ||
          !['pending', 'active'].includes(w.status) || (w.resumeKey && w.resumeKey !== request.resumeKey)) return invalid;
        w.status = 'active';
        w.resumeKey = request.resumeKey;
      });
    },
    saveAssessment(raw) {
      const input = structuredClone(raw);
      return assessmentWrite('assessment', input, input, draft => {
        const { expectedVersion, requestId, ...assessment } = input;
        const h = draft.histories.get(assessment.enrollmentId);
        if (!h) return unavailable;
        if (!requestId || !assessment.id || assessment.version !== expectedVersion) return invalid;
        const index = h.assessments.findIndex(a => a.id === assessment.id);
        const old = h.assessments[index];
        if ((old?.version ?? 0) !== expectedVersion) return conflict;
        if (old && (old.type !== assessment.type || old.week !== assessment.week)) return invalid;
        assessment.version++;
        if (old) h.assessments[index] = assessment;
        else h.assessments.push(assessment);
        return success(assessment);
      });
    },
    apply(raw) {
      const change = structuredClone(raw);
      return moveWrite('apply', change, change, draft => {
        const h = draft.histories.get(change.enrollmentId);
        if (!h) return unavailable;
        if (h.enrollment.version !== change.expectedVersion) return conflict;
        const { before, after } = change;
        const days = new Set(after.map(s => s.daily.day));
        if (change.unplaced.some(w => w.enrollmentId !== change.enrollmentId) ||
          !days.size || days.size !== after.length || before.some(s => !days.has(s.daily.day)) ||
          new Set(before.map(s => s.daily.day)).size !== before.length) return invalid;
        for (const next of after) {
          const old = h.snapshots.find(s => s.daily.day === next.daily.day);
          const prior = before.find(s => s.daily.day === next.daily.day);
          if (fingerprint(old) !== fingerprint(prior)) return conflict;
          if ('unplaced' in next || !validSnapshot(next, change.enrollmentId)) return invalid;
        }
        if (engines.validateMove) {
          const checked = engines.validateMove(structuredClone(h), structuredClone(change));
          if (!checked.ok) return checked;
        }
        const previous = inventory(h);
        if (change.undoOf) {
          const first = draft.applies.get(change.undoOf);
          if (!first || first.enrollmentId !== change.enrollmentId) return invalid;
          if (draft.undone.has(change.undoOf)) return conflict;
          const stored = new Map(previous.map(w => [w.id, w]));
          const touched = [...after.flatMap(s => s.work), ...change.unplaced].filter(w => {
            const old = stored.get(w.id);
            return old && fingerprint(old) !== fingerprint(w);
          });
          if (!touched.length) return invalid;
          for (const w of touched) {
            const version = first.created[w.id];
            if (version === undefined) {
              if (!(stored.get(w.id)?.successorIds ?? []).some(id => first.created[id] !== undefined)) return invalid;
              if (first.saved[w.id] !== undefined && stored.get(w.id)?.version !== first.saved[w.id]) return conflict;
            } else if (stored.get(w.id)?.version !== version) return conflict;
          }
        }
        const saved = structuredClone(after);
        for (const next of saved) {
          const prior = before.find(s => s.daily.day === next.daily.day);
          next.daily.version = (prior?.daily.version ?? 0) + 1;
        }
        const priorWork = new Map(previous.map(w => [w.id, w]));
        for (const item of [...saved.flatMap(s => s.work), ...change.unplaced]) {
          const old = priorWork.get(item.id);
          if (old && item.version !== old.version) return conflict;
          item.version = old ? old.version + Number(fingerprint(old) !== fingerprint(item)) : 1;
        }
        h.snapshots = [...h.snapshots.filter(s => !days.has(s.daily.day)), ...saved];
        h.unplaced = change.unplaced;
        if (!validInventory(h) || !preserved(previous, inventory(h))) return invalid;
        if (change.undoOf) draft.undone.add(change.undoOf);
        draft.applies.set(change.requestId, {
          enrollmentId: change.enrollmentId,
          created: Object.fromEntries([...saved.flatMap(s => s.work), ...change.unplaced].filter(w => !priorWork.has(w.id)).map(w => [w.id, w.version])),
          saved: Object.fromEntries(saved.flatMap(s => s.work).map(w => [w.id, w.version])),
        });
        return success(saved);
      });
    },
  };
}
