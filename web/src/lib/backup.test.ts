import 'fake-indexeddb/auto';
import { test } from 'node:test';
import Dexie from 'dexie';
import { AppDatabase, db } from './db.ts';
import {
  createRoadmapStore, readRoadmapHistories, replaceRoadmap, roadmapTables, validateRoadmapBackup,
} from './roadmap-store.ts';
import { createFixture } from './roadmap-fixtures.ts';
import type { ChangeSignal, History } from './roadmap-contract.ts';
import assert from 'node:assert/strict';
import {
  parseAndValidateImport,
  mergeReviewItems,
  mergePracticeSessions,
  validateReviewItem,
  isReplacePayload,
  validateWritingCard,
  mergeWritingCards,
  createExportData,
  executeImport,
  executeWipeAllData,
  type ParsedImportData,
} from './backup.ts';
import type { ReviewItem, PracticeSession, WritingCard } from '../types/index.ts';
import { createDictationSession, answerDictation } from './dictation-session.ts';
import { applyTranslationAction, createTranslationSession } from './translation-session.ts';
import { applyReadingAction, createReadingSession } from './reading-session.ts';
import { makeDialogueFixture } from './reading.test-helpers.ts';
import { createLessonDictationSession } from './dictation-session.ts';
import { createLessonTranslationSession } from './translation-session.ts';
import { readingForLesson } from './lesson-set.ts';
import { DEFAULT_READING_FILTER } from './reading.ts';

const createMockReviewItem = (overrides?: Partial<ReviewItem>): ReviewItem => ({
  targetId: 'vocab-1-1',
  targetType: 'vocab',
  lesson: 1,
  incorrectCount: 0,
  correctCount: 2,
  dueAt: new Date('2026-09-25T00:00:00.000Z'),
  updatedAt: '2026-09-22T10:00:00.000Z',
  createdAt: '2026-09-20T10:00:00.000Z',
  recentElapsedMs: [1500, 2000],
  fsrsCard: {
    due: new Date('2026-09-25T00:00:00.000Z'),
    stability: 2,
    difficulty: 4,
    elapsed_days: 1,
    scheduled_days: 3,
    reps: 2,
    lapses: 0,
    state: 2,
    last_review: new Date('2026-09-22T10:00:00.000Z'),
    learning_steps: 0,
  } as unknown as ReviewItem['fsrsCard'],
  ...overrides,
});

const createMockSession = (overrides?: Partial<PracticeSession>): PracticeSession => ({
  id: 'sess-1',
  selectedLessons: [1],
  exerciseTypes: ['mc'],
  totalQuestions: 10,
  correctCount: 9,
  accuracyRate: 0.9,
  durationSeconds: 120,
  createdAt: '2026-09-22T10:00:00.000Z',
  ...overrides,
});

test('parseAndValidateImport: từ chối JSON không hợp lệ', () => {
  const res = parseAndValidateImport('not-a-json', 'corrupt.json');
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.code, 'INVALID_JSON');
  }
});

test('parseAndValidateImport: từ chối file không đúng app hoặc schemaVersion mới hơn', () => {
  const notApp = JSON.stringify({ app: 'other-app', schemaVersion: 1 });
  const res1 = parseAndValidateImport(notApp);
  assert.equal(res1.ok, false);
  if (!res1.ok) assert.equal(res1.code, 'NOT_AN_APP_FILE');

  const futureVer = JSON.stringify({ app: 'minna-n5', schemaVersion: 99 });
  const res2 = parseAndValidateImport(futureVer);
  assert.equal(res2.ok, false);
  if (!res2.ok) assert.equal(res2.code, 'UNSUPPORTED_VERSION');
});

test('parseAndValidateImport: nạp thành công và chuyển dueAt string thành Date', () => {
  const valid = {
    schemaVersion: 1,
    app: 'minna-n5',
    exportedAt: '2026-09-22T11:00:00.000Z',
    reviewItems: [createMockReviewItem()],
    practiceSessions: [createMockSession()],
  };

  const res = parseAndValidateImport(JSON.stringify(valid), 'tien-do.json');
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.reviewItems.length, 1);
    assert.ok(res.data.reviewItems[0].dueAt instanceof Date);
    assert.equal(res.data.reviewItems[0].dueAt.toISOString(), '2026-09-25T00:00:00.000Z');
    assert.ok(res.data.reviewItems[0].fsrsCard.due instanceof Date);
    assert.equal(res.data.practiceSessions.length, 1);
  }
});

test('parseAndValidateImport: bỏ qua bản ghi hỏng và đếm số bỏ qua', () => {
  const mixed = {
    schemaVersion: 1,
    app: 'minna-n5',
    reviewItems: [
      createMockReviewItem({ targetId: 'valid-1' }),
      { targetId: '', targetType: 'invalid-type' }, // Hỏng
      { targetId: 'corrupt-2', dueAt: 'not-a-date' }, // Hỏng
      createMockReviewItem({ targetId: 'valid-2' }),
    ],
    practiceSessions: [
      createMockSession({ id: 'sess-1' }),
      { id: '' }, // Hỏng
    ],
  };

  const res = parseAndValidateImport(JSON.stringify(mixed));
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.reviewItems.length, 2);
    assert.equal(res.data.skippedReviewItemsCount, 2);
    assert.equal(res.data.practiceSessions.length, 1);
    assert.equal(res.data.skippedSessionsCount, 1);
  }
});

test('validateReviewItem: từ chối targetType không hợp lệ hoặc thiếu fsrsCard', () => {
  assert.equal(validateReviewItem(null), null);
  assert.equal(validateReviewItem({ targetId: '1', targetType: 'unknown' }), null);
  assert.equal(validateReviewItem({ targetId: '1', targetType: 'vocab', fsrsCard: null }), null);
});

