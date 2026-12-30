import { test } from 'node:test';
import { BACKUP_CATALOGS } from './catalogs-all.ts';
import { fakeCatalog } from './catalog.test-helpers.ts';
import assert from 'node:assert/strict';
import type { ComprehensionItem } from '../types/drills.ts';
import { isComprehensionCorrect, normalizeNumberAnswer, orderedComprehensionOptions } from './comprehension.ts';
import {
  applyComprehensionAction, availableComprehensionIds, comprehensionBackHref, comprehensionTally, createFreeComprehensionSession, parseComprehensionConfig, isComprehensionSessionOutdated, createLessonComprehensionSession, mergeComprehensionSessions, validateComprehensionSession,
} from './comprehension-session.ts';
import { comprehensionIdsForLesson, LESSON_SET_PARTS, partCounts, partScore, visibleParts, type LessonSetRecords } from './lesson-set.ts';
import { parseAndValidateImport } from './backup.ts';
import { LAST_LESSON } from './lesson-range.ts';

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
    s = applyComprehensionAction(s, i, { type: 'answer', choice: choose(s.items[i]!) }, fakeCatalog(catalog, 1));
    s = applyComprehensionAction(s, i, { type: 'next' }, fakeCatalog(catalog, 1));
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
  const session = createLessonComprehensionSession(1, fakeCatalog(catalog, 1), new Date(), Math.random);
  assert.deepEqual([...session.items].sort(), ['c01-01', 'c01-02', 'c01-03']);
  assert.deepEqual(session.lessonSet, { lesson: 1, part: 'comprehension' });
  assert.throws(() => createLessonComprehensionSession(5, fakeCatalog(catalog, 1), new Date(), Math.random));

  const first = session.items[0]!;
  const wrong = applyComprehensionAction(session, 0, { type: 'answer', choice: 'z' }, fakeCatalog(catalog, 1));
  assert.equal(wrong, session, 'lựa chọn không hợp lệ bị bỏ qua');
  assert.equal(applyComprehensionAction(session, 0, { type: 'next' }, fakeCatalog(catalog, 1)), session, 'chưa trả lời thì không sang câu');
  const answered = applyComprehensionAction(session, 0, { type: 'answer', choice: right(first) }, fakeCatalog(catalog, 1));
  assert.deepEqual(answered.answers, [{ choice: right(first), correct: true }]);
  assert.equal(applyComprehensionAction(answered, 0, { type: 'answer', choice: 'z' }, fakeCatalog(catalog, 1)), answered);
  const other = first === 'c01-01' ? 'b' : 'a';
  assert.equal(applyComprehensionAction(answered, 0, { type: 'answer', choice: first === 'c01-02' ? '5' : other }, fakeCatalog(catalog, 1)).answers.length, 1, 'lần đầu không bị thay');
  assert.equal(applyComprehensionAction(answered, 1, { type: 'next' }, fakeCatalog(catalog, 1)), answered, 'sai chỉ số thì bỏ qua');

  const done = play(session, right);
  assert.ok(done.completedAt && done.index === 3);
  assert.deepEqual(comprehensionTally(done), { correct: 3, total: 3 });
  const mixed = play(session, (id) => (id === 'c01-02' ? '1' : right(id)));
  assert.deepEqual(comprehensionTally(mixed), { correct: 2, total: 3 });
});

test('validator nhận phiên hợp lệ, từ chối đáp án giả mạo, bài sai, mục lạ và phần sai', () => {
  const session = createLessonComprehensionSession(1, fakeCatalog(catalog, 1), new Date(), Math.random);
  const midway = applyComprehensionAction(session, 0, { type: 'answer', choice: right(session.items[0]!) }, fakeCatalog(catalog, 1));
  assert.deepEqual(validateComprehensionSession(midway, fakeCatalog(catalog, 1)), midway);
  const done = play(session, right);
  assert.deepEqual(validateComprehensionSession(done, fakeCatalog(catalog, 1)), done);

  const forged = { ...midway, answers: [{ choice: midway.answers[0]!.choice, correct: false }] };
  assert.equal(validateComprehensionSession(forged, fakeCatalog(catalog, 1)), null);
  assert.equal(validateComprehensionSession({ ...midway, items: ['c02-01', 'c01-01'] }, fakeCatalog(catalog, 1)), null);
  assert.equal(validateComprehensionSession({ ...midway, items: ['zzz', ...midway.items.slice(1)] }, fakeCatalog(catalog, 1)), null);
  assert.equal(validateComprehensionSession({ ...midway, lessonSet: { lesson: 1, part: 'translation' } }, fakeCatalog(catalog, 1)), null);
  assert.equal(validateComprehensionSession({ ...midway, lessonSet: undefined }, fakeCatalog(catalog, 1)), null);
  assert.equal(validateComprehensionSession({ ...done, answers: done.answers.slice(1) }, fakeCatalog(catalog, 1)), null);
  assert.equal(validateComprehensionSession({ ...midway, index: 2 }, fakeCatalog(catalog, 1)), null);
  assert.equal(validateComprehensionSession(null, fakeCatalog(catalog, 1)), null);
});

