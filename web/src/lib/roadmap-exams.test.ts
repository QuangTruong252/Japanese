import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Assessment, ExamAttempt, Milestone, Work } from './roadmap-contract.ts';
import { createFixture } from './roadmap-fixtures.ts';
import { createFakeStore } from './roadmap-fake.ts';
import {
  assessmentId, attemptRequest, attendanceRequest, buildAttempt, compareAttempts, coverageOf,
  createRetryable, changedElsewhere, defaultSectionNames, expectedSections, isIncomplete, groupKey, emptyForm, examAttempts, groupExamWork, nextAttempt,
  parseNumber, totalOf, weakGroups, type AttemptForm,
} from './roadmap-exams.ts';

const key = { examId: 'mock-2', originalDay: '2027-06-27', attempt: 1 };
const mock2: Milestone = {
  id: 'mock-2', name: 'Thi thử 2', level: 'N4', scope: 'Nửa đề N4: phần từ vựng và ngữ pháp', date: '2027-06-27', week: 25,
};

function filled(over: Partial<AttemptForm> = {}): AttemptForm {
  const f = emptyForm({ name: 'Thi thử 2', level: 'N4', scope: mock2.scope, sections: ['Từ vựng', 'Ngữ pháp'] });
  f.takenOn = '2027-06-27';
  f.sections[0] = { ...f.sections[0], score: '20', maximum: '25', minutes: '25' };
  f.sections[1] = { ...f.sections[1], score: '0', maximum: '30', minutes: '30' };
  return { ...f, ...over };
}

function work(over: Partial<Work>): Work {
  return {
    id: 'w', originId: 'w', enrollmentId: 'e', templateId: 'w', day: '2027-06-27', originalDay: '2027-06-27',
    kind: 'mock', title: 'Từ vựng', mode: 'mock', lesson: null, required: true, minutes: 25, status: 'pending',
    targetIds: [], completedIds: [], exemptIds: [], dependsOn: [], successorIds: [], version: 1, examId: 'mock-2', ...over,
  };
}

test('ô trống là chưa nhập, 0 là 0', () => {
  assert.deepEqual(parseNumber(''), { ok: true, value: null });
  assert.deepEqual(parseNumber(' 0 '), { ok: true, value: 0 });
  assert.deepEqual(parseNumber('1,5'), { ok: true, value: 1.5 });
  for (const bad of ['abc', '1e3', 'Infinity', '--1']) assert.equal(parseNumber(bad).ok, false);
});

test('tuần 25: chỉ hai phần, không ép nghe, tổng giữ 0 đúng', () => {
  const works = [
    work({ id: 'w25-sun-1', originId: 'w25-sun-1', title: 'Từ vựng' }),
    work({ id: 'w25-sun-2', originId: 'w25-sun-2', title: 'Ngữ pháp', minutes: 30 }),
    work({ id: 'w25-sun-3', kind: 'review', mode: 'manual', title: 'Chữa đề' }),
  ];
  const [group] = groupExamWork(works);
  assert.deepEqual(group.sections, ['Từ vựng', 'Ngữ pháp']);
  assert.deepEqual(group.reviewWorkIds, ['w25-sun-3']);
  assert.equal(coverageOf('mock-2', mock2), 'partial');
  const built = buildAttempt(filled(), key, 'final');
  assert.ok(built.ok);
  assert.equal(built.attempt.status, 'complete');
  assert.equal(built.attempt.sections[1].score, 0);
  assert.deepEqual(totalOf(built.attempt), { score: 20, maximum: 55 });
  assert.equal(built.attempt.reviewed, false);
});

test('tuần 46: hai đề khác ID, mỗi đề một khóa', () => {
  const fixture = createFixture('mock');
  const all = fixture.history!.snapshots.flatMap(s => s.work);
  const groups = groupExamWork(all);
  assert.deepEqual(groups.map(g => g.examId).sort(), ['mock-4', 'w46-sat-1']);
  const sat = groups.find(g => g.examId === 'w46-sat-1')!;
  const sun = groups.find(g => g.examId === 'mock-4')!;
  assert.equal(sat.workIds.length, 1);
  assert.equal(sun.workIds.length, 3);
  assert.deepEqual(defaultSectionNames(sat), ['']);
  assert.equal(defaultSectionNames(sun).length, 3);
  assert.notEqual(assessmentId('e', sat.examId, sat.originalDay, 1), assessmentId('e', sun.examId, sun.originalDay, 1));
});

