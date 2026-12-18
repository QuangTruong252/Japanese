import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  Assessment, Enrollment, Evidence, History, RoadmapEngines, Snapshot, Work,
} from './roadmap-contract.ts';
import { DEFAULT_SETTINGS } from './roadmap-contract.ts';
import { confirmedReinforce, dayKind, percent, summarize, weekOf } from './roadmap-progress.ts';

const summarizeIsEngine: RoadmapEngines['summarize'] = summarize;
void summarizeIsEngine;

const E = 'e1';
const enrollment: Enrollment = {
  ...DEFAULT_SETTINGS, id: E, planId: 'p', revision: 'r', zone: 'Asia/Bangkok', start: '2027-01-04',
  exam: '2027-12-05', tentative: false, state: 'active', version: 1,
};

function work(id: string, over: Partial<Work> = {}): Work {
  return {
    id, originId: id, enrollmentId: E, templateId: id, day: '2027-01-04', originalDay: '2027-01-04',
    kind: 'k', title: id, mode: 'manual', lesson: null, required: true, minutes: 10, status: 'pending',
    targetIds: [], completedIds: [], exemptIds: [], dependsOn: [], successorIds: [], version: 1, ...over,
  };
}
function snap(day: string, works: Work[]): Snapshot {
  return {
    daily: { enrollmentId: E, day, version: 1, budget: 60, originalMinutes: 60, workIds: works.map(w => w.id), createdAt: day },
    work: works, outstandingDue: 0,
  };
}
function history(over: Partial<History> = {}): History {
  return { enrollment, snapshots: [], evidence: [], assessments: [], unplaced: [], ...over };
}
const ev = (id: string, workId: string, at: string, over: Partial<Evidence> = {}): Evidence =>
  ({ id, workId, at, source: 'manual', targetIds: [], ...over });

test('ngày: xong 3/3 nhưng còn phần của tuần trước, không báo 100% khi không có mẫu số', () => {
  const day = '2027-01-12';
  const three = ['a', 'b', 'c'].map(id => work(id, { day, originalDay: day, status: 'done' }));
  const old = work('old', { originalDay: '2027-01-05', day: '2027-01-05' });
  const h = history({ snapshots: [snap(day, three)], unplaced: [old] });
  const p = summarize(h, day);
  assert.deepEqual(p.daily, { done: 3, required: 3, deferred: 0, skipped: 0, full: true });
  assert.equal(p.unplaced.length, 1);
  // tuần 1 vẫn thiếu phần cũ
  const w1 = summarize(h, '2027-01-08');
  assert.equal(w1.weekly.required, 1);
  assert.equal(w1.weekly.done, 0);

  const empty = summarize(history({ snapshots: [snap(day, [])] }), day);
  assert.equal(empty.daily.required, 0);
  assert.equal(empty.daily.full, false);
  assert.equal(percent(0, 0), null);
  assert.equal(percent(30, 31), 96);
  assert.equal(dayKind(history({ snapshots: [snap(day, [])] }), day), 'rest');
  assert.equal(dayKind(history(), day), 'unassigned');
});

test('ngày: optional, miễn toàn bộ, dời và bỏ qua được tách riêng', () => {
  const day = '2027-01-05';
  const works = [
    work('req', { status: 'done' }),
    work('opt', { required: false, status: 'done' }),
    work('ex', { targetIds: ['t'], exemptIds: ['t'], status: 'pending' }),
    work('mv', { status: 'deferred', successorIds: ['mv:1'] }),
    work('sk', { status: 'skipped' }),
    work('todo'),
  ];
  const p = summarize(history({ snapshots: [snap(day, works)] }), day);
  assert.deepEqual(p.daily, { done: 1, required: 3, deferred: 1, skipped: 1, full: false });
});

test('việc dời nhiều lần chỉ tính một gốc, tách ba con không đếm ba lần', () => {
  const a = work('a', { status: 'deferred', successorIds: ['b'] });
  const b = work('b', { originId: 'a', originalDay: '2027-01-04', day: '2027-01-05', status: 'deferred', successorIds: ['c'] });
  const c = work('c', { originId: 'a', originalDay: '2027-01-04', day: '2027-01-06', status: 'done' });
  const h = history({
    snapshots: [snap('2027-01-04', [a]), snap('2027-01-05', [b]), snap('2027-01-06', [c])],
    evidence: [ev('e', 'c', '2027-01-06T05:00:00Z')],
  });
  const p = summarize(h, '2027-01-06');
  assert.equal(p.weekly.required, 1);
  assert.equal(p.weekly.done, 1);
  assert.equal(p.weekly.late, 1);
  assert.equal(p.weekly.onTime, 0);
  // ngày nhận tính ở ngày nhận, ngày nguồn thấy "đã chuyển"
  assert.equal(p.daily.required, 1);
  assert.equal(summarize(h, '2027-01-04').daily.deferred, 1);
  assert.equal(summarize(h, '2027-01-04').daily.required, 0);

  const src = work('s', { status: 'deferred', targetIds: ['1', '2', '3'], completedIds: ['1'], successorIds: ['s:1', 's:2'] });
  const k1 = work('s:1', { originId: 's', day: '2027-01-05', targetIds: ['2'], status: 'done' });
  const k2 = work('s:2', { originId: 's', day: '2027-01-05', targetIds: ['3'], status: 'pending' });
  const split = history({ snapshots: [snap('2027-01-04', [src]), snap('2027-01-05', [k1, k2])] });
  const q = summarize(split, '2027-01-05');
  assert.equal(q.weekly.required, 1);
  assert.equal(q.weekly.done, 0);
  assert.equal(q.daily.required, 2);
  k2.status = 'done';
  assert.equal(summarize(split, '2027-01-05').weekly.done, 1);
});

