import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ComprehensionItem } from '../types/drills.ts';
import { isComprehensionCorrect, normalizeNumberAnswer } from './comprehension.ts';
import {
  applyComprehensionAction, comprehensionTally, isComprehensionSessionOutdated, createLessonComprehensionSession, mergeComprehensionSessions, validateComprehensionSession,
} from './comprehension-session.ts';
import { comprehensionIdsForLesson, LESSON_SET_PARTS, partCounts, partScore, visibleParts, type LessonSetRecords } from './lesson-set.ts';
import { parseAndValidateImport } from './backup.ts';

const base = { grammarIds: [], vocabIds: [], origin: 'reuse' as const };
const text = (id: string, lesson: number, answerId: string): ComprehensionItem => ({
  ...base, id, lesson, mode: 'text', source: { kind: 'dialogue', dialogueId: 'x', from: 1, to: 2 }, questionVi: 'q',
  options: [{ id: 'a', kind: 'text', jp: 'あ' }, { id: 'b', kind: 'text', jp: 'い' }], answerId,
});
const number = (id: string, lesson: number): ComprehensionItem => ({
  ...base, id, lesson, mode: 'number', source: { kind: 'dialogue', dialogueId: 'x', from: 1, to: 2 }, questionVi: 'q',
  answerNumber: { value: 12000, unit: '円' },
});
const catalog = [text('c01-01', 1, 'a'), number('c01-02', 1), text('c01-03', 1, 'b'), text('c02-01', 2, 'a')];
const noRecords: LessonSetRecords = { practice: [], dictation: [], comprehension: [], translation: [], reading: [] };

const play = (session: ReturnType<typeof createLessonComprehensionSession>, choose: (id: string) => string) => {
  let s = session;
  while (!s.completedAt) {
    const i = s.index;
    s = applyComprehensionAction(s, i, { type: 'answer', choice: choose(s.items[i]!) }, catalog);
    s = applyComprehensionAction(s, i, { type: 'next' }, catalog);
  }
  return s;
};
const right = (id: string) => (id === 'c01-01' ? 'a' : id === 'c01-02' ? '12,000' : 'b');

test('phần Nghe hiểu đứng ngay sau Nghe chép', () => {
  const parts = LESSON_SET_PARTS.map((p) => p.part);
  assert.equal(parts[parts.indexOf('dictation') + 1], 'comprehension');
  assert.equal(LESSON_SET_PARTS.find((p) => p.part === 'comprehension')!.title, 'Nghe hiểu');
});

test('đáp án số bỏ dấu phẩy, khoảng trắng và đổi số toàn góc; chọn id ngoài danh sách là sai', () => {
  assert.equal(normalizeNumberAnswer(' １２，０００ '), '12000');
  const n = catalog[1]!;
  assert.ok(isComprehensionCorrect(n, '12000') && isComprehensionCorrect(n, '12,000') && isComprehensionCorrect(n, '１２０００'));
  assert.ok(!isComprehensionCorrect(n, '1200') && !isComprehensionCorrect(n, 'mười hai nghìn') && !isComprehensionCorrect(n, ''));
  assert.ok(isComprehensionCorrect(catalog[0]!, 'a') && !isComprehensionCorrect(catalog[0]!, 'b') && !isComprehensionCorrect(catalog[0]!, 'z'));
});

