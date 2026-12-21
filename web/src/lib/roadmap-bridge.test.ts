import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { db } from './db.ts';
import { newCard, Rating, type Grade } from './fsrs.ts';
import { createFixture, type RoadmapFixture } from './roadmap-fixtures.ts';
import { createRoadmapBridge } from './roadmap-bridge.ts';
import {
  clearRoadmapDraft, readRoadmapDraftEntries, readRoadmapDrafts, writeRoadmapDraft, type DraftStorage,
} from './roadmap-bridge-drafts.ts';
import { replaceRoadmap, roadmapTables } from './roadmap-store.ts';
import type { SessionDraft } from './roadmap-contract.ts';
import type { AnswerResult, PracticeConfig, ReviewItem } from '../types/index.ts';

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

async function seed(f: RoadmapFixture) {
  await Promise.all(db.tables.map(table => table.clear()));
  const history = f.history!;
  await db.transaction('rw', roadmapTables(db), () => replaceRoadmap([history], db));
}
const item = (targetId: string, dueAt: string): ReviewItem => ({
  targetId, targetType: 'vocab', lesson: 1, correctCount: 0, incorrectCount: 0, dueAt: new Date(dueAt),
  fsrsCard: newCard(new Date(dueAt)), updatedAt: dueAt, createdAt: dueAt, recentElapsedMs: [],
});
async function open(change?: (f: RoadmapFixture) => void) {
  const f = createFixture('resume');
  change?.(f);
  await seed(f);
  const storage = memoryStorage();
  const bridge = createRoadmapBridge({
    catalog: async () => f.inputs.catalog, now: () => new Date(f.inputs.now), storage,
  });
  return { f, bridge, storage, id: f.history!.enrollment.id, vocabId: 'fixture-resume:w01-mon-2', dueId: 'fixture-resume:w01-mon-anki' };
}
const value = <T>(r: { ok: true; value: T } | { ok: false; code: string; detail?: string }): T => {
  assert.ok(r.ok, JSON.stringify(r));
  return r.value;
};
const dueFresh = (f: RoadmapFixture) => {
  const h = f.history!;
  const w = h.snapshots[0].work[0];
  Object.assign(w, { status: 'pending', completedIds: [], exemptIds: [] });
  delete w.resumeKey;
  h.evidence = h.evidence.filter(e => e.workId !== w.id);
};
const config: PracticeConfig = {
  mode: 'due', lessons: [1], maxLearnedLesson: 1, selectedTypes: ['mc'], questionCount: 20,
};
const result = (targetId: string): AnswerResult =>
  ({ targetId, targetType: 'vocab', isCorrect: true, elapsedMs: 900, usedHint: false });
const counts = async () => ({
  review: await db.reviewItems.count(), sync: await db.pendingSync.count(), evidence: await db.roadmapEvidence.count(),
});

test('draft storage is split by enrollment and resumeKey and survives bad data', () => {
  const s = memoryStorage();
  const draft = (resumeKey: string): SessionDraft => ({ resumeKey, workId: 'w', targetIds: ['a'], position: 0, answers: [] });
  assert.equal(writeRoadmapDraft('e1', draft('k:1'), { x: 1 }, s), true);
  writeRoadmapDraft('e1', draft('k:2'), null, s);
  writeRoadmapDraft('e2', draft('k:1'), null, s);
  s.setItem('jp:roadmap-draft:e1:junk', '{not json');
  assert.deepEqual(readRoadmapDrafts('e1', s).map(d => d.resumeKey), ['k:1', 'k:2']);
  assert.equal(readRoadmapDraftEntries('e1', s)[0].payload && (readRoadmapDraftEntries('e1', s)[0].payload as { x: number }).x, 1);
  clearRoadmapDraft('e1', 'k:1', s);
  assert.deepEqual(readRoadmapDrafts('e1', s).map(d => d.resumeKey), ['k:2']);
  assert.deepEqual(readRoadmapDrafts('e2', s).length, 1);
  assert.deepEqual(readRoadmapDrafts('e1', null), []);
  assert.equal(writeRoadmapDraft('e1', draft('k'), null, null), false);
  assert.deepEqual(readRoadmapDrafts('e1'), []); // no localStorage in Node
});

