import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readWeek0Input } from '../../scripts/roadmap/build-week0-core.mjs';
import { computeWeek0Core, renderWeek0Core, type CoreWord } from './week0-core.ts';
import {
  availableTestCounts, buildTasks, buildTest, doneDays, recordVocabDone, scoreTest, testDoneEvidence, todayPlan, verifyCount, WEEK0_DAILY_CAP,
  type Answer, type Group, type Rating,
} from './week0.ts';
import { emptyWeek0, parseWeek0 } from './week0-storage.ts';
import { loadPool } from './week0-launch.ts';
import type { QuestionItem } from '../types/index.ts';

test('week0 core: committed list matches the N5 data', () => {
  const text = renderWeek0Core(computeWeek0Core(readWeek0Input()));
  assert.equal(readFileSync(new URL('../data/roadmap/week0-core.json', import.meta.url), 'utf8'), text);
});

test('week0 core: reused-later words and spoken expressions only', () => {
  const core = computeWeek0Core({
    vocab: [{ lesson: 1, words: [{ id: 'eki', type: 'noun' }, { id: 'hon', type: 'noun' }, { id: 'hajimemashite', type: 'expression' }, { id: 'dozo', type: 'expression' }] }],
    tagged: [{ lesson: 15, vocabIds: ['eki'] }, { lesson: 2, vocabIds: ['hon'] }],
    passages: [{ vocabUsed: [{ id: '1:eki' }], coverage: { vocab: { byLesson: { '1': 1, '16': 2 } } } }],
    lessons: [{ number: 1, dialogues: [{ lines: [{ vocabIds: ['hajimemashite'] }] }] }],
  });
  assert.deepEqual(core, [
    { targetId: 'vocab-01-01', lesson: 1, id: 'eki', uses: 2 },
    { targetId: 'vocab-01-03', lesson: 1, id: 'hajimemashite', uses: 0 },
  ]);
});

const q = (over: Partial<QuestionItem> & { id: string }): QuestionItem =>
  ({ type: 'mc', lesson: 1, auxiliaryLessons: [], targetId: 't', prompt: 'p', answer: 'a', ...over });
const seq = () => { let i = 0; return () => ((i++ * 7919) % 1000) / 1000; };

test('week0: real lessons 13 and 14 participate in the sweep, test and follow-up', async () => {
  const words = computeWeek0Core(readWeek0Input());
  const pool = await loadPool(Array.from({ length: 14 }, (_, i) => i + 1));
  const { questions, groups } = buildTest({ pool, ratings: {}, hasVoice: true, rng: seq() });
  const answers = questions.map(q => ({
    questionId: q.id, lesson: q.lesson, targetId: q.targetId, isCorrect: q.lesson < 13,
  }));
  const result = scoreTest({ core: words, ratings: {}, groups, answers, sessionId: 'new', completedAt: '2026-12-31T06:00:00Z' });
  const tasks = buildTasks(result, answers, groups);
  assert.equal(result.grammar.total, 28);
  for (const lesson of [13, 14]) {
    assert.ok(words.some(w => w.lesson === lesson));
    assert.equal(questions.filter(q => q.lesson === lesson && groups[q.id] === 'grammar').length, 2);
    assert.ok(tasks.some(t => t.lesson === lesson && t.kind === 'grammar'));
    assert.ok(tasks.some(t => t.lesson === lesson && t.kind === 'vocab'));
  }
  assert.ok(tasks.some(t => t.lesson === 14 && t.kind === 'listening'));
});

test('week0 test: verification share and groups, no listening without a voice', () => {
  assert.equal(verifyCount(0), 0);
  assert.equal(verifyCount(5), 5);
  assert.equal(verifyCount(100), 20);
  assert.equal(verifyCount(400), 40);
  const pool: QuestionItem[] = [
    ...Array.from({ length: 60 }, (_, i) => q({ id: `mc-mean-vocab-01-${i}`, targetId: `vocab-01-${i}` })),
    ...Array.from({ length: 14 }, (_, i) => q({ id: `drill-d${i}-fill`, lesson: i + 1, targetId: `grammar-${i}-01` })),
    ...Array.from({ length: 14 }, (_, i) => q({ id: `drill-d${i}-fill2`, lesson: i + 1, targetId: `grammar-${i}-02` })),
    q({ id: 'drill-d01-read-01', lesson: 2 }), q({ id: 'listening-01-x-0', type: 'listening', lesson: 1 }),
  ];
  const ratings: Record<string, Rating> = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`vocab-01-${i}`, i < 50 ? 'know' : 'unknown']));
  const built = buildTest({ pool, ratings, hasVoice: false, rng: seq() });
  const count = (g: Group) => Object.values(built.groups).filter(x => x === g).length;
  assert.equal(count('verify'), 10);
  assert.equal(count('grammar'), 28);
  assert.equal(count('listening'), 0);
  assert.equal(count('reading'), 1);
  assert.equal(built.questions.length, 39);
  assert.ok(built.questions.filter(x => built.groups[x.id] === 'verify').every(x => ratings[x.targetId] === 'know'));
  assert.equal(buildTest({ pool, ratings, hasVoice: true, rng: seq() }).questions.filter(x => x.type === 'listening').length, 1);
});

