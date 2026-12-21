import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import Dexie from 'dexie';
import { db } from './db.ts';
import { newCard } from './fsrs.ts';
import { buildSession } from './practice.ts';
import { PRACTICE_DRAFT_VERSION, validatePracticeDraft } from './practice-draft.ts';
import { createFixture, type RoadmapFixture } from './roadmap-fixtures.ts';
import { createRoadmapBridge } from './roadmap-bridge.ts';
import { readRoadmapDraftEntries, saveWriteIntent, type DraftStorage } from './roadmap-bridge-drafts.ts';
import { buildRoadmapSession, questionTargets, trimDraftPayload, workQuery } from './roadmap-bridge-session.ts';
import { replaceRoadmap, roadmapTables } from './roadmap-store.ts';
import { resolveLaunch } from './roadmap-study.ts';
import type { AnswerResult, PracticeConfig, QuestionItem, ReviewItem } from '../types/index.ts';

function memoryStorage(): DraftStorage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    key: i => [...map.keys()][i] ?? null,
    getItem: k => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
    removeItem: k => { map.delete(k); },
  };
}
const item = (targetId: string, dueAt: string): ReviewItem => ({
  targetId, targetType: 'vocab', lesson: 1, correctCount: 0, incorrectCount: 0, dueAt: new Date(dueAt),
  fsrsCard: newCard(new Date(dueAt)), updatedAt: dueAt, createdAt: dueAt, recentElapsedMs: [],
});
const config: PracticeConfig = {
  mode: 'due', lessons: [1], maxLearnedLesson: 20, selectedTypes: ['mc', 'matching'], questionCount: 20,
};
const result = (targetId: string, questionId = 'q'): AnswerResult =>
  ({ targetId, targetType: 'vocab', isCorrect: true, elapsedMs: 900, usedHint: false, questionId });
const value = <T>(r: { ok: true; value: T } | { ok: false; code: string; detail?: string }): T => {
  assert.ok(r.ok, JSON.stringify(r));
  return r.value;
};
const why = (r: { ok: boolean; code?: string; detail?: string }) => (r.ok ? 'ok' : `${r.code}:${r.detail}`);
const counts = async () => ({
  review: await db.reviewItems.count(), sync: await db.pendingSync.count(), evidence: await db.roadmapEvidence.count(),
  sessions: await db.practiceSessions.count(),
});
const history = (id: string, targetId: string, sessionId: string, occurredAt: string) => ({
  id, sessionId, position: 0, targetId, targetType: 'vocab' as const, lesson: 1, occurredAt, day: occurredAt.slice(0, 10),
  isCorrect: true, usedHint: false, questionId: 'q', prompt: 'p', answer: 'a',
});

async function dueSetup(options: { clock?: () => Date; catalog?: RoadmapFixture['inputs']['catalog'] } = {}) {
  const f = createFixture('resume');
  const w = f.history!.snapshots[0].work[0];
  Object.assign(w, { status: 'pending', completedIds: [], exemptIds: [] });
  delete w.resumeKey;
  f.history!.evidence = f.history!.evidence.filter(e => e.workId !== w.id);
  await Promise.all(db.tables.map(table => table.clear()));
  await db.transaction('rw', roadmapTables(db), () => replaceRoadmap([f.history!], db));
  const targets = w.targetIds;
  await db.reviewItems.bulkPut(targets.map(t => item(t, '2027-01-04T00:00:00Z')));
  const storage = memoryStorage();
  let clock = options.clock ?? (() => new Date(f.inputs.now));
  const make = (now?: () => Date) => createRoadmapBridge({
    catalog: async () => options.catalog ?? f.inputs.catalog, now: now ?? (() => clock()), storage,
  });
  return { f, w, targets, storage, bridge: make(), make, setClock: (c: () => Date) => { clock = c; }, enrollmentId: f.history!.enrollment.id };
}
const base = (targets: string[]) => ({
  config, lessonByTargetId: new Map(targets.map(t => [t, 1])), durationSeconds: 30, questions: [] as QuestionItem[],
});

