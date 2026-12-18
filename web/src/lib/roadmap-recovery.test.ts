import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { db } from './db.ts';
import type {
  Calendar, ChangeSet, DayTemplate, History, Result, SessionDraft, Snapshot, Work,
} from './roadmap-contract.ts';
import { createFakeStore } from './roadmap-fake.ts';
import { createFixture } from './roadmap-fixtures.ts';
import {
  assessBacklog, describeChange, isReservedDay, leftMinutes, previewMove, previewRecovery, previewUndo, proposeBufferWeeks,
  validateMove,
} from './roadmap-recovery.ts';
import { createRoadmapStore, replaceRoadmap, roadmapTables } from './roadmap-store.ts';
import { createComposeDay } from './roadmap-daily.ts';
import { selectDue } from './roadmap-study.ts';

const value = <T>(r: Result<T>): T => {
  assert.ok(r.ok, JSON.stringify(r));
  return r.value;
};
const addDays = (day: string, n: number) =>
  new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) + n)).toISOString().slice(0, 10);
const deepFreeze = <T>(v: T): T => {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(deepFreeze); }
  return v;
};

type Setup = { history: History; today: string; snapshot: Snapshot; calendar: Calendar };
const dayTemplate = (day: string, rest = false, minutes = 30): DayTemplate =>
  ({ day, week: 1, totalMinutes: rest ? 0 : minutes, rest, tasks: [] });

// Busy fixture: a 60-minute day with a review batch (15), 15 words (35) and their kanji (10).
function setup(extra: {
  days?: number; free?: number; rest?: string[]; exam?: string; unplaced?: Work[]; drafts?: SessionDraft[];
  edit?: (h: History) => void; capacity?: number;
} = {}): Setup {
  const fixture = createFixture('busy');
  const history = fixture.history!;
  extra.edit?.(history);
  if (extra.unplaced) history.unplaced = extra.unplaced;
  const today = history.snapshots[0].daily.day;
  const days = Array.from({ length: extra.days ?? 10 }, (_, i) => addDays(today, i + 1));
  const calendar: Calendar = {
    enrollmentId: history.enrollment.id, requestId: 'req-1', expectedVersion: history.enrollment.version,
    today, exam: extra.exam ?? addDays(today, (extra.days ?? 10) + 1), drafts: extra.drafts ?? [],
    unplaced: history.unplaced,
    days: [...days, ...(extra.exam ? [extra.exam] : [])].map(d => ({
      template: dayTemplate(d, extra.rest?.includes(d), 30), snapshot: null,
      capacity: extra.rest?.includes(d) ? 40 : (extra.capacity ?? 60),
    })),
  };
  return { history, today, snapshot: history.snapshots[0], calendar };
}
const work = (s: Snapshot, mode: Work['mode']) => s.work.find(w => w.mode === mode)!;

// Mirrors what the store does after a successful apply, including version bumps.
function applied(history: History, change: ChangeSet): History {
  const next = structuredClone(history);
  const prior = new Map([...next.snapshots.flatMap(s => s.work), ...next.unplaced].map(w => [w.id, w]));
  const days = new Set(change.after.map(s => s.daily.day));
  const saved = structuredClone(change.after);
  for (const s of saved) {
    const old = change.before.find(b => b.daily.day === s.daily.day);
    s.daily.version = (old?.daily.version ?? 0) + 1;
  }
  for (const w of [...saved.flatMap(s => s.work), ...change.unplaced]) {
    const old = prior.get(w.id);
    w.version = old ? old.version + Number(JSON.stringify(old) !== JSON.stringify({ ...w, version: old.version })) : 1;
  }
  next.snapshots = [...next.snapshots.filter(s => !days.has(s.daily.day)), ...saved];
  next.unplaced = structuredClone(change.unplaced);
  return next;
}
// Targets owned once per origin: the sum of this over all work must equal the original plan.
function owned(history: History) {
  const map = new Map<string, string[]>();
  for (const w of [...history.snapshots.flatMap(s => s.work), ...history.unplaced]) {
    const ids = w.status === 'deferred' ? [...w.completedIds, ...w.exemptIds] : w.targetIds;
    map.set(w.originId, [...(map.get(w.originId) ?? []), ...ids]);
  }
  return map;
}
const sorted = (a: string[]) => [...a].sort();
const all = (h: History) => [...h.snapshots.flatMap(s => s.work), ...h.unplaced];
const rejects = (h: History, c: ChangeSet, code: string, detail?: RegExp) => {
  const r = validateMove(h, c);
  assert.equal(r.ok, false, 'should reject');
  if (!r.ok) {
    assert.equal(r.code, code);
    if (detail) assert.match(r.detail ?? '', detail);
  }
};

