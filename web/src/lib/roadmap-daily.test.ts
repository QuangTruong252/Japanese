import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createFixture } from './roadmap-fixtures.ts';
import type { FixtureId } from './roadmap-fixtures.ts';
import { createComposeDay } from './roadmap-daily.ts';
import { selectDue } from './roadmap-study.ts';
import type { ComposedDay, Inputs, TaskTemplate, Work } from './roadmap-contract.ts';

const compose = createComposeDay(selectDue);
const ok = (inputs: Inputs, run = compose): ComposedDay => {
  const result = run(inputs);
  assert.ok(result.ok, JSON.stringify(result));
  return result.value;
};
const inputsOf = (id: FixtureId) => createFixture(id).inputs;
const mode = (day: ComposedDay, m: Work['mode']) => day.work.find(w => w.mode === m);
const word = (lesson: number, n: number) =>
  'vocab-' + String(lesson).padStart(2, '0') + '-' + String(n).padStart(2, '0');

function task(id: string, kind: string, minutes: number, extra: Partial<TaskTemplate> = {}): TaskTemplate {
  return {
    id, kind, title: id, details: '', mode: 'manual', lesson: null, minutes, required: true,
    dependsOn: [], ...extra,
  };
}
// Lesson with `size` words; every word carries one kanji so kanji selection is observable.
function lessons(sizes: Record<number, number>) {
  const out: Inputs['catalog']['lessons'] = {};
  for (const [lesson, size] of Object.entries(sizes)) {
    out[Number(lesson)] = {
      words: Array.from({ length: size }, (_, index) => ({
        targetId: word(Number(lesson), index + 1), index, kanjiIds: ['kanji-' + lesson + '-' + (index % 3)],
      })),
      grammarIds: [], links: { listening: '/hoc/' + lesson + '?tab=nghe' },
    };
  }
  return out;
}
function vocabDay(sizes: Record<number, number>, tasks: TaskTemplate[], extra: Partial<Inputs> = {}): Inputs {
  const base = inputsOf('normal');
  const total = tasks.reduce((n, t) => n + t.minutes, 0);
  return {
    ...base, due: [], budget: total, template: { ...base.template, tasks, totalMinutes: total },
    catalog: { ...base.catalog, lessons: lessons(sizes) }, ...extra,
  };
}
const vocabTask = (lesson: number, minutes = 35) =>
  task('v', 'vocab', minutes, { mode: 'vocab', lesson });
const kanjiTask = () => task('k', 'kanji', 10, { dependsOn: ['v'], lesson: 13 });
const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
};

