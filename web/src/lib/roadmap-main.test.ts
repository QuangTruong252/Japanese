import assert from 'node:assert/strict';
import test from 'node:test';
import type { Enrollment, Phase, Work } from './roadmap-contract.ts';
import { createFixture } from './roadmap-fixtures.ts';
import {
  changedSettings, choicesFor, dayRows, dayTotals, draftErrors, draftFromEnrollment, examSlack, latestManualEvidence,
  noBreak, extraReview, clockFor, phaseMilestones, canEnroll, dayContent, enrollCheck, shiftTemplate, remainingMinutes, todayView, visibleWork, weekRange, workAccess, defaultDraft, initialPhase, PHASE_COLLAPSED,
} from './roadmap-main.ts';

const work = (over: Partial<Work>): Work => ({
  id: 'w', originId: 'w', enrollmentId: 'e', templateId: 't', day: '2027-01-04', originalDay: '2027-01-04',
  kind: 'vocab', title: 'T', mode: 'vocab', lesson: 13, required: true, minutes: 35, status: 'pending',
  targetIds: [], completedIds: [], exemptIds: [], dependsOn: [], successorIds: [], version: 1, ...over,
});

test('remaining minutes scale with unfinished targets, manual keeps estimate', () => {
  const ids = Array.from({ length: 15 }, (_, i) => 'v' + i);
  assert.equal(remainingMinutes(work({ targetIds: ids, completedIds: ids.slice(0, 7), status: 'active' })), 19);
  assert.equal(remainingMinutes(work({ mode: 'manual', minutes: 25, targetIds: ids, completedIds: ids })), 25);
  assert.equal(remainingMinutes(work({ status: 'done' })), 0);
});

test('today view: resume beats next, dependency waits, deferred is not done', () => {
  const f = createFixture('resume');
  const enrollment = f.inputs.enrollment;
  const snapshot = f.preview;
  const today = f.inputs.today;
  const base = { enrollment, snapshot, today, template: f.inputs.template };
  const v = todayView(base);
  assert.ok(v.kind === 'resume' || v.kind === 'next');
  const a = work({ id: 'a', status: 'done' }), b = work({ id: 'b', dependsOn: ['c'] }), c = work({ id: 'c', status: 'pending' });
  const mk = (works: Work[]) => ({ ...snapshot, work: works, daily: { ...snapshot.daily, workIds: works.map(w => w.id) } });
  const next = todayView({ ...base, snapshot: mk([a, b, c]) });
  assert.equal(next.kind === 'next' && next.work.id, 'c');
  assert.equal(todayView({ ...base, snapshot: mk([a, work({ id: 'd', status: 'deferred' })]) }).kind, 'moved');
  assert.equal(todayView({ ...base, snapshot: mk([a, work({ id: 'e', status: 'blocked' })]) }).kind, 'attention');
  assert.equal(todayView({ ...base, snapshot: mk([a]) }).kind, 'done');
  assert.equal(todayView({ ...base, enrollment: null }).kind, 'none');
  assert.equal(todayView({ ...base, enrollment: { ...enrollment, state: 'paused' } }).kind, 'paused');
  assert.equal(todayView({ ...base, today: '2026-12-30', enrollment: { ...enrollment, start: '2027-01-04' } }).kind, 'before');
});

test('visible rows keep the active work even beyond the limit', () => {
  const ws = ['a', 'b', 'c', 'd', 'e'].map(id => work({ id, status: id === 'e' ? 'active' : 'pending' }));
  assert.deepEqual(visibleWork(ws, 'e', 3, false).map(w => w.id), ['a', 'b', 'e']);
  assert.equal(visibleWork(ws, 'e', 3, true).length, 5);
});

test('settings diff, choices and draft validation', () => {
  const f = createFixture('normal');
  const e: Enrollment = f.inputs.enrollment;
  const d = draftFromEnrollment(e);
  assert.deepEqual(changedSettings(e, d), {});
  assert.deepEqual(changedSettings(e, { ...d, weekdayMinutes: 45, state: 'paused' }), { weekdayMinutes: 45, state: 'paused' });
  assert.deepEqual(choicesFor('weekdayMinutes', 50), [30, 45, 50, 60, 90]);
  assert.equal(draftErrors(defaultDraft('2027-01-05'), false).start, 'Chọn một ngày thứ Hai');
  assert.equal(draftErrors(defaultDraft('2027-01-04'), false).start, undefined);
  assert.equal(draftErrors(defaultDraft('2027-01-05'), true).start, undefined);
});