test('open: resumes the remaining original-index targets and starts nothing twice', async () => {
  const { bridge, vocabId } = await open();
  const a = value(await bridge.open(vocabId, { mode: 'vocab', lesson: 13 }));
  assert.deepEqual(a.launch.targetIds, Array.from({ length: 8 }, (_, i) => 'vocab-13-' + String(i + 8).padStart(2, '0')));
  assert.equal(a.work.status, 'active');
  const b = value(await bridge.open(vocabId, { mode: 'vocab', lesson: 13 }));
  assert.equal(b.sessionId, a.sessionId);
});

test('open blocks wrong links before any write', async () => {
  const { bridge, vocabId, dueId, f } = await open();
  const before = await counts();
  const code = async (id: string, expect: Parameters<typeof bridge.open>[1]) => {
    const r = await bridge.open(id, expect);
    return r.ok ? 'ok' : r.code + ':' + r.detail;
  };
  assert.equal(await code('nope', { mode: 'due' }), 'invalid:work');
  assert.equal(await code('other-enrollment:w', { mode: 'due' }), 'invalid:work');
  assert.equal(await code(vocabId, { mode: 'vocab', lesson: 5 }), 'invalid:lesson');
  assert.equal(await code(vocabId, { mode: 'due' }), 'invalid:mode');
  assert.equal(await code(dueId, { mode: 'due' }), 'conflict:done');
  assert.equal(await code('fixture-resume:w01-mon-3', { mode: 'vocab', lesson: 13 }), 'unavailable:blocked');
  assert.deepEqual(await counts(), before);
  // Catalog revision drift (content changed under an old link).
  const drift = createRoadmapBridge({
    catalog: async () => ({ ...f.inputs.catalog, revision: 'changed' }), now: () => new Date(f.inputs.now), storage: memoryStorage(),
  });
  const r = await drift.open(vocabId, { mode: 'vocab', lesson: 13 });
  assert.deepEqual(r.ok ? 'ok' : r.code + ':' + r.detail, 'conflict:revision');
});

test('open refuses a paused enrollment and a future day, but opens yesterday\'s unstarted work on its own id', async () => {
  const paused = await open(f => { f.history!.enrollment.state = 'paused'; });
  const r = await paused.bridge.open(paused.vocabId, { mode: 'vocab', lesson: 13 });
  assert.deepEqual(r.ok ? 'ok' : r.detail, 'paused');
  const late = await open(f => {
    for (const w of f.history!.snapshots[0].work) w.day = '2027-01-03';
    f.history!.snapshots[0].daily.day = '2027-01-03';
    Object.assign(f.history!.snapshots[0].work[1], { status: 'pending', completedIds: [], exemptIds: [] });
    delete f.history!.snapshots[0].work[1].resumeKey;
  });
  const l = value(await late.bridge.open(late.vocabId, { mode: 'vocab', lesson: 13 }));
  assert.equal(l.work.id, late.vocabId);
  assert.equal(l.work.status, 'active');
  assert.equal((await db.roadmapWork.get(late.vocabId))!.status, 'active');
  const future = await open(f => {
    for (const w of f.history!.snapshots[0].work) w.day = '2027-01-05';
    f.history!.snapshots[0].daily.day = '2027-01-05';
    Object.assign(f.history!.snapshots[0].work[1], { status: 'pending', completedIds: [], exemptIds: [] });
    delete f.history!.snapshots[0].work[1].resumeKey;
  });
  const fr = await future.bridge.open(future.vocabId, { mode: 'vocab', lesson: 13 });
  assert.deepEqual(fr.ok ? 'ok' : fr.code + ':' + fr.detail, 'conflict:day');
  assert.equal((await db.roadmapWork.get(future.vocabId))!.status, 'pending');
});

test('vocab rating is atomic, idempotent under double submit, and undoable', async () => {
  const { bridge, vocabId } = await open();
  const a = value(await bridge.open(vocabId, { mode: 'vocab', lesson: 13 }));
  const before = await counts();
  const input = { targetId: 'vocab-13-08', grade: Rating.Good as Grade, elapsedMs: 1200 };
  const [x, y] = await Promise.all([bridge.rateVocab(a, a.work, input), bridge.rateVocab(a, a.work, input)]);
  const rated = value(x);
  assert.deepEqual(y, x);
  assert.deepEqual(await counts(), { review: before.review + 1, sync: before.sync + 1, evidence: before.evidence + 1 });
  assert.ok(rated.work.completedIds.includes('vocab-13-08'));
  assert.equal(rated.work.completedIds.length, 8);

  const undone = value(await bridge.undoVocab(a, rated.work, { record: rated.record!, evidenceId: rated.evidenceId }));
  assert.equal(undone.completedIds.includes('vocab-13-08'), false);
  // Sync may already hold a copy of the first row, so undo leaves a newer reset card instead of deleting it.
  const reset = (await db.reviewItems.get('vocab-13-08'))!;
  assert.equal(reset.correctCount + reset.incorrectCount, 0);
  assert.ok(reset.updatedAt > rated.record!.next.updatedAt);
  assert.equal(await db.pendingSync.count(), before.sync + 1);
  // Rating the same card again uses a new attempt number, never the undone event ID.
  const again = value(await bridge.rateVocab(a, undone, input));
  assert.notEqual(again.evidenceId, rated.evidenceId);
  assert.equal(again.work.completedIds.length, 8);
});