test('chặn trống ở bản cuối, nhận trống ở nháp, từ chối sai thang', () => {
  const empty = filled();
  empty.sections[1].score = '';
  const final = buildAttempt(empty, key, 'final');
  assert.ok(!final.ok && final.issues.some(i => i.path === 'sections'));
  const draft = buildAttempt(empty, key, 'draft');
  assert.ok(draft.ok);
  assert.equal(draft.attempt.status, 'draft');
  assert.equal(draft.attempt.sections[1].score, null);
  const partial = buildAttempt({ ...empty, partial: true }, key, 'final');
  assert.ok(partial.ok);
  assert.equal(partial.attempt.status, 'partial');
  assert.equal(totalOf(partial.attempt), null);

  const bad = (patch: Partial<AttemptForm['sections'][number]>, over: Partial<AttemptForm> = {}) => {
    const f = filled(over);
    f.sections[0] = { ...f.sections[0], ...patch };
    const r = buildAttempt(f, key, 'final');
    return r.ok ? [] : r.issues.map(i => i.path + ':' + i.code);
  };
  assert.deepEqual(bad({ score: '-1' }), ['sections.0.score:range']);
  assert.deepEqual(bad({ score: '26' }), ['sections.0.score:range']);
  assert.deepEqual(bad({ maximum: '0', score: '0' }), ['sections.0.maximum:maximum']);
  assert.deepEqual(bad({ score: '12.5' }), ['sections.0.score:integer']);
  assert.deepEqual(bad({ score: '12.5' }, { scoring: 'points' }), []);
  assert.deepEqual(bad({ minutes: '-5' }), ['sections.0.minutes:minutes']);
  assert.deepEqual(bad({ score: 'x' }), ['sections.0.score:number']);
  assert.ok(buildAttempt({ ...filled(), takenOn: '2027-02-30' }, key, 'draft').ok === false);
});

test('vắng không cần phần và không thành đã rà', () => {
  const f = emptyForm({ name: 'Thi thử 3', level: 'N4', scope: 'Một đề đủ', sections: [''] });
  const r = buildAttempt({ ...f, absent: true }, key, 'final');
  assert.ok(r.ok);
  assert.equal(r.attempt.status, 'absent');
  assert.deepEqual(r.attempt.sections, []);
  assert.equal(r.attempt.takenOn, null);
  assert.ok(!buildAttempt({ ...filled(), reviewed: true }, key, 'draft').ok);
});

test('nhật ký lỗi: không target vẫn hợp lệ, target lạ bị chặn, xác nhận không có lỗi', () => {
  const mistake = { question: 'Câu 7', group: 'grammar' as const, cause: 'nhầm', note: '' };
  assert.ok(buildAttempt(filled({ mistakes: [mistake] }), key, 'final', new Set(['grammar-13-01'])).ok);
  const withTarget = buildAttempt(filled({ mistakes: [{ ...mistake, targetId: 'grammar-99-01' }] }), key, 'final', new Set(['grammar-13-01']));
  assert.ok(!withTarget.ok && withTarget.issues[0].code === 'target');
  const none = buildAttempt(filled({ reviewed: true }), key, 'final');
  assert.ok(none.ok && none.attempt.reviewed && none.attempt.mistakes.length === 0);
  assert.ok(!buildAttempt(filled({ mistakes: [{ ...mistake, question: ' ' }] }), key, 'final').ok);
});

function attempt(n: number, groups: ExamAttempt['mistakes'][number]['group'][], over: Partial<ExamAttempt> = {}): ExamAttempt {
  const f = filled({
    takenOn: '2027-10-0' + n,
    mistakes: groups.map((g, i) => ({ question: 'Câu ' + (i + 1), group: g, cause: '', note: '' })),
  });
  const r = buildAttempt(f, { ...key, attempt: n }, 'final');
  assert.ok(r.ok);
  return { ...r.attempt, ...over };
}

test('điểm yếu: tối đa 3 nhóm, hòa chọn nhóm sai ở lần mới hơn', () => {
  const list = [
    attempt(1, ['vocab', 'vocab', 'reading']),
    attempt(2, ['kanji', 'reading', 'listening', 'grammar']),
    attempt(3, ['grammar', 'vocab']),
  ];
  const top = weakGroups(list);
  assert.equal(top.length, 3);
  assert.deepEqual(top.map(w => [w.group, w.count]), [['vocab', 3], ['grammar', 2], ['reading', 2]]);
  // reading và grammar cùng 2 lần: grammar còn sai ở lần 3 nên đứng trước.
  const tie = weakGroups(list.slice(0, 2));
  assert.deepEqual(tie.map(w => w.group), ['reading', 'vocab', 'kanji']);
  assert.equal(weakGroups(list)[0].attempts, 2);
  assert.deepEqual(weakGroups([attempt(1, [])]), []);
});