test('gộp sao lưu không thay phiên đã làm bằng bản ngắn hơn hay mâu thuẫn', () => {
  const session = createLessonComprehensionSession(1, fakeCatalog(catalog, 1), new Date(), Math.random);
  const one = applyComprehensionAction(session, 0, { type: 'answer', choice: right(session.items[0]!) }, fakeCatalog(catalog, 1));
  const two = applyComprehensionAction(one, 0, { type: 'next' }, fakeCatalog(catalog, 1));
  assert.deepEqual(mergeComprehensionSessions([two], [session]), [two]);
  assert.deepEqual(mergeComprehensionSessions([session], [two]), [two]);
  const other = { ...session, id: 'other' };
  assert.equal(mergeComprehensionSessions([two], [other]).length, 2);
  const conflict = { ...two, answers: [{ choice: 'z', correct: false }] };
  assert.deepEqual(mergeComprehensionSessions([two], [conflict]), [two]);
});

test('điểm phần Nghe hiểu lấy phiên hoàn thành gần nhất của đúng bài; phiên dở không có điểm', () => {
  const s = createLessonComprehensionSession(1, fakeCatalog(catalog, 1), new Date(), Math.random);
  const midway = applyComprehensionAction(s, 0, { type: 'answer', choice: right(s.items[0]!) }, fakeCatalog(catalog, 1));
  assert.equal(partScore(1, 'comprehension', { ...noRecords, comprehension: [midway] }), undefined);
  const done = { ...play(s, (id) => (id === 'c01-02' ? '1' : right(id))), completedAt: '2026-11-10T10:00:00.000Z' };
  const older = { ...play(s, right), completedAt: '2026-11-01T10:00:00.000Z' };
  const otherLesson = { ...done, lessonSet: { lesson: 2, part: 'comprehension' as const }, completedAt: '2026-11-11T10:00:00.000Z' };
  assert.deepEqual(partScore(1, 'comprehension', { ...noRecords, comprehension: [older, done, otherLesson] }), { correct: 2, total: 3 });
});

test('bài chưa có mục nghe hiểu thì phần bị ẩn', () => {
  const counts = { ...partCounts(1, []), comprehension: comprehensionIdsForLesson(4, catalog).length };
  assert.equal(counts.comprehension, 0);
  assert.ok(!visibleParts(counts).includes('comprehension'));
});

test('phiên từ bản dữ liệu khác: không làm tiếp được, nhưng vẫn hợp lệ và giữ điểm', () => {
  const session = createLessonComprehensionSession(1, fakeCatalog(catalog, 1), new Date(), Math.random);
  assert.equal(isComprehensionSessionOutdated(session, fakeCatalog(catalog, 1)), false);
  const midway = applyComprehensionAction(session, 0, { type: 'answer', choice: right(session.items[0]!) }, fakeCatalog(catalog, 1));
  const old = { ...midway, dataVersion: 'phiên-bản-cũ' };
  assert.equal(isComprehensionSessionOutdated(old, fakeCatalog(catalog, 1)), true);
  assert.equal(applyComprehensionAction(old, 0, { type: 'next' }, fakeCatalog(catalog, 1)), old);
  assert.equal(applyComprehensionAction({ ...old, answers: [] }, 0, { type: 'answer', choice: right(old.items[0]!) }, fakeCatalog(catalog, 1)).answers.length, 0);
  assert.deepEqual(validateComprehensionSession(old, fakeCatalog(catalog, 1)), old);

  const done = play(session, right);
  const changedCatalog = catalog.map((item) => (item.id === 'c01-01' ? text('c01-01', 1, 'b') : item));
  const oldDone = { ...done, dataVersion: 'phiên-bản-cũ' };
  assert.deepEqual(validateComprehensionSession(oldDone, fakeCatalog(changedCatalog, 1)), oldDone);
  assert.deepEqual(comprehensionTally(oldDone), { correct: 3, total: 3 });
  assert.deepEqual(partScore(1, 'comprehension', { ...noRecords, comprehension: [oldDone] }), { correct: 3, total: 3 });
  assert.deepEqual(validateComprehensionSession(oldDone, fakeCatalog([], 1)), oldDone);
  assert.equal(validateComprehensionSession({ ...oldDone, answers: [{ choice: 'a' }, ...oldDone.answers.slice(1)] }, fakeCatalog(catalog, 1)), null);
});