describe('createComposeDay with the real selectDue', () => {
  it('normal: 20 of 24 due, 15 words, kanji waits for the words', () => {
    const fx = createFixture('normal');
    const day = ok(fx.inputs);
    assert.deepEqual(day.work.map(w => w.id), fx.preview.work.map(w => w.id));
    assert.deepEqual(mode(day, 'due')!.targetIds, fx.preview.work[0].targetIds);
    assert.deepEqual(mode(day, 'vocab')!.targetIds, fx.preview.work[1].targetIds);
    assert.equal(day.outstandingDue, 4);
    assert.equal(day.daily.budget, 60);
    assert.equal(day.daily.originalMinutes, 60);
    const kanji = day.work[2];
    assert.equal(kanji.status, 'blocked');
    assert.deepEqual(kanji.dependsOn, [day.work[1].id]);
    assert.equal(day.unplaced, undefined);
    assert.ok(day.work.every(w => w.originId === w.id && w.catalogRevision === 'fixture-n5-v1'));
  });

  it('resume: stored work with a matching draft is kept as is, first, ahead of quota', () => {
    const fx = createFixture('resume');
    const stored = structuredClone(fx.history!.snapshots[0].work.find(w => w.mode === 'vocab')!);
    const draft = fx.inputs.drafts[0];
    const day = ok({ ...fx.inputs, incoming: [stored], drafts: [draft], remainingQuota: 3 });
    const vocab = day.work[0];
    assert.equal(vocab.id, stored.id);
    assert.equal(vocab.status, 'active');
    assert.equal(vocab.resumeKey, draft.resumeKey);
    assert.deepEqual(vocab.targetIds, stored.targetIds);
    assert.deepEqual(vocab.completedIds, stored.completedIds);
    assert.equal(vocab.targetIds.length, 15);
    assert.equal(day.warnings?.some(w => w.includes('bản nháp')) ?? false, false);
  });

  it('drafts that match no delivered work cannot reshape targets or add unknown cards', () => {
    const base = inputsOf('normal');
    const dueId = base.enrollment.id + ':w01-mon-anki';
    const vocabId = base.enrollment.id + ':w01-mon-2';
    const stray = [
      { resumeKey: 'x', workId: dueId, targetIds: [base.due[0].targetId, 'vocab-25-17'], position: 0, answers: [] },
      { resumeKey: 'y', workId: vocabId, targetIds: Array.from({ length: 15 }, (_, i) => word(13, i + 8)), position: 0, answers: [] },
    ];
    const clean = ok(base);
    const day = ok({ ...base, drafts: stray });
    assert.deepEqual(day.work.map(w => w.targetIds), clean.work.map(w => w.targetIds));
    assert.equal(day.outstandingDue, 4);
    assert.ok(day.work.every(w => !w.targetIds.includes('vocab-25-17')));
    assert.ok(day.warnings!.some(w => w.includes('bản nháp')));
    // Delivered work with a different resumeKey is not resumed either.
    const stored = { ...structuredClone(clean.work[0]), status: 'active' as const, resumeKey: 'old' };
    const mismatch = ok({ ...base, incoming: [stored], drafts: [{ ...stray[0], resumeKey: 'new' }] });
    assert.equal(mismatch.work.find(w => w.id === stored.id)!.resumeKey, 'old');
    assert.ok(mismatch.warnings!.some(w => w.includes('bản nháp')));
  });

  it('busy: 15 minutes keep the review and park the words and kanji with a reason', () => {
    const fx = createFixture('busy');
    const day = ok(fx.inputs);
    assert.deepEqual(day.work.map(w => w.id), fx.preview.work.map(w => w.id));
    assert.deepEqual(day.unplaced!.map(w => w.id), fx.preview.unplaced!.map(w => w.id));
    assert.equal(day.daily.budget, 15);
    assert.equal(day.unplaced![0].targetIds.length, 15);
    assert.equal(day.unplaced![0].minutes, 35);
    assert.ok(day.unplaced!.every(w => w.reason));
  });

  it('late: 149 of 150 are askable, one batch, 129 left, unaskable reported', () => {
    const fx = createFixture('late');
    const day = ok(fx.inputs);
    assert.deepEqual(mode(day, 'due')!.targetIds, fx.preview.work[0].targetIds);
    assert.equal(day.outstandingDue, 129);
    assert.deepEqual(day.unaskableIds, fx.preview.unaskableIds);
    assert.ok(!mode(day, 'due')!.targetIds.includes(day.unaskableIds![0]));
  });

  it('empty: no due drops the review without inventing cards', () => {
    const day = ok(inputsOf('empty'));
    assert.equal(mode(day, 'due'), undefined);
    assert.equal(day.outstandingDue, 0);
    assert.ok(day.warnings!.some(w => w.includes('Không có thẻ đến hạn')));
  });

  it('a day with nothing required says so', () => {
    const base = inputsOf('empty');
    const day = ok({ ...base, template: { ...base.template, tasks: [base.template.tasks[0]] } });
    assert.deepEqual(day.work, []);
    assert.ok(day.warnings!.includes('Không có việc bắt buộc hôm nay.'));
  });

  it('rest day: nothing owed, review stays free', () => {
    const base = inputsOf('rest');
    const day = ok({ ...base, due: inputsOf('normal').due });
    assert.deepEqual(day.work, []);
    assert.equal(day.warnings, undefined);
    assert.equal(day.outstandingDue, 24);
  });

  it('mock day keeps the exam whole even when the day budget is smaller', () => {
    const base = inputsOf('mock');
    const day = ok({ ...base, budget: 90 });
    const mock = mode(day, 'mock')!;
    assert.equal(mock.minutes, 115);
    assert.equal(mock.examId, 'w46-sat-1');
    assert.ok(day.warnings!.some(w => w.includes('vượt ngân sách')));
    assert.deepEqual(day.unplaced!.map(w => w.kind), ['review']);
    assert.equal(day.unplaced![0].examId, 'w46-sat-1');
  });

  it('week 14: unsupported lesson 26 becomes outside-app work, never queried', () => {
    const base = inputsOf('external');
    const tasks = base.template.tasks.map(t => t.kind === 'vocab' ? { ...t, mode: 'vocab' as const } : t);
    const day = ok({ ...base, template: { ...base.template, tasks } });
    const vocab = day.work.find(w => w.kind === 'vocab')!;
    assert.equal(vocab.mode, 'manual');
    assert.equal(vocab.reason, 'Học ngoài app');
    assert.deepEqual(vocab.targetIds, []);
    assert.equal(base.catalog.lessons[26], undefined);
    assert.equal(day.work.some(w => w.status === 'blocked' && w.reason === 'Học ngoài app'), false);
  });

  it('unavailable lesson fails retryably before any day exists, unlike outside-app study', () => {
    const base = inputsOf('normal');
    const broken = { ...base.catalog, unavailableLessons: [13], lessons: { ...base.catalog.lessons, 13: undefined } };
    assert.deepEqual(compose({ ...base, catalog: broken }), { ok: false, code: 'unavailable', detail: 'lesson:13' });
    const missing = { ...base.catalog, lessons: { ...base.catalog.lessons, 13: undefined } };
    assert.equal(compose({ ...base, catalog: missing }).ok, false);
    assert.ok(ok(base).work.some(w => w.mode === 'vocab' && w.targetIds.length === 15));
    const external = inputsOf('external');
    assert.equal(compose(external).ok, true);
  });
});