describe('previewMove', () => {
  it('60 → 15 minutes keeps the review batch and moves words and kanji together', () => {
    const s = setup();
    const before = structuredClone(s.snapshot);
    const change = value(previewMove(deepFreeze(structuredClone(s.snapshot)), deepFreeze(structuredClone(s.calendar)), 15));
    assert.deepEqual(s.snapshot, before);
    const review = work(s.snapshot, 'due');
    const today = change.after.find(d => d.daily.day === s.today)!;
    assert.equal(today.daily.budget, 15);
    assert.equal(today.work.find(w => w.id === review.id)!.status, 'pending');
    const vocab = today.work.find(w => w.mode === 'vocab')!;
    assert.equal(vocab.status, 'deferred');
    assert.equal(vocab.successorIds.length, 2);
    // 35 min for 15 words, 30 free per day: 12 words (28 min) then 3 words (7 min).
    const pieces = change.moves.filter(m => m.workId.includes('mon-2'));
    assert.deepEqual(pieces.map(m => [m.to, m.minutes]), [[addDays(s.today, 1), 28], [addDays(s.today, 2), 7]]);
    const kanji = change.moves.find(m => m.workId.includes('mon-3'))!;
    assert.equal(kanji.to, addDays(s.today, 2));
    const history = applied(s.history, change);
    assert.deepEqual(sorted(owned(history).get(vocab.originId)!), sorted(vocab.targetIds));
    assert.ok(all(history).every(w => !w.id.includes(':req-1:') || w.originId !== w.id));
    value(validateMove(s.history, change));
    const view = describeChange(change, s.today, 15, s.calendar.exam);
    assert.deepEqual(view.kept.map(k => k.work.mode), ['due']);
    assert.equal(view.moved.length, 3);
    assert.equal(view.over, 0);
  });

  it('cancelled previews write nothing: the same inputs always give the same plan', () => {
    const s = setup();
    const a = value(previewMove(s.snapshot, s.calendar, 30));
    const b = value(previewMove(s.snapshot, s.calendar, 30));
    assert.deepEqual(a, b);
    assert.deepEqual(s.snapshot, createFixture('busy').history!.snapshots[0]);
  });

  it('nothing to move gives an empty plan that cannot be applied', () => {
    const s = setup();
    const change = value(previewMove(s.snapshot, s.calendar, 120));
    assert.deepEqual([change.before, change.after, change.moves], [[], [], []]);
  });

  it('rejects budgets outside 5-240, a wrong source day and a missing request id', () => {
    const s = setup();
    for (const b of [4, 241, 7.5, Number.NaN]) assert.equal(previewMove(s.snapshot, s.calendar, b).ok, false);
    assert.equal(previewMove(s.snapshot, { ...s.calendar, today: addDays(s.today, 1) }, 15).ok, false);
    assert.equal(previewMove(s.snapshot, { ...s.calendar, requestId: '' }, 15).ok, false);
    assert.equal(previewMove(s.snapshot, s.calendar, 15, { to: s.today }).ok, false);
    assert.equal(previewMove(s.snapshot, s.calendar, 15, { to: s.calendar.exam }).ok, false);
    assert.equal(previewMove(s.snapshot, s.calendar, 5).ok, true);
  });

  it('review already done: 15 minutes fit 6 words, the rest of the words and kanji move', () => {
    const s = setup({
      edit: h => {
        const r = work(h.snapshots[0], 'due');
        r.status = 'done';
        r.completedIds = [...r.targetIds];
      },
    });
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    const today = change.after[0];
    const vocab = today.work.find(w => w.mode === 'vocab')!;
    assert.equal(vocab.status, 'pending');
    assert.equal(vocab.targetIds.length, 6);
    const child = change.after.flatMap(d => d.work).find(w => w.id.startsWith(vocab.originId + ':req-1'))!;
    assert.equal(child.targetIds.length + vocab.targetIds.length, 15);
    value(validateMove(s.history, change));
  });

  it('7 of 15 words done: only the 8 remaining may split, the answered words stay', () => {
    const s = setup({
      edit: h => {
        const v = work(h.snapshots[0], 'vocab');
        v.status = 'active';
        v.completedIds = v.targetIds.slice(0, 7);
        work(h.snapshots[0], 'due').status = 'done';
        work(h.snapshots[0], 'due').completedIds = work(h.snapshots[0], 'due').targetIds;
      },
    });
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    const vocab = change.after[0].work.find(w => w.mode === 'vocab')!;
    // 8 words cost ceil(35*8/15)=19 min; 15 min hold 6 of them, so 2 move.
    assert.equal(vocab.completedIds.length, 7);
    assert.equal(vocab.targetIds.length, 13);
    const moved = change.after.flatMap(d => d.work).filter(w => w.id.startsWith(vocab.originId + ':req-1'));
    assert.deepEqual(moved.flatMap(w => w.targetIds), s.snapshot.work[1].targetIds.slice(13));
    assert.ok(moved.every(w => w.completedIds.length === 0));
    value(validateMove(s.history, change));
  });

  it('a running draft is never moved, even when it overflows the new time', () => {
    const vocab = createFixture('busy').history!.snapshots[0].work[1];
    const draft: SessionDraft = { resumeKey: 'k', workId: vocab.id, targetIds: vocab.targetIds, position: 0, answers: [] };
    const s = setup({ drafts: [draft] });
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    assert.equal(change.after[0].work.find(w => w.id === vocab.id)!.status, 'pending');
    assert.ok(change.warnings.some(x => x.startsWith('Vượt')));
    assert.ok(!change.moves.some(m => m.workId.includes('mon-2')));
    // Kanji depends on the kept words, so it follows them only when there is room.
    value(validateMove(s.history, change));
  });

  it('moving a second time keeps every target exactly once and the origin', () => {
    const s = setup();
    const first = value(previewMove(s.snapshot, s.calendar, 15));
    const h1 = applied(s.history, first);
    const day2 = addDays(s.today, 1);
    const stored2 = h1.snapshots.find(d => d.daily.day === day2)!;
    assert.ok(isReservedDay(stored2));
    const calendar2: Calendar = {
      ...s.calendar, today: day2, requestId: 'req-2', expectedVersion: h1.enrollment.version,
      unplaced: h1.unplaced,
      days: s.calendar.days.filter(d => d.template.day > day2).map(d => ({
        ...d, snapshot: h1.snapshots.find(x => x.daily.day === d.template.day) ?? null,
      })),
    };
    const second = value(previewMove(stored2, calendar2, 5));
    value(validateMove(h1, second));
    const h2 = applied(h1, second);
    const origin = work(s.snapshot, 'vocab').originId;
    assert.deepEqual(sorted(owned(h2).get(origin)!), sorted(work(s.snapshot, 'vocab').targetIds));
    assert.ok(all(h2).filter(w => w.originId === origin).every(w => w.originalDay === s.today));
    // The first plan's own pieces now carry one more generation: moving back is a new plan.
    assert.ok(second.moves.some(m => m.from === day2));
    assert.ok(second.moves.some(m => m.from > day2), 'the waiting kanji follows its words');
  });

  it('exam proximity: never the exam day, warns about the last week, rest days only when agreed', () => {
    const today = '2027-01-04';
    const exam = addDays(today, 4);
    const s = setup({ days: 3, exam, rest: [addDays(today, 3)], capacity: 60 });
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    assert.ok(change.moves.every(m => m.to !== exam));
    assert.ok(change.warnings.some(w => w.includes('sát ngày thi')));
    // Days 1 and 2 hold 30 min each (28+... ) and the rest day is skipped, so the tail has no room.
    const none = value(previewMove(s.snapshot, { ...s.calendar, days: s.calendar.days.slice(0, 1) }, 15));
    assert.ok(none.moves.some(m => m.to === null));
    assert.ok(none.warnings.some(w => w.includes('chưa có chỗ')));
    const restDay = addDays(today, 3);
    assert.equal(previewMove(s.snapshot, s.calendar, 15, { to: restDay }).ok, false);
    const agreed = value(previewMove(s.snapshot, s.calendar, 15, { to: restDay, restDays: [restDay] }));
    assert.ok(agreed.moves.some(m => m.to === restDay));
    assert.ok(agreed.moves.every(m => m.to === null || m.to >= restDay));
    value(validateMove(s.history, agreed));
  });

  it('work without room becomes unplaced and unrelated backlog is kept untouched', () => {
    const other = { ...createFixture('busy').history!.snapshots[0].work[2], id: 'older', originId: 'older', day: '2026-12-30', dependsOn: [] };
    const s = setup({ days: 1, unplaced: [other], capacity: 20 });
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    assert.ok(change.unplaced.some(w => w.id === 'older'));
    assert.deepEqual(change.unplaced.find(w => w.id === 'older'), other);
    const lost = change.moves.filter(m => m.to === null);
    assert.ok(lost.length > 0 && lost.every(m => m.reason.startsWith('Chưa có chỗ')));
    // Kanji cannot sit before its words: when words stay unplaced, kanji does too.
    assert.equal(change.moves.find(m => m.workId.includes('mon-3'))!.to, null);
    value(validateMove(s.history, change));
    const view = describeChange(change, s.today, 15, s.calendar.exam);
    assert.ok(view.unplaced.length > 0);
  });

  it('exam work is never moved', () => {
    const s = setup({
      edit: h => { const k = work(h.snapshots[0], 'manual'); void k; },
    });
    const mock = { ...s.snapshot.work[2], mode: 'mock' as const, kind: 'mock', dependsOn: [], id: 'm', originId: 'm', minutes: 90 };
    const snapshot: Snapshot = {
      ...structuredClone(s.snapshot), work: [s.snapshot.work[0], mock],
      daily: { ...s.snapshot.daily, workIds: [s.snapshot.work[0].id, 'm'] },
    };
    const change = value(previewMove(snapshot, s.calendar, 15));
    assert.deepEqual(change.moves, []);
    assert.ok(change.warnings.some(w => w.startsWith('Vượt')));
  });
});

