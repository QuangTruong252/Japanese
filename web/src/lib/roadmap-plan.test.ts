import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Catalog, Plan, TaskTemplate } from './roadmap-contract.ts';
import { checkBundle, normalizePlan } from './roadmap-plan.ts';
import type { Bundle } from './roadmap-plan.ts';
import { validateSource } from './roadmap-plan-source.ts';
import type { SourceFiles } from './roadmap-plan-source.ts';
import { loadCatalog, loadPlanBundle, loadRoadmapSources, lessonSource } from './roadmap-plan-data.ts';
import { readSource, render } from '../../scripts/roadmap/build-plan.mjs';
import { decemberActivities } from './roadmap-december.ts';
import { loadLesson, loadVocab } from './lessons.ts';
import { dialogueAnchorId } from './kaiwa.ts';
import { AVAILABLE_LESSONS, LAST_LESSON } from './lesson-range.ts';

const source = (): SourceFiles => readSource();
const bundleOf = (files: SourceFiles = source()): Bundle => {
  const r = validateSource(files);
  assert.ok(r.ok, r.ok ? '' : r.detail);
  return structuredClone(r.value);
};
const stub = (lessons: number[], extra: Partial<Catalog> = {}): Catalog => ({
  revision: 'stub', unavailableLessons: [], unsupportedLessons: [], ...extra,
  lessons: Object.fromEntries(lessons.map(n => [n, {
    words: [{ targetId: 'vocab-' + n + '-01', index: 0, kanjiIds: ['kanji-x'] }], grammarIds: ['grammar-' + n + '-01'],
    links: { vocab: '/hoc/' + n + '/tu-vung', grammar: '/hoc/' + n + '#ngu-phap', kanji: '/hoc/' + n + '#kanji', listening: '/hoc/' + n + '#hoi-thoai', exercise: '/hoc/' + n + '/bai-tap' },
  }])),
});
const n5 = Array.from({ length: 25 }, (_, i) => i + 1);
const n4 = Array.from({ length: 26 }, (_, i) => i + 26);
const catalog = () => stub(n5, { unsupportedLessons: n4 });
const invalid = (r: { ok: boolean; code?: string; detail?: string }, part: string) => {
  assert.equal(r.ok, false);
  assert.equal(r.code, 'invalid');
  assert.match(r.detail ?? '', new RegExp(part));
};
const tasksOf = (plan: Plan) => plan.weeks.flatMap(w => w.days.flatMap(d => d.tasks));
const find = (plan: Plan, id: string): TaskTemplate => tasksOf(plan).find(t => t.id === id)!;

test('real schedule keeps the regression totals', () => {
  const r = normalizePlan(bundleOf(), catalog());
  assert.ok(r.ok);
  const plan = r.value;
  const tasks = tasksOf(plan);
  assert.equal(plan.weeks.length, 48);
  assert.equal(plan.weeks.reduce((n, w) => n + w.days.length, 0), 336);
  assert.equal(tasks.length, 941);
  assert.equal(tasks.filter(t => t.required).length, 822);
  assert.equal(tasks.reduce((n, t) => n + (t.required ? t.minutes : 0), 0), 19695);
  assert.equal(plan.weeks.flatMap(w => w.days).filter(d => d.tasks.some(t => t.kind === 'real-use' && t.minutes === 5)).length, 40);
  assert.deepEqual(new Set(tasks.map(t => t.kind)).size, 18);
  assert.equal(plan.planId, 'jlpt-n4-2027-full');
  assert.equal(plan.exam, '2027-12-05');
  assert.equal(plan.tentative, true);
  assert.deepEqual(plan.milestones.map(m => m.id), ['mock-1', 'mock-2', 'mock-3', 'mock-4', 'exam']);
  assert.deepEqual(plan.checklist.map(c => c.id), ['dialogue', 'grammar', 'recall', 'kanji', 'listening', 'speaking']);
  assert.ok(!JSON.stringify(plan).includes('reminder'));
});