test('work link access: only today, own enrollment, valid status', () => {
  const f = createFixture('normal');
  const e = f.inputs.enrollment;
  const today = f.inputs.today;
  const w = work({ enrollmentId: e.id, day: today, mode: 'manual', required: true });
  const at = (over: Partial<Work>, extra = {}) => workAccess({ work: { ...w, ...over }, enrollment: e, today, latestManual: null, ...extra });
  assert.deepEqual(at({}), { ok: true, action: 'confirm' });
  assert.deepEqual(at({ day: '2027-01-03' }), { ok: true, action: 'none' });
  assert.deepEqual(at({ status: 'blocked' }), { ok: true, action: 'none' });
  assert.deepEqual(at({ mode: 'vocab', status: 'active' }), { ok: true, action: 'resume' });
  assert.equal(at({ enrollmentId: 'other' }).ok, false);
  assert.equal(workAccess({ work: null, enrollment: e, today, latestManual: null }).ok, false);
  const ev = { id: 'm1', workId: w.id, at: 'x', source: 'manual' as const, targetIds: [] };
  assert.equal(at({ status: 'done' }, { latestManual: ev }).ok && (at({ status: 'done' }, { latestManual: ev }) as { action: string }).action, 'undo');
  const undo = { ...ev, id: 'u1', source: 'undo' as const, reverses: 'm1' };
  assert.equal(latestManualEvidence([ev, undo], w.id), null);
  assert.equal(latestManualEvidence([ev], w.id)?.id, 'm1');
});

test('dates and labels', () => {
  assert.equal(weekRange('2027-01-04', '2027-01-10'), '04\u2060–\u206010/01');
  assert.equal(weekRange('2027-03-29', '2027-04-04'), '29/03\u2060–\u206004/04');
  assert.equal(examSlack('2027-01-04', '2027-12-05', 48), 0);
  assert.equal(noBreak('Bài 13–25'), 'Bài\u00a013\u2060–\u206025');
  assert.equal(noBreak('15 phút'), '15\u00a0phút');
  const phase: Phase = { id: 'n5', name: 'x', weeks: [1, 13], summary: '' };
  const ms = [
    { id: 'mock-1', name: 'a', level: 'N5' as const, scope: '', date: '2027-04-04', week: 13 },
    { id: 'exam', name: 'b', level: 'N4' as const, scope: '', date: '2027-12-05', week: 13 },
  ];
  assert.deepEqual(phaseMilestones(phase, ms).map(m => m.id), ['mock-1']);
});

test('week rows: preview templates have no ids, delivered days use real work', () => {
  const f = createFixture('normal');
  const rows = dayRows(f.inputs.template, null);
  assert.ok(rows.length > 0 && rows.every(r => r.workId === null && r.status === null));
  const real = dayRows(f.inputs.template, f.preview);
  assert.ok(real.every(r => r.workId));
  assert.equal(dayTotals(real).required, f.preview.work.filter(w => w.required && w.status !== 'deferred').length);
});

test('work access is read-only outside the exam window even for pending work today', () => {
  const f = createFixture('normal');
  const e = f.inputs.enrollment;
  const late = '2027-12-06';
  const w = work({ enrollmentId: e.id, day: late, mode: 'manual' });
  assert.deepEqual(workAccess({ work: w, enrollment: e, today: late, latestManual: null }), { ok: true, action: 'none' });
  const before = work({ enrollmentId: e.id, day: '2026-12-30', mode: 'vocab' });
  assert.deepEqual(workAccess({ work: before, enrollment: e, today: '2026-12-30', latestManual: null }), { ok: true, action: 'none' });
});

test('today is not done while its own required work waits for placement', () => {
  const f = createFixture('busy');
  const done = work({ id: 'a', status: 'done' });
  const snapshot = { ...f.preview, work: [done], daily: { ...f.preview.daily, workIds: ['a'] } };
  const base = { enrollment: f.inputs.enrollment, snapshot, today: f.inputs.today, template: f.inputs.template };
  assert.equal(todayView(base).kind, 'done');
  const v = todayView({ ...base, unplacedToday: 2 });
  assert.equal(v.kind, 'attention');
  assert.equal(v.kind === 'attention' && v.unplaced, 2);
  assert.equal(todayView({ ...base, snapshot: null, unplacedToday: 2 }).kind, 'attention');
});

test('enroll: preview shifts with the chosen start and mismatch blocks confirm', () => {
  const f = createFixture('normal');
  const weekRanges = [{ week: 1, start: '2027-01-04', end: '2027-01-10' }, { week: 2, start: '2027-01-11', end: '2027-01-17' }];
  const input = { planStart: '2027-01-04', exam: '2027-12-05', weeks: 48, today: '2026-12-20', weekRanges };
  const same = enrollCheck({ ...input, draftStart: '2027-01-04' });
  assert.equal(same.fits, true);
  assert.equal(canEnroll(same, { mode: 'fresh' }), true);
  const off = enrollCheck({ ...input, draftStart: '2027-01-11' });
  assert.equal(off.shift, 7);
  assert.equal(off.slack, -7);
  assert.equal(canEnroll(off, { mode: 'fresh' }), false);
  assert.equal(shiftTemplate({ ...f.inputs.template, day: '2027-01-04' }, off.shift).day, '2027-01-11');
  const mid = enrollCheck({ ...input, today: '2027-01-12', draftStart: '2027-01-11' });
  assert.equal(mid.midTerm, true);
  assert.equal(mid.currentWeek, 2);
  assert.equal(canEnroll(mid, { mode: 'current', joinedOn: '2027-01-12', learnedThroughLesson: 13 }), true);
  assert.equal(canEnroll(off, { mode: 'current', joinedOn: '2027-01-12', learnedThroughLesson: 13 }), false);
});