describe('validateMove', () => {
  const base = () => {
    const s = setup();
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    return { s, change };
  };
  const mutate = (fn: (c: ChangeSet) => void) => {
    const { s, change } = base();
    const c = structuredClone(change);
    fn(c);
    return { s, c };
  };
  const newest = (c: ChangeSet) => c.after.flatMap(d => d.work).filter(w => w.id.includes(':req-1:'));

  it('rejects lost data: dropped work, dropped target, dropped backlog', () => {
    let { s, c } = mutate(x => { x.after[0].work.splice(0, 1); x.after[0].daily.workIds.splice(0, 1); });
    rejects(s.history, c, 'invalid', /lost/);
    ({ s, c } = mutate(x => { newest(x)[0].targetIds.pop(); }));
    rejects(s.history, c, 'invalid', /lost-target/);
    const fx = setup({ days: 1, capacity: 20 });
    const withUnplaced = value(previewMove(fx.snapshot, fx.calendar, 15));
    const dropped = structuredClone(withUnplaced);
    dropped.unplaced = dropped.unplaced.slice(1);
    rejects(fx.history, dropped, 'invalid');
  });

  it('rejects duplicated targets, bad parentage and edited progress', () => {
    let { s, c } = mutate(x => { const [a, b] = newest(x); b.targetIds = [...b.targetIds, a.targetIds[0]]; });
    rejects(s.history, c, 'invalid', /duplicate|child/);
    ({ s, c } = mutate(x => { newest(x)[0].originId = 'other'; }));
    rejects(s.history, c, 'invalid');
    ({ s, c } = mutate(x => { x.after[0].work[0].status = 'done'; }));
    rejects(s.history, c, 'invalid');
    ({ s, c } = mutate(x => { x.after[0].work[1].completedIds = [x.after[0].work[1].targetIds[0]]; }));
    rejects(s.history, c, 'invalid', /progress/);
  });

  it('rejects wrong source and destination days and cycles', () => {
    let { s, c } = mutate(x => { x.moves[0].from = '2027-01-01'; });
    rejects(s.history, c, 'invalid', /move/);
    ({ s, c } = mutate(x => {
      const p = x.after.find(d => d.daily.day === s.calendar.exam);
      void p;
      x.moves[0].to = '2027-01-09';
    }));
    rejects(s.history, c, 'invalid', /move/);
    // A child placed on the exam day or the source day itself is the wrong destination.
    ({ s, c } = mutate(x => {
      const d = x.after[1];
      const w = d.work.find(v => v.id.includes(':req-1:'))!;
      const m = x.moves.find(v => v.workId === w.id)!;
      d.daily.day = s.calendar.exam;
      d.work.forEach(v => { v.day = s.calendar.exam; });
      m.to = s.calendar.exam;
    }));
    rejects(s.history, c, 'invalid');
    ({ s, c } = mutate(x => {
      const src = x.after[0].work.find(w => w.mode === 'vocab')!;
      const child = newest(x).find(w => w.id === src.successorIds[0])!;
      child.successorIds = [src.id];
    }));
    rejects(s.history, c, 'invalid');
  });

  it('rejects a kanji piece that comes before its words and a mock moved by hand', () => {
    const { s, c } = mutate(x => {
      const piece = newest(x).find(w => w.templateId.endsWith('mon-3'))!;
      const first = x.after.find(d => d.work.includes(piece))!;
      first.work = first.work.filter(w => w !== piece);
      first.daily.workIds = first.work.map(w => w.id);
      const earlier = x.after.find(d => d.daily.day === addDays('2027-01-04', 1))!;
      earlier.work.unshift({ ...piece, day: earlier.daily.day });
      earlier.daily.workIds = earlier.work.map(w => w.id);
      x.moves.find(m => m.workId === piece.id)!.to = earlier.daily.day;
    });
    rejects(s.history, c, 'invalid', /dependency/);
    const fixture = setup();
    const mock = { ...fixture.snapshot.work[2], mode: 'mock' as const, id: 'm', originId: 'm', dependsOn: [] };
    fixture.history.snapshots[0].work.push(mock);
    fixture.history.snapshots[0].daily.workIds.push('m');
    const snapshot = fixture.history.snapshots[0];
    const moved = value(previewMove(snapshot, { ...fixture.calendar }, 15));
    const hand = structuredClone(moved);
    const m = hand.after[0].work.find(w => w.id === 'm')!;
    m.status = 'deferred';
    m.successorIds = [newest(hand)[0].id];
    rejects(fixture.history, hand, 'invalid');
  });

  it('stale versions are conflicts, not silent overwrites', () => {
    let { s, c } = mutate(x => { x.expectedVersion = 9; });
    rejects(s.history, c, 'conflict');
    ({ s, c } = mutate(() => undefined));
    s.history.snapshots[0].daily.version++;
    rejects(s.history, c, 'conflict');
    ({ s, c } = mutate(x => { x.after[0].work[0].version = 77; }));
    rejects(s.history, c, 'conflict');
    // Another tab already created the target day.
    ({ s, c } = mutate(() => undefined));
    s.history.snapshots.push(structuredClone(c.after[1]));
    rejects(s.history, c, 'conflict');
    ({ s, c } = mutate(() => undefined));
    s.history.enrollment.state = 'paused';
    rejects(s.history, c, 'invalid');
  });
});