const core: CoreWord[] = Array.from({ length: 40 }, (_, i) => ({
  targetId: `vocab-${String(1 + Math.floor(i / 20)).padStart(2, '0')}-${String(i % 20 + 1).padStart(2, '0')}`, lesson: 1 + Math.floor(i / 20), id: 'w' + i, uses: 1,
}));

test('week0 score: only the core decides, rare-word misses do not make a gap', () => {
  // 50/50 tổng thể: 36/40 từ cốt lõi "Biết" và kiểm chứng đúng cả, nhưng sai hết các câu đọc tham khảo.
  const ratings: Record<string, Rating> = Object.fromEntries(core.map((w, i) => [w.targetId, i < 36 ? 'know' : 'unknown']));
  const groups: Record<string, Group> = { v1: 'verify', v2: 'verify', g1: 'grammar', r1: 'reading', r2: 'reading' };
  const answers: Answer[] = [
    { questionId: 'v1', targetId: core[0]!.targetId, lesson: 1, isCorrect: true },
    { questionId: 'v2', targetId: core[1]!.targetId, lesson: 1, isCorrect: true },
    { questionId: 'g1', targetId: 'grammar-01-01', lesson: 1, isCorrect: true },
    { questionId: 'r1', targetId: 'grammar-01-02', lesson: 1, isCorrect: false },
    { questionId: 'r2', targetId: 'grammar-02-01', lesson: 2, isCorrect: false },
  ];
  const r = scoreTest({ core, ratings, groups, answers, sessionId: 's', completedAt: '2026-12-18T10:00:00.000Z' });
  assert.equal(r.vocab.estimated, 36);
  assert.equal(r.weakWords.length, 4);
  assert.equal(r.verdict, 'ok');
  assert.deepEqual(r.reading, { correct: 0, total: 2, weakLessons: [1, 2] });
  assert.equal(r.listening, null);
});

test('week0 score: verification scales claimed words and failed checks become weak', () => {
  const ratings: Record<string, Rating> = Object.fromEntries(core.map(w => [w.targetId, 'know']));
  const groups: Record<string, Group> = { a: 'verify', b: 'verify', c: 'verify', d: 'verify', m: 'grammar' };
  const answers: Answer[] = [
    ...['a', 'b', 'c'].map((id, i) => ({ questionId: id, targetId: core[i]!.targetId, lesson: 1, isCorrect: true })),
    { questionId: 'd', targetId: core[3]!.targetId, lesson: 1, isCorrect: false },
    // Câu ghép cặp: một cặp sai là cả câu sai.
    { questionId: 'm', targetId: 'grammar-02-01', lesson: 2, isCorrect: true },
    { questionId: 'm', targetId: 'grammar-02-01', lesson: 2, isCorrect: false },
  ];
  const r = scoreTest({ core, ratings, groups, answers, sessionId: 's', completedAt: 'x' });
  assert.equal(r.vocab.estimated, 30);
  assert.deepEqual(r.weakWords, [core[3]!.targetId]);
  assert.deepEqual(r.grammar, { correct: 0, total: 1, weak: [{ targetId: 'grammar-02-01', lesson: 2 }] });
  assert.equal(r.verdict, 'review');
});