test('so sánh cùng phạm vi, không trộn hệ điểm hoặc nửa đề với cả đề', () => {
  const a1 = attempt(1, []);
  const a2 = attempt(2, [], {});
  a2.sections[0].score = 22;
  const points = { ...attempt(3, []), scoring: 'points' as const };
  const half = { ...attempt(4, []), scope: 'Một đề N4 đủ giờ' };
  const series = compareAttempts([a2, points, half, a1]);
  assert.equal(series.length, 3);
  const main = series.find(s => s.attempts.length === 2)!;
  assert.deepEqual(main.attempts.map(a => a.attempt), [1, 2]);
  assert.deepEqual(main.change, { score: 2, maximum: 55 });
  assert.ok(series.filter(s => s !== main).every(s => s.change === null));
  assert.equal(compareAttempts([attempt(1, [], { status: 'partial' })]).length, 0);
});

test('làm lại giữ lần đầu, lưu nháp rồi bản cuối qua store có version', async () => {
  const fixture = createFixture('mock');
  const store = createFakeStore(fixture);
  const ctx = { enrollmentId: fixture.history!.enrollment.id, week: 46 };
  let saved: Assessment[] = [];
  const save = async (a: ExamAttempt) => {
    const existing = saved.find(x => x.id === assessmentId(ctx.enrollmentId, a.examId, a.originalDay, a.attempt));
    const res = await store.saveAssessment(attemptRequest(ctx, a, existing, 'r' + saved.length + a.attempt + (existing?.version ?? 0), 'now'));
    if (res.ok) saved = [...saved.filter(x => x.id !== res.value.id), res.value];
    return res;
  };
  const k = { examId: 'mock-4', originalDay: '2027-11-21', attempt: 1 };
  const draft = buildAttempt(filled(), k, 'draft');
  assert.ok(draft.ok);
  const r1 = await save(draft.attempt);
  assert.ok(r1.ok && r1.value.version === 1);
  const finalAttempt = buildAttempt(filled(), k, 'final');
  assert.ok(finalAttempt.ok);
  const r2 = await save(finalAttempt.attempt);
  assert.ok(r2.ok && r2.value.version === 2);
  assert.equal(nextAttempt(saved, 'mock-4'), 2);
  const again = buildAttempt(filled(), { ...k, attempt: 2 }, 'final');
  assert.ok(again.ok);
  assert.ok((await save(again.attempt)).ok);
  assert.deepEqual(examAttempts(saved, 'mock-4').map(a => [a.payload.attempt, a.version]), [[1, 2], [2, 1]]);
  const stale = attemptRequest(ctx, finalAttempt.attempt, { ...saved[0], version: 1 }, 'stale', 'now');
  const conflict = await store.saveAssessment(stale);
  assert.ok(!conflict.ok && conflict.code === 'conflict');
});

test('X1: thử lại sau lỗi lưu gửi đúng yêu cầu cũ, store không ghi đôi', async () => {
  const fixture = createFixture('mock');
  const store = createFakeStore(fixture);
  const ctx = { enrollmentId: fixture.history!.enrollment.id, week: 46 };
  let n = 0;
  let clock = 0;
  const retry = createRetryable(() => 'r' + ++n);
  const draft = buildAttempt(filled(), { examId: 'mock-4', originalDay: '2027-11-21', attempt: 1 }, 'draft');
  assert.ok(draft.ok);
  const send = () => retry.prepare('draft|0|' + JSON.stringify(draft.attempt),
    id => attemptRequest(ctx, draft.attempt, undefined, id, 'at' + ++clock));
  store.failNextWrite();
  const first = send();
  const failed = await store.saveAssessment(first);
  assert.ok(!failed.ok && failed.code === 'storage');
  const second = send();
  assert.deepEqual(second, first);
  const ok = await store.saveAssessment(second);
  assert.ok(ok.ok && ok.value.version === 1);
  const replay = await store.saveAssessment(send());
  assert.ok(replay.ok && replay.value.version === 1);
  // Kiểu lưu khác (bản cuối) là ý định khác nên dựng yêu cầu mới.
  retry.release();
  const other = retry.prepare('final|1|x', id => attemptRequest(ctx, draft.attempt, ok.value, id, 'later'));
  assert.notEqual(other.requestId, first.requestId);
  assert.equal(other.expectedVersion, 1);
});