test('mergeReviewItems: mục trùng targetId thì bản có updatedAt mới hơn sẽ thắng', () => {
  const existing: ReviewItem[] = [
    createMockReviewItem({
      targetId: 'vocab-1',
      correctCount: 1,
      updatedAt: '2026-09-20T10:00:00.000Z',
    }),
    createMockReviewItem({
      targetId: 'vocab-2',
      correctCount: 5,
      updatedAt: '2026-09-22T10:00:00.000Z',
    }),
  ];

  const incoming: ReviewItem[] = [
    // vocab-1 mới hơn existing -> lấy incoming
    createMockReviewItem({
      targetId: 'vocab-1',
      correctCount: 3,
      updatedAt: '2026-09-21T10:00:00.000Z',
    }),
    // vocab-2 cũ hơn existing -> giữ existing
    createMockReviewItem({
      targetId: 'vocab-2',
      correctCount: 2,
      updatedAt: '2026-09-21T10:00:00.000Z',
    }),
    // vocab-3 mới hoàn toàn -> thêm vào
    createMockReviewItem({
      targetId: 'vocab-3',
      correctCount: 4,
      updatedAt: '2026-09-22T11:00:00.000Z',
    }),
  ];

  const merged = mergeReviewItems(existing, incoming);
  assert.equal(merged.length, 3);

  const v1 = merged.find((i) => i.targetId === 'vocab-1');
  assert.equal(v1?.correctCount, 3);

  const v2 = merged.find((i) => i.targetId === 'vocab-2');
  assert.equal(v2?.correctCount, 5);

  const v3 = merged.find((i) => i.targetId === 'vocab-3');
  assert.equal(v3?.correctCount, 4);
});

test('mergePracticeSessions: khử trùng lặp theo session id', () => {
  const existing: PracticeSession[] = [createMockSession({ id: 's1', correctCount: 8 })];
  const incoming: PracticeSession[] = [
    createMockSession({ id: 's1', correctCount: 9 }),
    createMockSession({ id: 's2', correctCount: 10 }),
  ];

  const merged = mergePracticeSessions(existing, incoming);
  assert.equal(merged.length, 2);
});

test('isReplacePayload: máy chưa liên kết tài khoản không bao giờ gửi replaced', () => {
  assert.equal(isReplacePayload('replace', null), false);
  assert.equal(isReplacePayload('replace', 'user-1'), true);
  assert.equal(isReplacePayload('merge', 'user-1'), false);
});

const createMockWritingCard = (overrides?: Partial<WritingCard>): WritingCard => ({
  char: 'あ',
  fsrsCard: createMockReviewItem().fsrsCard,
  dueAt: new Date('2026-09-25T00:00:00.000Z'),
  correctCount: 2,
  incorrectCount: 1,
  lastFailedAt: '2026-09-21T00:00:00.000Z',
  createdAt: '2026-09-20T00:00:00.000Z',
  updatedAt: '2026-09-22T00:00:00.000Z',
  ...overrides,
});

test('validateWritingCard: restores dates and applies the review timestamp fallbacks', () => {
  const raw = createMockWritingCard();
  const restored = validateWritingCard(JSON.parse(JSON.stringify(raw)));
  assert.deepEqual(restored, raw);
  assert.ok(restored?.fsrsCard.last_review instanceof Date);
  const fallback = validateWritingCard({ ...raw, createdAt: null, updatedAt: 'invalid', lastFailedAt: 'invalid' });
  assert.ok(fallback);
  assert.ok(!Number.isNaN(Date.parse(fallback.updatedAt)));
  assert.equal(fallback.createdAt, fallback.updatedAt);
  assert.equal(fallback.lastFailedAt, undefined);
});

test('validateWritingCard: rejects invalid characters, counts, dates and FSRS cards', () => {
  const valid = createMockWritingCard();
  for (const invalid of [null, {},
    { ...valid, char: '' }, { ...valid, char: 'あい' },
    { ...valid, correctCount: -1 }, { ...valid, incorrectCount: -1 },
    { ...valid, correctCount: NaN }, { ...valid, incorrectCount: Infinity },
    { ...valid, dueAt: 'invalid' }, { ...valid, fsrsCard: undefined },
    { ...valid, fsrsCard: { ...valid.fsrsCard, due: 'invalid' } },
  ]) assert.equal(validateWritingCard(invalid), null);
});

test('parseAndValidateImport: accepts writing-only data, skips bad cards and restores dates', () => {
  const res = parseAndValidateImport(JSON.stringify({
    schemaVersion: 1, app: 'minna-n5', writingCards: [createMockWritingCard(), { char: '' }],
  }));
  assert.ok(res.ok);
  assert.equal(res.data.writingCards?.length, 1);
  assert.equal(res.data.skippedWritingCardsCount, 1);
  assert.deepEqual(res.data.writingCards?.[0], createMockWritingCard());
  assert.deepEqual(res.data.reviewItems, []);
  assert.deepEqual(res.data.practiceSessions, []);
});

test('parseAndValidateImport: old backups omit writingCards; explicit empty arrays stay present', () => {
  const old = { schemaVersion: 1, app: 'minna-n5', reviewItems: [createMockReviewItem()] };
  const res = parseAndValidateImport(JSON.stringify(old));
  assert.ok(res.ok);
  assert.equal(res.data.writingCards, undefined);
  assert.equal(Object.hasOwn(res.data, 'writingCards'), false);
  assert.equal(res.data.skippedWritingCardsCount, 0);
  const empty = parseAndValidateImport(JSON.stringify({ ...old, writingCards: [] }));
  assert.ok(empty.ok);
  assert.deepEqual(empty.data.writingCards, []);
  const invalid = parseAndValidateImport(JSON.stringify({ schemaVersion: 1, app: 'minna-n5', writingCards: [{}] }));
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.code, 'NO_VALID_DATA');
});

test('parseAndValidateImport: non-array writingCards are omitted', () => {
  for (const writingCards of [null, {}, 'invalid']) {
    const res = parseAndValidateImport(JSON.stringify({
      schemaVersion: 1, app: 'minna-n5', reviewItems: [createMockReviewItem()], writingCards,
    }));
    assert.ok(res.ok);
    assert.equal(res.data.writingCards, undefined);
    assert.equal(res.data.skippedWritingCardsCount, 0);
  }
});

test('parseAndValidateImport: all-invalid writing cards are omitted without losing the skipped count', () => {
  const res = parseAndValidateImport(JSON.stringify({
    schemaVersion: 1, app: 'minna-n5', reviewItems: [createMockReviewItem()],
    writingCards: [{ char: '' }, { char: 'あい' }],
  }));
  assert.ok(res.ok);
  assert.equal(res.data.writingCards, undefined);
  assert.equal(res.data.skippedWritingCardsCount, 2);
  assert.equal(res.data.reviewItems.length, 1);
});