test('week0 plan: even daily share, missed days roll forward, recheck on the last day', () => {
  const ratings: Record<string, Rating> = Object.fromEntries(core.map(w => [w.targetId, 'unknown']));
  const r = scoreTest({ core, ratings, groups: {}, answers: [], sessionId: 's', completedAt: '2026-12-18T00:00:00.000Z' });
  const tasks = buildTasks(r, [], {});
  assert.deepEqual(tasks.map(t => t.id), ['v-1-1', 'v-1-2', 'v-2-1', 'v-2-2', 'x']);
  const eleven = buildTasks({ ...r, weakWords: r.weakWords.slice(0, 11) }, [], {});
  assert.deepEqual(eleven.filter(t => t.kind === 'vocab').map(t => t.targetIds.length), [6, 5]);
  const start = '2027-01-04';
  // Tuần 1: thứ Hai 04/01 đến thứ Bảy 09/01. Kiểm tra làm sớm (trước 04/01) vẫn dùng được, việc chờ đến thứ Hai.
  assert.deepEqual(todayPlan({ tasks, doneOn: new Map(), today: '2027-01-02', start, testedOn: '2026-12-18' }), { status: 'upcoming', from: start });
  const vocab = Array.from({ length: 6 }, (_, i) => ({ id: 'a' + (i + 1), kind: 'vocab' as const, lesson: 1, targetIds: [], minutes: 10 }));
  const sixDays = [...vocab, { id: 'x', kind: 'recheck' as const, lesson: 0, targetIds: [], minutes: 10 }];
  const ids = (p: ReturnType<typeof todayPlan>) => (p.status === 'active' ? p.tasks.map(t => t.id).join() : p.status);
  const first = todayPlan({ tasks: sixDays, doneOn: new Map(), today: '2027-01-04', start, testedOn: '2026-12-18' });
  assert.equal(ids(first), 'a1');
  assert.equal(first.status === 'active' && `${first.day}/${first.days}`, '1/6');
  // Làm xong việc hôm nay: danh sách hôm nay giữ nguyên.
  const doneToday = new Map([['a1', '2027-01-04']]);
  assert.equal(ids(todayPlan({ tasks: sixDays, doneOn: doneToday, today: '2027-01-04', start, testedOn: '2026-12-18' })), 'a1');
  assert.equal(ids(todayPlan({ tasks: sixDays, doneOn: doneToday, today: '2027-01-05', start, testedOn: '2026-12-18' })), 'a2');
  // Kiểm tra lại từ yếu chỉ vào thứ Bảy, và không bị việc khác lấp mất trần ngày.
  const last = todayPlan({ tasks: sixDays, doneOn: doneToday, today: '2027-01-09', start, testedOn: '2026-12-18' });
  assert.equal(ids(last), 'a2,a3,a4,x');
  assert.equal(todayPlan({ tasks: sixDays, doneOn: doneToday, today: '2027-01-10', start, testedOn: '2026-12-18' }).status, 'over');
  // Trần 45 phút/ngày: bỏ cả tuần cũng không dồn quá trần vào ngày cuối.
  const heavy = Array.from({ length: 12 }, (_, i) => ({ id: 'h' + i, kind: 'vocab' as const, lesson: 1, targetIds: [], minutes: 10 }));
  const heavyDay = todayPlan({ tasks: heavy, doneOn: new Map(), today: '2027-01-09', start, testedOn: '2026-12-18' });
  assert.ok(heavyDay.status === 'active' && heavyDay.tasks.reduce((n, t) => n + t.minutes, 0) <= WEEK0_DAILY_CAP);
  // Kiểm tra muộn giữa tuần: tuần ngắn lại, bắt đầu từ ngày kiểm tra.
  const short = todayPlan({ tasks: sixDays, doneOn: new Map(), today: '2027-01-07', start, testedOn: '2027-01-07' });
  assert.equal(short.status === 'active' && `${short.day}/${short.days}`, '1/3');
});

test('week0 done: vocab needs every word graded after the test, practice needs its saved session', () => {
  const tasks = [
    { id: 'v', kind: 'vocab' as const, lesson: 1, targetIds: ['a', 'b'], minutes: 2 },
    { id: 'g', kind: 'grammar' as const, lesson: 1, targetIds: [], minutes: 10 },
    { id: 'l', kind: 'listening' as const, lesson: 3, targetIds: [], minutes: 10 },
  ];
  const at = '2026-12-18T10:00:00.000Z';
  const base = { tasks, completedAt: at, sessionAt: new Map<string, string>(), manual: {}, dayOf: (iso: string) => iso.slice(0, 10) };
  assert.equal(doneDays({ ...base, reviewedAt: new Map([['a', '2026-12-29T01:00:00.000Z'], ['b', at]]) }).size, 0);
  const done = doneDays({
    ...base, reviewedAt: new Map([['a', '2026-12-29T01:00:00.000Z'], ['b', '2026-12-30T01:00:00.000Z']]),
    sessionAt: new Map([['g', '2026-12-28T05:00:00.000Z']]), manual: { l: '2026-12-31' },
  });
  assert.deepEqual([...done], [['v', '2026-12-30'], ['g', '2026-12-28'], ['l', '2026-12-31']]);
});