describe('vocabulary allocation', () => {
  const tuesday = (size: number, learned: string[], sessions: number) =>
    ok(vocabDay({ 13: size }, [vocabTask(13)], { learnedIds: learned, remainingVocabSessions: sessions, remainingQuota: 20 }));

  it('lesson 13: 15 + 15, one word left as a child of the Tuesday session', () => {
    const monday = tuesday(31, [], 2);
    assert.equal(monday.work[0].targetIds.length, 15);
    assert.equal(monday.unplaced, undefined);
    const day = tuesday(31, monday.work[0].targetIds, 1);
    assert.equal(day.work[0].targetIds.length, 15);
    const left = day.unplaced!;
    assert.equal(left.length, 1);
    assert.deepEqual(left[0].targetIds, [word(13, 31)]);
    assert.equal(left[0].originId, day.work[0].id);
    assert.notEqual(left[0].id, day.work[0].id);
    assert.equal(left[0].minutes, 3);
    assert.ok(day.warnings!.includes('Còn 1 từ cần xếp · khoảng 3 phút.'));
  });

  it('the leftover word is not reloaded on a later day or onto an exam day', () => {
    const learned = Array.from({ length: 30 }, (_, i) => word(13, i + 1));
    const reserved = [word(13, 31)];
    const later = ok(vocabDay({ 13: 31 }, [vocabTask(13)], {
      learnedIds: learned, reservedIds: reserved, remainingVocabSessions: 1,
    }));
    assert.deepEqual(later.work, []);
    assert.equal(later.unplaced, undefined);
    assert.ok(later.warnings!.some(w => w.includes('hết từ')));

    const exam = inputsOf('mock');
    const carried: Work = {
      ...ok(vocabDay({ 13: 31 }, [vocabTask(13)], { learnedIds: learned.slice(0, 15), remainingVocabSessions: 1 })).unplaced![0],
      enrollmentId: exam.enrollment.id, day: exam.today, originalDay: exam.today,
    };
    const day = ok({ ...exam, incoming: [carried] });
    assert.equal(mode(day, 'mock')!.minutes, 115);
    assert.equal(day.work.filter(w => w.id === carried.id).length, 1);
    assert.deepEqual(day.work.find(w => w.id === carried.id)!.targetIds, [word(13, 31)]);
  });

  it('lesson 16: 15 + 15 and 22 left with transparent minutes', () => {
    const monday = tuesday(52, [], 2);
    const day = tuesday(52, monday.work[0].targetIds, 1);
    assert.equal(monday.work[0].targetIds.length + day.work[0].targetIds.length, 30);
    assert.equal(day.unplaced![0].targetIds.length, 22);
    assert.equal(day.unplaced![0].minutes, 52);
  });

  it('lesson 25: 9 + 8', () => {
    const monday = tuesday(17, [], 2);
    const day = tuesday(17, monday.work[0].targetIds, 1);
    assert.deepEqual([monday.work[0].targetIds.length, day.work[0].targetIds.length], [9, 8]);
    assert.equal(day.unplaced, undefined);
  });

  it('cap 16 gets the time for 16 words', () => {
    const base = vocabDay({ 13: 31 }, [vocabTask(13)], { remainingVocabSessions: 2 });
    const day = ok({ ...base, budget: 38, enrollment: { ...base.enrollment, dailyWordCap: 16 } });
    assert.equal(day.work[0].targetIds.length, 16);
    assert.equal(day.work[0].minutes, 38);
  });

  it('9 of 31 learned and no quota: nothing new today, the share is parked', () => {
    const learned = Array.from({ length: 9 }, (_, i) => word(13, i + 1));
    const day = ok(vocabDay({ 13: 31 }, [vocabTask(13), kanjiTask()], {
      learnedIds: learned, remainingQuota: 0, remainingVocabSessions: 2,
    }));
    assert.deepEqual(day.work, []);
    assert.equal(day.unplaced![0].id, day.unplaced![0].originId);
    assert.deepEqual(day.unplaced![0].targetIds, Array.from({ length: 11 }, (_, i) => word(13, i + 10)));
    assert.match(day.unplaced![0].reason!, /Hết quota/);
    assert.deepEqual(day.unplaced!.map(w => w.kind), ['vocab', 'kanji']);
  });

  it('skips learned and reserved IDs and keeps original indices', () => {
    const day = ok(vocabDay({ 13: 31 }, [vocabTask(13)], {
      learnedIds: [word(13, 1), word(13, 2)], reservedIds: [word(13, 4)], remainingVocabSessions: 2,
    }));
    const ids = day.work[0].targetIds;
    assert.equal(ids[0], word(13, 3));
    assert.equal(ids[1], word(13, 5));
    assert.ok(![word(13, 1), word(13, 2), word(13, 4)].some(id => ids.includes(id)));
  });

  it('time limits the words: 15 minutes allow 6', () => {
    const base = vocabDay({ 13: 31 }, [vocabTask(13)], { remainingVocabSessions: 2 });
    const day = ok({ ...base, budget: 15 });
    assert.equal(day.work[0].targetIds.length, 6);
    assert.equal(day.unplaced![0].targetIds.length, 9);
    assert.equal(day.unplaced![0].originId, day.work[0].id);
  });

  it('kanji follows the allocated words, deduplicated', () => {
    const day = ok(vocabDay({ 13: 31 }, [vocabTask(13), kanjiTask()], { remainingVocabSessions: 2 }));
    const kanji = day.work[1];
    assert.deepEqual(kanji.targetIds, ['kanji-13-0', 'kanji-13-1', 'kanji-13-2']);
    assert.equal(kanji.status, 'blocked');
  });

  it('review backlog: over one batch halves new words, over two pauses them', () => {
    const rows = (n: number) => Array.from({ length: n }, (_, i) =>
      ({ targetId: word(1, i + 1), dueAt: '2027-01-04T00:00:00Z', askable: true }));
    const run = (n: number) => ok(vocabDay({ 13: 31 }, [
      task('d', 'anki', 15, { mode: 'due' }), vocabTask(13),
    ], { due: rows(n), remainingVocabSessions: 2, budget: 60 }));
    assert.equal(run(40).work[1].targetIds.length, 15); // 20 left, not above one batch
    assert.equal(run(50).work[1].targetIds.length, 7);
    const paused = run(70);
    assert.equal(paused.work.length, 1);
    assert.equal(paused.unplaced![0].targetIds.length, 15);
    assert.match(paused.unplaced![0].reason!, /Tồn ôn/);
  });

  it('linked work needs links[kind], otherwise the learner confirms by hand', () => {
    const tasks = [
      task('l1', 'listening', 10, { mode: 'linked', lesson: 13 }),
      task('l2', 'reading', 10, { mode: 'linked', lesson: 13 }),
    ];
    const day = ok(vocabDay({ 13: 31 }, tasks));
    assert.equal(day.work[0].mode, 'linked');
    assert.equal(day.work[1].mode, 'manual');
    assert.match(day.work[1].reason!, /tự xác nhận/);
  });
});