test('mergeWritingCards: newer or equal incoming wins; older incoming loses; new characters added', () => {
  const existing = [createMockWritingCard(), createMockWritingCard({ char: 'い' }), createMockWritingCard({ char: 'う' })];
  const incoming = [
    createMockWritingCard({ updatedAt: '2026-09-23T00:00:00.000Z', correctCount: 3 }),
    createMockWritingCard({ char: 'い', updatedAt: '2026-09-21T00:00:00.000Z', correctCount: 4 }),
    createMockWritingCard({ char: 'う', correctCount: 5 }),
    createMockWritingCard({ char: 'え' }),
  ];
  const merged = mergeWritingCards(existing, incoming);
  assert.deepEqual(merged.map((card) => [card.char, card.correctCount]), [['あ', 3], ['い', 2], ['う', 5], ['え', 2]]);
  assert.equal(existing[0].correctCount, 2);
});

test('createExportData: includes writing cards and keeps schemaVersion 1', async (t) => {
  const writing = [createMockWritingCard()];
  t.mock.method(db.reviewItems, 'toArray', async () => []);
  t.mock.method(db.practiceSessions, 'toArray', async () => []);
  t.mock.method(db.writingCards, 'toArray', async () => writing);
  t.mock.method(db.dictationSessions, 'toArray', async () => []);
  t.mock.method(db.translationSessions, 'toArray', async () => []);
  t.mock.method(db.comprehensionSessions, 'toArray', async () => []);
  t.mock.method(db.readingSessions, 'toArray', async () => []);
  t.mock.method(db.answerHistory, 'toArray', async () => []);
  t.mock.method(db.bookmarks, 'toArray', async () => []);
  const data = await createExportData();
  assert.equal(data.schemaVersion, 1);
  assert.deepEqual(data.writingCards, writing);
  const parsed = parseAndValidateImport(JSON.stringify(data));
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.data.writingCards, writing);
});

for (const mode of ['replace', 'merge'] as const) {
  for (const kind of ['old', 'empty', 'cards'] as const) {
    test(`executeImport: ${mode} ${kind} backup respects writing field presence and sync isolation`, async (t) => {
      const existing = [createMockWritingCard(), createMockWritingCard({ char: 'い' })];
      const incoming = kind === 'cards' ? [createMockWritingCard({ correctCount: 3, updatedAt: '2026-09-23T00:00:00.000Z' })] : [];
      const data: ParsedImportData = {
        fileName: 'test.json', schemaVersion: 1, app: 'minna-n5', exportedAt: '2026-09-23T00:00:00.000Z',
        reviewItems: [], practiceSessions: [], skippedReviewItemsCount: 0, skippedSessionsCount: 0,
        skippedWritingCardsCount: 0, ...(kind === 'old' ? {} : { writingCards: incoming }),
      };
      t.mock.method(db, 'transaction', async (access: unknown, tables: unknown, run: () => Promise<unknown>) => {
        assert.equal(access, 'rw');
        assert.deepEqual(tables, [db.reviewItems, db.practiceSessions, db.pendingSync, db.writingCards, db.dictationSessions, db.translationSessions, db.comprehensionSessions, db.readingSessions, db.answerHistory, db.lessonSetResults, db.bookmarks, ...roadmapTables(db)]);
        return run();
      });
      for (const table of [db.reviewItems, db.practiceSessions, db.lessonSetResults]) {
        t.mock.method(table, 'clear', async () => {});
        t.mock.method(table, 'toArray', async () => []);
        t.mock.method(table, 'bulkPut', async () => '');
      }
      const read = t.mock.method(db.writingCards, 'toArray', async () => existing);
      const clear = t.mock.method(db.writingCards, 'clear', async () => {});
      const put = t.mock.method(db.writingCards, 'bulkPut', async () => '');
      const sync = t.mock.method(db.pendingSync, 'add', async () => 'sync');
      const result = await executeImport(data, mode);
      if (kind === 'old') {
        assert.equal(read.mock.callCount(), 0);
        assert.equal(clear.mock.callCount(), 0);
        assert.equal(put.mock.callCount(), 0);
        assert.equal(result.writingCount, 0);
      } else {
        const expected = mode === 'replace' ? incoming : mergeWritingCards(existing, incoming);
        assert.equal(clear.mock.callCount(), mode === 'replace' ? 1 : 0);
        assert.equal(read.mock.callCount(), mode === 'merge' ? 1 : 0);
        assert.deepEqual(put.mock.calls[0].arguments, [expected]);
        assert.equal(result.writingCount, expected.length);
      }
      assert.equal(sync.mock.callCount(), 1);
      const syncRecord = sync.mock.calls[0].arguments[0];
      assert.ok(syncRecord);
      assert.deepEqual(syncRecord.payload,
        { v: 1, kind: 'import', reviewItems: [], sessions: [], replaced: false });
    });
  }
}

test('executeWipeAllData: clears writing cards in the same transaction as other learning tables', async (t) => {
  const tables = [db.reviewItems, db.practiceSessions, db.pendingSync, db.writingCards, db.dictationSessions, db.translationSessions, db.comprehensionSessions, db.readingSessions, db.answerHistory, db.lessonSetResults, db.bookmarks, ...roadmapTables(db)];
  let inside = false;
  t.mock.method(db, 'transaction', async (access: unknown, actual: unknown, run: () => Promise<void>) => {
    assert.equal(access, 'rw'); assert.deepEqual(actual, tables);
    inside = true; await run(); inside = false;
  });
  const clears = tables.map((table) => t.mock.method(table, 'clear', async () => { assert.ok(inside); }));
  await executeWipeAllData();
  for (const clear of clears) assert.equal(clear.mock.callCount(), 1);
});

for (const mode of ['merge', 'replace'] as const) {
  test(`lessonSetResults: nhập ${mode} ${mode === 'replace' ? 'xóa' : 'giữ'} bản chụp điểm từ máy chủ`, async (t) => {
    t.mock.method(db, 'transaction', async (_access: unknown, _tables: unknown, run: () => Promise<unknown>) => run());
    for (const table of [db.reviewItems, db.practiceSessions]) {
      t.mock.method(table, 'clear', async () => {});
      t.mock.method(table, 'toArray', async () => []);
      t.mock.method(table, 'bulkPut', async () => '');
    }
    t.mock.method(db.pendingSync, 'add', async () => 'sync');
    const clear = t.mock.method(db.lessonSetResults, 'clear', async () => {});
    const data: ParsedImportData = {
      fileName: 'test.json', schemaVersion: 1, app: 'minna-n5', exportedAt: '2026-11-01T00:00:00.000Z',
      reviewItems: [], practiceSessions: [], skippedReviewItemsCount: 0, skippedSessionsCount: 0, skippedWritingCardsCount: 0,
    };
    await executeImport(data, mode);
    assert.equal(clear.mock.callCount(), mode === 'replace' ? 1 : 0);
  });
}