describe('undo', () => {
  it('moves unstarted pieces back as new pieces, keeping the trail', () => {
    const s = setup();
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    const h1 = applied(s.history, change);
    const current = { snapshots: h1.snapshots, unplaced: h1.unplaced };
    const undo = value(previewUndo(change, current, 'undo-1'));
    assert.equal(undo.undoOf, 'req-1');
    value(validateMove(h1, undo));
    const h2 = applied(h1, undo);
    const origin = work(s.snapshot, 'vocab').originId;
    assert.deepEqual(sorted(owned(h2).get(origin)!), sorted(work(s.snapshot, 'vocab').targetIds));
    assert.equal(h2.snapshots.find(d => d.daily.day === s.today)!.work.filter(w => ['pending', 'blocked'].includes(w.status)).length, 3);
    assert.equal(h2.snapshots.find(d => d.daily.day === s.today)!.work.some(w => w.status === 'deferred'), false);
    // Undone pieces are deferred rows, so a second undo has nothing live to take.
    assert.equal(previewUndo(change, { snapshots: h2.snapshots, unplaced: h2.unplaced }, 'undo-2').ok, false);
  });

  it('refuses once a moved piece has progress', () => {
    const s = setup();
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    const h1 = applied(s.history, change);
    const piece = all(h1).find(w => w.id.includes(':req-1:') && w.targetIds.length)!;
    piece.completedIds = [piece.targetIds[0]];
    piece.status = 'active';
    const r = previewUndo(change, { snapshots: h1.snapshots, unplaced: h1.unplaced }, 'undo-1');
    assert.deepEqual(r.ok, false);
    // Same progress written into the undo's own before/after: the business rule still refuses it.
    const clean = applied(s.history, change);
    const forged = value(previewUndo(change, { snapshots: clean.snapshots, unplaced: clean.unplaced }, 'undo-x'));
    for (const d of [...forged.before, ...forged.after]) {
      const row = d.work.find(w => w.id === piece.id);
      if (row) row.completedIds = [piece.targetIds[0]];
    }
    const progressed = structuredClone(clean);
    for (const d of progressed.snapshots) {
      const row = d.work.find(w => w.id === piece.id);
      if (row) row.completedIds = [piece.targetIds[0]];
    }
    rejects(progressed, forged, 'invalid', /progress|undo/);
  });

  it('a normal move cannot go backwards, an undo can only go to an ancestor day', () => {
    const s = setup();
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    const h1 = applied(s.history, change);
    const undo = value(previewUndo(change, { snapshots: h1.snapshots, unplaced: h1.unplaced }, 'u'));
    const notUndo = structuredClone(undo);
    delete notUndo.undoOf;
    // The same rows without the undo mark are a plain edit of deferred work: refused.
    rejects(h1, notUndo, 'invalid', /direction|immutable/);
    const detour = structuredClone(undo);
    detour.moves[0].to = addDays(s.today, 5);
    rejects(h1, detour, 'invalid');
  });
});

describe('recovery over several days', () => {
  // Three past days that were opened: each has a review batch and a manual task left undone.
  function missed(count: number) {
    const s = setup({ days: 14 });
    s.history.enrollment.start = '2026-12-01';
    const fx = createFixture('busy').history!.snapshots[0];
    const past: Snapshot[] = Array.from({ length: count }, (_, i) => {
      const day = addDays(s.today, -(i + 1));
      const mk = (w: Work, suffix: string): Work => ({
        ...structuredClone(w), id: w.id + ':' + day + suffix, originId: w.id + ':' + day + suffix, day, originalDay: day,
        dependsOn: [], completedIds: [], status: 'pending',
      });
      const review = mk(fx.work[0], 'r');
      const manual = { ...mk(fx.work[2], 'm'), mode: 'manual' as const, targetIds: [], minutes: 20 };
      return {
        daily: { ...fx.daily, day, version: 1, workIds: [review.id, manual.id] },
        work: [review, manual], outstandingDue: 0,
      };
    });
    const calendar: Calendar = {
      ...s.calendar, days: [
        ...past.map(p => ({ template: dayTemplate(p.daily.day), snapshot: p, capacity: 60 })),
        ...s.calendar.days,
      ],
    };
    return { s, calendar, past };
  }

  it('three missed days: review batches are not rebuilt, only other work is proposed', () => {
    const { s, calendar, past } = missed(3);
    const backlog = assessBacklog(s.snapshot, calendar);
    assert.equal(backlog.tier, 2);
    assert.equal(backlog.missedDays.length, 3);
    assert.ok(backlog.items.every(w => w.mode !== 'due'));
    const change = value(previewRecovery(s.snapshot, calendar, { extraMinutes: 15 }));
    assert.equal(change.moves.length, 3);
    assert.ok(change.moves.every(m => m.reason === 'Học bù' && m.to));
    assert.ok(change.after.flatMap(d => d.work).every(w => w.mode !== 'due' || !w.id.includes(':req-1:')));
    const h = { ...s.history, snapshots: [...past, ...s.history.snapshots] };
    value(validateMove(h, change));
    const next = applied(h, change);
    assert.equal(all(next).filter(w => w.mode === 'due' && w.status === 'pending').length, past.length + 1);
  });

  it('one day looks only within the week; four days need an explicit plan choice', () => {
    const one = missed(1);
    const change = value(previewRecovery(one.s.snapshot, one.calendar));
    assert.ok(change.moves.every(m => m.to && m.to <= addDays(one.s.today, 7)));
    const four = missed(4);
    assert.equal(assessBacklog(four.s.snapshot, four.calendar).tier, 3);
    const r = previewRecovery(four.s.snapshot, four.calendar);
    assert.equal(r.ok, false);
    assert.equal(previewRecovery(four.s.snapshot, four.calendar, { accept: true }).ok, true);
  });

  it('rest days and ignored days create no debt; unopened days are reported, not invented', () => {
    const { s, calendar, past } = missed(2);
    const ignored = assessBacklog(s.snapshot, calendar, { ignore: [past[0].daily.day] });
    assert.equal(ignored.missedDays.length, 1);
    const unopened: Calendar = {
      ...calendar, days: [
        { template: { ...dayTemplate(addDays(s.today, -3)), tasks: [{
          id: 't', kind: 'review', title: 'Ôn bài', details: '', mode: 'manual', lesson: 13, minutes: 25,
          required: true, dependsOn: [],
        }] }, snapshot: null, capacity: 60 },
        ...calendar.days,
      ],
    };
    const a = assessBacklog(s.snapshot, unopened);
    assert.deepEqual(a.unopened, [{ day: addDays(s.today, -3), minutes: 25 }]);
    const plan = value(previewRecovery(s.snapshot, unopened));
    assert.ok(plan.warnings.some(w => w.includes('chưa lập')));
    const rest: Calendar = { ...unopened, days: unopened.days.map(d => d.template.day === addDays(s.today, -3) ? { ...d, template: { ...d.template, rest: true } } : d) };
    assert.deepEqual(assessBacklog(s.snapshot, rest).unopened, []);
  });
});

