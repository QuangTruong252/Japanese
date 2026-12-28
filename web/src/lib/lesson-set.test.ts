import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL } from './catalogs-all.ts';
import type { LessonSetPart, LessonSetResult, PracticeSession, QuestionItem } from '../types/index.ts';
import { generateQuestions } from './questions.ts';
import { AVAILABLE_LESSONS, loadLessons, loadVocabMap } from './lessons.ts';
import { advanceDictation, answerDictation, createLessonDictationSession, validateDictationSession } from './dictation-session.ts';
import { createLessonTranslationSession, validateTranslationSession } from './translation-session.ts';
import { createReadingSession, validateReadingSession } from './reading-session.ts';
import { DEFAULT_READING_FILTER } from './reading.ts';
import { dictationForLesson, expectedLessonPartCount, latestResults, LESSON_SET_PARTS, newerResult, nextPart, parseLessonSet, partAttempts, partCounts, partPoolSizes, partScore, partScores, readingsForLesson, selectPracticeQuestions, translationIdsForLesson, visibleParts, weakestPart, type LessonSetRecords } from './lesson-set.ts';
import { LAST_LESSON } from './lesson-range.ts';

const lessons = await loadLessons([...AVAILABLE_LESSONS]);
const pool = generateQuestions(lessons, await loadVocabMap([...AVAILABLE_LESSONS]), ALL.drills.items);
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
    assert.equal(counts.dictation, dictationForLesson(lesson, ALL.dictation.items).length);
    assert.equal(counts.translation, 5);
    assert.equal(counts.reading, readingsForLesson(lesson, ALL.reading.items).length);
    assert.equal(readingsForLesson(lesson, ALL.reading.items)[0]?.source.kind, 'minna-dialogue');
  }
  assert.equal(readingsForLesson(1, ALL.reading.items).length, 1);
  assert.equal(readingsForLesson(13, ALL.reading.items).length, 2);
  assert.equal(readingsForLesson(25, ALL.reading.items).length, 3);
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
  const counts = { vocab: 10, particles: 0, conjugation: 0, grammar: 0, dictation: 8, comprehension: 6, translation: 5, reading: 0 };
  assert.deepEqual(visibleParts(counts), ['vocab', 'dictation', 'comprehension', 'translation']);
  const empty = partCounts(1, []);
  assert.deepEqual([empty.vocab, empty.particles, empty.conjugation, empty.grammar], [0, 0, 0, 0]);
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
  const dictation = createLessonDictationSession(1, ALL.dictation);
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
  let session = createLessonDictationSession(lesson, ALL.dictation);
  for (let i = 0; i < session.sentences.length; i++) {
    session = answerDictation(session, i, session.sentences[i]!.kana);
    session = advanceDictation(session, i);
  }
  return { ...session, completedAt };
}