test('undo is refused when a newer free review rewrote the card', async () => {
  const { bridge, vocabId } = await open();
  const a = value(await bridge.open(vocabId, { mode: 'vocab', lesson: 13 }));
  const rated = value(await bridge.rateVocab(a, a.work, { targetId: 'vocab-13-08', grade: Rating.Easy as Grade, elapsedMs: 1 }));
  await db.reviewItems.update('vocab-13-08', { updatedAt: '2099-01-01T00:00:00.000Z' });
  const before = await counts();
  const r = await bridge.undoVocab(a, rated.work, { record: rated.record!, evidenceId: rated.evidenceId });
  assert.deepEqual(r.ok ? 'ok' : r.detail, 'stale');
  assert.deepEqual(await counts(), before);
  assert.equal((await db.roadmapWork.get(a.work.id))!.completedIds.includes('vocab-13-08'), true);
});

test('a failed evidence insert rolls the FSRS and sync rows back, and the same request retries', async () => {
  const { bridge, vocabId } = await open();
  const a = value(await bridge.open(vocabId, { mode: 'vocab', lesson: 13 }));
  const before = await counts();
  const fail = () => { throw new Error('quota'); };
  db.roadmapEvidence.hook('creating', fail);
  const input = { targetId: 'vocab-13-09', grade: Rating.Hard as Grade, elapsedMs: 5 };
  const bad = await bridge.rateVocab(a, a.work, input);
  db.roadmapEvidence.hook('creating').unsubscribe(fail);
  assert.deepEqual(bad.ok ? 'ok' : bad.code, 'storage');
  assert.deepEqual(await counts(), before);
  const retry = value(await bridge.rateVocab(a, a.work, input));
  assert.equal(retry.work.completedIds.length, 8);
  assert.equal((await counts()).sync, before.sync + 1);
});

test('due commit writes FSRS, history, sync and evidence once and finishes the work', async () => {
  const { bridge, dueId, f, storage, id } = await open(dueFresh);
  const targets = f.history!.snapshots[0].work[0].targetIds;
  await db.reviewItems.bulkPut(targets.map(t => item(t, '2027-01-04T00:00:00Z')));
  const a = value(await bridge.open(dueId, { mode: 'due' }));
  assert.equal(a.launch.targetIds.length, 20);
  assert.equal(a.work.status, 'active');
  bridge.saveDraft(a, { targetIds: a.launch.targetIds, position: 3, answers: [], payload: { any: 1 } });
  assert.equal(readRoadmapDrafts(id, storage).length, 1);

  const input = { config, results: targets.map(result), lessonByTargetId: new Map(targets.map(t => [t, 1])), durationSeconds: 90, questions: [] };
  const before = await counts();
  const [x, y] = await Promise.all([bridge.commitDue(a, input), bridge.commitDue(a, input)]);
  const done = value(x);
  assert.deepEqual(y, x);
  assert.equal(done.work.status, 'done');
  assert.equal(done.reviewItems.length, 20);
  assert.deepEqual(await counts(), { review: before.review, sync: before.sync + 1, evidence: before.evidence + 1 });
  assert.equal(await db.practiceSessions.count(), 1);
  assert.equal((await db.reviewItems.get(targets[0]))!.fsrsCard.reps, 1);
  assert.deepEqual(readRoadmapDrafts(id, storage), []);
  // Late replay of the same commit neither re-rates nor duplicates anything.
  const replay = await bridge.commitDue(a, input);
  assert.ok(replay.ok);
  assert.equal((await db.reviewItems.get(targets[0]))!.fsrsCard.reps, 1);
  assert.equal((await counts()).sync, before.sync + 1);
  // The link is dead once the work is done.
  const again = await bridge.open(dueId, { mode: 'due' });
  assert.deepEqual(again.ok ? 'ok' : again.detail, 'done');
});

