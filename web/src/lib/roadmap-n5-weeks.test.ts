import assert from 'node:assert/strict';
import test from 'node:test';
import type { TaskTemplate } from './roadmap-contract.ts';
import { loadRoadmapSources } from './roadmap-plan-data.ts';

const loaded = await loadRoadmapSources();
assert.ok(loaded.ok);
const { plan } = loaded.value;
const lessonWeeks = plan.weeks.slice(1, 12); // tuần 2–12, bài 15–25
const sum = (tasks: readonly TaskTemplate[], pick: (t: TaskTemplate) => boolean) =>
  tasks.filter(pick).reduce((n, t) => n + t.minutes, 0);
const weekTasks = (w: (typeof plan.weeks)[number]) => w.days.flatMap(d => d.tasks);
const named = (name: string) => (t: TaskTemplate) => t.id.endsWith('-' + name);

test('weeks 2–12: required minutes equal the day budget and optional work costs nothing', () => {
  const ids = new Set<string>();
  for (const week of plan.weeks.slice(0, 13)) {
    for (const day of week.days) {
      const required = sum(day.tasks, t => t.required);
      assert.equal(required, day.totalMinutes, week.week + ' ' + day.day);
      for (const t of day.tasks) {
        assert.ok(!ids.has(t.id), 'duplicate id ' + t.id);
        ids.add(t.id);
      }
    }
  }
  for (const week of lessonWeeks) {
    assert.deepEqual(week.days.slice(0, 5).map(d => d.totalMinutes), [60, 60, 60, 60, 60]);
    assert.equal(week.days[5].totalMinutes, 90);
    const optional = week.days.slice(0, 6).flatMap(d => d.tasks).filter(t => !t.required);
    assert.ok(optional.length >= 4, 'week ' + week.week + ' needs optional work for free days');
    assert.ok(optional.every(t => t.minutes >= 10 && t.minutes <= 20));
  }
});

test('weeks 2–11: reading, listening, speaking and timed minutes follow the skill table', () => {
  for (const week of lessonWeeks.slice(0, 10)) {
    const t = weekTasks(week).filter(x => x.required);
    const total = (names: string[]) => sum(t, x => names.some(n => named(n)(x)));
    assert.equal(total(['wed-reading', 'sat-reading']), 30, 'reading ' + week.week);
    assert.equal(total(['thu-dialogue', 'thu-comprehension', 'fri-prev-listening', 'sat-dictation']), 45, 'listening ' + week.week);
    assert.equal(total(['thu-roleplay', 'thu-work-talk', 'sat-roleplay']), 45, 'speaking ' + week.week);
    assert.equal(total(['fri-checkpoint']), 15, 'timed ' + week.week);
    assert.equal(sum(t, x => x.kind === 'anki'), 75, 'due cards ' + week.week);
    assert.equal(total(['wed-grammar', 'wed-2']), 25, 'grammar ' + week.week);
  }
});

test('Friday listens to the previous lesson; the checkpoint and exercise stay on this lesson', () => {
  for (const week of lessonWeeks) {
    const fri = week.days[4].tasks;
    const lesson = 14 + week.week - 1;
    const prev = fri.find(named('prev-listening'))!;
    assert.deepEqual([prev.lesson, prev.reviewLesson, prev.mode], [lesson - 1, lesson - 1, 'linked']);
    for (const name of ['exercise', 'checkpoint']) {
      const t = fri.find(named(name))!;
      assert.deepEqual([t.lesson, t.reviewLesson, t.mode], [lesson, undefined, 'linked']);
    }
  }
});

test('27 March trades free listening and reading for a 40-minute trimmed mock; the full mock stays on 4 April', () => {
  const sat = plan.weeks[11].days[5];
  assert.equal(sat.day, '2027-03-27');
  assert.equal(sat.totalMinutes, 90);
  assert.equal(sat.tasks.find(named('mini-mock'))!.minutes, 40);
  assert.ok(!sat.tasks.some(named('dictation')) && !sat.tasks.some(named('reading')));
  assert.equal(plan.weeks[12].days[6].day, '2027-04-04');
  assert.equal(plan.weeks[12].days[6].tasks.filter(t => t.mode === 'mock').length, 3);
});

test('week 13: one timed exam part per day, and the group listening task is gone', () => {
  const week = plan.weeks[12];
  const parts = ['vocab', 'grammar', 'reading', 'listening', 'fix'];
  parts.forEach((part, i) => {
    const timed = week.days[i].tasks.filter(t => t.id.includes('-timed-'));
    assert.deepEqual(timed.map(t => t.id.split('-timed-')[1]), [part], week.days[i].day);
    assert.ok(timed[0].required && timed[0].minutes === 15);
  });
  assert.ok(weekTasks(week).every(t => !t.title.startsWith('Nghe nói')));
});