test('latestResults: mỗi (bài, phần) một hàng mới nhất; bỏ phiên dở, nhãn sai dạng, phần không thuộc loại phiên', () => {
  const done = finishedDictation('2026-11-02T10:00:00.000Z');
  const draft = createLessonDictationSession(1, ALL.dictation);
  const results = latestResults({
    ...noRecords,
    practice: [
      practice({ id: 'v-old', createdAt: '2026-11-01T10:00:00.000Z' }),
      practice({ id: 'v-new', correctCount: 9, createdAt: '2026-11-03T10:00:00.000Z' }),
      practice({ id: 'g', lessonSet: { lesson: 2, part: 'grammar' }, createdAt: '2026-11-01T10:00:00.000Z' }),
      practice({ id: 'wrong-part', lessonSet: { lesson: 1, part: 'dictation' } }),
      practice({ id: 'out-of-range', lessonSet: { lesson: LAST_LESSON + 1, part: 'vocab' } }),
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
  assert.equal(partScore(1, 'vocab', { ...noRecords, remote: [remote({ lesson: 99 })] }), undefined);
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
  assert.deepEqual(parseLessonSet({ lesson: 1, part: 'particles' }), { lesson: 1, part: 'particles' });
  assert.deepEqual(parseLessonSet({ lesson: 4, part: 'conjugation' }), { lesson: 4, part: 'conjugation' });
  for (const bad of [null, 'x', { lesson: 0, part: 'vocab' }, { lesson: LAST_LESSON + 1, part: 'vocab' }, { lesson: 1, part: 'listening' }, { lesson: 1.5, part: 'vocab' }]) {
    assert.equal(parseLessonSet(bad), null);
  }
});

test('particles và conjugation tách riêng khỏi vocab và grammar', () => {
  const q = (over: Partial<QuestionItem>): QuestionItem => ({
    id: 'q',
    type: 'mc',
    lesson: 4,
    auxiliaryLessons: [4],
    targetId: 'vocab-04-1',
    prompt: 'p',
    options: ['a', 'b'],
    answer: 'a',
    ...over,
  });
  const synth: QuestionItem[] = [
    q({ id: 'mc-v1', targetId: 'vocab-04-1' }),
    q({ id: 'drill-p1', targetId: 'particle-ni' }),
    q({ id: 'cloze-p2', type: 'cloze', targetId: 'particle-wo' }),
    q({
      id: 'drill-p-multi',
      targetId: 'particle-ni',
      blanks: [
        { index: 0, targetId: 'particle-ni', choices: ['に', 'で'], answer: 'に' },
        { index: 1, targetId: 'particle-wo', choices: ['を', 'が'], answer: 'を' },
      ],
    }),
    q({ id: 'conj-04-1', targetId: 'vocab-04-2' }),
    q({ id: 'conj-04-2', type: 'cloze', targetId: 'vocab-04-3' }),
    q({ id: 'drill-g1', targetId: 'grammar-04-1' }),
    q({ id: 'reorder-g2', type: 'reorder', targetId: 'grammar-04-2', answer: ['a', 'b'] }),
  ];

  assert.deepEqual(selectPracticeQuestions(synth, 4, 'vocab').map((x) => x.id), ['mc-v1']);
  assert.deepEqual(selectPracticeQuestions(synth, 4, 'particles').map((x) => x.id).sort(), ['cloze-p2', 'drill-p1']);
  assert.deepEqual(selectPracticeQuestions(synth, 4, 'conjugation').map((x) => x.id).sort(), ['conj-04-1', 'conj-04-2']);
  assert.deepEqual(selectPracticeQuestions(synth, 4, 'grammar').map((x) => x.id).sort(), ['drill-g1', 'drill-p-multi', 'reorder-g2']);
  assert.deepEqual(selectPracticeQuestions(synth, 1, 'conjugation'), []);
});

test('expectedLessonPartCount: bài 1–3 bớt 1 phần (chưa có Chia thể), bài 4 trở đi đủ số phần', () => {
  assert.equal(expectedLessonPartCount(1), LESSON_SET_PARTS.length - 1);
  assert.equal(expectedLessonPartCount(3), LESSON_SET_PARTS.length - 1);
  assert.equal(expectedLessonPartCount(4), LESSON_SET_PARTS.length);
  assert.equal(expectedLessonPartCount(25), LESSON_SET_PARTS.length);
});

test('phiên theo bài qua được validator của từng loại, và validator từ chối gắn nhầm phần/bài', () => {
  const dictation = createLessonDictationSession(2, ALL.dictation);
  assert.ok(dictation.sentences.length > 5);
  assert.ok(validateDictationSession(dictation, ALL.dictation));
  assert.equal(validateDictationSession({ ...dictation, lessonSet: { lesson: 3, part: 'dictation' } }, ALL.dictation), null);
  assert.equal(validateDictationSession({ ...dictation, lessonSet: { lesson: 2, part: 'vocab' } }, ALL.dictation), null);

  const translation = createLessonTranslationSession(25, ALL.translation);
  assert.equal(translation.items.length, 5);
  assert.ok(validateTranslationSession(translation, ALL.translation.items));
  assert.equal(validateTranslationSession({ ...translation, lessonSet: { lesson: 24, part: 'translation' } }, ALL.translation.items), null);

  const passage = readingsForLesson(4, ALL.reading.items)[0]!;
  const reading = createReadingSession(passage, { lesson: 4, ...DEFAULT_READING_FILTER }, ALL.reading, new Date(), { lesson: 4, part: 'reading' });
  assert.ok(validateReadingSession(reading));
  assert.equal(validateReadingSession({ ...reading, lessonSet: { lesson: 5, part: 'reading' } }), null);

  const originalL13 = readingsForLesson(13, ALL.reading.items).find((p) => p.source.kind === 'original')!;
  assert.ok(originalL13);
  const readingOrig = createReadingSession(originalL13, { lesson: 13, ...DEFAULT_READING_FILTER }, ALL.reading, new Date(), { lesson: 13, part: 'reading' });
  assert.ok(validateReadingSession(readingOrig));
  assert.equal(validateReadingSession({ ...readingOrig, lessonSet: { lesson: 12, part: 'reading' } }), null);
});

test('tích hợp mọi bài: Chia thể ẩn ở bài 1–3, đủ 10 câu từ bài 4; Điền trợ từ & Mẫu câu luôn có dữ liệu', () => {
  for (let lesson = 1; lesson <= LAST_LESSON; lesson++) {
    const counts = partCounts(lesson, pool);
    const visible = visibleParts(counts);
    if (lesson <= 3) {
      assert.equal(counts.conjugation, 0, `Bài ${lesson} chưa có Chia thể`);
      assert.equal(visible.includes('conjugation'), false);
    } else {
      assert.equal(counts.conjugation, 10, `Bài ${lesson} phải có đủ 10 câu Chia thể`);
      assert.equal(visible.includes('conjugation'), true);
    }
    assert.equal(expectedLessonPartCount(lesson), visible.length, `Bài ${lesson}: số phần`);
    assert.ok(counts.particles > 0, `Bài ${lesson} phải có câu Điền trợ từ`);
    assert.ok(counts.grammar > 0, `Bài ${lesson} phải có câu Mẫu câu & hội thoại`);
  }
});

test('selectPracticeQuestions và createLessonTranslationSession ưu tiên câu chưa gặp (excludeIds)', () => {
  const firstRound = selectPracticeQuestions(pool, 13, 'vocab', () => 0.37);
  assert.equal(firstRound.length, 10);
  const exclude = new Set(firstRound.map((q) => q.id));
  const secondRound = selectPracticeQuestions(pool, 13, 'vocab', () => 0.37, exclude);
  assert.equal(secondRound.length, 10);
  assert.ok(secondRound.every((q) => !exclude.has(q.id)), 'lượt 2 phải ưu tiên câu chưa gặp');

  const allIds = new Set(pool.filter((q) => q.lesson === 13 && !q.id.startsWith('drill-') && !q.id.startsWith('conj-')).map((q) => q.id));
  const wrappedRound = selectPracticeQuestions(pool, 13, 'vocab', () => 0.37, allIds);
  assert.equal(wrappedRound.length, 10, 'khi excludeIds phủ hết kho vẫn quay vòng đủ 10 câu');

  const t1 = createLessonTranslationSession(13, ALL.translation, new Date(), () => 0.42);
  const tExclude = new Set(t1.items.map((it) => it.id));
  const t2 = createLessonTranslationSession(13, ALL.translation, new Date(), () => 0.42, tExclude);
  assert.equal(t2.items.length, 5);
  assert.ok(t2.items.every((it) => !tExclude.has(it.id)), 'dịch câu lượt 2 phải ưu tiên câu chưa gặp');
});

test('partPoolSizes trả tổng kho > 10 cho vocab/conjugation/translation và partAttempts đếm đúng số lượt', () => {
  const sizes13 = partPoolSizes(13, pool);
  assert.ok(sizes13.vocab > 10);
  assert.ok(sizes13.conjugation > 10);
  assert.equal(sizes13.translation, translationIdsForLesson(13, ALL.translation.items).length);
  assert.ok(sizes13.translation > 5);

  const records: LessonSetRecords = {
    ...noRecords,
    practice: [
      practice({ id: 'p1', createdAt: '2026-12-01T10:00:00.000Z', lessonSet: { lesson: 1, part: 'vocab' } }),
      practice({ id: 'p2', createdAt: '2026-12-02T10:00:00.000Z', lessonSet: { lesson: 1, part: 'vocab' } }),
      practice({ id: 'p3', createdAt: '2026-12-03T10:00:00.000Z', lessonSet: { lesson: 1, part: 'particles' } }),
    ],
    remote: [
      { lesson: 1, part: 'grammar', sessionId: 'r1', correct: 7, total: 10, completedAt: '2026-12-02T10:00:00.000Z' },
    ],
  };
  assert.deepEqual(partAttempts(1, ['vocab', 'particles', 'grammar', 'reading'], records), {
    vocab: 2,
    particles: 1,
    grammar: 1,
  });
});
