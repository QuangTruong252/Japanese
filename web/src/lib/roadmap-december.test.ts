import test from 'node:test';
import assert from 'node:assert/strict';
import { decemberActivities, lessonAction, pickBeforeStart } from './roadmap-december.ts';

const day = '2026-12-22';

test('có thẻ đến hạn: ôn là việc chính, giữ đủ việc của lịch', () => {
  const r = pickBeforeStart({ day, dueCount: 26, hasPracticeDraft: false });
  assert.deepEqual(r.primary, { title: 'Ôn tập đến hạn', detail: '26 mục', href: '/on-tap/phien', label: 'Bắt đầu' });
  assert.deepEqual(r.rest, decemberActivities(day));
});

test('đang có nháp: đi qua /on-tap để không ghi đè', () => {
  assert.equal(pickBeforeStart({ day, dueCount: 1, hasPracticeDraft: true }).primary?.href, '/on-tap');
});

test('hết thẻ: việc đầu của lịch lên làm việc chính', () => {
  const [first, ...rest] = decemberActivities(day);
  const r = pickBeforeStart({ day, dueCount: 0, hasPracticeDraft: false });
  assert.equal(r.primary?.title, first[0]);
  assert.equal(r.primary?.href, first[1]);
  assert.deepEqual(r.rest, rest);
});

test('không thẻ, không lịch: tiếp tục bài đang học', () => {
  assert.deepEqual(pickBeforeStart({ day: '2027-01-01', dueCount: 0, hasPracticeDraft: false }), { primary: null, rest: [] });
  assert.deepEqual(lessonAction(13, 'Tên bài'), { title: 'Bài 13 · Tên bài', href: '/hoc/13', label: 'Tiếp tục Bài 13' });
});