test('a due work whose content revision changed is refused before it starts or reconciles', async () => {
  const s = await dueSetup();
  const stale = { ...s.f.inputs.catalog, revision: 'changed' };
  assert.deepEqual(why(resolveLaunch(s.w, stale)), 'conflict:revision');
  assert.deepEqual(why(resolveLaunch(s.w, s.f.inputs.catalog)), 'ok');
  const drift = await dueSetup({ catalog: stale });
  const before = await counts();
  assert.equal(why(await drift.bridge.open(drift.w.id, { mode: 'due' })), 'conflict:revision');
  assert.deepEqual(await counts(), before);
  assert.equal((await db.roadmapWork.get(drift.w.id))!.status, 'pending');
});

const q = (id: string, type: QuestionItem['type'], targetId: string, extra: Partial<QuestionItem> = {}): QuestionItem => ({
  id, type, lesson: 1, auxiliaryLessons: [], targetId, prompt: id, answer: 'a', options: ['a', 'b'], ...extra,
});
const pairs = (...ids: string[]) => ids.map(targetId => ({ targetId, jp: 'jp-' + targetId, vi: 'vi-' + targetId }));

test('a roadmap batch asks matching-only targets through their real pairs, one result each', () => {
  const pool = [
    q('mc-t3', 'mc', 't3'),
    q('match-1', 'matching', 'wrapper', { pairs: pairs('t1', 't2', 't3', 'other') }),
  ];
  const owed = new Set(['t1', 't2', 't3']);
  const free = buildSession(pool, { ...config, questionCount: 3 }, new Set(), owed).questions;
  assert.deepEqual(free.map(x => x.id), ['mc-t3']); // the free due filter drops every matching question

  const plan = buildRoadmapSession(pool, config, new Set(), owed);
  assert.deepEqual(plan.unaskable, []);
  const asked = plan.questions.flatMap(questionTargets).sort();
  assert.deepEqual(asked, ['t1', 't2', 't3']);
  const matching = plan.questions.find(x => x.type === 'matching')!;
  assert.deepEqual(matching.pairs!.map(p => p.targetId), ['t1', 't2']);
  assert.ok(matching.id.startsWith('match-1'));
  assert.ok(owed.has(matching.targetId));

  const none = buildRoadmapSession([q('match-2', 'matching', 'w', { pairs: pairs('zz') })], config, new Set(), owed);
  assert.deepEqual(none.questions, []);
  assert.deepEqual(none.unaskable.sort(), ['t1', 't2', 't3']);
});

test('a saved draft is judged by its pairs, and trimming keeps the answers still owed', () => {
  const questions = [
    q('a', 'mc', 't1'), q('m', 'matching', 'wrapper', { pairs: pairs('t2', 't3') }), q('c', 'mc', 't4'),
  ];
  const draft = {
    version: PRACTICE_DRAFT_VERSION, questions, currentIndex: 2, savedAt: 1, elapsedSec: 40, config,
    results: [result('t1', 'a'), result('t2', 'm'), result('t3', 'm')],
  };
  assert.deepEqual(questionTargets(questions[1]), ['t2', 't3']);
  const trimmed = trimDraftPayload(draft, new Set(['t2', 't4']))!;
  assert.deepEqual(trimmed.questions.map(x => x.id), ['m', 'c']);
  assert.deepEqual(trimmed.questions[0].pairs!.map(p => p.targetId), ['t2']);
  assert.deepEqual(trimmed.results.map(r => r.targetId), ['t2']);
  assert.equal(trimmed.currentIndex, 1);
  assert.equal(trimmed.elapsedSec, 40);
  assert.equal(trimDraftPayload(draft, new Set(['zz'])), null);
  assert.equal(trimDraftPayload({ junk: true }, new Set(['t1'])), null);
  // The pending-commit marker survives only while answers remain.
  const pending = { ...draft, currentIndex: 2, pendingCommit: true };
  assert.equal(validatePracticeDraft(pending)!.pendingCommit, true);
  assert.equal(validatePracticeDraft(draft)!.pendingCommit, undefined);
  assert.equal(trimDraftPayload(pending, new Set(['t4']))!.pendingCommit, undefined);
  assert.equal(trimDraftPayload(pending, new Set(['t1', 't4']))!.pendingCommit, true);
});