describe('budget and ordering', () => {
  const day = (tasks: TaskTemplate[], extra: Partial<Inputs> = {}) => ok(vocabDay({ 13: 31 }, tasks, extra));

  it('priority: matched draft, fixed, review, carried, main, optional', () => {
    const base = inputsOf('normal');
    const make = (id: string, key?: string): Work => ({
      ...createFixture('normal').preview.work[2], id, originId: id, enrollmentId: base.enrollment.id,
      status: key ? 'active' : 'pending', dependsOn: [], ...(key ? { resumeKey: key } : {}),
    });
    const tasks = [
      task('opt', 'real-use', 5, { required: false }),
      task('main', 'review', 10),
      task('mock', 'mock', 20, { mode: 'mock' }),
      task('due', 'anki', 15, { mode: 'due' }),
    ];
    const out = day(tasks, {
      due: base.due, incoming: [make('c1'), make('c2', 'r')], budget: 200,
      drafts: [{ resumeKey: 'r', workId: 'c2', targetIds: [], position: 0, answers: [] }],
    });
    assert.deepEqual(out.work.map(w => w.id.split(':').pop()), ['c2', 'mock', 'due', 'c1', 'main', 'opt']);
  });

  it('dependents are parked when their prerequisite is, and required work is never lost', () => {
    const out = day([task('a', 'review', 50), task('b', 'speaking', 30, { dependsOn: ['a'] }),
      task('c', 'exercise', 20)], { budget: 60 });
    assert.deepEqual(out.work.map(w => w.templateId), ['a']);
    assert.deepEqual(out.unplaced!.map(w => w.templateId), ['c', 'b'].sort());
    const ids = [...out.work, ...out.unplaced!].map(w => w.templateId).sort();
    assert.deepEqual(ids, ['a', 'b', 'c']);
  });

  it('optional work stays visible outside the budget without shrinking required work', () => {
    const out = day([task('a', 'review', 10), task('o', 'real-use', 30, { required: false }),
      task('b', 'speaking', 10)], { budget: 20 });
    assert.deepEqual(out.work.map(w => w.templateId), ['a', 'b', 'o']);
    assert.equal(out.work[2].required, false);
    assert.equal(out.daily.budget, 20);
    assert.equal(out.unplaced, undefined);
    assert.ok(out.warnings!.includes('Việc tùy chọn thêm 30 phút nếu làm hết.'));
  });

  it('carried work survives a small budget and are never duplicated', () => {
    const base = inputsOf('normal');
    const carried: Work = {
      ...createFixture('normal').preview.work[2], id: base.enrollment.id + ':a', originId: base.enrollment.id + ':a',
      enrollmentId: base.enrollment.id, status: 'pending', dependsOn: [], minutes: 40,
    };
    const out = day([task('a', 'review', 10), task('b', 'speaking', 20)], { incoming: [carried], budget: 30 });
    assert.equal(out.work.filter(w => w.templateId === 'a' || w.id === carried.id).length, 1);
    assert.equal(out.work[0].minutes, 40);
    assert.ok(out.warnings!.some(w => w.includes('Việc đã nhận')));
    assert.deepEqual(out.unplaced!.map(w => w.templateId), ['b']);
  });

  it('carried words are not allocated a second time', () => {
    const base = inputsOf('normal');
    const carried: Work = {
      ...createFixture('normal').preview.work[1], id: 'moved', originId: 'moved',
      enrollmentId: base.enrollment.id, status: 'pending', dependsOn: [], targetIds: [word(13, 1), word(13, 2)],
    };
    const out = day([vocabTask(13)], { incoming: [carried], remainingVocabSessions: 2, budget: 100 });
    assert.ok(!out.work[1].targetIds.some(id => carried.targetIds.includes(id)));
  });

  it('a template task and carried work with the same ID merge once', () => {
    const base = inputsOf('normal');
    const id = base.enrollment.id + ':a';
    const carried: Work = {
      ...createFixture('normal').preview.work[2], id, originId: id, enrollmentId: base.enrollment.id,
      status: 'active', resumeKey: 'k', dependsOn: [],
    };
    const out = day([task('a', 'review', 10)], { incoming: [carried] });
    assert.equal(out.work.length, 1);
    assert.equal(out.work[0].resumeKey, 'k');
  });
});