test('W9.2: giữ version gốc, phát hiện bản đổi ở nơi khác hoặc lần mới bị tạo trước', () => {
  const base = { id: 'a', enrollmentId: 'e', week: 46, version: 1, updatedAt: 't', type: 'mock', payload: attempt(1, []) } as Assessment;
  const v2 = { ...base, version: 2 } as Assessment;
  assert.equal(changedElsewhere(base, base), false);
  assert.equal(changedElsewhere(base, v2), true);
  // Bản chính editor vừa lưu (v2) đứng trước props cũ (v1): không phải thay đổi bên ngoài.
  assert.equal(changedElsewhere(v2, base), false);
  assert.equal(changedElsewhere(null, undefined), false);
  assert.equal(changedElsewhere(null, base), true);
  // Yêu cầu dùng bản gốc, không dùng bản mới hơn trong props.
  assert.equal(attemptRequest({ enrollmentId: 'e', week: 46 }, attempt(1, []), base, 'r', 't').expectedVersion, 1);
});

test('W9.3: xóa phần theo lịch thì không được ghi đủ phần', () => {
  const expected = ['Từ vựng', 'Ngữ pháp'];
  const f = filled();
  f.sections = [f.sections[0]];
  assert.equal(isIncomplete(f, expected), true);
  const final = buildAttempt(f, { ...key, expected }, 'final');
  assert.ok(!final.ok);
  const part = buildAttempt({ ...f, partial: true }, { ...key, expected }, 'final');
  assert.ok(part.ok && part.attempt.status === 'partial');
  assert.equal(totalOf(part.attempt), null);
  assert.ok(buildAttempt(f, { ...key, expected }, 'draft').ok);
  // Đủ phần thì vẫn complete, 0 vẫn là điểm.
  const full = buildAttempt(filled(), { ...key, expected }, 'final');
  assert.ok(full.ok && full.attempt.status === 'complete');
  assert.equal(isIncomplete(filled(), expected), false);
  assert.deepEqual(expectedSections({ sections: ['Cả đề'] }), []);
});

test('W9.4: nhóm theo ngày gốc, một việc gốc chỉ đếm một lần, chữa đề nối đúng nhóm', () => {
  const a = work({ id: 'a', originId: 'a', examId: 'x', originalDay: '2027-11-20', title: 'Từ vựng', minutes: 25 });
  const b = work({ id: 'b', originId: 'b', examId: 'x', originalDay: '2027-11-21', title: 'Ngữ pháp', minutes: 30 });
  const split = [
    work({ id: 'c', originId: 'c', examId: 'y', title: 'Nghe', minutes: 40, status: 'deferred' }),
    work({ id: 'c.1', originId: 'c', examId: 'y', title: 'Nghe', minutes: 25, day: '2027-06-28' }),
    work({ id: 'c.2', originId: 'c', examId: 'y', title: 'Nghe', minutes: 10, day: '2027-06-29' }),
    work({ id: 'd', originId: 'd', examId: 'y', title: 'Đọc', minutes: 20 }),
  ];
  const groups = groupExamWork([a, b, ...split, work({ id: 'r', kind: 'review', examId: 'x', originalDay: '2027-11-21' })]);
  assert.deepEqual(groups.map(g => g.key).sort(), [groupKey('x', '2027-11-20'), groupKey('x', '2027-11-21'), groupKey('y', '2027-06-27')].sort());
  const y = groups.find(g => g.examId === 'y')!;
  assert.deepEqual(y.sections, ['Nghe', 'Đọc']);
  assert.equal(y.minutes, 55);
  assert.deepEqual(y.workIds.sort(), ['c', 'c.1', 'c.2', 'd']);
  assert.deepEqual(groups.find(g => g.originalDay === '2027-11-21' && g.examId === 'x')!.reviewWorkIds, ['r']);
  assert.deepEqual(groups.find(g => g.originalDay === '2027-11-20')!.reviewWorkIds, []);
  // Lần làm của hai ngày gốc không lẫn nhau.
  const two = [attempt(1, []), { ...attempt(1, []), originalDay: '2027-11-21' }].map((p, i) =>
    ({ id: 'i' + i, enrollmentId: 'e', week: 46, version: 1, updatedAt: 't', type: 'mock', payload: p }) as Assessment);
  assert.equal(examAttempts(two, 'mock-2', '2027-06-27').length, 1);
  assert.equal(nextAttempt(two, 'mock-2', '2027-11-21'), 2);
});

test('dự thi tách khỏi kết quả, không ghi điểm', () => {
  const req = attendanceRequest({ enrollmentId: 'e', week: 48 }, 'exam', 'absent', undefined, 'r', 'now');
  assert.equal(req.type, 'exam');
  assert.deepEqual(req.payload, { attendance: 'absent' });
  assert.equal(req.expectedVersion, 0);
  assert.equal(coverageOf('exam', { ...mock2, id: 'exam' }), 'real');
});