test('dictation backup roundtrip rejects corrupt snapshots and does not erase all-invalid data', () => {
  const session = createDictationSession('2026-10-27', 10);
  const payload = { app: 'minna-n5', schemaVersion: 1, dictationSessions: [session] };
  const parsed = parseAndValidateImport(JSON.stringify(payload));
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.data.dictationSessions, [session]);
  const corrupted = { ...session, answers: [{ value: '', correct: true }] };
  const mixed = parseAndValidateImport(JSON.stringify({ ...payload, reviewItems: [createMockReviewItem()], dictationSessions: [corrupted] }));
  assert.ok(mixed.ok);
  assert.equal(mixed.data.dictationSessions, undefined);
  assert.equal(mixed.data.skippedDictationSessionsCount, 1);
});

for (const mode of ['merge', 'replace'] as const) {
  test(`dictation ${mode} import stays local and old backup preserves sessions`, async (t) => {
    const base = createDictationSession('2026-10-27', 10);
    const progressed = answerDictation(base, 0, base.sentences[0].kana);
    t.mock.method(db, 'transaction', async (_access: unknown, _tables: unknown, run: () => Promise<unknown>) => run());
    for (const table of [db.reviewItems, db.practiceSessions, db.writingCards, db.lessonSetResults]) {
      t.mock.method(table, 'clear', async () => {});
      t.mock.method(table, 'toArray', async () => []);
      t.mock.method(table, 'bulkPut', async () => '');
    }
    const sync = t.mock.method(db.pendingSync, 'add', async () => 'sync');
    t.mock.method(db.dictationSessions, 'toArray', async () => [base]);
    const clear = t.mock.method(db.dictationSessions, 'clear', async () => {});
    const put = t.mock.method(db.dictationSessions, 'bulkPut', async () => '');
    const data: ParsedImportData = { fileName: 'test.json', schemaVersion: 1, app: 'minna-n5', exportedAt: new Date().toISOString(), reviewItems: [], practiceSessions: [], skippedReviewItemsCount: 0, skippedSessionsCount: 0, skippedWritingCardsCount: 0 };
    await executeImport(data, mode);
    assert.equal(put.mock.callCount(), 0);
    assert.equal(clear.mock.callCount(), 0);
    const result = await executeImport({ ...data, dictationSessions: [progressed] }, mode);
    assert.deepEqual(put.mock.calls[0].arguments[0], [progressed]);
    assert.equal(clear.mock.callCount(), mode === 'replace' ? 1 : 0);
    assert.equal(result.dictationCount, 1);
    const record = sync.mock.calls[1].arguments[0] as { payload: Record<string, unknown> };
    assert.equal('dictationSessions' in record.payload, false);
  });
}

test('translation backup roundtrip keeps self-confirmed answers, rejects forged automatic ones, and old backups stay readable', () => {
  const base = createTranslationSession(1, 'jp-vi', 5);
  const reviewing = applyTranslationAction(base, 0, { type: 'answer', value: 'không phải câu mẫu' });
  const confirmed = applyTranslationAction(reviewing, 0, { type: 'confirm', correct: true });
  const payload = { app: 'minna-n5', schemaVersion: 1, translationSessions: [confirmed] };
  const parsed = parseAndValidateImport(JSON.stringify(payload));
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.data.translationSessions, [confirmed]);
  assert.equal(parsed.data.skippedTranslationSessionsCount, 0);

  const forged = { ...confirmed, answers: [{ ...confirmed.answers[0], source: 'automatic' }] };
  const mixed = parseAndValidateImport(JSON.stringify({ ...payload, reviewItems: [createMockReviewItem()], translationSessions: [forged] }));
  assert.ok(mixed.ok);
  assert.equal(mixed.data.translationSessions, undefined);
  assert.equal(mixed.data.skippedTranslationSessionsCount, 1);

  const old = parseAndValidateImport(JSON.stringify({ app: 'minna-n5', schemaVersion: 1, reviewItems: [createMockReviewItem()] }));
  assert.ok(old.ok);
  assert.equal(old.data.translationSessions, undefined);
});

for (const mode of ['merge', 'replace'] as const) {
  test(`translation ${mode} import never erases local sessions when the backup has none`, async (t) => {
    const base = createTranslationSession(1, 'vi-jp', 5);
    const progressed = applyTranslationAction(base, 0, { type: 'unknown' });
    t.mock.method(db, 'transaction', async (_access: unknown, _tables: unknown, run: () => Promise<unknown>) => run());
    for (const table of [db.reviewItems, db.practiceSessions, db.writingCards, db.dictationSessions, db.lessonSetResults]) {
      t.mock.method(table, 'clear', async () => {});
      t.mock.method(table, 'toArray', async () => []);
      t.mock.method(table, 'bulkPut', async () => '');
    }
    t.mock.method(db.pendingSync, 'add', async () => 'sync');
    t.mock.method(db.translationSessions, 'toArray', async () => [base]);
    const clear = t.mock.method(db.translationSessions, 'clear', async () => {});
    const put = t.mock.method(db.translationSessions, 'bulkPut', async () => '');
    const data: ParsedImportData = { fileName: 'test.json', schemaVersion: 1, app: 'minna-n5', exportedAt: new Date().toISOString(), reviewItems: [], practiceSessions: [], skippedReviewItemsCount: 0, skippedSessionsCount: 0, skippedWritingCardsCount: 0 };
    await executeImport(data, mode);
    assert.equal(put.mock.callCount(), 0);
    assert.equal(clear.mock.callCount(), 0);
    const result = await executeImport({ ...data, translationSessions: [progressed] }, mode);
    assert.deepEqual(put.mock.calls[0].arguments[0], [progressed]);
    assert.equal(clear.mock.callCount(), mode === 'replace' ? 1 : 0);
    assert.equal(result.translationCount, 1);
  });
}