test('week0 storage: corrupt or foreign data falls back to empty', () => {
  assert.deepEqual(parseWeek0(null), emptyWeek0());
  assert.deepEqual(parseWeek0('{bad'), emptyWeek0());
  assert.deepEqual(parseWeek0(JSON.stringify({ ...emptyWeek0(), version: 2 })), emptyWeek0());
  assert.deepEqual(parseWeek0(JSON.stringify({ ...emptyWeek0(), vocabDone: 123 })), emptyWeek0());
  const kept = { ...emptyWeek0(), ratings: { 'vocab-01-01': 'know' }, vocabDone: { 'v-1-1': '2026-12-28' } };
  assert.deepEqual(parseWeek0(JSON.stringify(kept)), kept);
  // Bản lưu version 1 cũ trước khi có vocabDone vẫn đọc được bình thường.
  const prior = { version: 1, ratings: { 'vocab-01-01': 'know' }, test: null, result: null, tasks: [], launches: {}, manual: {} };
  assert.deepEqual(parseWeek0(JSON.stringify(prior)), { ...emptyWeek0(), ratings: { 'vocab-01-01': 'know' } });
});

test('week0 test: excludes immediate-feedback matching and availableTestCounts matches buildTest', () => {
  const pool: QuestionItem[] = [
    ...Array.from({ length: 14 }, (_, i) => q({
      id: `drill-d${String(i + 1).padStart(2, '0')}-match-01`, type: 'matching', lesson: i + 1,
      targetId: `grammar-${i + 1}-00`, pairs: [{ targetId: `grammar-${i + 1}-00`, jp: 'a', vi: 'b' }],
    })),
    ...Array.from({ length: 14 }, (_, i) => q({ id: `drill-d${i + 1}-fill-1`, lesson: i + 1, targetId: `grammar-${i + 1}-01` })),
    ...Array.from({ length: 14 }, (_, i) => q({ id: `drill-d${i + 1}-fill-2`, lesson: i + 1, targetId: `grammar-${i + 1}-02` })),
    // Chỉ 4 cụm có đọc kanji (thiếu cụm 7–9), 5 cụm có nghe.
    q({ id: 'drill-d01-read-01', lesson: 1 }),
    q({ id: 'drill-d04-read-01', lesson: 4 }),
    q({ id: 'drill-d11-read-01', lesson: 11 }),
    q({ id: 'drill-d13-read-01', lesson: 13 }),
    q({ id: 'listening-14-0', type: 'listening', lesson: 14 }),
    q({ id: 'listening-01-0', type: 'listening', lesson: 1 }),
    q({ id: 'listening-05-0', type: 'listening', lesson: 5 }),
    q({ id: 'listening-08-0', type: 'listening', lesson: 8 }),
    q({ id: 'listening-12-0', type: 'listening', lesson: 12 }),
  ];

  for (const hasVoice of [true, false]) {
    const counts = availableTestCounts({ pool, hasVoice });
    const built = buildTest({ pool, ratings: {}, hasVoice, rng: seq() });
    const actual = (g: Group) => built.questions.filter(x => built.groups[x.id] === g).length;
    assert.deepEqual(counts, { grammar: 28, listening: hasVoice ? 5 : 0, reading: 4 });
    assert.equal(actual('grammar'), counts.grammar);
    assert.equal(actual('listening'), counts.listening);
    assert.equal(actual('reading'), counts.reading);
    assert.ok(built.questions.every(x => x.type !== 'matching'));
  }

  // Bài chỉ có câu ghép cặp thì availableTestCounts không đếm vào ngữ pháp.
  const onlyMatching = [q({ id: 'drill-d01-match-01', type: 'matching', lesson: 1, pairs: [{ targetId: 'g', jp: 'a', vi: 'b' }] })];
  assert.deepEqual(availableTestCounts({ pool: onlyMatching, hasVoice: false }), { grammar: 0, listening: 0, reading: 0 });
});