describe('against the stores', () => {
  it('applies on the v2 Dexie store, replays the same request and keeps coverage', async () => {
    const s = setup();
    const fixture = createFixture('busy');
    await Promise.all(db.tables.map(t => t.clear()));
    await db.transaction('rw', roadmapTables(db), () => replaceRoadmap([fixture.history!], db));
    const store = createRoadmapStore({
      composeDay: () => ({ ok: false, code: 'unavailable' }), validateMove, now: () => new Date(fixture.inputs.now),
    });
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    const saved = value(await store.apply(change));
    assert.ok(saved.length >= 2);
    assert.deepEqual(await store.apply(change), { ok: true, value: saved });
    const h = value(await store.history(s.history.enrollment.id));
    const origin = work(s.snapshot, 'vocab').originId;
    assert.deepEqual(sorted(owned(h).get(origin)!), sorted(work(s.snapshot, 'vocab').targetIds));
    assert.ok(h.snapshots.some(d => isReservedDay(d)));
    // Another tab wrote first: the same preview is now stale and must be reviewed again.
    const stale = { ...value(previewMove(s.snapshot, { ...s.calendar, requestId: 'req-2' }, 15)) };
    assert.deepEqual(await store.apply(stale), { ok: false, code: 'conflict' });
    // Undo through the real store, using what the store now holds.
    const undo = value(previewUndo(change, { snapshots: h.snapshots, unplaced: h.unplaced }, 'undo-1'));
    value(await store.apply(undo));
    const h2 = value(await store.history(s.history.enrollment.id));
    assert.deepEqual(sorted(owned(h2).get(origin)!), sorted(work(s.snapshot, 'vocab').targetIds));
  });

  it('a rejected plan leaves the Dexie data exactly as it was', async () => {
    const s = setup();
    const fixture = createFixture('busy');
    await Promise.all(db.tables.map(t => t.clear()));
    await db.transaction('rw', roadmapTables(db), () => replaceRoadmap([fixture.history!], db));
    const store = createRoadmapStore({
      composeDay: () => ({ ok: false, code: 'unavailable' }), validateMove, now: () => new Date(fixture.inputs.now),
    });
    const before = value(await store.history(s.history.enrollment.id));
    const bad = structuredClone(value(previewMove(s.snapshot, s.calendar, 15)));
    bad.after[0].work.find(w => w.mode === 'vocab')!.successorIds.pop();
    const r = await store.apply(bad);
    assert.equal(r.ok, false);
    assert.deepEqual(value(await store.history(s.history.enrollment.id)), before);
  });

  it('fake store: a storage failure rolls back, the retry with the same id succeeds', async () => {
    const s = setup();
    const store = createFakeStore(createFixture('busy'), { validateMove });
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    store.failNextWrite();
    const first = await store.apply(change);
    assert.equal(first.ok, false);
    assert.equal(first.ok ? '' : first.code, 'storage');
    assert.deepEqual(value(await store.history(s.history.enrollment.id)).unplaced, []);
    value(await store.apply(change));
    const h = value(await store.history(s.history.enrollment.id));
    assert.ok(h.snapshots.length >= 3);
  });
});

// ---- review round: each case below reproduces a finding from the independent review --------

const setCapacity = (c: Calendar, caps: Record<string, number>): Calendar => ({
  ...c, days: c.days.map(d => ({ ...d, capacity: caps[d.template.day] ?? d.capacity })),
});
const sumMinutes = (c: ChangeSet, id: string) =>
  c.moves.filter(m => m.workId.startsWith(id + ':')).reduce((n, m) => n + m.minutes, 0);

describe('minutes are conserved', () => {
  it('many tiny days: the 35 minutes of words are split exactly, never inflated', () => {
    const s = setup({ days: 15 });
    const cal = setCapacity(s.calendar, Object.fromEntries(s.calendar.days.map(d => [d.template.day, 33])));
    const change = value(previewMove(s.snapshot, cal, 15));
    const vocab = work(s.snapshot, 'vocab');
    assert.equal(sumMinutes(change, vocab.id), 35);
    assert.equal(change.moves.filter(m => m.workId.startsWith(vocab.id + ':')).length, 15);
    assert.ok(change.moves.every(m => m.to === null || m.minutes > 0));
    value(validateMove(s.history, change));
  });

  it('too few days: the words left over keep their real minutes in the backlog', () => {
    const s = setup({ days: 12 });
    const cal = setCapacity(s.calendar, Object.fromEntries(s.calendar.days.map(d => [d.template.day, 33])));
    const change = value(previewMove(s.snapshot, cal, 15));
    const vocab = work(s.snapshot, 'vocab');
    const lost = change.moves.filter(m => m.to === null && m.workId.startsWith(vocab.id + ':'));
    assert.equal(sumMinutes(change, vocab.id), 35);
    assert.equal(lost.length, 1);
    assert.equal(lost[0].minutes, 7);
    const row = change.unplaced.find(w => w.id === lost[0].workId)!;
    assert.equal(leftMinutes(row), 7);
    value(validateMove(s.history, change));
  });

  it('validator refuses forged minutes and a doubled piece of a task without targets', () => {
    const s = setup();
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    const zero = structuredClone(change);
    const piece = zero.after.flatMap(d => d.work).find(w => w.id.includes('mon-2:req-1'))!;
    piece.minutes = 0;
    zero.moves.find(m => m.workId === piece.id)!.minutes = 0;
    rejects(s.history, zero, 'invalid', /minutes/);
    const nan = structuredClone(change);
    nan.after.flatMap(d => d.work).find(w => w.id.includes('mon-2:req-1'))!.minutes = Number.NaN;
    rejects(s.history, nan, 'invalid');
    const doubled = structuredClone(change);
    const kanjiDay = doubled.after.find(d => d.work.some(w => w.id.includes('mon-3:req-1')))!;
    const kanji = kanjiDay.work.find(w => w.id.includes('mon-3:req-1'))!;
    const twin = { ...structuredClone(kanji), id: kanji.id + 'x' };
    kanjiDay.work.push(twin);
    kanjiDay.daily.workIds.push(twin.id);
    doubled.moves.push({ ...doubled.moves.find(m => m.workId === kanji.id)!, workId: twin.id });
    doubled.after.flatMap(d => d.work).find(w => w.id.endsWith('mon-3'))!.successorIds.push(twin.id);
    rejects(s.history, doubled, 'invalid', /minutes|children/);
  });
});

