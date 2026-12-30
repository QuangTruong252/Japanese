import 'fake-indexeddb/auto';
import { BACKUP_CATALOGS } from './catalogs-all.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnswerResult, PracticeConfig, QuestionItem, VocabWord } from '../types/index.ts';
import { createExportData, executeImport, executeWipeAllData, parseAndValidateImport, validateReviewItem } from './backup.ts';
import { conjugationQuestions } from './conjugation.ts';
import { db } from './db.ts';
import { AVAILABLE_LESSONS, loadLessons, loadVocab } from './lessons.ts';
import { applyResults, targetLesson, targetTypeFromId } from './practice.ts';
import { savePracticeSession } from './practice-write.ts';
import { setSyncClientFactoryForTest, triggerSync } from './sync.ts';
import { buildAnswerHistory } from './weak-points.ts';

const lessons = await loadLessons([...AVAILABLE_LESSONS]);
const vocabByLesson = new Map<number, VocabWord[]>(
  await Promise.all(AVAILABLE_LESSONS.map(async (n) => [n, await loadVocab(n)] as const)),
);
const lesson4 = conjugationQuestions(lessons, vocabByLesson).filter((q) => q.lesson === 4);
const config: PracticeConfig = { mode: 'lesson', lessons: [4], maxLearnedLesson: 4, selectedTypes: ['mc', 'cloze'], questionCount: 4 };
const answered = (q: QuestionItem, isCorrect: boolean): AnswerResult => ({
  targetId: q.targetId, targetType: targetTypeFromId(q.targetId), isCorrect, elapsedMs: 3000, usedHint: false, questionId: q.id,
});
const lessonMap = (qs: QuestionItem[]) => new Map(qs.map((q) => [q.targetId, targetLesson(q)]));
const save = (qs: QuestionItem[], oks: boolean[], sessionId: string) =>
  savePracticeSession({ config, results: qs.map((q, i) => answered(q, oks[i]!)), questions: qs, lessonByTargetId: lessonMap(qs), durationSeconds: 5, sessionId });

test('đích grammar-04-02 lấy từ đúng câu bài 4 và không có câu nào trỏ điểm 01', () => {
  assert.ok(lesson4.length >= 10);
  assert.deepEqual([...new Set(lesson4.map((q) => q.targetId))], ['grammar-04-02']);
});

test('targetId conj-* không bao giờ vào reviewItems hay pendingSync, nhưng vẫn vào lịch sử trả lời và điểm phiên', async (t) => {
  await db.open();
  t.after(async () => { await db.delete(); });
  const untracked: QuestionItem = { ...lesson4[0]!, id: 'conj-l04-test-masen-mc', targetId: 'conj-masen' };
  const tracked = lesson4[1]!;
  const { session } = await save([untracked, tracked], [false, true], 'mixed');
  assert.equal(session.totalQuestions, 2);
  assert.equal(session.correctCount, 1);
  assert.deepEqual((await db.reviewItems.toArray()).map((i) => i.targetId), ['grammar-04-02']);
  const [pending] = await db.pendingSync.toArray();
  const payload = pending!.payload as { reviewItems: { targetId: string }[] };
  assert.deepEqual(payload.reviewItems.map((i) => i.targetId), ['grammar-04-02']);
  assert.deepEqual((await db.answerHistory.toArray()).map((e) => e.targetId).sort(), ['conj-masen', 'grammar-04-02']);
});