test('opening trims a saved review draft but keeps questions, answers and position for what is still owed', async () => {
  const s = await dueSetup();
  const a = value(await s.bridge.open(s.w.id, { mode: 'due' }));
  const [t0, t1, t2] = a.launch.targetIds;
  const payload = {
    version: PRACTICE_DRAFT_VERSION, questions: [q('a', 'mc', t0), q('b', 'mc', t1), q('c', 'mc', t2)],
    currentIndex: 2, savedAt: 1, elapsedSec: 12, config, results: [result(t0, 'a'), result(t1, 'b')],
  };
  s.bridge.saveDraft(a, { targetIds: [t0, t1, t2], position: 2, answers: [{ targetId: t0, answer: '1' }, { targetId: t1, answer: '1' }], payload });
  await db.answerHistory.put(history('h', t0, 'free-x', '2027-01-04T03:00:00Z'));
  const b = value(await s.bridge.open(s.w.id, { mode: 'due' }));
  const kept = validatePracticeDraft(b.draft!.payload)!;
  assert.deepEqual(kept.questions.map(x => x.targetId), [t1, t2]);
  assert.deepEqual(kept.results.map(r => r.targetId), [t1]);
  assert.equal(kept.currentIndex, 1);
  assert.deepEqual(b.draft!.draft.answers.map(x => x.targetId), [t1]);
  assert.equal(b.draft!.draft.position, 1);
  assert.equal(readRoadmapDraftEntries(s.enrollmentId, s.storage).length, 1);
});

test('answers given elsewhere after delivery are credited even when the item is due again', async () => {
  const s = await dueSetup();
  await db.answerHistory.put(history('h', s.targets[0], 'free-1', '2027-01-04T03:00:00Z'));
  const before = await counts();
  const a = value(await s.bridge.open(s.w.id, { mode: 'due' }));
  assert.ok(a.work.completedIds.includes(s.targets[0]));
  assert.equal(a.launch.targetIds.includes(s.targets[0]), false);
  assert.equal(a.launch.targetIds.length, 19);
  assert.equal((await counts()).sync, before.sync); // credited from the stored event, nothing re-rated
});

test('an item answered freely after the work opened is not rated a second time when the session commits', async () => {
  const s = await dueSetup();
  const a = value(await s.bridge.open(s.w.id, { mode: 'due' }));
  const batch = a.launch.targetIds.slice(0, 5);
  // A free review of batch[0] lands after Roadmap opened: it already has reps=1 and its own sync row.
  await db.reviewItems.update(batch[0], { fsrsCard: { ...newCard(new Date()), reps: 1 }, updatedAt: '2027-01-04T06:00:00Z' });
  await db.answerHistory.put(history('h', batch[0], 'free-2', '2027-01-04T06:00:00Z'));
  await db.pendingSync.add({ id: 'free-sync', payload: { kind: 'practice' }, createdAt: 1 });

  const saved = value(await s.bridge.commitDue(a, { ...base(batch), results: batch.map(t => result(t)) }));
  assert.equal(saved.work.completedIds.length, 5); // credited: the learner did answer it
  assert.equal((await db.reviewItems.get(batch[0]))!.fsrsCard.reps, 1);
  assert.equal((await db.reviewItems.get(batch[1]))!.fsrsCard.reps, 1);
  assert.equal(await db.pendingSync.count(), 2); // the free row plus one commit row, not one per rating twice
  const rows = await db.pendingSync.toArray();
  const commit = rows.find(r => r.id.startsWith('sync-'))!;
  const synced = (commit.payload as { reviewItems: ReviewItem[] }).reviewItems.map(r => r.targetId);
  assert.equal(synced.includes(batch[0]), false);
});