test('wipe clears translation sessions and the saved translation config', async (t) => {
  const clear = t.mock.method(db.translationSessions, 'clear', async () => {});
  t.mock.method(db.comprehensionSessions, 'clear', async () => {});
  t.mock.method(db.answerHistory, 'clear', async () => {});
  const readingClear = t.mock.method(db.readingSessions, 'clear', async () => {});
  for (const table of [db.reviewItems, db.practiceSessions, db.pendingSync, db.writingCards, db.dictationSessions, db.lessonSetResults, db.bookmarks]) t.mock.method(table, 'clear', async () => {});
  t.mock.method(db, 'transaction', async (_access: unknown, _tables: unknown, run: () => Promise<void>) => run());
  const removed: string[] = [];
  const windowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { value: { localStorage: { removeItem: (key: string) => removed.push(key), getItem: () => null, setItem: () => {} } }, configurable: true });
  try { await executeWipeAllData(); }
  finally { if (windowDesc) Object.defineProperty(globalThis, 'window', windowDesc); else delete (globalThis as { window?: unknown }).window; }
  assert.equal(clear.mock.callCount(), 1);
  assert.equal(readingClear.mock.callCount(), 1);
  assert.ok(removed.includes('jp:translation-config'));
  assert.ok(removed.includes('jp:reading-scope'));
  assert.ok(removed.includes('jp:reading-display'));
});

const readingFixture = await makeDialogueFixture();
const readingScope = { lesson: 10, minCoverage: 90, maxNewGrammar: 1 };
const startedReading = () => createReadingSession(readingFixture, readingScope);
const progressedReading = () => {
  const s = startedReading();
  const picked = applyReadingAction(s, { type: 'select', optionId: 'a' }, { revision: 0, questionIndex: 0 }).session;
  return applyReadingAction(picked, { type: 'submit' }, { revision: 1, questionIndex: 0 }).session;
};

test('reading backup roundtrip: xuất có readingSessions, backup cũ thiếu trường vẫn đọc được, bản lỗi bị đếm', async (t) => {
  const session = progressedReading();
  t.mock.method(db.reviewItems, 'toArray', async () => [createMockReviewItem()]);
  t.mock.method(db.practiceSessions, 'toArray', async () => []);
  t.mock.method(db.writingCards, 'toArray', async () => []);
  t.mock.method(db.dictationSessions, 'toArray', async () => []);
  t.mock.method(db.translationSessions, 'toArray', async () => []);
  t.mock.method(db.comprehensionSessions, 'toArray', async () => []);
  t.mock.method(db.readingSessions, 'toArray', async () => [session]);
  t.mock.method(db.answerHistory, 'toArray', async () => []);
  t.mock.method(db.bookmarks, 'toArray', async () => []);
  const exported = await createExportData();
  assert.deepEqual(exported.readingSessions, [session]);
  const parsed = parseAndValidateImport(JSON.stringify(exported));
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.data.readingSessions, [session]);
  assert.equal(parsed.data.skippedReadingSessionsCount, 0);

  const forged = { ...session, answers: [{ questionId: 'q1', selectedOptionId: 'khong-co' }] };
  const mixed = parseAndValidateImport(JSON.stringify({ ...exported, readingSessions: [session, forged] }));
  assert.ok(mixed.ok);
  assert.deepEqual(mixed.data.readingSessions, [session]);
  assert.equal(mixed.data.skippedReadingSessionsCount, 1);

  const badGlossary = { ...session, passage: { ...session.passage, glossary: [{ ...session.passage.glossary[0]!, exampleJp: { bad: true } }, ...session.passage.glossary.slice(1)] } };
  const typed = parseAndValidateImport(JSON.stringify({ ...exported, readingSessions: [session, badGlossary] }));
  assert.ok(typed.ok);
  assert.deepEqual([typed.data.readingSessions, typed.data.skippedReadingSessionsCount], [[session], 1]);

  const allBad = parseAndValidateImport(JSON.stringify({ ...exported, readingSessions: [forged] }));
  assert.ok(allBad.ok);
  assert.equal(allBad.data.readingSessions, undefined, 'toàn bản ghi lỗi không được hiểu là yêu cầu xóa');
  assert.equal(allBad.data.skippedReadingSessionsCount, 1);

  const old = parseAndValidateImport(JSON.stringify({ app: 'minna-n5', schemaVersion: 1, reviewItems: [createMockReviewItem()] }));
  assert.ok(old.ok);
  assert.equal(old.data.readingSessions, undefined);
  const empty = parseAndValidateImport(JSON.stringify({ app: 'minna-n5', schemaVersion: 1, reviewItems: [createMockReviewItem()], readingSessions: [] }));
  assert.ok(empty.ok);
  assert.deepEqual(empty.data.readingSessions, []);

  // Mảng đọc rỗng là ý định xóa; thiếu trường, sai kiểu hoặc toàn bản ghi lỗi vẫn là không có dữ liệu.
  const bare = { app: 'minna-n5', schemaVersion: 1, reviewItems: [], practiceSessions: [] };
  assert.ok(parseAndValidateImport(JSON.stringify({ ...bare, readingSessions: [] })).ok);
  for (const readingSessions of [undefined, null, {}, 'x', [forged]]) {
    const r = parseAndValidateImport(JSON.stringify({ ...bare, readingSessions }));
    assert.ok(!r.ok && r.code === 'NO_VALID_DATA');
  }
});