test('cùng phiên bản mà đáp án trong dữ liệu đổi: phiên không còn hợp lệ, không trộn đáp án cũ và mới', () => {
  const session = { ...createLessonComprehensionSession(1, fakeCatalog(catalog, 1), new Date(), Math.random), items: ['c01-01', 'c01-02', 'c01-03'] };
  const answered = applyComprehensionAction(session, 0, { type: 'answer', choice: 'a' }, fakeCatalog(catalog, 1));
  assert.ok(validateComprehensionSession(answered, fakeCatalog(catalog, 1)));
  const flipped = catalog.map((item) => (item.id === 'c01-01' ? text('c01-01', 1, 'b') : item));
  assert.equal(validateComprehensionSession(answered, fakeCatalog(flipped, 1)), null);
});

test('sao lưu: phiên nghe hiểu đi qua parseAndValidateImport; rỗng một mình không phải dữ liệu, rỗng kèm dữ liệu khác là yêu cầu xóa', () => {
  const bad = parseAndValidateImport(JSON.stringify({ app: 'minna-n5', schemaVersion: 1, comprehensionSessions: [{ id: 'x' }] }), BACKUP_CATALOGS);
  assert.equal(bad.ok, false);
  const empty = parseAndValidateImport(JSON.stringify({ app: 'minna-n5', schemaVersion: 1, comprehensionSessions: [] }), BACKUP_CATALOGS);
  assert.ok(!empty.ok && empty.code === 'NO_VALID_DATA');
});

const freeRight = (id: string) => (id === 'c02-01' ? 'a' : right(id));

test('phiên tự do: lấy mục trong các bài ≤ phạm vi, đúng số lượng, không lặp, không đặt lessonSet', () => {
  assert.deepEqual(availableComprehensionIds(1, catalog), ['c01-01', 'c01-02', 'c01-03']);
  assert.equal(availableComprehensionIds(2, catalog).length, 4);
  assert.deepEqual(availableComprehensionIds(LAST_LESSON + 1, catalog), []);
  for (let i = 0; i < 20; i++) {
    const two = createFreeComprehensionSession(2, 3, fakeCatalog(catalog, 1), new Date(), Math.random);
    assert.equal(two.lessonSet, undefined);
    assert.equal(two.scope, 2);
    assert.equal(two.items.length, 3);
    assert.equal(new Set(two.items).size, 3);
    assert.ok(two.items.every((id) => availableComprehensionIds(2, catalog).includes(id)));
  }
  assert.ok(createFreeComprehensionSession(1, 'all', fakeCatalog(catalog, 1), new Date(), Math.random).items.every((id) => id.startsWith('c01')));
  assert.equal(createFreeComprehensionSession(2, 20, fakeCatalog(catalog, 1), new Date(), Math.random).items.length, 4, 'ít mục hơn số yêu cầu thì lấy hết');
  assert.throws(() => createFreeComprehensionSession(2, 5, fakeCatalog([], 1), new Date(), Math.random));
});