test('week0 done: vocab preserves initial completion day across later reviews and Day 7 recheck', () => {
  const tasks = [
    { id: 'v-1-1', kind: 'vocab' as const, lesson: 1, targetIds: ['vocab-01-01', 'vocab-01-02'], minutes: 2 },
    { id: 'v-2-1', kind: 'vocab' as const, lesson: 2, targetIds: ['vocab-02-01'], minutes: 1 },
    { id: 'x', kind: 'recheck' as const, lesson: 0, targetIds: ['vocab-01-01', 'vocab-01-02', 'vocab-02-01'], minutes: 1 },
  ];
  const completedAt = '2026-12-26T02:00:00.000Z';
  const dayOf = (iso: string) => iso.slice(0, 10);

  // Ngày 1 hoàn thành v-1-1, bỏ ngày 1 cho v-2-1, hoàn thành v-2-1 vào ngày 3.
  const day1Done = doneDays({
    tasks, completedAt,
    reviewedAt: new Map([['vocab-01-01', '2026-12-28T02:00:00.000Z'], ['vocab-01-02', '2026-12-28T02:01:00.000Z']]),
    sessionAt: new Map(), manual: {}, vocabDone: {}, dayOf,
  });
  const saved1 = recordVocabDone(tasks, day1Done, {});
  assert.deepEqual(saved1, { 'v-1-1': '2026-12-28' });
  assert.equal(recordVocabDone(tasks, day1Done, saved1!), null);

  // Ngày 3 hoàn thành v-2-1 và ôn lại từ của v-1-1 trên /on-tap.
  const day3Done = doneDays({
    tasks, completedAt,
    reviewedAt: new Map([
      ['vocab-01-01', '2026-12-30T03:00:00.000Z'], ['vocab-01-02', '2026-12-28T02:01:00.000Z'],
      ['vocab-02-01', '2026-12-30T03:05:00.000Z'],
    ]),
    sessionAt: new Map(), manual: {}, vocabDone: saved1!, dayOf,
  });
  assert.equal(day3Done.get('v-1-1'), '2026-12-28');
  assert.equal(day3Done.get('v-2-1'), '2026-12-30');
  const saved3 = recordVocabDone(tasks, day3Done, saved1!)!;
  assert.deepEqual(saved3, { 'v-1-1': '2026-12-28', 'v-2-1': '2026-12-30' });

  // Ngày 7 hoàn thành recheck chạm lại toàn bộ 3 từ -> updatedAt chuyển sang 2027-01-09.
  const day7Done = doneDays({
    tasks, completedAt,
    reviewedAt: new Map([
      ['vocab-01-01', '2027-01-09T02:00:00.000Z'], ['vocab-01-02', '2027-01-09T02:00:00.000Z'],
      ['vocab-02-01', '2027-01-09T02:00:00.000Z'],
    ]),
    sessionAt: new Map([['x', '2027-01-09T02:00:00.000Z']]),
    manual: {}, vocabDone: saved3, dayOf,
  });
  assert.equal(day7Done.get('v-1-1'), '2026-12-28');
  assert.equal(day7Done.get('v-2-1'), '2026-12-30');
  assert.equal(day7Done.get('x'), '2027-01-09');
  assert.equal(recordVocabDone(tasks, day7Done, saved3), null);

  // Danh sách ngày 7 chỉ giữ đúng việc x, không trồi lại v-1-1 hay v-2-1.
  const plan7 = todayPlan({ tasks, doneOn: day7Done, today: '2027-01-09', start: '2027-01-04', testedOn: '2026-12-26' });
  assert.equal(plan7.status, 'active');
  assert.deepEqual(plan7.tasks.map(t => t.id), ['x']);
  assert.equal(plan7.left, 0);

  // Dữ liệu thật chưa đủ điều kiện sau mốc nộp bài -> không tin vocabDone cũ (vd sau Làm lại).
  const ungraded = doneDays({
    tasks, completedAt: '2027-01-03T05:00:00.000Z',
    reviewedAt: new Map([['vocab-01-01', '2027-01-03T02:00:00.000Z'], ['vocab-01-02', '2027-01-03T02:00:00.000Z']]),
    sessionAt: new Map(), manual: {}, vocabDone: { 'v-1-1': '2026-12-28' }, dayOf,
  });
  assert.equal(ungraded.has('v-1-1'), false);
});

test('week0 test work: done by the real result, once, never over a learner undo', () => {
  const work = { id: 'wk1', templateId: 'w01-test', status: 'pending', targetIds: [] } as never;
  const result = { completedAt: '2026-12-30T03:00:00.000Z' };
  const req = testDoneEvidence({ works: [work], evidence: [], result, enrollmentId: 'e' });
  assert.deepEqual(req && [req.workId, req.source, req.at, req.targetIds], ['wk1', 'manual', result.completedAt, []]);
  assert.equal(testDoneEvidence({ works: [work], evidence: [], result: null, enrollmentId: 'e' }), null);
  assert.equal(testDoneEvidence({ works: [{ ...(work as object), templateId: 'w01-due-1' } as never], evidence: [], result, enrollmentId: 'e' }), null);
  assert.equal(testDoneEvidence({ works: [{ ...(work as object), status: 'done' } as never], evidence: [], result, enrollmentId: 'e' }), null);
  // Đã có bằng chứng (kể cả hoàn tác) thì không ghi lại.
  assert.equal(testDoneEvidence({ works: [work], evidence: [{ id: 'u', workId: 'wk1', at: 'x', source: 'undo', targetIds: [] }], result, enrollmentId: 'e' }), null);
});