test('đúng hạn tách khỏi xong muộn, planned gồm cả ngày đã giao sau hôm nay', () => {
  const d1 = work('d1', { status: 'done' });
  const d2 = work('d2', { day: '2027-01-05', originalDay: '2027-01-05', status: 'done' });
  const d3 = work('d3', { day: '2027-01-06', originalDay: '2027-01-06' });
  const h = history({
    snapshots: [snap('2027-01-04', [d1]), snap('2027-01-05', [d2]), snap('2027-01-06', [d3])],
    evidence: [ev('1', 'd1', '2027-01-04T10:00:00Z'), ev('2', 'd2', '2027-01-07T10:00:00Z')],
  });
  const p = summarize(h, '2027-01-05');
  // d2 xong ngày 07/01, sau asOf 05/01: chưa được tính
  assert.deepEqual(p.weekly, { done: 1, required: 2, onTime: 1, late: 0, planned: 3 });
  assert.deepEqual(summarize(h, '2027-01-08').weekly, { done: 2, required: 3, onTime: 1, late: 1, planned: 3 });
  // tổng kết tuần cũ ở hiện tại giữ phần xong muộn
  assert.equal(summarize(h, '2027-01-12', 1).weekly.late, 1);
  assert.equal(summarize(h, '2027-01-12', 1).week, 1);
  assert.ok(p.weekly.done <= p.weekly.required && p.weekly.required <= p.weekly.planned);
});

test('chờ xếp nằm trong mẫu số tuần gốc nhưng không đếm là xong', () => {
  const lost = work('lost', { originalDay: '2027-01-05', day: '2027-01-05' });
  const done = work('x', { status: 'done' });
  const h = history({ snapshots: [snap('2027-01-04', [done])], unplaced: [lost, work('s', { status: 'skipped' })] });
  const p = summarize(h, '2027-01-08');
  // bỏ qua vẫn nằm trong mẫu số gốc
  assert.equal(p.weekly.required, 3);
  assert.equal(p.weekly.done, 1);
  assert.deepEqual(p.unplaced.map(w => w.id), ['lost']);
});

test('undo: việc đã done nhưng mọi bằng chứng bị đảo không còn được tính', () => {
  const w = work('w', { status: 'done' });
  const evidence = [ev('m', 'w', '2027-01-04T05:00:00Z')];
  const h = history({ snapshots: [snap('2027-01-04', [w])], evidence });
  assert.equal(summarize(h, '2027-01-04').daily.done, 1);
  h.evidence.push(ev('u', 'w', '2027-01-04T06:00:00Z', { source: 'undo', reverses: 'm' }));
  const p = summarize(h, '2027-01-04');
  assert.equal(p.daily.done, 0);
  assert.equal(p.weekly.done, 0);
  assert.equal(p.daily.full, false);
});

test('thời gian hoạt động: hợp các khoảng chồng nhau, chưa đo thì null, tính theo ngày múi giờ', () => {
  const h = history({ snapshots: [snap('2027-01-04', [work('w')])] });
  assert.equal(summarize(h, '2027-01-04').activeMs, null);
  h.evidence.push(
    ev('1', 'w', '2027-01-04T05:10:00Z', { activeMs: 600_000 }),
    ev('2', 'w', '2027-01-04T05:15:00Z', { activeMs: 600_000 }), // chồng 5 phút
    ev('3', 'w', '2027-01-04T07:00:00Z', { activeMs: 60_000 }),
    ev('4', 'w', '2027-01-04T08:00:00Z', { source: 'undo', reverses: '3', activeMs: 999_999 }),
    ev('5', 'w', '2027-01-04T18:30:00Z', { activeMs: 60_000 }), // 01:30 ngày 05 ở Bangkok
    ev('6', 'w', '2027-01-04T09:00:00Z'), // không đo
  );
  assert.equal(summarize(h, '2027-01-04').activeMs, 15 * 60_000 + 60_000);
  assert.equal(summarize(h, '2027-01-05').activeMs, 60_000);
});

