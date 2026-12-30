import test from 'node:test';
import { ALL, BACKUP_CATALOGS } from './catalogs-all.ts';
import assert from 'node:assert/strict';
import { answerDictation, advanceDictation, createDictationSession, createLessonDictationSession, mergeDictationSessions, validateDictationSession } from './dictation-session.ts';
import { parseAndValidateImport } from './backup.ts';
import { canSubmitJapanese } from './jp-input.ts';
import { LAST_LESSON } from './lesson-range.ts';

test('dictation preserves first answer and advances only after submission, including two-tab retries', () => {
  const initial = createDictationSession('2026-10-27', 10, ALL.dictation);
  assert.equal(advanceDictation(initial, 0), initial);
  const answered = answerDictation(initial, 0, initial.sentences[0].kana);
  assert.equal(answered.answers[0].correct, true);
  assert.equal(answerDictation(answered, 0, ''), answered);
  const next = advanceDictation(answered, 0);
  assert.equal(next.index, 1);
  assert.equal(next.input, '');
  assert.equal(advanceDictation(next, 0), next);
  assert.equal(answerDictation(next, 0, ''), next);
  assert.equal(initial.answers.length, 0);
});

test('dictation reload/backup roundtrip and final result are stable across midnight', () => {
  let session = createDictationSession('2026-10-27', 1, ALL.dictation);
  const snapshot = JSON.stringify(session.sentences);
  for (let i = 0; i < session.sentences.length; i++) {
    session = answerDictation(session, i, i === 0 ? session.sentences[i].kana : '');
    session = advanceDictation(session, i);
  }
  assert.equal(session.day, '2026-10-27');
  assert.equal(JSON.stringify(session.sentences), snapshot);
  assert.ok(session.completedAt);
  assert.equal(session.answers.filter((a) => a.correct).length, 1);
  assert.equal(advanceDictation(session, 0), session);
  assert.deepEqual(validateDictationSession(JSON.parse(JSON.stringify(session)), ALL.dictation), session);
});

test('dictation validation rejects corrupt scores, ranges, snapshots and inconsistent progress', () => {
  const initial = createDictationSession('2026-10-27', 10, ALL.dictation);
  const answered = answerDictation(initial, 0, initial.sentences[0].kana);
  assert.deepEqual(validateDictationSession(answered, ALL.dictation), answered);
  for (const corrupted of [null, {}, { ...initial, scope: LAST_LESSON + 1 }, { ...initial, id: 'other' },
    { ...initial, index: 1 }, { ...initial, completedAt: new Date().toISOString() },
    { ...initial, sentences: [initial.sentences[0], initial.sentences[0]] },
    { ...initial, day: '2026-02-31', id: `2026-02-31:${initial.scope}:${initial.dataVersion}` },
    { ...initial, sentences: initial.sentences.map((s, i) => i ? s : { ...s, kana: initial.sentences[1].kana }) },
    { ...answered, answers: [{ ...answered.answers[0], correct: false }] }]) {
    assert.equal(validateDictationSession(corrupted, ALL.dictation), null);
  }
});

test('dictation merge keeps local first answers and longer progress; accepts new sessions', () => {
  const base = createDictationSession('2026-10-27', 10, ALL.dictation);
  const first = answerDictation(base, 0, base.sentences[0].kana);
  const progressed = advanceDictation(first, 0);
  const conflicting = answerDictation(base, 0, '');
  assert.deepEqual(mergeDictationSessions([first], [base, conflicting, progressed]), [progressed]);
  const other = createDictationSession('2026-10-28', 1, ALL.dictation);
  assert.equal(mergeDictationSessions([first], [other]).length, 2);
  const reordered = { ...progressed, sentences: progressed.sentences.map((q) => Object.fromEntries(Object.entries(q).reverse())) };
  assert.deepEqual(mergeDictationSessions([base], [reordered as typeof progressed]), [reordered]);
});

test('IME confirmation Enter cannot submit; ordinary Enter can', () => {
  const enter = { key: 'Enter', isComposing: false, keyCode: 13 };
  assert.equal(canSubmitJapanese(enter, false), true);
  assert.equal(canSubmitJapanese(enter, true), false);
  assert.equal(canSubmitJapanese({ ...enter, isComposing: true }, false), false);
  assert.equal(canSubmitJapanese({ ...enter, keyCode: 229 }, false), false);
  assert.equal(canSubmitJapanese({ ...enter, key: ' ' }, false), false);
});

test('bài 20 không có câu vượt mốc và scope đúng 20; l20-v-kotoba sang bài 25; phiên cũ và sao lưu vẫn đọc được', () => {
  const l20 = createLessonDictationSession(20, ALL.dictation);
  assert.equal(l20.scope, 20);
  assert.ok(l20.sentences.every((s) => s.minimumLesson === 20));
  assert.ok(l20.sentences.some((s) => s.id === 'l20-v-boku'));
  assert.ok(!l20.sentences.some((s) => s.id === 'l20-v-kotoba'));
  assert.deepEqual(validateDictationSession(l20, ALL.dictation), l20);

  const l25 = createLessonDictationSession(25, ALL.dictation);
  assert.equal(l25.scope, 25);
  assert.ok(l25.sentences.every((s) => s.minimumLesson === 25));
  assert.ok(l25.sentences.some((s) => s.id === 'l20-v-kotoba'));
  assert.deepEqual(validateDictationSession(l25, ALL.dictation), l25);

  const kotoba = ALL.dictation.items.find((s) => s.id === 'l20-v-kotoba')!;
  const legacyInProgress = {
    ...l20,
    id: 'bai-tap:20:legacy-in-progress',
    scope: 25,
    dataVersion: '2026-12-23-v3',
    sentences: [kotoba, l20.sentences[0]!],
    answers: [{ value: kotoba.kana, correct: true }],
    index: 1,
  };
  const legacyDone = {
    ...legacyInProgress,
    id: 'bai-tap:20:legacy-done',
    answers: [
      { value: kotoba.kana, correct: true },
      { value: l20.sentences[0]!.kana, correct: true },
    ],
    index: 2,
    completedAt: '2026-12-24T10:00:00.000Z',
  };
  assert.deepEqual(validateDictationSession(legacyInProgress, ALL.dictation), legacyInProgress);
  assert.deepEqual(validateDictationSession(legacyDone, ALL.dictation), legacyDone);
  assert.equal(validateDictationSession({ ...legacyInProgress, dataVersion: l20.dataVersion }, ALL.dictation), null);

  const imported = parseAndValidateImport(JSON.stringify({
    app: 'minna-n5',
    schemaVersion: 1,
    dictationSessions: [legacyInProgress, legacyDone],
  }), BACKUP_CATALOGS);
  assert.ok(imported.ok);
  assert.deepEqual(imported.data.dictationSessions?.map((s) => s.id), ['bai-tap:20:legacy-in-progress', 'bai-tap:20:legacy-done']);
  assert.equal(mergeDictationSessions([], imported.data.dictationSessions ?? []).length, 2);
});