describe('running and fixed work is protected, also by cascade', () => {
  function withRunner(fixed = false) {
    const s = setup();
    const vocab = work(s.snapshot, 'vocab');
    const runner: Work = {
      ...structuredClone(work(s.snapshot, 'manual')), id: 'runner', originId: 'runner', templateId: 'runner',
      day: addDays(s.today, 1), originalDay: addDays(s.today, 1), dependsOn: [vocab.id], status: fixed ? 'pending' : 'active',
      resumeKey: fixed ? undefined : 'run-1', mode: fixed ? 'mock' : 'manual', kind: fixed ? 'mock' : 'x', targetIds: [],
      completedIds: [], minutes: 20, version: 3,
    };
    const day: Snapshot = {
      daily: { ...s.snapshot.daily, day: runner.day, version: 1, workIds: ['runner'], originalMinutes: 20 },
      work: [runner], outstandingDue: 0,
    };
    const calendar: Calendar = {
      ...s.calendar, drafts: fixed ? [] : [{ resumeKey: 'run-1', workId: 'runner', targetIds: [], position: 0, answers: [] }],
      days: s.calendar.days.map(d => (d.template.day === runner.day ? { ...d, snapshot: day } : d)),
    };
    return { s, calendar, vocab, day };
  }

  for (const fixed of [false, true]) {
    it(fixed ? 'an exam piece waiting on words keeps those words in place' : 'a running session waiting on words keeps those words in place', () => {
      const { s, calendar, vocab } = withRunner(fixed);
      const change = value(previewMove(s.snapshot, calendar, 15));
      assert.equal(change.after[0].work.find(w => w.id === vocab.id)!.status, 'pending');
      assert.ok(change.warnings.some(w => w.startsWith('Vượt')));
      assert.ok(change.moves.every(m => !m.workId.startsWith('runner')));
      const hist = { ...s.history, snapshots: [...s.history.snapshots, calendar.days.find(d => d.snapshot)!.snapshot!] };
      value(validateMove(hist, change, calendar));
    });
  }

  it('the write gate refuses to defer running work', () => {
    const s = setup();
    const plain = value(previewMove(s.snapshot, s.calendar, 15));
    const running = structuredClone(s.history);
    const vocab = work(running.snapshots[0], 'vocab');
    vocab.status = 'active';
    vocab.resumeKey = 'k';
    const forged = structuredClone(plain);
    forged.before = [structuredClone(running.snapshots[0])];
    rejects(running, forged, 'invalid', /running/);
  });
});

describe('recovery respects prerequisites saved by an earlier move', () => {
  it('a task in the backlog lands on or after the day its words already sit on', () => {
    const s = setup({ days: 10 });
    const late = addDays(s.today, 4);
    // Only the late day has room for the words, so the kanji is left in the backlog.
    const first = setCapacity(s.calendar, Object.fromEntries(s.calendar.days.map(d => [d.template.day, d.template.day === late ? 70 : 30])));
    const change = value(previewMove(s.snapshot, first, 15));
    const h1 = applied(s.history, change);
    const kanji = h1.unplaced.find(w => w.id.includes('mon-3:req-1'))!;
    assert.ok(kanji);
    const calendar: Calendar = {
      ...s.calendar, requestId: 'rec-1', unplaced: h1.unplaced, expectedVersion: h1.enrollment.version,
      days: s.calendar.days.map(d => ({ ...d, capacity: 100, snapshot: h1.snapshots.find(x => x.daily.day === d.template.day) ?? null })),
    };
    const plan = value(previewRecovery(h1.snapshots.find(x => x.daily.day === s.today)!, calendar));
    const move = plan.moves.find(m => m.from === kanji.day || m.workId.startsWith(kanji.id))!;
    assert.ok(move.to && move.to >= late, 'kanji not before its words');
    value(validateMove(h1, plan, calendar));
  });

  it('a backlog item with no room is left exactly as saved', () => {
    const s = setup({ days: 3 });
    const first = setCapacity(s.calendar, Object.fromEntries(s.calendar.days.map(d => [d.template.day, 30])));
    const change = value(previewMove(s.snapshot, first, 15));
    const h1 = applied(s.history, change);
    assert.ok(h1.unplaced.length >= 2);
    const calendar: Calendar = {
      ...s.calendar, requestId: 'rec-2', unplaced: h1.unplaced, expectedVersion: h1.enrollment.version,
      days: s.calendar.days.map(d => ({ ...d, capacity: 30, snapshot: h1.snapshots.find(x => x.daily.day === d.template.day) ?? null })),
    };
    const plan = value(previewRecovery(h1.snapshots.find(x => x.daily.day === s.today)!, calendar));
    assert.deepEqual([plan.moves, plan.before, plan.after], [[], [], []]);
    assert.deepEqual(plan.unplaced, h1.unplaced);
    assert.ok(plan.warnings.some(w => w.includes('chưa có chỗ')));
  });
});