test('each target is rated once even if a draft repeated its result', async () => {
  const s = await dueSetup();
  const a = value(await s.bridge.open(s.w.id, { mode: 'due' }));
  const batch = a.launch.targetIds.slice(0, 3);
  const results = [...batch, ...batch].map(t => result(t));
  value(await s.bridge.commitDue(a, { ...base(batch), results }));
  assert.equal((await db.reviewItems.get(batch[0]))!.fsrsCard.reps, 1);
});

test('a retry after reload reuses the first attempt, so a different clock or duration does not break the request', async () => {
  const s = await dueSetup();
  const a = value(await s.bridge.open(s.w.id, { mode: 'due' }));
  const batch = a.launch.targetIds.slice(0, 4);
  const input = { ...base(batch), results: batch.map(t => result(t)) };
  const fail = () => { throw new Error('quota'); };
  db.roadmapEvidence.hook('creating', fail);
  assert.equal(why(await s.bridge.commitDue(a, input)), 'storage:undefined');
  db.roadmapEvidence.hook('creating').unsubscribe(fail);

  // A new page load: new bridge, later clock, the runner reports a different elapsed time.
  const reloaded = s.make(() => new Date('2027-01-04T09:30:00Z'));
  const saved = value(await reloaded.commitDue(a, { ...input, durationSeconds: 77 }));
  assert.equal(saved.work.completedIds.length, 4);
  const [ev] = await db.roadmapEvidence.where('workId').equals(s.w.id).toArray();
  assert.equal(ev.at, '2027-01-04T05:00:00.000Z');
  assert.equal(ev.activeMs, 30000);
  assert.equal((await db.reviewItems.get(batch[0]))!.fsrsCard.reps, 1);
});

test('replaying a commit that already succeeded returns it instead of failing, and writes nothing more', async () => {
  const s = await dueSetup();
  const a = value(await s.bridge.open(s.w.id, { mode: 'due' }));
  const batch = a.launch.targetIds.slice(0, 4);
  const input = { ...base(batch), results: batch.map(t => result(t)) };
  value(await s.bridge.commitDue(a, input));
  const before = await counts();
  const [ev] = await db.roadmapEvidence.where('workId').equals(s.w.id).toArray();
  // The tab died after the transaction but before the page learned the result: the intent is still stored.
  saveWriteIntent(s.enrollmentId, ev.id, { at: ev.at, activeMs: ev.activeMs ?? 0 }, s.storage);
  const other = s.make(() => new Date('2027-01-04T11:00:00Z'));
  const again = value(await other.commitDue(a, { ...input, durationSeconds: 5 }));
  assert.equal(again.session.id, a.sessionId);
  assert.deepEqual(await counts(), before);
});

test('a failure while reading back after commit still reports the commit as saved', async () => {
  const s = await dueSetup();
  const a = value(await s.bridge.open(s.w.id, { mode: 'due' }));
  const batch = a.launch.targetIds.slice(0, 2);
  const real = db.practiceSessions.get.bind(db.practiceSessions);
  (db.practiceSessions as { get: unknown }).get = async (key: string) => {
    // Only the display read after the commit fails; the read inside the transaction must work.
    if (key === a.sessionId && !Dexie.currentTransaction) throw new Error('read');
    return real(key);
  };
  try {
    const saved = value(await s.bridge.commitDue(a, { ...base(batch), results: batch.map(t => result(t)) }));
    assert.equal(saved.session.id, a.sessionId);
    assert.equal(saved.work.completedIds.length, 2);
  } finally {
    (db.practiceSessions as { get: unknown }).get = real;
  }
});

