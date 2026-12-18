import type { Day, Enrollment, Failure, RoadmapStore, Snapshot } from './roadmap-contract.ts';

export type RoadmapState =
  | { status: 'loading' }
  | { status: 'error'; error: Failure }
  | { status: 'empty'; enrollment: Enrollment | null; snapshot: null }
  | { status: 'ready'; enrollment: Enrollment; snapshot: Snapshot };

const loading: RoadmapState = { status: 'loading' };
export const serverSnapshot = () => loading;

// Each day/store pair owns its read generation. Discard even a successful read
// if a commit, retry or unmount overtook it.
export function dayReader(store: RoadmapStore, day: Day) {
  let state: RoadmapState = loading;
  let generation = 0;
  const listeners = new Set<() => void>();
  function publish(next: RoadmapState) {
    state = next;
    listeners.forEach(listener => listener());
  }
  async function reload() {
    const token = ++generation;
    try {
      const [enrollment, snapshot] = await Promise.all([store.getEnrollment(), store.load(day)]);
      if (token !== generation) return;
      if (!enrollment.ok) publish({ status: 'error', error: enrollment });
      else if (!snapshot.ok) publish({ status: 'error', error: snapshot });
      else if (!snapshot.value) publish({ status: 'empty', enrollment: enrollment.value, snapshot: null });
      else if (snapshot.value.daily.enrollmentId !== enrollment.value?.id || snapshot.value.daily.day !== day) {
        publish({ status: 'error', error: { ok: false, code: 'conflict' } });
      } else publish({ status: 'ready', enrollment: enrollment.value, snapshot: snapshot.value });
    } catch {
      if (token === generation) publish({ status: 'error', error: { ok: false, code: 'storage' } });
    }
  }
  return {
    read: () => state,
    reload,
    subscribe(listener: () => void) {
      listeners.add(listener);
      const unsubscribe = store.subscribe(reload);
      void reload();
      return () => {
        listeners.delete(listener);
        unsubscribe();
        if (!listeners.size) generation++;
      };
    },
  };
}