test('enroll: fresh start already in the past is refused, current-week join stays allowed', () => {
  const weekRanges = [{ week: 1, start: '2027-01-04', end: '2027-01-10' }, { week: 2, start: '2027-01-11', end: '2027-01-17' }];
  const input = { planStart: '2027-01-04', exam: '2027-12-05', weeks: 48, today: '2027-01-12', weekRanges };
  const past = enrollCheck({ ...input, draftStart: '2027-01-04' });
  assert.equal(past.fits, true);
  assert.equal(past.past, true);
  assert.equal(canEnroll(past, { mode: 'fresh' }), false);
  assert.equal(canEnroll(past, { mode: 'current', joinedOn: '2027-01-12', learnedThroughLesson: 13 }), true);
});

test('work access: only a stale active launchable work with a valid draft may resume', () => {
  const f = createFixture('normal');
  const e = f.inputs.enrollment;
  const today = '2027-01-05';
  const old = work({ enrollmentId: e.id, day: '2027-01-04', mode: 'vocab', status: 'active' });
  const at = (w: Work, resumable?: boolean) => workAccess({ work: w, enrollment: e, today, latestManual: null, resumable });
  assert.deepEqual(at(old), { ok: true, action: 'none' });
  assert.deepEqual(at(old, true), { ok: true, action: 'resume' });
  // Việc pending của ngày đã qua học được ngay (học muộn); ngày tương lai vẫn chỉ xem.
  assert.deepEqual(at({ ...old, status: 'pending' }), { ok: true, action: 'start' });
  assert.deepEqual(at({ ...old, status: 'pending', mode: 'manual' }), { ok: true, action: 'none' });
  assert.deepEqual(at({ ...old, status: 'pending', day: '2027-01-06' }), { ok: true, action: 'none' });
  assert.deepEqual(at({ ...old, mode: 'manual' }, true), { ok: true, action: 'none' });
  assert.deepEqual(at({ ...old, day: '2027-01-06' }, true), { ok: true, action: 'none' });
});

test('day content: rest comes from the template, not from an empty snapshot', () => {
  const f = createFixture('normal');
  const study = { ...f.inputs.template, rest: false };
  assert.equal(dayContent(study, [], 2), 'waiting');
  assert.equal(dayContent(study, [], 0), 'empty');
  assert.equal(dayContent({ ...study, rest: true }, [], 0), 'rest');
  assert.equal(dayContent(study, dayRows(study, null), 0), 'list');
});

test('extra review shows 4 beyond the 20 batch but links only after the batch is done', () => {
  const normal = createFixture('normal').preview;
  assert.equal(normal.outstandingDue, 4);
  const open = extraReview(normal.work, normal.outstandingDue, '/on-tap');
  assert.deepEqual(open, { count: 4, href: undefined });
  const due = normal.work.find(w => w.mode === 'due')!;
  assert.equal(due.targetIds.length, 20);
  const finished = normal.work.map(w => w.mode === 'due' ? { ...w, status: 'done' as const } : w);
  assert.equal(extraReview(finished, 4, '/on-tap').href, '/on-tap');
  assert.equal(extraReview(finished, 4).href, undefined);
});

test('preview clock follows the scenario day, real clock otherwise', () => {
  assert.equal(clockFor(true, '2027-01-04T05:00:00Z')().toISOString(), '2027-01-04T05:00:00.000Z');
});

test('review minutes follow the real card count, capped by the day slot', () => {
  const due = work({ mode: 'due', minutes: 15, targetIds: Array.from({ length: 5 }, (_, i) => 'c' + i), completedIds: [], exemptIds: [], status: 'pending' });
  assert.equal(remainingMinutes(due), 1);
  assert.equal(remainingMinutes({ ...due, targetIds: Array.from({ length: 80 }, (_, i) => 'c' + i) }), 11);
  assert.equal(remainingMinutes({ ...due, minutes: 5, targetIds: Array.from({ length: 80 }, (_, i) => 'c' + i) }), 5);
});

test('initialPhase: chưa nhớ, đã nhớ, đã thu gọn, chưa bắt đầu', () => {
  const phases = [{ id: 'n5' }, { id: 'n4a' }] as unknown as Phase[];
  assert.equal(initialPhase(null, 'n4a', phases), 'n4a');
  assert.equal(initialPhase('n5', 'n4a', phases), 'n5');
  assert.equal(initialPhase(PHASE_COLLAPSED, 'n4a', phases), null);
  assert.equal(initialPhase(null, null, phases), 'n5');
});