test('nhập sao lưu trước đợt 1 rồi học tiếp: mục grammar-04-01 cũ giữ nguyên, điểm mới vào grammar-04-02', async (t) => {
  await db.open();
  t.after(async () => { await db.delete(); });
  const legacyQuestions = lesson4.slice(0, 3).map((q) => ({ ...q, targetId: 'grammar-04-01' }));
  const legacyResults = legacyQuestions.map((q, i) => answered(q, i !== 1));
  const now = new Date('2026-12-01T09:00:00Z');
  const legacyItems = applyResults([], legacyResults, new Map([['grammar-04-01', 4]]), now);
  await db.reviewItems.bulkPut(legacyItems);
  await db.answerHistory.bulkAdd(buildAnswerHistory('legacy', legacyQuestions, legacyResults, now));
  const backup = JSON.stringify(await createExportData());
  await executeWipeAllData();
  assert.equal(await db.reviewItems.count(), 0);

  const parsed = parseAndValidateImport(backup, BACKUP_CATALOGS);
  assert.ok(parsed.ok);
  await executeImport(parsed.data, 'replace');
  const before = (await db.reviewItems.get('grammar-04-01'))!;
  assert.equal(before.correctCount + before.incorrectCount, 3);

  await save(lesson4.slice(3, 6), [true, true, false], 'after-import');
  const old = (await db.reviewItems.get('grammar-04-01'))!;
  assert.deepEqual([old.correctCount, old.incorrectCount, old.fsrsCard.reps, old.dueAt.getTime()], [before.correctCount, before.incorrectCount, before.fsrsCard.reps, before.dueAt.getTime()]);
  const fresh = (await db.reviewItems.get('grammar-04-02'))!;
  assert.equal(fresh.lesson, 4);
  assert.equal(fresh.correctCount + fresh.incorrectCount, 3);
  assert.equal(await db.answerHistory.count(), 6);
});

test('đồng bộ kéo về bản ghi cũ grammar-04-01 chỉ ghi đè đúng mục đó, mục mới grammar-04-02 không đổi', async (t) => {
  await db.open();
  t.after(async () => { await db.delete(); });
  const g = globalThis as Record<string, unknown>;
  const store = new Map<string, string>();
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const env = { ...process.env };
  g.window = {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  g.document = { visibilityState: 'hidden', addEventListener: () => {}, removeEventListener: () => {} };
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://x.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'key';
  t.after(() => {
    setSyncClientFactoryForTest(null);
    delete g.window;
    delete g.document;
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor);
    process.env = env;
  });

  await save(lesson4.slice(0, 2), [true, true], 'local');
  const local = (await db.reviewItems.get('grammar-04-02'))!;
  const remoteCard = { due: '2026-12-20T00:00:00.000Z', stability: 5, difficulty: 5, reps: 9, lapses: 1, state: 2, scheduled_days: 5, elapsed_days: 1 };
  const remoteRows = [{
    target_id: 'grammar-04-01', target_type: 'grammar', lesson: 4, incorrect_count: 2, correct_count: 7,
    due_at: remoteCard.due, fsrs_card: remoteCard, updated_at: '2999-01-01T00:00:00.000Z',
  }, {
    target_id: 'conj-masen', target_type: 'grammar', lesson: 4, incorrect_count: 0, correct_count: 1,
    due_at: remoteCard.due, fsrs_card: remoteCard, updated_at: '2999-01-01T00:00:00.000Z',
  }];
  const query = (rows: unknown[]) => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'order', 'limit', 'gt', 'gte']) q[m] = () => q;
    q.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok, bad);
    return q;
  };
  setSyncClientFactoryForTest(() => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }), getSession: async () => ({ data: { session: null }, error: null }), signOut: async () => ({ error: null }) },
    from: (table: string) => query(table === 'review_items' ? remoteRows : []),
    rpc: async () => ({ data: { status: 'ok' }, error: null }),
  }) as never);

  await triggerSync();
  const pulled = (await db.reviewItems.get('grammar-04-01'))!;
  assert.equal(pulled.correctCount, 7);
  assert.equal(await db.reviewItems.get('conj-masen'), undefined);
  const kept = (await db.reviewItems.get('grammar-04-02'))!;
  assert.deepEqual([kept.correctCount, kept.incorrectCount, kept.fsrsCard.reps, kept.dueAt.getTime(), kept.lesson], [local.correctCount, local.incorrectCount, local.fsrsCard.reps, local.dueAt.getTime(), 4]);
});

test('bản sao lưu có mục conj-* bị loại khi nhập', async (t) => {
  await db.open();
  t.after(async () => { await db.delete(); });
  await save(lesson4.slice(0, 1), [true], 'seed');
  const [item] = await db.reviewItems.toArray();
  assert.ok(validateReviewItem(JSON.parse(JSON.stringify(item))));
  assert.equal(validateReviewItem({ ...JSON.parse(JSON.stringify(item)), targetId: 'conj-masen' }), null);
});