test('phiên tự do: chơi đến hết, validator nhận; thiếu scope hoặc mục ngoài phạm vi thì loại; phiên bài vẫn nhận', () => {
  const free = createFreeComprehensionSession(2, 'all', fakeCatalog(catalog, 1), new Date(), Math.random);
  const midway = applyComprehensionAction(free, 0, { type: 'answer', choice: freeRight(free.items[0]!) }, fakeCatalog(catalog, 1));
  assert.deepEqual(validateComprehensionSession(midway, fakeCatalog(catalog, 1)), midway);
  const done = play(free, freeRight);
  assert.deepEqual(validateComprehensionSession(done, fakeCatalog(catalog, 1)), done);
  assert.deepEqual(comprehensionTally(done), { correct: 4, total: 4 });

  assert.equal(validateComprehensionSession({ ...midway, scope: undefined }, fakeCatalog(catalog, 1)), null);
  assert.equal(validateComprehensionSession({ ...midway, scope: LAST_LESSON + 1 }, fakeCatalog(catalog, 1)), null);
  assert.equal(validateComprehensionSession({ ...midway, scope: 1, items: ['c02-01', 'c01-01'] }, fakeCatalog(catalog, 1)), null, 'mục bài 2 ngoài phạm vi 1');
  const lesson = createLessonComprehensionSession(1, fakeCatalog(catalog, 1), new Date(), Math.random);
  assert.deepEqual(validateComprehensionSession(lesson, fakeCatalog(catalog, 1)), lesson);
  assert.equal(comprehensionBackHref(free), '/luyen-tap/nghe-hieu');
  assert.equal(comprehensionBackHref(lesson), '/hoc/1/bai-tap');
});

test('điểm hub bỏ qua phiên tự do, kể cả khi hoàn thành mới hơn', () => {
  const lessonDone = play(createLessonComprehensionSession(1, fakeCatalog(catalog, 1), new Date(), Math.random), (id) => (id === 'c01-02' ? '1' : right(id)));
  const freeDone = { ...play(createFreeComprehensionSession(1, 'all', fakeCatalog(catalog, 1), new Date(), Math.random), right), completedAt: '2999-01-01T00:00:00.000Z' };
  assert.deepEqual(partScore(1, 'comprehension', { ...noRecords, comprehension: [lessonDone, freeDone] }), { correct: 2, total: 3 });
  assert.equal(partScore(1, 'comprehension', { ...noRecords, comprehension: [freeDone] }), undefined);
});

test('gộp sao lưu và kiểm tra phiên cũ nhận phiên tự do', () => {
  const free = createFreeComprehensionSession(2, 'all', fakeCatalog(catalog, 1), new Date(), Math.random);
  const one = applyComprehensionAction(free, 0, { type: 'answer', choice: freeRight(free.items[0]!) }, fakeCatalog(catalog, 1));
  assert.deepEqual(mergeComprehensionSessions([free], [one]), [one]);
  assert.equal(isComprehensionSessionOutdated({ ...free, dataVersion: 'cũ' }, fakeCatalog(catalog, 1)), true);
  assert.equal(isComprehensionSessionOutdated(free, fakeCatalog(catalog, 1)), false);
});

test('cấu hình đã lưu: đọc đúng, bỏ qua giá trị lạ', () => {
  assert.deepEqual(parseComprehensionConfig('{"scope":7,"count":"all"}'), { scope: 7, count: 'all' });
  assert.deepEqual(parseComprehensionConfig('{"scope":1,"count":5}'), { scope: 1, count: 5 });
  for (const bad of [null, '', '{', '{"scope":0,"count":5}', `{"scope":${LAST_LESSON + 1},"count":5}`, '{"scope":3,"count":7}', '{"count":5}']) assert.equal(parseComprehensionConfig(bad), null);
});

const seeded = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
};

const picture = (id: string, lesson: number, count: number, answerId: string): ComprehensionItem => ({
  ...base, id, lesson, mode: 'picture', source: { kind: 'dialogue', dialogueId: 'x', from: 1, to: 2 }, questionVi: 'q',
  options: Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    kind: 'picture' as const,
    image: { src: `/img/${i + 1}.webp`, width: 100, height: 100, alt: { vi: `hình ${i + 1}` } },
  })),
  answerId,
});

const textN = (id: string, lesson: number, count: number, answerId: string): ComprehensionItem => ({
  ...base, id, lesson, mode: 'text', source: { kind: 'dialogue', dialogueId: 'x', from: 1, to: 2 }, questionVi: 'q',
  options: Array.from({ length: count }, (_, i) => ({ id: `o${i + 1}`, kind: 'text' as const, jp: `選択肢${i + 1}` })),
  answerId,
});

