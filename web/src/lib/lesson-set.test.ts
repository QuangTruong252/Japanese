import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LessonSetPart, LessonSetResult, PracticeSession } from '../types/index.ts';
import { generateQuestions } from './questions.ts';
import { AVAILABLE_N5_LESSONS, loadLessons, loadVocabMap } from './lessons.ts';
import { advanceDictation, answerDictation, createLessonDictationSession, validateDictationSession } from './dictation-session.ts';
import { createLessonTranslationSession, validateTranslationSession } from './translation-session.ts';
import { createReadingSession, validateReadingSession } from './reading-session.ts';
import { DEFAULT_READING_FILTER } from './reading.ts';
import { dictationForLesson, latestResults, newerResult, nextPart, parseLessonSet, partCounts, partScore, partScores, readingForLesson, selectPracticeQuestions, visibleParts, weakestPart, type LessonSetRecords } from './lesson-set.ts';

const lessons = await loadLessons([...AVAILABLE_N5_LESSONS]);
const pool = generateQuestions(lessons, await loadVocabMap([...AVAILABLE_N5_LESSONS]));
const noRecords: LessonSetRecords = { practice: [], dictation: [], comprehension: [], translation: [], reading: [] };

const practice = (over: Partial<PracticeSession>): PracticeSession => ({
  id: 'p', selectedLessons: [1], exerciseTypes: ['mc'], totalQuestions: 10, correctCount: 8, accuracyRate: 0.8,
  durationSeconds: 60, createdAt: '2026-11-01T10:00:00.000Z', lessonSet: { lesson: 1, part: 'vocab' }, ...over,
});

test('số câu từng phần của bài 1 và bài 25 khớp dữ liệu', () => {
  for (const lesson of [1, 25]) {
    const counts = partCounts(lesson, pool);
    assert.equal(counts.vocab, 10);
    assert.ok(counts.grammar > 0 && counts.grammar <= 10);
    assert.equal(counts.dictation, dictationForLesson(lesson).length);
    assert.equal(counts.translation, 5);
    assert.equal(counts.reading, 1);
    assert.equal(readingForLesson(lesson)?.source.kind, 'minna-dialogue');
  }
});

test('câu luyện tập chỉ thuộc bài N và đúng dạng của phần', () => {
  for (const lesson of [1, 25]) {
    for (const [part, types] of [['vocab', ['mc', 'matching']], ['grammar', ['cloze', 'reorder', 'mc', 'matching']]] as const) {
      const questions = selectPracticeQuestions(pool, lesson, part);
      assert.ok(questions.length > 0);
      assert.ok(questions.every((q) => q.lesson === lesson && (types as readonly string[]).includes(q.type)));
    }
  }
});

test('phần rỗng bị ẩn và không tính vào mẫu số', () => {
  const counts = { vocab: 10, grammar: 0, dictation: 8, comprehension: 6, translation: 5, reading: 0 };
  assert.deepEqual(visibleParts(counts), ['vocab', 'dictation', 'comprehension', 'translation']);
  // Không có câu hỏi nào của bài thì hai phần luyện tập rỗng.
  const empty = partCounts(1, []);
  assert.deepEqual([empty.vocab, empty.grammar], [0, 0]);
});

test('trạng thái lấy phiên hoàn thành gần nhất của đúng bài và phần', () => {
  const older = practice({ id: 'a', correctCount: 3, createdAt: '2026-11-01T10:00:00.000Z' });
  const newer = practice({ id: 'b', correctCount: 9, createdAt: '2026-11-02T10:00:00.000Z' });
  const otherPart = practice({ id: 'c', correctCount: 1, createdAt: '2026-11-03T10:00:00.000Z', lessonSet: { lesson: 1, part: 'grammar' } });
  const otherLesson = practice({ id: 'd', correctCount: 0, createdAt: '2026-11-04T10:00:00.000Z', lessonSet: { lesson: 2, part: 'vocab' } });
  const plain = practice({ id: 'e', correctCount: 0, createdAt: '2026-11-05T10:00:00.000Z', lessonSet: undefined });
  const records = { ...noRecords, practice: [older, newer, otherPart, otherLesson, plain] };
  assert.deepEqual(partScore(1, 'vocab', records), { correct: 9, total: 10 });
  assert.deepEqual(partScore(1, 'grammar', records), { correct: 1, total: 10 });
  assert.equal(partScore(1, 'translation', records), undefined);
});

test('phiên nghe chưa xong không có điểm, xong thì có', () => {
  const dictation = createLessonDictationSession(1);
  let session = dictation;
  assert.equal(partScore(1, 'dictation', { ...noRecords, dictation: [session] }), undefined);
  for (let i = 0; i < dictation.sentences.length; i++) {
    session = answerDictation(session, i, dictation.sentences[i]!.kana);
    session = advanceDictation(session, i);
  }
  const total = dictation.sentences.length;
  assert.deepEqual(partScore(1, 'dictation', { ...noRecords, dictation: [session] }), { correct: total, total });
});

function finishedDictation(completedAt: string, lesson = 1) {
  let session = createLessonDictationSession(lesson);
  for (let i = 0; i < session.sentences.length; i++) {
    session = answerDictation(session, i, session.sentences[i]!.kana);
    session = advanceDictation(session, i);
  }
  return { ...session, completedAt };
}