describe('undo is checked against what was committed', () => {
  function committed() {
    const s = setup();
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    return { s, change, h1: applied(s.history, change) };
  }
  it('refuses when a moved piece changed after the apply, even without progress', () => {
    const { change, h1 } = committed();
    const piece = all(h1).find(w => w.id.includes(':req-1:') && w.targetIds.length)!;
    piece.version++;
    piece.resumeKey = 'new-session';
    const r = previewUndo(change, { snapshots: h1.snapshots, unplaced: h1.unplaced }, 'u');
    assert.deepEqual(r, { ok: false, code: 'conflict', detail: 'progress' });
  });
  it('uses the enrollment version of now, and restores the day budget', () => {
    const { s, change, h1 } = committed();
    h1.enrollment.version = 5;
    const undo = value(previewUndo(change, { snapshots: h1.snapshots, unplaced: h1.unplaced, expectedVersion: 5 }, 'u'));
    assert.equal(undo.expectedVersion, 5);
    const today = undo.after.find(d => d.daily.day === s.today)!;
    assert.equal(today.daily.budget, s.snapshot.daily.budget);
    value(validateMove(h1, undo));
  });
  it('an undoOf that is not text is refused', () => {
    const { change, h1 } = committed();
    const undo = value(previewUndo(change, { snapshots: h1.snapshots, unplaced: h1.unplaced }, 'u'));
    rejects(h1, { ...undo, undoOf: '' }, 'invalid');
    rejects(h1, { ...undo, undoOf: 7 as unknown as string }, 'invalid');
  });
  it('backlog that was placed goes back to the backlog, not into the old day', () => {
    const s = setup({ days: 4 });
    const first = setCapacity(s.calendar, Object.fromEntries(s.calendar.days.map(d => [d.template.day, 30])));
    const h1 = applied(s.history, value(previewMove(s.snapshot, first, 15)));
    const calendar: Calendar = {
      ...s.calendar, requestId: 'rec-3', unplaced: h1.unplaced, expectedVersion: h1.enrollment.version,
      days: s.calendar.days.map(d => ({ ...d, capacity: 120, snapshot: h1.snapshots.find(x => x.daily.day === d.template.day) ?? null })),
    };
    const plan = value(previewRecovery(h1.snapshots.find(x => x.daily.day === s.today)!, calendar));
    assert.ok(plan.moves.length > 0);
    const h2 = applied(h1, plan);
    const undo = value(previewUndo(plan, { snapshots: h2.snapshots, unplaced: h2.unplaced }, 'back'));
    assert.ok(undo.moves.every(m => m.to === null));
    assert.ok(!undo.after.some(d => d.daily.day === s.today));
    value(validateMove(h2, undo));
    const h3 = applied(h2, undo);
    const origin = work(s.snapshot, 'vocab').originId;
    assert.deepEqual(sorted(owned(h3).get(origin)!), sorted(work(s.snapshot, 'vocab').targetIds));
  });
});

describe('the write gate with the current calendar', () => {
  const plan = () => {
    const s = setup();
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    return { s, change };
  };
  it('keeps the two-argument form and accepts the same calendar the preview used', () => {
    const { s, change } = plan();
    value(validateMove(s.history, change));
    value(validateMove(s.history, change, s.calendar));
  });
  it('refuses a plan that was made yesterday: the destination is no longer ahead of today', () => {
    const { s, change } = plan();
    const day2 = addDays(s.today, 1);
    const cal = { ...s.calendar, today: day2 };
    const r = validateMove(s.history, change, cal);
    assert.equal(r.ok, false);
    assert.match(r.ok ? '' : r.detail ?? '', /past-day/);
  });
  it('refuses a rest day nobody opened and a day with no room left', () => {
    const { s, change } = plan();
    const target = change.moves.find(m => m.to)!.to!;
    const closed = { ...s.calendar, days: s.calendar.days.map(d => (d.template.day === target ? { ...d, template: { ...d.template, rest: true }, capacity: 0 } : d)) };
    const r1 = validateMove(s.history, change, closed);
    assert.equal(r1.ok, false);
    assert.match(r1.ok ? '' : r1.detail ?? '', /rest-day/);
    const full = { ...s.calendar, days: s.calendar.days.map(d => (d.template.day === target ? { ...d, capacity: 31 } : d)) };
    const r2 = validateMove(s.history, change, full);
    assert.equal(r2.ok, false);
    assert.match(r2.ok ? '' : r2.detail ?? '', /capacity/);
  });
  it('refuses a move of work that now has a running draft', () => {
    const { s, change } = plan();
    const vocab = work(s.snapshot, 'vocab');
    const cal = { ...s.calendar, drafts: [{ resumeKey: 'k', workId: vocab.id, targetIds: vocab.targetIds, position: 0, answers: [] }] };
    const r = validateMove(s.history, change, cal);
    assert.equal(r.ok, false);
    assert.match(r.ok ? '' : r.detail ?? '', /running/);
  });
  it('a stale calendar for another enrollment is not accepted', () => {
    const { s, change } = plan();
    const other = validateMove(s.history, change, { ...s.calendar, enrollmentId: 'other' });
    assert.equal(other.ok, false);
  });
});

describe('what the panel shows', () => {
  it('no move: today comes from the stored day with the minutes still owed', () => {
    const s = setup({
      edit: h => {
        const v = work(h.snapshots[0], 'vocab');
        v.status = 'active';
        v.completedIds = v.targetIds.slice(0, 7);
      },
    });
    const change = value(previewMove(s.snapshot, s.calendar, 120));
    const view = describeChange(change, s.today, 120, s.calendar.exam, s.snapshot);
    assert.equal(view.kept.length, 3);
    const vocab = view.kept.find(k => k.work.mode === 'vocab')!;
    assert.equal(vocab.left, 19);
    assert.equal(view.beforeMinutes, view.afterMinutes);
    assert.ok(view.beforeMinutes > 0);
  });
});

describe('days missed in a row', () => {
  const oneDay = (day: string, done: boolean, rest = false): Calendar['days'][number] => ({
    template: {
      ...dayTemplate(day, rest), tasks: rest ? [] : [{
        id: 't' + day, kind: 'review', title: 'Ôn bài', details: '', mode: 'manual', lesson: 13, minutes: 20,
        required: true, dependsOn: [],
      }],
    },
    capacity: 60,
    snapshot: done ? {
      daily: { enrollmentId: 'fixture-busy', day, version: 1, budget: 20, originalMinutes: 20, workIds: ['d' + day], createdAt: day + 'T01:00:00Z' },
      work: [{ ...createFixture('busy').history!.snapshots[0].work[2], id: 'd' + day, originId: 'd' + day, day, status: 'done', targetIds: [], dependsOn: [] }],
      outstandingDue: 0,
    } : null,
    ...{},
  });
  it('counts consecutive required days, so a finished day in between ends the run', () => {
    const s = setup();
    const days = [-5, -4, -3, -2, -1].map(n => addDays(s.today, n));
    const calendar: Calendar = {
      ...s.calendar, days: [oneDay(days[0], false), oneDay(days[1], false), oneDay(days[2], true), oneDay(days[3], false), oneDay(days[4], false), ...s.calendar.days],
    };
    const backlog = assessBacklog(s.snapshot, calendar);
    assert.deepEqual(backlog.missedDays, [days[3], days[4]]);
    assert.equal(backlog.allMissed.length, 4);
    assert.equal(backlog.tier, 2);
    assert.equal(backlog.unopened.length, 4);
    assert.equal(backlog.estimated, 80);
  });
  it('rest days neither break nor extend the run; days before joining owe nothing', () => {
    const s = setup();
    const days = [-4, -3, -2, -1].map(n => addDays(s.today, n));
    const calendar: Calendar = {
      ...s.calendar, days: [oneDay(days[0], false), oneDay(days[1], false, true), oneDay(days[2], false), oneDay(days[3], false), ...s.calendar.days],
    };
    assert.equal(assessBacklog(s.snapshot, calendar).missedDays.length, 3);
    assert.equal(assessBacklog(s.snapshot, calendar, { since: days[2] }).missedDays.length, 2);
  });
  it('a past day holding only reserved pieces is unplanned, and an exam day is no debt', () => {
    const s = setup();
    const y = addDays(s.today, -1);
    const reserved: Snapshot = {
      daily: { enrollmentId: 'fixture-busy', day: y, version: 1, budget: 0, originalMinutes: 0, workIds: ['p:r:1'], createdAt: y + 'T01:00:00Z' },
      work: [{ ...createFixture('busy').history!.snapshots[0].work[2], id: 'p:r:1', originId: 'p', day: y, dependsOn: [], status: 'done' }],
      outstandingDue: 0,
    };
    const exam = oneDay(addDays(s.today, -2), false);
    exam.template = { ...exam.template, tasks: exam.template.tasks.map(t => ({ ...t, kind: 'exam', examId: 'x1' })) };
    const calendar: Calendar = { ...s.calendar, days: [{ ...oneDay(y, false), snapshot: reserved }, exam, ...s.calendar.days] };
    const backlog = assessBacklog(s.snapshot, calendar);
    assert.deepEqual(backlog.unopened.map(u => u.day), [y]);
    assert.ok(!backlog.allMissed.includes(addDays(s.today, -2)));
  });
});

