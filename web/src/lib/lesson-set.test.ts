import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LessonSetPart, PracticeSession } from '../types/index.ts';
import { generateQuestions } from './questions.ts';
import { AVAILABLE_N5_LESSONS, loadLessons, loadVocabMap } from './lessons.ts';
import { advanceDictation, answerDictation, createLessonDictationSession, validateDictationSession } from './dictation-session.ts';
import { createLessonTranslationSession, validateTranslationSession } from './translation-session.ts';
import { createReadingSession, validateReadingSession } from './reading-session.ts';
import { DEFAULT_READING_FILTER } from './reading.ts';
import { dictationForLesson, nextPart, parseLessonSet, partCounts, partScore, partScores, readingForLesson, selectPracticeQuestions, visibleParts, weakestPart, type LessonSetRecords } from './lesson-set.ts';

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