test('vocab: replaying a rating through another bridge reuses the evidence and rates the card once', async () => {
  const f = createFixture('resume');
  await Promise.all(db.tables.map(table => table.clear()));
  await db.transaction('rw', roadmapTables(db), () => replaceRoadmap([f.history!], db));
  const storage = memoryStorage();
  const make = (now: Date) => createRoadmapBridge({ catalog: async () => f.inputs.catalog, now: () => now, storage });
  const first = make(new Date(f.inputs.now));
  const vocabId = 'fixture-resume:w01-mon-2';
  const a = value(await first.open(vocabId, { mode: 'vocab', lesson: 13 }));
  const input = { targetId: 'vocab-13-08', grade: 3 as const, elapsedMs: 1200 };
  const rated = value(await first.rateVocab(a, a.work, input));
  assert.ok(rated.record);
  const before = await counts();
  const [ev] = (await db.roadmapEvidence.where('workId').equals(vocabId).toArray()).filter(e => e.id === rated.evidenceId);
  saveWriteIntent(a.enrollment.id, ev.id, { at: ev.at, activeMs: ev.activeMs ?? 0 }, storage);
  const second = make(new Date('2027-01-04T10:00:00Z'));
  const replay = value(await second.rateVocab({ ...a, attempts: {} }, a.work, { ...input, elapsedMs: 9 }));
  assert.equal(replay.evidenceId, rated.evidenceId);
  assert.equal(replay.record, null);
  assert.deepEqual(await counts(), before);
  assert.equal((await db.reviewItems.get('vocab-13-08'))!.fsrsCard.reps, 1);
});

test('vocab undo of a first rating resets the card with a newer row instead of deleting what sync may hold', async () => {
  const f = createFixture('resume');
  await Promise.all(db.tables.map(table => table.clear()));
  await db.transaction('rw', roadmapTables(db), () => replaceRoadmap([f.history!], db));
  const bridge = createRoadmapBridge({ catalog: async () => f.inputs.catalog, now: () => new Date(f.inputs.now), storage: memoryStorage() });
  const a = value(await bridge.open('fixture-resume:w01-mon-2', { mode: 'vocab', lesson: 13 }));
  const rated = value(await bridge.rateVocab(a, a.work, { targetId: 'vocab-13-09', grade: 3, elapsedMs: 5 }));
  const sent = (await db.pendingSync.toArray()).map(r => r.id);
  value(await bridge.undoVocab(a, rated.work, { record: rated.record!, evidenceId: rated.evidenceId }));
  const card = (await db.reviewItems.get('vocab-13-09'))!;
  assert.ok(card.updatedAt > rated.record!.next.updatedAt);
  assert.equal(card.fsrsCard.reps, 0);
  const rows = await db.pendingSync.toArray();
  const latest = rows.find(r => !sent.includes(r.id))!;
  assert.equal((latest.payload as { reviewItems: ReviewItem[] }).reviewItems[0].updatedAt, card.updatedAt);
});

test('crossing midnight while the catalog loads still opens the unstarted work late, on its own id', async () => {
  let now = new Date('2027-01-04T16:59:59.000Z'); // 23:59:59 in Asia/Bangkok
  const s = await dueSetup({ clock: () => now });
  const slow = createRoadmapBridge({
    catalog: async () => { now = new Date('2027-01-04T17:00:01.000Z'); return s.f.inputs.catalog; },
    now: () => now, storage: s.storage,
  });
  assert.equal(value(await slow.open(s.w.id, { mode: 'due' })).work.id, s.w.id);
  assert.equal((await db.roadmapWork.get(s.w.id))!.status, 'active');
});

test('a started work can still be finished after midnight', async () => {
  const f = createFixture('resume');
  await Promise.all(db.tables.map(table => table.clear()));
  await db.transaction('rw', roadmapTables(db), () => replaceRoadmap([f.history!], db));
  const bridge = createRoadmapBridge({
    catalog: async () => f.inputs.catalog, now: () => new Date('2027-01-04T17:30:00.000Z'), storage: memoryStorage(),
  });
  assert.ok((await bridge.open('fixture-resume:w01-mon-2', { mode: 'vocab', lesson: 13 })).ok);
});

test('an empty or repeated work query is a broken link, not "no work"', () => {
  const read = (qs: string) => workQuery(new URLSearchParams(qs));
  assert.equal(read(''), null);
  assert.equal(read('resume=1'), null);
  assert.equal(read('work='), '');
  assert.equal(read('work=a&work=b'), '');
  assert.equal(read('work=a'), 'a');
});