test('due commit ignores answers outside the batch and rolls back on failure', async () => {
  const { bridge, dueId, f } = await open(dueFresh);
  const targets = f.history!.snapshots[0].work[0].targetIds;
  await db.reviewItems.bulkPut(targets.map(t => item(t, '2027-01-04T00:00:00Z')));
  const a = value(await bridge.open(dueId, { mode: 'due' }));
  const base = { config, lessonByTargetId: new Map(targets.map(t => [t, 1])), durationSeconds: 10, questions: [] };
  const empty = await bridge.commitDue(a, { ...base, results: [result('vocab-13-01')] });
  assert.deepEqual(empty.ok ? 'ok' : empty.detail, 'empty');

  const before = await counts();
  const fail = () => { throw new Error('quota'); };
  db.roadmapEvidence.hook('creating', fail);
  const results = targets.slice(0, 5).map(result);
  const bad = await bridge.commitDue(a, { ...base, results });
  db.roadmapEvidence.hook('creating').unsubscribe(fail);
  assert.deepEqual(bad.ok ? 'ok' : bad.code, 'storage');
  assert.deepEqual(await counts(), before);
  assert.equal(await db.practiceSessions.count(), 0);

  const ok = value(await bridge.commitDue(a, { ...base, results }));
  assert.equal(ok.work.status, 'active');
  assert.equal(ok.work.completedIds.length, 5);
  // Next open: only the other 15, under a new session ID.
  const b = value(await bridge.open(dueId, { mode: 'due' }));
  assert.equal(b.launch.targetIds.length, 15);
  assert.notEqual(b.sessionId, a.sessionId);
});

test('due open credits answers from another session and excuses items no longer due', async () => {
  const { bridge, dueId, f } = await open(dueFresh);
  const targets = f.history!.snapshots[0].work[0].targetIds;
  const later = '2027-01-04T03:00:00Z';
  await db.reviewItems.bulkPut(targets.map((t, i) => item(t, i < 2 ? '2027-01-09T00:00:00Z' : i === 2 ? '2027-01-09T00:00:00Z' : '2027-01-04T00:00:00Z')));
  await db.answerHistory.put({
    id: 'h1', sessionId: 'free-1', position: 0, targetId: targets[0], targetType: 'vocab', lesson: 1,
    occurredAt: later, day: '2027-01-04', isCorrect: true, usedHint: false, questionId: 'q', prompt: 'p', answer: 'a',
  });
  await db.answerHistory.put({
    id: 'h0', sessionId: 'old', position: 0, targetId: targets[1], targetType: 'vocab', lesson: 1,
    occurredAt: '2027-01-03T03:00:00Z', day: '2027-01-03', isCorrect: true, usedHint: false, questionId: 'q', prompt: 'p', answer: 'a',
  });
  const a = value(await bridge.open(dueId, { mode: 'due' }));
  // targets[0] answered after delivery elsewhere; targets[1] (old event) and [2] excused; none re-asked.
  assert.deepEqual(a.work.completedIds, [targets[0]]);
  assert.deepEqual([...a.work.exemptIds].sort(), [targets[1], targets[2]].sort());
  assert.equal(a.launch.targetIds.length, 17);
  assert.equal(await db.pendingSync.count(), 0);
  assert.equal(await db.reviewItems.count(), 20);
});

test('drafts: matching key resumes, trimmed after commits, foreign key conflicts', async () => {
  const { bridge, vocabId, storage, id } = await open();
  const a = value(await bridge.open(vocabId, { mode: 'vocab', lesson: 13 }));
  assert.equal(a.draft, null);
  bridge.saveDraft(a, { targetIds: ['vocab-13-07', ...a.launch.targetIds], position: 2, answers: [] });
  const b = value(await bridge.open(vocabId, { mode: 'vocab', lesson: 13 }));
  assert.deepEqual(b.draft!.draft.targetIds, a.launch.targetIds); // the already saved card is trimmed
  assert.equal(b.draft!.draft.position, 0);

  writeRoadmapDraft(id, { resumeKey: 'someone-else', workId: vocabId, targetIds: a.launch.targetIds, position: 0, answers: [] }, null, storage);
  const c = await bridge.open(vocabId, { mode: 'vocab', lesson: 13 });
  assert.deepEqual(c.ok ? 'ok' : c.detail, 'draft');
  bridge.discardDraft(id, 'someone-else');
  assert.ok((await bridge.open(vocabId, { mode: 'vocab', lesson: 13 })).ok);
});