test('committed bundle is current and revision is stable', async () => {
  assert.equal(readFileSync(new URL('../data/roadmap/n4-2027-full.json', import.meta.url), 'utf8'), render(bundleOf()));
  const raw = await loadPlanBundle();
  const a = normalizePlan(raw, catalog());
  const b = normalizePlan(structuredClone(raw), stub(n5, { unsupportedLessons: n4, revision: 'other' }));
  assert.ok(a.ok && b.ok);
  assert.equal(a.value.revision, b.value.revision);
  const changed = structuredClone(raw) as Bundle;
  changed.weeks[0].days[0].tasks[0].minutes = 16;
  changed.weeks[0].days[0].minutes += 1;
  const c = normalizePlan(changed, catalog());
  assert.ok(c.ok);
  assert.notEqual(c.value.revision, a.value.revision);
});

test('week 1 lesson 13 maps to app content and Friday reviews lesson 12', () => {
  const r = normalizePlan(bundleOf(), catalog());
  assert.ok(r.ok);
  const p = r.value;
  assert.equal(find(p, 'w01-mon-anki').mode, 'due');
  assert.equal(find(p, 'w01-mon-anki').lesson, null);
  assert.equal(find(p, 'w01-mon-2').mode, 'vocab');
  assert.equal(find(p, 'w01-mon-2').lesson, 13);
  assert.equal(find(p, 'w01-mon-3').mode, 'linked');
  assert.deepEqual(find(p, 'w01-mon-3').dependsOn, ['w01-mon-2']);
  assert.equal(find(p, 'w01-wed-2').mode, 'linked');
  assert.equal(find(p, 'w01-wed-3').mode, 'manual');
  assert.equal(find(p, 'w01-fri-2').reviewLesson, 12);
  assert.equal(find(p, 'w01-sat-1').lesson, 13);
  assert.equal(find(p, 'w01-sat-1').reviewLesson, undefined);
  assert.equal(find(p, 'w01-sat-2').mode, 'checklist');
  const real = find(p, 'w01-thu-4');
  assert.equal(real.required, false);
  assert.equal(real.minutes, 0);
  assert.equal(p.weeks[0].days[6].rest, true);
  assert.equal(find(p, 'w01-sun-1').required, false);
});

test('week 14 lesson 26 is external study and never asks N5 for content', () => {
  const r = normalizePlan(bundleOf(), catalog());
  assert.ok(r.ok);
  for (const id of ['w14-mon-2', 'w14-mon-3', 'w14-wed-2', 'w14-thu-2']) {
    const t = find(r.value, id);
    assert.equal(t.mode, 'manual', id);
    assert.equal(t.external, true, id);
    assert.deepEqual(t.dependsOn, [], id);
  }
  assert.equal(find(r.value, 'w14-mon-anki').mode, 'due');
  assert.equal(find(r.value, 'w14-fri-2').reviewLesson, 25);
  assert.equal(find(r.value, 'w14-fri-2').external, undefined);
  assert.equal(find(r.value, 'w14-sat-1').lesson, 26);
});

test('unavailable lesson keeps its mode so launch can report a retryable error', () => {
  const c = stub(n5.filter(n => n !== 13), { unsupportedLessons: n4, unavailableLessons: [13] });
  const r = normalizePlan(bundleOf(), c);
  assert.ok(r.ok);
  assert.equal(find(r.value, 'w01-mon-2').mode, 'vocab');
  assert.equal(find(r.value, 'w01-mon-2').external, undefined);
  assert.equal(find(r.value, 'w01-wed-2').mode, 'linked');
});

test('lessons without a link fall back to manual confirmation', () => {
  const c = catalog();
  delete c.lessons[13]!.links.listening;
  const r = normalizePlan(bundleOf(), c);
  assert.ok(r.ok);
  assert.equal(find(r.value, 'w01-thu-2').mode, 'manual');
});

test('mock days link exams and corrections by ID', () => {
  const r = normalizePlan(bundleOf(), catalog());
  assert.ok(r.ok);
  const p = r.value;
  assert.equal(find(p, 'w13-sun-1').mode, 'mock');
  assert.equal(find(p, 'w13-sun-1').examId, 'mock-1');
  assert.equal(find(p, 'w13-sun-4').examId, 'mock-1');
  assert.equal(find(p, 'w46-sat-1').examId, 'w46-sat-1');
  assert.equal(find(p, 'w46-sat-2').examId, 'w46-sat-1');
  assert.equal(find(p, 'w46-sun-3').examId, 'mock-4');
  assert.equal(find(p, 'w46-mon-2').examId, 'w45-sun-1');
  assert.equal(find(p, 'w47-mon-2').examId, 'mock-4');
  assert.equal(find(p, 'w48-sun-1').examId, 'exam');
  assert.equal(find(p, 'w39-sat-1').examId, undefined);
  assert.equal(find(p, 'w39-mon-2').reviewLesson, undefined);
});