describe('recovery capacity order and buffer weeks', () => {
  function twoMissed() {
    const s = setup({ days: 3 });
    s.history.enrollment.start = '2026-12-01';
    const mk = (day: string, id: string): Snapshot => ({
      daily: { enrollmentId: 'fixture-busy', day, version: 1, budget: 20, originalMinutes: 20, workIds: [id], createdAt: day + 'T01:00:00Z' },
      work: [{ ...createFixture('busy').history!.snapshots[0].work[2], id, originId: id, day, originalDay: day, status: 'pending', targetIds: [], dependsOn: [], minutes: 10, required: true }],
      outstandingDue: 0,
    });
    const d1 = addDays(s.today, 1);
    const d2 = addDays(s.today, 2);
    const past = [mk(addDays(s.today, -2), 'a'), mk(addDays(s.today, -1), 'b')];
    const calendar: Calendar = {
      ...s.calendar, requestId: 'rec', days: [
        ...past.map(p => ({ template: dayTemplate(p.daily.day), snapshot: p, capacity: 60 })),
        { template: dayTemplate(d1), snapshot: null, capacity: 30 },
        { template: dayTemplate(d2), snapshot: null, capacity: 50 },
      ],
    };
    return { s, calendar, d1, d2 };
  }
  it('room that is already there is used before any time the learner adds', () => {
    const { s, calendar, d2 } = twoMissed();
    const plan = value(previewRecovery(s.snapshot, calendar, { extraMinutes: 15 }));
    assert.deepEqual(plan.moves.map(m => m.to), [d2, d2]);
  });
  it('added minutes come only after the free room is gone', () => {
    const { s, calendar, d1, d2 } = twoMissed();
    const tight = { ...calendar, days: calendar.days.map(d => (d.template.day === d2 ? { ...d, capacity: 40 } : d)) };
    const plan = value(previewRecovery(s.snapshot, tight, { extraMinutes: 15 }));
    assert.deepEqual(plan.moves.map(m => m.to), [d2, d1]);
    assert.equal(value(previewRecovery(s.snapshot, tight)).moves.some(m => m.to === null), true);
  });
  it('with nothing left it names the practice weeks that could be replaced, at most two', () => {
    const { s, calendar } = twoMissed();
    const empty = { ...calendar, exam: addDays(s.today, 100), days: calendar.days.filter(d => d.template.day < s.today) };
    const weeks = [1, 2, 3].map(n => ({ week: 40 + n, start: addDays(s.today, 7 * n), end: addDays(s.today, 7 * n + 6), examIds: ['e' + n], titles: ['Đề ' + n], minutes: 60 }));
    const plan = value(previewRecovery(s.snapshot, empty, { practiceWeeks: weeks }));
    assert.ok(plan.warnings.some(w => w.includes('Đề 1')));
    const proposal = proposeBufferWeeks(weeks, s.today, addDays(s.today, 100), 500)!;
    assert.equal(proposal.weeks.length, 2);
    assert.deepEqual(proposal.titles, ['Đề 1', 'Đề 2']);
    assert.equal(proposeBufferWeeks(weeks, s.today, addDays(s.today, 100), 5)!.weeks.length, 1);
  });
});

describe('move, undo, then open the receiving day', () => {
  it('the day opens with the pieces still to study and keeps the trail of the undone ones', async () => {
    const s = setup();
    const fixture = createFixture('busy');
    await Promise.all(db.tables.map(t => t.clear()));
    await db.transaction('rw', roadmapTables(db), () => replaceRoadmap([fixture.history!], db));
    const day2 = addDays(s.today, 1);
    const store = createRoadmapStore({
      composeDay: createComposeDay(selectDue), validateMove, now: () => new Date(day2 + 'T05:00:00Z'),
    });
    const change = value(previewMove(s.snapshot, s.calendar, 15));
    value(await store.apply(change));
    const h1 = value(await store.history(s.history.enrollment.id));
    const undo = value(previewUndo(change, { snapshots: h1.snapshots, unplaced: h1.unplaced }, 'undo-1'));
    value(await store.apply(undo));
    const h2 = value(await store.history(s.history.enrollment.id));
    const base = fixture.inputs;
    const template = { ...base.template, day: day2, rest: false, totalMinutes: 30, tasks: [{
      id: 'w01-tue-1', kind: 'review', title: 'Ôn bài', details: '', mode: 'manual' as const, lesson: 13, minutes: 30,
      required: true, dependsOn: [] as string[],
    }] };
    const opened = await store.ensureDay({
      ...base, today: day2, template, now: day2 + 'T05:00:00Z', due: [], budget: 120, incoming: [], drafts: [],
      enrollmentId: h2.enrollment.id, requestId: 'open-2', expectedVersion: h2.enrollment.version,
      enrollment: h2.enrollment,
    });
    assert.ok(opened.ok, JSON.stringify(opened));
    const h3 = value(await store.history(s.history.enrollment.id));
    const origin = work(s.snapshot, 'vocab').originId;
    assert.deepEqual(sorted(owned(h3).get(origin)!), sorted(work(s.snapshot, 'vocab').targetIds));
    assert.ok(all(h3).some(w => w.status === 'deferred' && w.id.includes(':req-1:')), 'undone pieces stay as history');
  });
});
