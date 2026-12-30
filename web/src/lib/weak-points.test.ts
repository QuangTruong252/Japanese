import 'fake-indexeddb/auto';
import { BACKUP_CATALOGS } from './catalogs-all.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { db } from './db.ts';
import { applyResults } from './practice.ts';
import { buildAnswerHistory, selectWeakQuestions, summarizeWeakPoints, validateAnswerHistoryEntry } from './weak-points.ts';
import { savePracticeSession } from './practice-write.ts';
import { createExportData, executeImport, executeWipeAllData, parseAndValidateImport } from './backup.ts';
import { deserializePracticeDraft, PRACTICE_DRAFT_VERSION, serializePracticeDraft } from './practice-draft.ts';
import type { AnswerResult, PracticeConfig, QuestionItem } from '../types/index.ts';

const words = JSON.parse(readFileSync(new URL('../data/n5/vocab/lesson-01.json', import.meta.url), 'utf8')).words;
const index = words.findIndex((word: { id: string }) => word.id === 'gakusei');
const word = words[index];
const other = words.find((entry: { id: string }) => entry.id === 'kaishain');
const targetId = `vocab-01-${String(index + 1).padStart(2, '0')}`;
const question: QuestionItem = { id: 'mc-mean-test', type: 'mc', lesson: 1, auxiliaryLessons: [], targetId, prompt: word.word, answer: word.meaning.vi, options: [word.meaning.vi, other.meaning.vi] };
const config: PracticeConfig = { mode: 'lesson', source: 'weak-points', lessons: [1], maxLearnedLesson: 1, selectedTypes: ['mc'], questionCount: 1 };
const answer = (isCorrect: boolean, usedHint = false): AnswerResult => ({ targetId, targetType: 'vocab', questionId: question.id, isCorrect, usedHint, elapsedMs: 2000, userAnswer: isCorrect ? word.meaning.vi : other.meaning.vi });
const date = (day: number) => new Date(2026, 10, day, 12);
const history = (day: number, correct: boolean, hint = false) => buildAnswerHistory(`day-${day}-${correct}-${hint}`, [question], [answer(correct, hint)], date(day));
const item = () => applyResults([], [answer(false)], new Map([[targetId, 1]]), date(1))[0]!;

test('recovery needs two distinct unaided days after latest failure; repeated same-day answers and hints do not qualify', () => {
  const failure = history(1, false);
  const first = history(2, true);
  const duplicateDay = first.map((entry) => ({ ...entry, sessionId: 'another', id: 'another:0' }));
  assert.equal(summarizeWeakPoints([item()], [...failure, ...first, ...duplicateDay, ...history(3, true, true)])[0]!.improved, false);
  assert.equal(summarizeWeakPoints([item()], [...failure, ...first, ...history(3, true)])[0]!.improved, true);
  assert.equal(summarizeWeakPoints([item()], [...failure, ...first, ...history(3, true), ...history(4, false)])[0]!.improved, false);
  const remoteFailure = { ...item(), lastFailedAt: date(4).toISOString() };
  const point = summarizeWeakPoints([remoteFailure], [...failure, ...first, ...history(3, true)])[0]!;
  assert.equal(point.improved, false);
  assert.equal(point.latestMistake, undefined);
  assert.equal(summarizeWeakPoints([item()], [])[0]!.improved, false);
});

test('snapshot keeps exact question and learner answer; no invented snapshot for legacy results', () => {
  const saved = history(1, false)[0]!;
  assert.equal(saved.prompt, word.word);
  assert.equal(saved.answer, word.meaning.vi);
  assert.equal(saved.userAnswer, other.meaning.vi);
  assert.equal(buildAnswerHistory('legacy', [question], [{ ...answer(false), questionId: undefined }], date(1)).length, 0);
  const matching: QuestionItem = { ...question, id: 'matching', type: 'matching', pairs: [{ targetId, jp: word.word, vi: word.meaning.vi }, { targetId: 'vocab-01-other', jp: other.word, vi: other.meaning.vi }] };
  const matched = buildAnswerHistory('matching', [matching], [{ ...answer(false), questionId: 'matching' }, { ...answer(true), questionId: 'matching', targetId: 'vocab-01-other' }], date(1));
  assert.equal(matched[0]!.answer, `${word.word} ↔ ${word.meaning.vi}`);
  assert.equal(matched[1]!.answer, `${other.word} ↔ ${other.meaning.vi}`);
  assert.equal(matched[0]!.id, 'matching:0');
});