describe('rejections and purity', () => {
  it('cycles name the templateId', () => {
    const base = vocabDay({}, [task('a', 'review', 5, { dependsOn: ['b'] }), task('b', 'review', 5, { dependsOn: ['a'] })]);
    const result = compose(base);
    assert.deepEqual(result, { ok: false, code: 'invalid', detail: 'templateId:a' });
    const unknown = compose(vocabDay({}, [task('a', 'review', 5, { dependsOn: ['zz'] })]));
    assert.deepEqual(unknown, { ok: false, code: 'invalid', detail: 'templateId:a' });
  });

  it('refuses inactive, paused, wrong-day and foreign carried inputs', () => {
    const base = inputsOf('normal');
    const code = (patch: Partial<Inputs>) => { const r = compose({ ...base, ...patch }); return r.ok ? 'ok' : r.code; };
    assert.equal(code({ enrollment: { ...base.enrollment, state: 'paused' } }), 'unavailable');
    assert.equal(code({ enrollment: { ...base.enrollment, pauses: [{ start: '2027-01-01' }] } }), 'unavailable');
    assert.equal(code({ enrollment: { ...base.enrollment, pauses: [{ start: '2027-01-01', end: '2027-01-04' }] } }), 'ok');
    assert.equal(code({ today: '2027-01-05' }), 'invalid');
    assert.equal(code({ budget: -1 }), 'invalid');
    const foreign = { ...createFixture('normal').preview.work[0], enrollmentId: 'other', day: base.today };
    assert.equal(code({ incoming: [foreign] }), 'invalid');
  });

  it('rejects a selectDue that invents or repeats cards', () => {
    const inputs = inputsOf('normal');
    assert.equal(createComposeDay(() => ['ghost'])(inputs).ok, false);
    assert.equal(createComposeDay(() => [inputs.due[0].targetId, inputs.due[0].targetId])(inputs).ok, false);
  });

  it('a stub selectDue is called with the day inputs and decides the targets', () => {
    const inputs = inputsOf('normal');
    const calls: { reviewMinutes: number; rows: number }[] = [];
    const stub = createComposeDay(d => {
      calls.push({ reviewMinutes: d.reviewMinutes, rows: d.due.length });
      return d.due.slice(0, 3).map(r => r.targetId);
    });
    const out = ok(inputs, stub);
    assert.equal(mode(out, 'due')!.targetIds.length, 3);
    assert.ok(calls.some(c => c.reviewMinutes === 15));
  });

  it('is deterministic, leaves frozen input alone and does not alias it', () => {
    const inputs = deepFreeze(createFixture('late').inputs);
    const a = ok(inputs);
    const b = ok(inputs);
    assert.deepEqual(a, b);
    assert.notEqual(a.work[0].targetIds, b.work[0].targetIds);
    a.work[0].targetIds.push('x');
    assert.ok(!b.work[0].targetIds.includes('x'));
    assert.deepEqual(createFixture('late').inputs, inputs);
  });

  it('IDs stay stable when the learner changes quota or time', () => {
    const base = inputsOf('normal');
    const a = ok(base);
    const b = ok({ ...base, remainingQuota: 5, budget: 90 });
    assert.deepEqual(a.work.map(w => w.id), b.work.map(w => w.id));
    assert.deepEqual(a.work.map(w => w.originId), b.work.map(w => w.originId));
  });
});