test('rest days are rest, not missed work', () => {
  const r = normalizePlan(bundleOf(), catalog());
  assert.ok(r.ok);
  const rest = r.value.weeks.flatMap(w => w.days).filter(d => d.rest);
  assert.equal(rest.length, 41);
  assert.ok(rest.every(d => d.totalMinutes === 0 && d.tasks.every(t => !t.required)));
});

test('real catalog classifies in-app and external lessons and normalizes with the real plan', async () => {
  const loaded = await loadCatalog();
  assert.deepEqual(Object.keys(loaded.lessons).map(Number), [...AVAILABLE_LESSONS]);
  assert.deepEqual(loaded.unsupportedLessons, Array.from({ length: 50 - LAST_LESSON }, (_, i) => i + LAST_LESSON + 1));
  assert.deepEqual(loaded.unavailableLessons, []);
  const l13 = loaded.lessons[13]!;
  assert.equal(l13.words[0].targetId, 'vocab-13-01');
  assert.equal(l13.words[0].index, 0);
  assert.equal(l13.grammarIds.length, 5);
  assert.ok(l13.links.grammar.startsWith('/hoc/13'));
  for (const lesson of Object.values(loaded.lessons)) for (const link of Object.values(lesson!.links)) assert.match(link, /^\/[^/]/);
  const sources = await loadRoadmapSources();
  assert.ok(sources.ok, sources.ok ? '' : sources.detail);
  assert.equal(sources.value.plan.weeks.length, 48);
  assert.equal(sources.value.catalog.revision, loaded.revision);
  assert.equal(find(sources.value.plan, 'w02-mon-2').mode, 'vocab');
  assert.equal(find(sources.value.plan, 'w14-mon-2').mode, 'vocab');
  assert.equal(find(sources.value.plan, 'w17-mon-2').mode, 'vocab');
  assert.equal(tasksOf(sources.value.plan).filter(t => t.external).length, 0);
});