test('two tabs writing one request with different clocks: the second gets a conflict, not a retryable save error', async () => {
  const s = await dueSetup();
  const tabA = s.make(() => new Date('2027-01-04T16:59:00.000Z'));
  const tabB = s.make(() => new Date('2027-01-04T17:00:30.000Z')); // past midnight in Asia/Bangkok
  const a = value(await tabA.open(s.w.id, { mode: 'due' }));
  const b = value(await tabB.open(s.w.id, { mode: 'due' }));
  const batch = a.launch.targetIds.slice(0, 3);
  value(await tabA.commitDue(a, { ...base(batch), results: batch.map(t => result(t)) }));
  const before = await counts();
  const lost = await tabB.commitDue(b, { ...base(batch), durationSeconds: 77, results: batch.map(t => result(t)) });
  assert.equal(why(lost), 'conflict:elsewhere');
  assert.deepEqual(await counts(), before);
  // The losing tab keeps no stale fingerprint: nothing is left in storage for it to replay forever.
  const leftover = Array.from({ length: s.storage.length }, (_, i) => s.storage.key(i)!).filter(k => k.startsWith('jp:roadmap-intent:'));
  assert.deepEqual(leftover, []);
  // A real replay of the same payload through the same tab still returns the stored result.
  assert.equal(why(await tabA.commitDue(a, { ...base(batch), results: batch.map(t => result(t)) })), 'ok');
});

test('a general invalid answer is not turned into a conflict', async () => {
  const s = await dueSetup();
  const a = value(await s.bridge.open(s.w.id, { mode: 'due' }));
  assert.equal(why(await s.bridge.commitDue(a, { ...base([]), results: [] })), 'invalid:empty');
  const bad = { ...a, enrollment: { ...a.enrollment, id: '' } };
  const out = await s.bridge.commitDue(bad, { ...base(a.launch.targetIds.slice(0, 1)), results: [result(a.launch.targetIds[0])] });
  assert.equal(out.ok, false);
  assert.notEqual(why(out), 'conflict:elsewhere');
});

test('vocab: another tab rating or undoing the same card first yields a conflict for the late tab, with no double write', async () => {
  const f = createFixture('resume');
  await Promise.all(db.tables.map(table => table.clear()));
  await db.transaction('rw', roadmapTables(db), () => replaceRoadmap([f.history!], db));
  const storage = memoryStorage();
  const make = (now: Date) => createRoadmapBridge({ catalog: async () => f.inputs.catalog, now: () => now, storage });
  const tabA = make(new Date('2027-01-04T16:59:00.000Z'));
  const tabB = make(new Date('2027-01-04T17:05:00.000Z'));
  const vocabId = 'fixture-resume:w01-mon-2';
  const a = value(await tabA.open(vocabId, { mode: 'vocab', lesson: 13 }));
  const b = value(await tabB.open(vocabId, { mode: 'vocab', lesson: 13 }));
  const input = { targetId: 'vocab-13-08', grade: 3 as const, elapsedMs: 1200 };
  const rated = value(await tabA.rateVocab(a, a.work, input));
  const before = await counts();
  assert.equal(why(await tabB.rateVocab(b, b.work, { ...input, elapsedMs: 4000 })), 'conflict:elsewhere');
  assert.deepEqual(await counts(), before);
  assert.equal((await db.reviewItems.get('vocab-13-08'))!.fsrsCard.reps, 1);

  const undone = value(await tabA.undoVocab(a, rated.work, { record: rated.record!, evidenceId: rated.evidenceId }));
  const afterUndo = await counts();
  assert.equal(why(await tabB.undoVocab(b, undone, { record: rated.record!, evidenceId: rated.evidenceId })), 'conflict:elsewhere');
  assert.deepEqual(await counts(), afterUndo);
  assert.equal(Array.from({ length: storage.length }, (_, i) => storage.key(i)!).filter(k => k.startsWith('jp:roadmap-intent:')).length, 0);
});