test('latestResults: mỗi (bài, phần) một hàng mới nhất; bỏ phiên dở, nhãn sai dạng, phần không thuộc loại phiên', () => {
  const done = finishedDictation('2026-11-02T10:00:00.000Z');
  const draft = createLessonDictationSession(1);
  const results = latestResults({
    ...noRecords,
    practice: [
      practice({ id: 'v-old', createdAt: '2026-11-01T10:00:00.000Z' }),
      practice({ id: 'v-new', correctCount: 9, createdAt: '2026-11-03T10:00:00.000Z' }),
      practice({ id: 'g', lessonSet: { lesson: 2, part: 'grammar' }, createdAt: '2026-11-01T10:00:00.000Z' }),
      practice({ id: 'wrong-part', lessonSet: { lesson: 1, part: 'dictation' } }), // phiên luyện không chấm phần nghe chép
      practice({ id: 'out-of-range', lessonSet: { lesson: 26, part: 'vocab' } }),
      practice({ id: 'plain', lessonSet: undefined }),
    ],
    dictation: [draft, done],
  });
  const byKey = Object.fromEntries(results.map((r) => [`${r.lesson}:${r.part}`, r]));
  assert.deepEqual(Object.keys(byKey).sort(), ['1:dictation', '1:vocab', '2:grammar']);
  assert.deepEqual(byKey['1:vocab'], { lesson: 1, part: 'vocab', sessionId: 'v-new', correct: 9, total: 10, completedAt: '2026-11-03T10:00:00.000Z' });
  assert.equal(byKey['1:dictation']!.sessionId, done.id);
  assert.equal(byKey['1:dictation']!.correct, done.sentences.length);
});

test('partScore hợp nhất phiên trên máy với kết quả từ máy chủ: mới hơn thắng, hòa giữ máy này, chỉ có remote vẫn ra điểm', () => {
  const remote = (over: Partial<LessonSetResult>): LessonSetResult => ({ lesson: 1, part: 'vocab', sessionId: 'r', correct: 2, total: 10, completedAt: '2026-11-02T10:00:00.000Z', ...over });
  const local = { ...noRecords, practice: [practice({ id: 'l', correctCount: 8, createdAt: '2026-11-02T10:00:00.000Z' })] };

  assert.deepEqual(partScore(1, 'vocab', { ...local, remote: [remote({ completedAt: '2026-11-03T10:00:00.000Z' })] }), { correct: 2, total: 10 });
  assert.deepEqual(partScore(1, 'vocab', { ...local, remote: [remote({ completedAt: '2026-11-01T10:00:00.000Z' })] }), { correct: 8, total: 10 });
  assert.deepEqual(partScore(1, 'vocab', { ...local, remote: [remote({})] }), { correct: 8, total: 10 });
  assert.deepEqual(partScore(1, 'reading', { ...noRecords, remote: [remote({ part: 'reading', correct: 3, total: 4 })] }), { correct: 3, total: 4 });
  assert.deepEqual(partScores(1, ['vocab', 'reading'], { ...noRecords, remote: [remote({}), remote({ part: 'reading', correct: 3, total: 4 })] }), { vocab: { correct: 2, total: 10 }, reading: { correct: 3, total: 4 } });
  assert.equal(partScore(1, 'vocab', { ...noRecords, remote: [remote({ lesson: 99 })] }), undefined); // hàng sai dạng bị bỏ
  assert.equal(newerResult(undefined, undefined), undefined);
});

test('dữ liệu cũ không có trường remote vẫn đọc được', () => {
  assert.deepEqual(partScore(1, 'vocab', { ...noRecords, practice: [practice({})] }), { correct: 8, total: 10 });
});

test('phần kế tiếp theo thứ tự, và gợi ý phần thấp nhất khi đã làm hết', () => {
  const parts: LessonSetPart[] = ['vocab', 'grammar', 'dictation', 'translation', 'reading'];
  const score = (correct: number) => ({ correct, total: 10 });
  assert.equal(nextPart(parts, {}), 'vocab');
  assert.equal(nextPart(parts, { vocab: score(10), dictation: score(10) }), 'grammar');
  const all = { vocab: score(9), grammar: score(7), dictation: score(5), translation: score(5), reading: score(8) };
  assert.equal(nextPart(parts, all), null);
  assert.equal(weakestPart(parts, all), 'dictation');
  assert.equal(weakestPart(parts, {}), null);
  assert.deepEqual(partScores(1, parts, noRecords), {});
});

test('parseLessonSet nhận đúng hình dạng và loại phần lạ', () => {
  assert.deepEqual(parseLessonSet({ lesson: 3, part: 'reading' }), { lesson: 3, part: 'reading' });
  for (const bad of [null, 'x', { lesson: 0, part: 'vocab' }, { lesson: 26, part: 'vocab' }, { lesson: 1, part: 'listening' }, { lesson: 1.5, part: 'vocab' }]) {
    assert.equal(parseLessonSet(bad), null);
  }
});

test('phiên theo bài qua được validator của từng loại, và validator từ chối gắn nhầm phần/bài', () => {
  const dictation = createLessonDictationSession(2);
  assert.ok(dictation.sentences.length > 5);
  assert.ok(validateDictationSession(dictation));
  assert.equal(validateDictationSession({ ...dictation, lessonSet: { lesson: 3, part: 'dictation' } }), null);
  assert.equal(validateDictationSession({ ...dictation, lessonSet: { lesson: 2, part: 'vocab' } }), null);

  const translation = createLessonTranslationSession(25);
  assert.equal(translation.items.length, 5);
  assert.ok(validateTranslationSession(translation));
  assert.equal(validateTranslationSession({ ...translation, lessonSet: { lesson: 24, part: 'translation' } }), null);

  const passage = readingForLesson(4)!;
  const reading = createReadingSession(passage, { lesson: 4, ...DEFAULT_READING_FILTER }, new Date(), { lesson: 4, part: 'reading' });
  assert.ok(validateReadingSession(reading));
  assert.equal(validateReadingSession({ ...reading, lessonSet: { lesson: 5, part: 'reading' } }), null);
});