test('optionOrder: hoán vị đủ cho chữ/tranh, không có cho nhập số; nhiều hạt giống phân bố đáp án mọi vị trí nhóm 2/3/4 lựa chọn', () => {
  const richCatalog: ComprehensionItem[] = [
    textN('t2', 1, 2, 'o2'),
    textN('t3', 1, 3, 'o2'),
    picture('p4', 1, 4, 'p2'),
    number('n1', 1),
  ];
  const lessonSession = createLessonComprehensionSession(1, fakeCatalog(richCatalog, 1), new Date(), seeded(42));
  const freeSession = createFreeComprehensionSession(1, 'all', fakeCatalog(richCatalog, 1), new Date(), seeded(99));
  for (const s of [lessonSession, freeSession]) {
    assert.ok(s.optionOrder);
    assert.equal(s.optionOrder.n1, undefined, 'mục nhập số không có optionOrder');
    assert.deepEqual([...s.optionOrder.t2!].sort(), ['o1', 'o2']);
    assert.deepEqual([...s.optionOrder.t3!].sort(), ['o1', 'o2', 'o3']);
    assert.deepEqual([...s.optionOrder.p4!].sort(), ['p1', 'p2', 'p3', 'p4']);
    assert.deepEqual(validateComprehensionSession(s, fakeCatalog(richCatalog, 1)), s);
  }

  const seen = { t2: new Set<number>(), t3: new Set<number>(), p4: new Set<number>() };
  for (let seed = 1; seed <= 80; seed++) {
    const s = createLessonComprehensionSession(1, fakeCatalog(richCatalog, 1), new Date(), seeded(seed));
    seen.t2.add(s.optionOrder!.t2!.indexOf('o2'));
    seen.t3.add(s.optionOrder!.t3!.indexOf('o2'));
    seen.p4.add(s.optionOrder!.p4!.indexOf('p2'));
  }
  assert.deepEqual([...seen.t2].sort(), [0, 1]);
  assert.deepEqual([...seen.t3].sort(), [0, 1, 2]);
  assert.deepEqual([...seen.p4].sort(), [0, 1, 2, 3]);

  const item3 = richCatalog[1]!;
  const reversed = ['o3', 'o2', 'o1'];
  assert.deepEqual(orderedComprehensionOptions(item3, reversed).map((o) => o.id), reversed);
  const custom = { ...lessonSession, items: ['t3'], optionOrder: { t3: reversed } };
  const rightAns = applyComprehensionAction(custom, 0, { type: 'answer', choice: 'o2' }, fakeCatalog(richCatalog, 1));
  const wrongAns = applyComprehensionAction(custom, 0, { type: 'answer', choice: 'o3' }, fakeCatalog(richCatalog, 1));
  assert.equal(rightAns.answers[0]!.correct, true);
  assert.equal(wrongAns.answers[0]!.correct, false);
});

test('optionOrder: phiên cũ không có trường giữ thứ tự gốc; trường hỏng bị bỏ nhưng không bỏ phiên; gộp giữ trường', () => {
  const session = createLessonComprehensionSession(1, fakeCatalog(catalog, 1), new Date(), seeded(7));
  const legacy = { ...session };
  delete legacy.optionOrder;
  assert.deepEqual(validateComprehensionSession(legacy, fakeCatalog(catalog, 1)), legacy);
  assert.deepEqual(orderedComprehensionOptions(catalog[0]!, undefined).map((o) => o.id), ['a', 'b']);

  const corruptedCases: unknown[] = [
    null,
    [],
    'bad',
    { 'c01-01': ['a'], 'c01-03': ['a', 'b'] },
    { 'c01-01': ['a', 'a'], 'c01-03': ['a', 'b'] },
    { 'c01-01': ['a', 'z'], 'c01-03': ['a', 'b'] },
    { 'c01-01': ['a', 'b'] },
    { 'c01-01': ['a', 'b'], 'c01-03': ['a', 'b'], 'c01-02': ['12000'] },
  ];
  for (const bad of corruptedCases) {
    const validated = validateComprehensionSession({ ...session, optionOrder: bad }, fakeCatalog(catalog, 1));
    assert.ok(validated, 'trường optionOrder hỏng không được làm mất phiên');
    assert.equal(validated.optionOrder, undefined);
    assert.deepEqual(validated.items, session.items);
  }

  const one = applyComprehensionAction(session, 0, { type: 'answer', choice: right(session.items[0]!) }, fakeCatalog(catalog, 1));
  assert.deepEqual(mergeComprehensionSessions([session], [one])[0]!.optionOrder, session.optionOrder);
  const oneWithoutOrder = { ...one };
  delete oneWithoutOrder.optionOrder;
  assert.deepEqual(mergeComprehensionSessions([session], [oneWithoutOrder])[0]!.optionOrder, session.optionOrder);
});