test('phiên chỉ lấy mục của bài, chốt thứ tự, chấm một lần và hoàn thành', () => {
  assert.deepEqual(comprehensionIdsForLesson(1, catalog), ['c01-01', 'c01-02', 'c01-03']);
  const session = createLessonComprehensionSession(1, new Date(), Math.random, catalog);
  assert.deepEqual([...session.items].sort(), ['c01-01', 'c01-02', 'c01-03']);
  assert.deepEqual(session.lessonSet, { lesson: 1, part: 'comprehension' });
  assert.throws(() => createLessonComprehensionSession(5, new Date(), Math.random, catalog));

  const first = session.items[0]!;
  const wrong = applyComprehensionAction(session, 0, { type: 'answer', choice: 'z' }, catalog);
  assert.equal(wrong, session, 'lựa chọn không hợp lệ bị bỏ qua');
  assert.equal(applyComprehensionAction(session, 0, { type: 'next' }, catalog), session, 'chưa trả lời thì không sang câu');
  const answered = applyComprehensionAction(session, 0, { type: 'answer', choice: right(first) }, catalog);
  assert.deepEqual(answered.answers, [{ choice: right(first), correct: true }]);
  assert.equal(applyComprehensionAction(answered, 0, { type: 'answer', choice: 'z' }, catalog), answered);
  const other = first === 'c01-01' ? 'b' : 'a';
  assert.equal(applyComprehensionAction(answered, 0, { type: 'answer', choice: first === 'c01-02' ? '5' : other }, catalog).answers.length, 1, 'lần đầu không bị thay');
  assert.equal(applyComprehensionAction(answered, 1, { type: 'next' }, catalog), answered, 'sai chỉ số thì bỏ qua');

  const done = play(session, right);
  assert.ok(done.completedAt && done.index === 3);
  assert.deepEqual(comprehensionTally(done), { correct: 3, total: 3 });
  const mixed = play(session, (id) => (id === 'c01-02' ? '1' : right(id)));
  assert.deepEqual(comprehensionTally(mixed), { correct: 2, total: 3 });
});

test('validator nhận phiên hợp lệ, từ chối đáp án giả mạo, bài sai, mục lạ và phần sai', () => {
  const session = createLessonComprehensionSession(1, new Date(), Math.random, catalog);
  const midway = applyComprehensionAction(session, 0, { type: 'answer', choice: right(session.items[0]!) }, catalog);
  assert.deepEqual(validateComprehensionSession(midway, catalog), midway);
  const done = play(session, right);
  assert.deepEqual(validateComprehensionSession(done, catalog), done);

  const forged = { ...midway, answers: [{ choice: midway.answers[0]!.choice, correct: false }] };
  assert.equal(validateComprehensionSession(forged, catalog), null);
  assert.equal(validateComprehensionSession({ ...midway, items: ['c02-01', 'c01-01'] }, catalog), null);
  assert.equal(validateComprehensionSession({ ...midway, items: ['zzz', ...midway.items.slice(1)] }, catalog), null);
  assert.equal(validateComprehensionSession({ ...midway, lessonSet: { lesson: 1, part: 'translation' } }, catalog), null);
  assert.equal(validateComprehensionSession({ ...midway, lessonSet: undefined }, catalog), null);
  assert.equal(validateComprehensionSession({ ...done, answers: done.answers.slice(1) }, catalog), null);
  assert.equal(validateComprehensionSession({ ...midway, index: 2 }, catalog), null);
  assert.equal(validateComprehensionSession(null, catalog), null);
});

test('gộp sao lưu không thay phiên đã làm bằng bản ngắn hơn hay mâu thuẫn', () => {
  const session = createLessonComprehensionSession(1, new Date(), Math.random, catalog);
  const one = applyComprehensionAction(session, 0, { type: 'answer', choice: right(session.items[0]!) }, catalog);
  const two = applyComprehensionAction(one, 0, { type: 'next' }, catalog);
  assert.deepEqual(mergeComprehensionSessions([two], [session]), [two]);
  assert.deepEqual(mergeComprehensionSessions([session], [two]), [two]);
  const other = { ...session, id: 'other' };
  assert.equal(mergeComprehensionSessions([two], [other]).length, 2);
  const conflict = { ...two, answers: [{ choice: 'z', correct: false }] };
  assert.deepEqual(mergeComprehensionSessions([two], [conflict]), [two]);
});

test('điểm phần Nghe hiểu lấy phiên hoàn thành gần nhất của đúng bài; phiên dở không có điểm', () => {
  const s = createLessonComprehensionSession(1, new Date(), Math.random, catalog);
  const midway = applyComprehensionAction(s, 0, { type: 'answer', choice: right(s.items[0]!) }, catalog);
  assert.equal(partScore(1, 'comprehension', { ...noRecords, comprehension: [midway] }), undefined);
  const done = { ...play(s, (id) => (id === 'c01-02' ? '1' : right(id))), completedAt: '2026-11-10T10:00:00.000Z' };
  const older = { ...play(s, right), completedAt: '2026-11-01T10:00:00.000Z' };
  const otherLesson = { ...done, lessonSet: { lesson: 2, part: 'comprehension' as const }, completedAt: '2026-11-11T10:00:00.000Z' };
  assert.deepEqual(partScore(1, 'comprehension', { ...noRecords, comprehension: [older, done, otherLesson] }), { correct: 2, total: 3 });
});