test('practice selects only requested targets, respects lesson/audio prerequisites, excludes matching and limits to five', () => {
  const future = { ...question, id: 'future', targetId: 'future', lesson: 2 };
  const auxiliary = { ...question, id: 'auxiliary', targetId: 'auxiliary', auxiliaryLessons: [2] };
  const listening: QuestionItem = { ...question, id: 'listen', targetId: 'listen', type: 'listening' };
  const matching: QuestionItem = { ...question, id: 'match', targetId: 'match', type: 'matching', pairs: [{ targetId, jp: word.word, vi: word.meaning.vi }] };
  const pool = [future, auxiliary, listening, matching, question, { ...question, id: 'another-format' }];
  assert.deepEqual(selectWeakQuestions(pool, ['future', 'auxiliary', 'listen', 'match', targetId, targetId], 1, new Set()), [question]);
  assert.deepEqual(selectWeakQuestions(pool, ['listen'], 1, new Set(['tts'])), [listening]);
  const many = Array.from({ length: 7 }, (_, n) => ({ ...question, id: `q-${n}`, targetId: `target-${n}` }));
  assert.equal(selectWeakQuestions(many, many.map((q) => q.targetId), 1, new Set()).length, 5);
});

test('invalid history import is rejected safely; valid snapshots and stable draft session IDs roundtrip', () => {
  const entry = history(1, false)[0]!;
  assert.deepEqual(validateAnswerHistoryEntry(JSON.parse(JSON.stringify(entry))), JSON.parse(JSON.stringify(entry)));
  const detailed = { ...entry, context: 'context', explanationVi: 'explanation', explanationJp: question.prompt };
  assert.deepEqual(validateAnswerHistoryEntry(JSON.parse(JSON.stringify(detailed))), JSON.parse(JSON.stringify(detailed)));
  for (const invalid of [{ ...entry, day: '2026-99-99' }, { ...entry, day: '2026-02-30' }, { ...entry, id: 'forged' }, { ...entry, answer: {} }, { ...entry, usedHint: 'false' }]) {
    assert.equal(validateAnswerHistoryEntry(invalid), null);
    assert.equal(parseAndValidateImport(JSON.stringify({ app: 'minna-n5', schemaVersion: 1, answerHistory: [invalid] }), BACKUP_CATALOGS).ok, false);
  }
  const draft = { version: PRACTICE_DRAFT_VERSION, sessionId: 'stable', questions: [question], currentIndex: 0, results: [], elapsedSec: 0, savedAt: date(1).getTime(), config };
  assert.deepEqual(deserializePracticeDraft(serializePracticeDraft(draft)), draft);
});

test('newer failures rank first; improved targets follow unresolved ones', () => {
  const newer = { ...item(), targetId: 'newer', lastFailedAt: date(4).toISOString(), incorrectCount: 1 };
  const older = { ...item(), incorrectCount: 99 };
  assert.equal(summarizeWeakPoints([older, newer], [], date(5))[0]!.item.targetId, 'newer');
  const points = summarizeWeakPoints([older, newer], [...history(1, false), ...history(2, true), ...history(3, true)], date(5));
  assert.deepEqual(points.map((p) => p.improved), [false, true]);
});

test('real IndexedDB transaction: idempotent save, rollback, history export/import and wipe', async (t) => {
  await db.open();
  t.after(async () => { await db.delete(); });
  const input = { config, results: [answer(false)], questions: [question], lessonByTargetId: new Map([[targetId, 1]]), durationSeconds: 3, sessionId: 'stable-session' };
  await Promise.all([savePracticeSession(input), savePracticeSession(input)]);
  assert.equal(await db.practiceSessions.count(), 1);
  assert.equal(await db.answerHistory.count(), 1);
  assert.equal((await db.reviewItems.get(targetId))!.incorrectCount, 1);
  assert.equal(await db.pendingSync.count(), 1);
  const fail = t.mock.method(db.answerHistory, 'bulkAdd', async () => { throw new Error('storage failure'); });
  await assert.rejects(savePracticeSession({ ...input, sessionId: 'retry' }), /storage failure/);
  fail.mock.restore();
  assert.equal(await db.practiceSessions.count(), 1);
  assert.equal((await db.reviewItems.get(targetId))!.incorrectCount, 1);
  await savePracticeSession({ ...input, sessionId: 'retry' });
  assert.equal(await db.answerHistory.count(), 2);
  const exported = await createExportData();
  const parsed = parseAndValidateImport(JSON.stringify(exported), BACKUP_CATALOGS);
  assert.ok(parsed.ok);
  await executeImport(parsed.data, 'merge');
  assert.equal(await db.answerHistory.count(), 2);
  const legacy = { ...parsed.data, answerHistory: undefined };
  await executeImport(legacy, 'replace');
  assert.equal(await db.answerHistory.count(), 2, 'legacy backup preserves history');
  await executeImport({ ...parsed.data, answerHistory: [] }, 'replace');
  assert.equal(await db.answerHistory.count(), 0);
  await executeImport(parsed.data, 'merge');
  assert.equal(await db.answerHistory.count(), 2);
  await executeWipeAllData();
  assert.equal(await db.answerHistory.count(), 0);
  assert.equal(await db.reviewItems.count(), 0);
});