for (const mode of ['merge', 'replace'] as const) {
  test(`reading ${mode} import: backup cũ không động vào bảng đọc, mảng rỗng chỉ xóa khi replace`, async (t) => {
    const local = progressedReading();
    t.mock.method(db, 'transaction', async (_access: unknown, _tables: unknown, run: () => Promise<unknown>) => run());
    for (const table of [db.reviewItems, db.practiceSessions, db.writingCards, db.dictationSessions, db.translationSessions, db.lessonSetResults]) {
      t.mock.method(table, 'clear', async () => {});
      t.mock.method(table, 'toArray', async () => []);
      t.mock.method(table, 'bulkPut', async () => '');
    }
    t.mock.method(db.pendingSync, 'add', async () => 'sync');
    t.mock.method(db.readingSessions, 'toArray', async () => [local]);
    const clear = t.mock.method(db.readingSessions, 'clear', async () => {});
    const put = t.mock.method(db.readingSessions, 'bulkPut', async () => '');
    const data: ParsedImportData = { fileName: 'test.json', schemaVersion: 1, app: 'minna-n5', exportedAt: new Date().toISOString(), reviewItems: [], practiceSessions: [], skippedReviewItemsCount: 0, skippedSessionsCount: 0, skippedWritingCardsCount: 0 };

    await executeImport(data, mode);
    assert.equal(put.mock.callCount() + clear.mock.callCount(), 0);

    await executeImport({ ...data, readingSessions: [] }, mode);
    assert.equal(clear.mock.callCount(), mode === 'replace' ? 1 : 0);

    // Backup chỉ còn mảng đọc rỗng (mọi bảng khác rỗng) vẫn phải qua bước parse rồi xóa bảng khi replace.
    const emptyOnly = parseAndValidateImport(JSON.stringify({ app: 'minna-n5', schemaVersion: 1, readingSessions: [], reviewItems: [], practiceSessions: [] }));
    assert.ok(emptyOnly.ok);
    clear.mock.resetCalls();
    await executeImport(emptyOnly.data, mode);
    assert.equal(clear.mock.callCount(), mode === 'replace' ? 1 : 0);

    // Cùng ID với local nhưng bản chụp khác: merge giữ local và báo trùng; replace thay hẳn.
    const sameId = { ...local, passage: { ...local.passage, titleVi: 'khác' } };
    const fresh = { ...startedReading(), id: 'khac-id' };
    put.mock.resetCalls();
    const result = await executeImport({ ...data, readingSessions: [sameId, fresh] }, mode);
    if (mode === 'merge') {
      assert.deepEqual(put.mock.calls[0]!.arguments[0], [fresh]);
      assert.deepEqual([result.readingCount, result.readingDuplicates], [1, 1]);
    } else {
      assert.deepEqual(put.mock.calls[0]!.arguments[0], [sameId, fresh]);
      assert.deepEqual([result.readingCount, result.readingDuplicates], [2, 0]);
    }
  });
}

test('backup roundtrip giữ lessonSet của phiên luyện tập, nghe, dịch và đọc; lessonSet hỏng chỉ bị bỏ khỏi phiên luyện tập', () => {
  const practice = createMockSession({ lessonSet: { lesson: 3, part: 'grammar' } });
  const dictation = createLessonDictationSession(3);
  const translation = createLessonTranslationSession(3);
  const reading = createReadingSession(readingForLesson(3)!, { lesson: 3, ...DEFAULT_READING_FILTER }, new Date(), { lesson: 3, part: 'reading' });
  const payload = { app: 'minna-n5', schemaVersion: 1, practiceSessions: [practice], dictationSessions: [dictation], translationSessions: [translation], readingSessions: [reading] };
  const parsed = parseAndValidateImport(JSON.stringify(payload));
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.data.practiceSessions, [practice]);
  assert.deepEqual(parsed.data.dictationSessions, [dictation]);
  assert.deepEqual(parsed.data.translationSessions, [translation]);
  assert.deepEqual(parsed.data.readingSessions, [reading]);

  const broken = parseAndValidateImport(JSON.stringify({ ...payload, practiceSessions: [{ ...practice, lessonSet: { lesson: 99, part: 'x' } }] }));
  assert.ok(broken.ok);
  assert.equal(broken.data.practiceSessions.length, 1);
  assert.equal(broken.data.practiceSessions[0]!.lessonSet, undefined);
});

test('bookmarks backup: giữ bản hợp lệ, đếm bản lỗi, bỏ qua nếu toàn bộ lỗi và chấp nhận mảng rỗng', () => {
  const valid = { id: 'vocab:v1', kind: 'vocab', targetId: 'v1', lesson: 1, createdAt: '2026-12-01T10:00:00.000Z' };
  const invalid = { id: 'bad', kind: 'unknown', targetId: '', lesson: 99, createdAt: 'bad' };
  const base = { app: 'minna-n5', schemaVersion: 1, reviewItems: [], practiceSessions: [] };

  const mixed = parseAndValidateImport(JSON.stringify({ ...base, bookmarks: [valid, invalid] }));
  assert.ok(mixed.ok);
  assert.deepEqual(mixed.data.bookmarks, [valid]);
  assert.equal(mixed.data.skippedBookmarksCount, 1);

  const allBad = parseAndValidateImport(JSON.stringify({ ...base, reviewItems: [createMockReviewItem()], bookmarks: [invalid] }));
  assert.ok(allBad.ok);
  assert.equal(allBad.data.bookmarks, undefined);
  assert.equal(allBad.data.skippedBookmarksCount, 1);

  const empty = parseAndValidateImport(JSON.stringify({ ...base, bookmarks: [] }));
  assert.ok(empty.ok);
  assert.deepEqual(empty.data.bookmarks, []);
});

// ---- Lộ trình: sao lưu, khôi phục và xóa dữ liệu qua IndexedDB thật (fake-indexeddb) ----

const wipeTables = () => Promise.all(db.tables.map((table) => table.clear()));
const seedRoadmap = (histories: History[]) => db.transaction('rw', roadmapTables(db), () => replaceRoadmap(histories, db));
// JSON bỏ khóa undefined; so sánh trên bản đã đi qua JSON như file thật.
const viaJson = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
function sampleHistories(): History[] {
  const week = createFixture('week').history!;
  week.enrollment.state = 'ended';
  const late = createFixture('late').history!;
  const first = late.snapshots[0].work[0];
  late.unplaced = [{ ...first, id: `${first.id}:u`, originId: `${first.id}:u`, targetIds: ['vocab-99-01'], completedIds: [], exemptIds: [], successorIds: [], status: 'pending', version: 1 }];
  return viaJson([week, late]);
}
const roadmapListener = () => {
  const seen: ChangeSignal[] = [];
  const stop = createRoadmapStore({ composeDay: () => ({ ok: false, code: 'unavailable' }) }).subscribe((signal) => seen.push(signal));
  return { seen, stop };
};
const roadmapRows = async () => (await Promise.all(roadmapTables(db).map((table) => table.count()))).reduce((a, b) => a + b, 0);
const exportJson = async () => JSON.stringify(await createExportData());
const parsedOf2 = (text: string) => {
  const parsed = parseAndValidateImport(text);
  assert.ok(parsed.ok, JSON.stringify(parsed));
  return parsed.data;
};