test('bài chưa có mục nghe hiểu thì phần bị ẩn', () => {
  const counts = partCounts(4, []);
  assert.equal(counts.comprehension, 0);
  assert.ok(!visibleParts(counts).includes('comprehension'));
});

test('phiên từ bản dữ liệu khác: không làm tiếp được, nhưng vẫn hợp lệ và giữ điểm', () => {
  const session = createLessonComprehensionSession(1, new Date(), Math.random, catalog);
  assert.equal(isComprehensionSessionOutdated(session), false);
  const midway = applyComprehensionAction(session, 0, { type: 'answer', choice: right(session.items[0]!) }, catalog);
  const old = { ...midway, dataVersion: 'phiên-bản-cũ' };
  assert.equal(isComprehensionSessionOutdated(old), true);
  // Không trả lời thêm, không sang câu sau; phải tạo phiên mới.
  assert.equal(applyComprehensionAction(old, 0, { type: 'next' }, catalog), old);
  assert.equal(applyComprehensionAction({ ...old, answers: [] }, 0, { type: 'answer', choice: right(old.items[0]!) }, catalog).answers.length, 0);
  assert.deepEqual(validateComprehensionSession(old, catalog), old);

  // Hoàn thành ở bản cũ: giữ nguyên điểm đã chấm lúc đó dù đáp án trong catalog hiện tại đã đổi.
  const done = play(session, right);
  const changedCatalog = catalog.map((item) => (item.id === 'c01-01' ? text('c01-01', 1, 'b') : item));
  const oldDone = { ...done, dataVersion: 'phiên-bản-cũ' };
  assert.deepEqual(validateComprehensionSession(oldDone, changedCatalog), oldDone);
  assert.deepEqual(comprehensionTally(oldDone), { correct: 3, total: 3 });
  assert.deepEqual(partScore(1, 'comprehension', { ...noRecords, comprehension: [oldDone] }), { correct: 3, total: 3 });
  // Mục đã bị xóa khỏi catalog cũng không làm mất phiên cũ.
  assert.deepEqual(validateComprehensionSession(oldDone, []), oldDone);
  // Hình dạng vẫn bị kiểm: đáp án thiếu trường thì loại.
  assert.equal(validateComprehensionSession({ ...oldDone, answers: [{ choice: 'a' }, ...oldDone.answers.slice(1)] }, catalog), null);
});

test('cùng phiên bản mà đáp án trong dữ liệu đổi: phiên không còn hợp lệ, không trộn đáp án cũ và mới', () => {
  const session = { ...createLessonComprehensionSession(1, new Date(), Math.random, catalog), items: ['c01-01', 'c01-02', 'c01-03'] };
  const answered = applyComprehensionAction(session, 0, { type: 'answer', choice: 'a' }, catalog);
  assert.ok(validateComprehensionSession(answered, catalog));
  const flipped = catalog.map((item) => (item.id === 'c01-01' ? text('c01-01', 1, 'b') : item));
  assert.equal(validateComprehensionSession(answered, flipped), null);
});

test('sao lưu: phiên nghe hiểu đi qua parseAndValidateImport; rỗng một mình không phải dữ liệu, rỗng kèm dữ liệu khác là yêu cầu xóa', () => {
  const bad = parseAndValidateImport(JSON.stringify({ app: 'minna-n5', schemaVersion: 1, comprehensionSessions: [{ id: 'x' }] }));
  assert.equal(bad.ok, false);
  const empty = parseAndValidateImport(JSON.stringify({ app: 'minna-n5', schemaVersion: 1, comprehensionSessions: [] }));
  assert.ok(!empty.ok && empty.code === 'NO_VALID_DATA');
});