describe('regressions from review', () => {
  const seen = (day: ComposedDay) => day.work.filter(w => w.mode === 'due').flatMap(w => w.targetIds);

  it('a card held by carried work or reservedIds is not handed out again, and the extra count is exact', () => {
    const base = inputsOf('normal');
    const oldest = selectDue({ ...base, reviewBatchSize: 5 });
    assert.equal(oldest.length, 5);
    const carried: Work = {
      ...createFixture('normal').preview.work[0], id: 'catchup', originId: 'catchup',
      enrollmentId: base.enrollment.id, targetIds: oldest, status: 'pending', dependsOn: [],
    };
    const day = ok({ ...base, incoming: [carried], reservedIds: oldest });
    const ids = seen(day);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(day.work.find(w => w.templateId === 'w01-mon-anki')!.targetIds.length, 19);
    assert.equal(day.outstandingDue, 0);
  });

  it('review parked for lack of time is not counted as given', () => {
    const base = inputsOf('normal');
    const day = ok({ ...base, budget: 0 });
    assert.equal(day.unplaced!.find(w => w.mode === 'due')!.targetIds.length, 20);
    assert.equal(day.outstandingDue, 24);
  });

  it('kanji parked with the words keep their set and survive being carried to another day', () => {
    const tasks = [vocabTask(13), kanjiTask()];
    const full = ok(vocabDay({ 13: 31 }, tasks, { remainingVocabSessions: 2 }));
    const parked = ok(vocabDay({ 13: 31 }, tasks, { remainingVocabSessions: 2, budget: 0 }));
    assert.deepEqual(parked.work, []);
    const kanji = parked.unplaced!.find(w => w.kind === 'kanji')!;
    assert.deepEqual(kanji.targetIds, full.work[1].targetIds);
    assert.ok(kanji.targetIds.length > 0);
    const base = vocabDay({ 13: 31 }, []);
    const later = ok({ ...base, incoming: parked.unplaced!, budget: 120 });
    const carried = later.work.find(w => w.kind === 'kanji')!;
    assert.deepEqual(carried.targetIds, kanji.targetIds);
    assert.deepEqual(carried.dependsOn, kanji.dependsOn);
  });

  it('kanji with no matching characters is dropped with a reason when the catalog has kanji data', () => {
    const base = vocabDay({ 13: 31 }, [vocabTask(13), kanjiTask()], { remainingVocabSessions: 2 });
    const first = base.catalog.lessons[13]!;
    first.words.forEach((w, i) => { if (i < 15) w.kanjiIds = []; });
    const day = ok(base);
    assert.equal(day.work.some(w => w.kind === 'kanji'), false);
    assert.ok(day.warnings!.some(w => w.includes('không có chữ Hán')));
  });

  it('week 14 review of lesson 25 keeps lesson 25 and is not outside-app study', () => {
    const base = vocabDay({ 25: 17 }, [
      task('fri-2', 'review', 25, { lesson: 26, reviewLesson: 25 }),
      task('fri-3', 'exercise', 20, { lesson: 26, external: true }),
    ]);
    const catalog = { ...base.catalog, unsupportedLessons: [26] };
    const day = ok({ ...base, catalog });
    assert.equal(day.work[0].lesson, 25);
    assert.equal(day.work[0].mode, 'manual');
    assert.equal(day.work[0].reason, undefined);
    assert.equal(day.work[1].lesson, 26);
    assert.equal(day.work[1].reason, 'Học ngoài app');
  });

  it('exam preparation stays on its day even with a 5 minute budget', () => {
    const day = ok(vocabDay({}, [task('sat-1', 'prepare', 15)], { budget: 5 }));
    assert.deepEqual(day.work.map(w => w.templateId), ['sat-1']);
    assert.equal(day.unplaced, undefined);
    assert.ok(day.warnings!.some(w => w.includes('vượt ngân sách')));
  });

  it('a 5 minute optional row survives the default budget', () => {
    const base = inputsOf('normal');
    const tasks = [...base.template.tasks, task('opt', 'real-use', 5, { required: false })];
    const day = ok({ ...base, template: { ...base.template, tasks }, budget: base.template.totalMinutes });
    const opt = day.work.find(w => w.templateId === 'opt')!;
    assert.equal(opt.required, false);
    assert.equal(day.unplaced, undefined);
    assert.equal(day.work.length, 4);
  });

  it('quota shortage is named as quota, with the right number waiting', () => {
    const base = inputsOf('normal');
    const day = ok({ ...base, remainingQuota: 5 });
    assert.equal(day.work[1].targetIds.length, 5);
    const left = day.unplaced!.find(w => w.originId === day.work[1].id)!;
    assert.equal(left.targetIds.length, 10);
    assert.match(left.reason!, /Hết quota/);
    assert.ok(day.warnings!.some(w => w.startsWith('Hết quota từ mới hôm nay: còn 10 từ')));
  });

  it('same-ID merge of the delivered words alone still fixes the kanji set', () => {
    const inputs = vocabDay({ 13: 15 }, [vocabTask(13), kanjiTask()]);
    const full = ok(inputs);
    const vocab = full.work.find(w => w.mode === 'vocab')!;
    const kanji = full.work.find(w => w.kind === 'kanji')!;
    assert.ok(kanji.targetIds.length > 0);
    const merged = ok({ ...inputs, incoming: [structuredClone(vocab)] });
    const again = merged.work.find(w => w.kind === 'kanji')!;
    assert.deepEqual(merged.work.find(w => w.id === vocab.id)!.targetIds, vocab.targetIds);
    assert.deepEqual(again.targetIds, kanji.targetIds);
    assert.equal(again.status, 'blocked');
  });

  it('a draft with the right key cannot reserve a card outside its delivered work', () => {
    const base = inputsOf('normal');
    const [first, second] = base.due;
    const review = task('r', 'review', 20, { mode: 'due' });
    const inputs = vocabDay({}, [review], { due: [first, second] });
    const carried: Work = {
      ...structuredClone(ok(inputs).work[0]), id: base.enrollment.id + ':other', originId: base.enrollment.id + ':other',
      templateId: 'other', targetIds: [first.targetId], completedIds: [], exemptIds: [],
      status: 'active', resumeKey: 'k',
    };
    const draft = { resumeKey: 'k', workId: carried.id, targetIds: [first.targetId, second.targetId], position: 0, answers: [] };
    const day = ok({ ...inputs, budget: 60, incoming: [carried], drafts: [draft] });
    assert.deepEqual(day.work.find(w => w.id === carried.id)!.targetIds, [first.targetId]);
    assert.deepEqual(day.work.find(w => w.templateId === 'r')!.targetIds, [second.targetId]);
  });
});