test('roadmap backup: xuất → xóa → khôi phục thay thế giữ nguyên lịch sử, không đi vào pendingSync', async () => {
  await wipeTables();
  const histories = sampleHistories();
  await seedRoadmap(histories);
  await db.roadmapRequests.put({ id: 'only-local', signature: 's', result: 1 });
  await db.reviewItems.put(createMockReviewItem());
  const text = await exportJson();
  assert.deepEqual(JSON.parse(text).roadmap, { version: 1, histories });
  assert.ok(!text.includes('only-local'));
  const data = parsedOf2(text);
  assert.deepEqual(data.roadmap, histories);
  assert.equal(data.roadmapIssue, undefined);

  await executeWipeAllData();
  assert.equal(await roadmapRows(), 0);
  const live = roadmapListener();
  const result = await executeImport(data, 'replace');
  live.stop();
  assert.equal(result.roadmapCount, 2);
  assert.deepEqual(await readRoadmapHistories(db), histories);
  assert.equal(await db.roadmapRequests.count(), 0);
  assert.deepEqual(live.seen, [{ reset: true }]);
  const [record] = await db.pendingSync.toArray();
  assert.deepEqual(Object.keys(record.payload as object).sort(), ['kind', 'replaced', 'reviewItems', 'sessions', 'v']);
});

test('roadmap backup: bản cũ không có Lộ trình được cảnh báo và giữ nguyên dữ liệu trên máy', async () => {
  await wipeTables();
  const histories = sampleHistories();
  await seedRoadmap(histories);
  const old = { ...JSON.parse(await exportJson()), reviewItems: [createMockReviewItem()] };
  delete old.roadmap;
  const data = parsedOf2(JSON.stringify(old));
  assert.deepEqual(data.roadmapIssue, { kind: 'absent' });
  assert.equal(data.roadmap, undefined);
  const live = roadmapListener();
  await executeImport(data, 'replace');
  live.stop();
  assert.deepEqual(await readRoadmapHistories(db), histories);
  assert.deepEqual(live.seen, []);
});

const corruptions: [string, (roadmap: { histories: History[] }) => void][] = [
  ['trùng mã việc giữa hai lần tham gia', (r) => { r.histories[1].snapshots[0].work[0].id = r.histories[0].snapshots[0].work[0].id; r.histories[1].snapshots[0].daily.workIds[0] = r.histories[0].snapshots[0].work[0].id; }],
  ['bằng chứng trỏ tới việc không có', (r) => { r.histories[0].evidence[0].workId = 'ghost'; }],
  ['hoàn tác trỏ tới sự kiện không có', (r) => { r.histories[0].evidence[0].reverses = 'ghost'; }],
  ['việc con lặp vòng', (r) => { const [a, b] = r.histories[1].snapshots[0].work; a.successorIds = [b.id]; b.successorIds = [a.id]; }],
  ['hai lần tham gia cùng đang hoạt động', (r) => { r.histories[0].enrollment.state = 'active'; }],
  ['đã làm nằm ngoài mục tiêu', (r) => { r.histories[1].snapshots[0].work[0].completedIds = ['vocab-99-99']; }],
  ['việc gốc không tồn tại', (r) => { r.histories[1].snapshots[0].work[0].originId = 'ghost'; }],
  ['việc lệch ngày đã giao', (r) => { r.histories[1].snapshots[0].work[0].day = '2027-02-02'; }],
  ['đánh giá của lần tham gia khác', (r) => { r.histories[0].assessments[0].enrollmentId = 'fixture-late'; }],
  ['phiên bản việc không hợp lệ', (r) => { r.histories[1].snapshots[0].work[0].version = 0; }],
  ['checklist thiếu items', (r) => { r.histories[0].assessments[0].payload = { complete: true, confirmed: true } as never; }],
  ['đánh giá thi có điểm danh lạ', (r) => { const a = r.histories[0].assessments[0] as { type: string; payload: unknown }; a.type = 'exam'; a.payload = { attendance: 'maybe' }; }],
  ['hoàn tác trỏ sang việc khác', (r) => {
    const h = r.histories[0];
    const [first] = h.evidence;
    const other = h.snapshots[0].work.find((w) => w.id !== first.workId)!;
    h.evidence.push({ id: 'cross', workId: other.id, at: first.at, source: 'undo', reverses: first.id, targetIds: ['outside-target'] });
  }],
  ['hoàn tác cùng sự kiện hai lần', (r) => {
    const h = r.histories[0];
    const [first] = h.evidence;
    for (const id of ['u1', 'u2']) h.evidence.push({ id, workId: first.workId, at: first.at, source: 'undo', reverses: first.id, targetIds: first.targetIds });
  }],
  ['hoàn tác đứng trước sự kiện bị đảo', (r) => {
    const h = r.histories[0];
    const [first] = h.evidence;
    h.evidence.unshift({ id: 'early', workId: first.workId, at: first.at, source: 'undo', reverses: first.id, targetIds: first.targetIds });
  }],
  ['reverses trên nguồn không phải hoàn tác', (r) => { const [a, b] = r.histories[0].evidence; a.reverses = b.id; }],
  ['bằng chứng ngoài tập mục tiêu của việc', (r) => { r.histories[0].evidence[0].targetIds = ['outside-target']; }],
  ['việc chưa xếp trùng mã', (r) => { r.histories[1].unplaced[0].id = r.histories[1].snapshots[0].work[0].id; }],
];
for (const [name, corrupt] of corruptions) {
  test(`roadmap backup hỏng (${name}): bỏ riêng phần Lộ trình, báo lỗi, giữ dữ liệu trên máy`, async () => {
    await wipeTables();
    const local = sampleHistories();
    await seedRoadmap(local);
    const file = { ...JSON.parse(await exportJson()), reviewItems: [createMockReviewItem()] };
    corrupt(file.roadmap);
    const data = parsedOf2(JSON.stringify(file));
    assert.equal(data.roadmapIssue?.kind, 'invalid', name);
    assert.ok(data.roadmapIssue?.detail);
    assert.equal(data.roadmap, undefined);
    await executeImport(data, 'replace');
    assert.deepEqual(await readRoadmapHistories(db), local);
  });
}

test('roadmap backup: định dạng lạ bị từ chối, bản thiếu thời lượng đọc bằng mặc định', () => {
  for (const raw of [null, 5, { version: 2, histories: [] }, { version: 1, histories: {} }, { version: 1, histories: [null] }]) {
    assert.equal(validateRoadmapBackup(raw).ok, false, JSON.stringify(raw));
  }
  const [week] = sampleHistories();
  const old = viaJson(week) as unknown as { enrollment: Record<string, unknown> };
  delete old.enrollment.weekdayMinutes;
  delete old.enrollment.saturdayMinutes;
  const checked = validateRoadmapBackup({ version: 1, histories: [old] });
  assert.ok(checked.ok);
  assert.deepEqual([checked.histories[0].enrollment.weekdayMinutes, checked.histories[0].enrollment.saturdayMinutes], [60, 90]);
});