test('December finishes lesson 13 without new vocabulary and links to shipped content', async () => {
  const lesson13 = await loadLesson(13);
  const lesson14 = await loadLesson(14);
  const words = await loadVocab(14);
  assert.equal(words.length, 45);
  assert.equal(words.slice(0, 21).filter(w => w.verbGroup).length, 21);
  assert.deepEqual(decemberActivities('2026-12-20'), []);
  assert.deepEqual(decemberActivities('2027-01-01'), []);
  for (let d = 21; d <= 31; d++) {
    const activities = decemberActivities('2026-12-' + d);
    assert.ok(activities.length);
    for (const [, href] of activities) {
      if (d <= 23) assert.match(href, /^\/hoc\/13(#(dialogue-|hoi-thoai)|\/bai-tap)/);
      else assert.ok(href.startsWith('/hoc/14'));
      if (href.includes('#dialogue-')) assert.ok(lesson13.dialogues?.some(t => href.endsWith('#' + dialogueAnchorId(t.id, 0))));
      if (href.includes('/ngu-phap/')) assert.ok(lesson14.grammar.some(g => href.endsWith('/' + g.id)));
    }
  }
});

test('January review replaces new lessons, keeps the N5 mock and the entire N4 calendar', async () => {
  const original = await loadRoadmapSources('original');
  const current = await loadRoadmapSources();
  assert.ok(current.ok && original.ok);
  const { plan } = current.value;
  const { weeks } = plan;
  assert.notEqual(plan.revision, original.value.plan.revision);
  assert.deepEqual(weeks.slice(0, 13).map(w => w.lesson), [null, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, null]);
  // Tuần 1: kiểm tra thứ Hai, ôn thẻ đến hạn thứ Ba đến thứ Sáu (thứ Hai không xếp thẻ để không gợi nhớ trước khi đo).
  assert.deepEqual(weeks[0].days.slice(0, 5).map(d => d.tasks[0].title),
    ['Kiểm tra bài 1–14', 'Ôn thẻ đến hạn', 'Ôn thẻ đến hạn', 'Ôn thẻ đến hạn', 'Ôn thẻ đến hạn']);
  assert.deepEqual(weeks[0].days.slice(0, 5).map(d => d.tasks.map(t => t.mode)),
    [['manual'], ['due'], ['due'], ['due'], ['due']]);
  assert.equal(weeks[12].days[0].tasks[0].mode, 'due');
  assert.equal(weeks[0].days[6].rest, true);
  assert.equal(weeks[1].start, '2027-01-11');
  assert.equal(find(plan, 'w02-fri-prev-listening').reviewLesson, 14);
  const mock = original.value.plan.weeks[12].days[6];
  // Chữa đề thuộc tuần tổng ôn, không còn gắn riêng với bài 25.
  assert.deepEqual(weeks[12].days[6], { ...mock, tasks: mock.tasks.map(t => ({ ...t, lesson: null })) });
  assert.deepEqual(weeks.slice(13), original.value.plan.weeks.slice(13));
  assert.deepEqual(plan.milestones, original.value.plan.milestones);
});

test('catalog that omits a lesson used by the plan is unavailable, not silently manual', () => {
  const c = stub(n5.filter(n => n !== 20), { unsupportedLessons: n4 });
  const r = normalizePlan(bundleOf(), c);
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.code, 'unavailable');
  const both = stub(n5, { unsupportedLessons: [13, ...n4] });
  invalid(normalizePlan(bundleOf(), both), 'vừa có nội dung');
});

test('bundle faults are rejected with week, day and ID', () => {
  const dup = bundleOf();
  dup.weeks[1].days[0].tasks[0].id = 'w01-mon-anki';
  invalid(normalizePlan(dup, catalog()), 'w01-mon-anki: ID việc trùng');

  const date = bundleOf();
  date.weeks[2].days[3].date = '2027-01-23';
  invalid(normalizePlan(date, catalog()), 'tuần 3');

  const impossible = bundleOf();
  impossible.weeks[0].days[0].date = '2027-02-30';
  invalid(normalizePlan(impossible, catalog()), 'ngày không có thật');

  const total = bundleOf();
  total.weeks[4].days[1].minutes = 75;
  invalid(normalizePlan(total, catalog()), 'tuần 5 2027-02-02: tổng phút bắt buộc 60 khác totalMinutes 75');

  const zero = bundleOf();
  zero.weeks[0].days[0].tasks[0].minutes = 0;
  zero.weeks[0].days[0].minutes -= 15;
  invalid(normalizePlan(zero, catalog()), 'không được 0 phút');

  const restWork = bundleOf();
  const sunday = restWork.weeks[0].days[6];
  delete sunday.tasks[0].optional;
  sunday.tasks[0].minutes = 10;
  sunday.minutes = 10;
  invalid(normalizePlan(restWork, catalog()), 'ngày nghỉ');

  const ms = bundleOf();
  ms.weeks[12].milestones[0].id = 'mock-9';
  invalid(normalizePlan(ms, catalog()), 'milestone mock-1 không khớp');

  const lost = bundleOf();
  delete lost.weeks[12].days[6].milestone;
  invalid(normalizePlan(lost, catalog()), 'không gắn vào ngày nào');

  const noMock = bundleOf();
  noMock.weeks[12].days[6].tasks = noMock.weeks[12].days[6].tasks.filter(t => t.kind !== 'mock');
  noMock.weeks[12].days[6].minutes = 30;
  invalid(normalizePlan(noMock, catalog()), 'thiếu việc thi');

  const gap = bundleOf();
  gap.weeks[5].start = '2027-02-09';
  invalid(normalizePlan(gap, catalog()), 'không nối tiếp');

  const examDay = bundleOf();
  examDay.exam.date = '2027-12-04';
  invalid(normalizePlan(examDay, catalog()), 'ngày thi');

  const check = bundleOf();
  delete check.weeks[0].days[5].checklist;
  invalid(normalizePlan(check, catalog()), 'checklist');

  const phase = bundleOf();
  phase.weeks[13].phase = 'n5';
  invalid(normalizePlan(phase, catalog()), 'chặng');

  invalid(normalizePlan(null, catalog()), 'cần đối tượng');
  invalid(checkBundle({ schemaVersion: 2 }), 'schemaVersion');
});

test('source faults: schema, path, merged copy, listing', () => {
  const run = (edit: (f: SourceFiles) => void) => { const f = source(); edit(f); return validateSource(f); };
  assert.ok(validateSource(source()).ok);
  const week = (f: SourceFiles, i: number) => f.weeks[i].data as { days: { tasks: Record<string, unknown>[]; weekday: string }[]; lesson: Record<string, unknown> | null };

  invalid(run(f => { week(f, 4).days[1].tasks[1].kind = 'nope'; }), 'tuần 5.*sai schema.*enum');
  invalid(run(f => { delete week(f, 0).days[0].tasks[0].minutes; }), 'thiếu trường minutes');
  invalid(run(f => { (f.plan as { weeks: { file: string }[] }).weeks[0].file = '../plan.json'; }), 'ngoài thư mục weeks');
  invalid(run(f => { (f.plan as { weeks: { file: string }[] }).weeks[0].file = 'weeks/../../x.json'; }), 'ngoài thư mục weeks');
  invalid(run(f => { (f.plan as { weeks: { file: string }[] }).weeks[0].file = '/etc/week-01.json'; }), 'ngoài thư mục weeks');
  invalid(run(f => { f.weeks[0].file = 'weeks/week-02.json'; }), 'khác manifest');
  invalid(run(f => { week(f, 0).days[0].weekday = 'tue'; }), 'không khớp lịch thật');
  invalid(run(f => { week(f, 7).days[2].tasks[0].id = 'w08-thu-anki'; }), 'ID không khớp tuần và thứ');
  invalid(run(f => { ((f.merged as { weeks: unknown[] }).weeks[9] as { days: { tasks: { minutes: number }[] }[] }).days[0].tasks[1].minutes = 36; }), 'all-weeks.json lệch weeks/week-10.json');
  invalid(run(f => { (f.merged as { weeks: unknown[] }).weeks.pop(); }), 'all-weeks.json có 47');
  invalid(run(f => { ((f.merged as { plan: { exam: { date: string } } }).plan).exam.date = '2027-12-12'; }), 'lệch plan.json');
  invalid(run(f => { f.listing = [...(f.listing ?? []), 'week-49.json']; }), 'ngoài manifest');
  invalid(run(f => { (f.plan as { weeks: { milestones: string[] }[] }).weeks[12].milestones = []; }), 'milestone lệch manifest');
  invalid(run(f => { week(f, 2).days[5].tasks[1].title = 'x'; ((f.plan as { selfCheckChecklist: string[] }).selfCheckChecklist)[0] = 'khác'; }), 'lệch');
});

test('review of the previous lesson carries that lesson, not the current one', () => {
  const r = normalizePlan(bundleOf(), catalog());
  assert.ok(r.ok);
  const wk1 = find(r.value, 'w01-fri-2');
  assert.deepEqual([wk1.lesson, wk1.reviewLesson, wk1.mode, wk1.external], [12, 12, 'manual', undefined]);
  const wk14 = find(r.value, 'w14-fri-2');
  assert.deepEqual([wk14.lesson, wk14.reviewLesson, wk14.mode, wk14.external], [25, 25, 'manual', undefined]);
  // Same-day work for the current lesson keeps the current lesson.
  assert.equal(find(r.value, 'w14-fri-3').lesson, 26);
  assert.equal(find(r.value, 'w14-fri-3').external, true);
  // A reviewed lesson the catalog does not classify is reported, not silently manual.
  const c = stub(n5.filter(n => n !== 12), { unsupportedLessons: n4 });
  const missing = normalizePlan(bundleOf(), c);
  assert.equal(!missing.ok && missing.code, 'unavailable');
});

test('work the app opens carries app text, off-app work keeps the source text', () => {
  const r = normalizePlan(bundleOf(), catalog());
  assert.ok(r.ok);
  for (const t of tasksOf(r.value)) {
    if (t.mode === 'due' || t.mode === 'vocab') assert.doesNotMatch(t.title + t.details, /anki/i, t.id);
  }
  assert.equal(find(r.value, 'w01-mon-anki').title, 'Ôn thẻ đến hạn');
  assert.equal(find(r.value, 'w01-tue-2').mode, 'vocab');
  assert.doesNotMatch(find(r.value, 'w01-tue-2').details, /Anki|nửa đầu/);
  // Lesson 26 is studied outside the app, so the source guidance stays accurate there.
  assert.equal(find(r.value, 'w14-mon-2').mode, 'manual');
  assert.match(find(r.value, 'w14-mon-2').details, /Anki/);
  assert.match(find(r.value, 'w39-mon-2').details, /Anki/);
});

test('shortened calendar and disagreeing milestone copies are rejected', () => {
  const short = bundleOf();
  short.weeks.pop();
  short.phases[3].weeks = [40, 47];
  short.exam.date = short.weeks[46].end;
  invalid(normalizePlan(short, catalog()), 'cần đúng 48 tuần');

  const scope = source();
  const w13 = scope.weeks[12].data as { days: { milestone?: { scope: string } }[] };
  w13.days[6].milestone!.scope = 'Một đề N5 rút gọn';
  ((scope.merged as { weeks: unknown[] }).weeks[12] as typeof w13).days[6].milestone!.scope = 'Một đề N5 rút gọn';
  invalid(validateSource(scope), 'tuần 13.*mock-1: scope ở cấp ngày khác cấp tuần');

  const tentative = source();
  const w48 = tentative.weeks[47].data as { days: { milestone?: { tentative?: boolean } }[] };
  delete w48.days[6].milestone!.tentative;
  ((tentative.merged as { weeks: unknown[] }).weeks[47] as typeof w48).days[6].milestone!.tentative = undefined;
  invalid(validateSource(tentative), 'tentative ở cấp ngày');

  const exam = source();
  (exam.plan as { exam: { date: string } }).exam.date = '2027-12-04';
  (exam.merged as { plan: { exam: { date: string } } }).plan.exam.date = '2027-12-04';
  invalid(validateSource(exam), 'exam');
});

test('catalog revision survives a temporary load failure but follows real data changes', async () => {
  const full = await loadCatalog();
  const failing = (bad: number[]) => (n: number) => (bad.includes(n) ? Promise.reject(new Error('chunk')) : lessonSource(n));
  const without5 = await loadCatalog(undefined, failing([5]));
  assert.deepEqual(without5.unavailableLessons, [5]);
  assert.equal(without5.revision, full.revision);
  assert.equal((await loadCatalog(undefined, failing([13]))).revision, full.revision);
  assert.equal((await loadCatalog(undefined, failing([5, 13, 25]))).revision, full.revision);
  // Lesson 13 data really changed: reordered words get the same IDs for different words.
  const reordered = await loadCatalog(undefined, async n => {
    const s = await lessonSource(n);
    return n === 13 ? { ...s, vocab: [...s.vocab].reverse() } : s;
  });
  assert.notEqual(reordered.revision, full.revision);
  // Added word at the end, and removed grammar point.
  const extra = await loadCatalog(undefined, async n => {
    const s = await lessonSource(n);
    return n === 20 ? { ...s, vocab: [...s.vocab, { id: 'extra', word: 'extra' }] } : s;
  });
  assert.notEqual(extra.revision, full.revision);
  const fewer = await loadCatalog(undefined, async n => {
    const s = await lessonSource(n);
    return n === 7 ? { ...s, grammar: s.grammar.slice(1) } : s;
  });
  assert.notEqual(fewer.revision, full.revision);
});

test('lesson 13 work stays openable while another lesson fails and recovers after retry', async () => {
  const bundle = await loadPlanBundle();
  const ok = await loadCatalog();
  const degraded = await loadCatalog(undefined, n => (n === 5 ? Promise.reject(new Error('chunk')) : lessonSource(n)));
  const a = normalizePlan(bundle, ok);
  const b = normalizePlan(bundle, degraded);
  assert.ok(a.ok && b.ok);
  assert.equal(a.value.revision, b.value.revision);
  assert.deepEqual(degraded.lessons[13], ok.lessons[13]);
  const recovered = await loadCatalog();
  assert.equal(recovered.revision, ok.revision);
});