test('nghỉ, tạm dừng, trước ngày bắt đầu và đã kết thúc', () => {
  const paused = history({ enrollment: { ...enrollment, state: 'paused', pauses: [{ start: '2027-01-06' }] } });
  assert.equal(dayKind(paused, '2027-01-07'), 'paused');
  assert.equal(dayKind(paused, '2027-01-05'), 'unassigned');
  const closed = history({ enrollment: { ...enrollment, pauses: [{ start: '2027-01-06', end: '2027-01-08' }] } });
  assert.equal(dayKind(closed, '2027-01-07'), 'paused');
  assert.equal(dayKind(closed, '2027-01-08'), 'unassigned');
  assert.equal(dayKind(history(), '2027-01-03'), 'before');
  assert.equal(weekOf(enrollment, '2027-01-03'), null);
  assert.equal(weekOf(enrollment, '2027-01-10'), 1);
  assert.equal(weekOf(enrollment, '2027-01-11'), 2);
  assert.equal(dayKind(history({ enrollment: { ...enrollment, state: 'ended' } }), '2027-01-07'), 'ended');
  const optionalOnly = history({ snapshots: [snap('2027-01-04', [work('o', { required: false })])] });
  assert.equal(dayKind(optionalOnly, '2027-01-04'), 'noRequired');
});

function checklist(week: number, recall: { correct: number; total: number } | undefined, over: { confirmed?: boolean; complete?: boolean } = {}): Assessment {
  const ids = ['dialogue', 'grammar', 'recall', 'kanji', 'listening', 'speaking'] as const;
  return {
    id: E + ':week-' + week, enrollmentId: E, week, version: 1, updatedAt: 'x', type: 'checklist',
    payload: {
      complete: over.complete ?? true, confirmed: over.confirmed ?? false,
      items: ids.map((id, i) => ({
        id, note: '', targetIds: [], status: i < 4 ? 'passed' : 'review',
        ...(id === 'recall' && recall ? { recall } : {}),
      })),
    },
  };
}

test('truy hồi 24/31 chưa đạt, 25/31 đạt; số thiếu hoặc sai không thành kỹ năng', () => {
  const p = summarize(history({ assessments: [checklist(1, { correct: 24, total: 31 })] }), '2027-01-09');
  assert.deepEqual(p.skills, [{ skill: 'recall', correct: 24, total: 31, direction: 'vi-ja', from: '2027-01-04', to: '2027-01-10' }]);
  assert.equal(summarize(history({ assessments: [checklist(1, undefined)] }), '2027-01-09').skills.length, 0);
  assert.equal(summarize(history({ assessments: [checklist(1, { correct: 5, total: 4 })] }), '2027-01-09').skills.length, 0);
});

test('củng cố: 4 đạt + 2 cần ôn là đã hoàn tất, chỉ lịch ôn chờ xác nhận', () => {
  const h = history({ assessments: [checklist(1, undefined)] });
  assert.equal(summarize(h, '2027-01-12').reinforce.length, 2);
  assert.equal(confirmedReinforce(h, '2027-01-12').length, 0);
  const ok = history({ assessments: [checklist(1, undefined, { confirmed: true })] });
  assert.deepEqual(confirmedReinforce(ok, '2027-01-12').map(i => i.id), ['listening', 'speaking']);
  const draft = history({ assessments: [checklist(1, undefined, { complete: false })] });
  assert.equal(summarize(draft, '2027-01-09').reinforce.length, 0);
});

test('bằng chứng 00:05 ngày sau (giờ địa phương) chưa tính ở mốc ngày trước', () => {
  const w = work('w', { status: 'done' });
  const h = history({
    snapshots: [snap('2027-01-04', [w])],
    evidence: [ev('m', 'w', '2027-01-04T17:05:00Z')], // 00:05 ngày 05 ở Bangkok
  });
  const before = summarize(h, '2027-01-04');
  assert.equal(before.weekly.done, 0);
  assert.equal(before.daily.done, 0);
  const after = summarize(h, '2027-01-05');
  assert.equal(after.weekly.done, 1);
  assert.equal(after.weekly.late, 1);
});

test('thời gian học qua nửa đêm được cắt theo ngày địa phương', () => {
  // 23:55 → 00:05 giờ Bangkok: 5 phút mỗi ngày
  const h = history({
    snapshots: [snap('2027-01-04', [work('w')])],
    evidence: [ev('1', 'w', '2027-01-04T17:05:00Z', { activeMs: 600_000 })],
  });
  assert.equal(summarize(h, '2027-01-04').activeMs, 300_000);
  assert.equal(summarize(h, '2027-01-05').activeMs, 300_000);
  assert.equal(summarize(h, '2027-01-06').activeMs, null);
});

test('snapshot rỗng còn việc bắt buộc chờ xếp không bị coi là nghỉ', () => {
  const lost = [work('a'), work('b', { kind: 'kanji' })];
  const h = history({ snapshots: [snap('2027-01-04', [])], unplaced: lost });
  assert.equal(dayKind(h, '2027-01-04'), 'waiting');
  assert.equal(dayKind(history({ snapshots: [snap('2027-01-04', [])] }), '2027-01-04'), 'rest');
  // việc của ngày khác không đổi nhãn ngày nghỉ
  assert.equal(dayKind(history({ snapshots: [snap('2027-01-05', [])], unplaced: lost }), '2027-01-05'), 'rest');
});