test('roadmap restore lỗi giữa chừng không làm mất DB: giao dịch hoàn tác cả bảng đã xóa', async (t) => {
  await wipeTables();
  const local = sampleHistories();
  await seedRoadmap(local);
  await db.reviewItems.put(createMockReviewItem({ targetId: 'local-only' }));
  const data = parsedOf2(await exportJson());
  t.mock.method(db.roadmapWork, 'bulkAdd', async () => { throw new Error('QuotaExceededError'); });
  await assert.rejects(executeImport({ ...data, roadmap: [createFixture('normal').history!] }, 'replace'));
  t.mock.restoreAll();
  assert.deepEqual(await readRoadmapHistories(db), local);
  assert.deepEqual((await db.reviewItems.toArray()).map((item) => item.targetId), ['local-only']);
});

test('roadmap backup merge: chỉ thêm lần tham gia không trùng và không tạo lần đang hoạt động thứ hai', async () => {
  await wipeTables();
  const local = sampleHistories();
  await seedRoadmap(local);
  const incoming = viaJson([createFixture('mock').history!, createFixture('normal').history!, local[1]]);
  incoming[0].enrollment.state = 'ended';
  const result = await executeImport({ ...parsedOf2(await exportJson()), roadmap: incoming }, 'merge');
  assert.deepEqual([result.roadmapCount, result.roadmapSkipped], [1, 2]);
  const after = await readRoadmapHistories(db);
  assert.deepEqual(after.map((h) => h.enrollment.id), [...local.map((h) => h.enrollment.id), 'fixture-mock']);
});

test('roadmap wipe: xóa mọi bảng Lộ trình kể cả kết quả yêu cầu và báo reset sau commit', async () => {
  await wipeTables();
  await seedRoadmap(sampleHistories());
  await db.roadmapRequests.put({ id: 'r', signature: 's', result: 1 });
  const live = roadmapListener();
  await executeWipeAllData();
  live.stop();
  assert.equal(await roadmapRows(), 0);
  assert.deepEqual(live.seen, [{ reset: true }]);
});

test('roadmap backup merge: lần tham gia đã kết thúc không che lần đang học', async () => {
  await wipeTables();
  const busy = createFixture('busy');
  await seedRoadmap([busy.history!]);
  const week = createFixture('week').history!;
  week.enrollment.state = 'ended';
  const result = await executeImport({ ...parsedOf2(await exportJson()), roadmap: [viaJson(week)] }, 'merge');
  assert.equal(result.roadmapCount, 1);
  const store = createRoadmapStore({ composeDay: () => ({ ok: false, code: 'unavailable' }) });
  assert.equal((await store.getEnrollment() as { value: { id: string } }).value.id, 'fixture-busy');
  const day = await store.load(busy.inputs.today);
  assert.ok(day.ok && day.value);
  assert.equal((await store.updateSettings('fixture-busy', { dailyWordCap: 9 }, 1, 'cap')).ok, true);
});

test('export đọc dòng ôn tập và bằng chứng Lộ trình từ cùng một thời điểm', async (t) => {
  await wipeTables();
  const f = createFixture('resume');
  await seedRoadmap([f.history!]);
  // A second connection stands in for another tab writing while the export is running.
  const other = new AppDatabase();
  const store = createRoadmapStore({ database: other, composeDay: () => ({ ok: false, code: 'unavailable' }) });
  try {
    const vocab = f.history!.snapshots[0].work.find((w) => w.mode === 'vocab')!;
    const target = vocab.targetIds[7];
    const event = {
      enrollmentId: vocab.enrollmentId, workId: vocab.id, sessionId: vocab.resumeKey, id: 'answer-8', requestId: 'save-8',
      source: 'recall' as const, at: f.inputs.now, targetIds: [target],
    };
    const read = db.reviewItems.toArray.bind(db.reviewItems);
    let write: ReturnType<typeof store.recordEvidenceInTransaction> | undefined;
    t.mock.method(db.reviewItems, 'toArray', () => {
      // Started outside the export's zone, like a write from another tab.
      write = Dexie.ignoreTransaction(() => store.recordEvidenceInTransaction(event, vocab.version, async (tx) => {
        await tx.table('reviewItems').put(createMockReviewItem({ targetId: target }));
      }));
      return read();
    });
    // Without one covering transaction the roadmap read is its own, so let the write land before it.
    const open = db.transaction.bind(db) as (...args: unknown[]) => Promise<unknown>;
    t.mock.method(db, 'transaction', async (...args: unknown[]) => {
      if (!Dexie.currentTransaction && !(args[1] as unknown[]).includes(db.reviewItems)) await write;
      return open(...args);
    });
    const exported = await createExportData();
    assert.ok((await write)?.ok);
    const hasEvidence = exported.roadmap!.histories[0].evidence.some((e) => e.id === event.id);
    const hasReview = exported.reviewItems.some((item) => item.targetId === target);
    assert.equal(hasEvidence, hasReview);
    // The write did commit afterwards, so a second export carries both.
    t.mock.restoreAll();
    const later = await createExportData();
    assert.ok(later.roadmap!.histories[0].evidence.some((e) => e.id === event.id));
    assert.ok(later.reviewItems.some((item) => item.targetId === target));
  } finally {
    other.close();
  }
});

test('restore gặp lỗi giữa chừng với Lộ trình hợp lệ không làm mất dữ liệu đang có', async (t) => {
  await wipeTables();
  const local = sampleHistories();
  await seedRoadmap(local);
  await db.reviewItems.put(createMockReviewItem({ targetId: 'local-only' }));
  const incoming = parsedOf2(await exportJson());
  // Fail on the last roadmap table written, after clear and most inserts already happened.
  t.mock.method(db.roadmapAssessments, 'bulkAdd', async () => { throw new Error('QuotaExceededError'); });
  await assert.rejects(executeImport({ ...incoming, reviewItems: [createMockReviewItem({ targetId: 'incoming' })] }, 'replace'));
  t.mock.restoreAll();
  assert.deepEqual(await readRoadmapHistories(db), local);
  assert.deepEqual((await db.reviewItems.toArray()).map((item) => item.targetId), ['local-only']);
  assert.equal(await db.pendingSync.count(), 0);
});
