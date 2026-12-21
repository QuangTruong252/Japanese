import assert from 'node:assert/strict';
import test from 'node:test';
import { checkBundle } from './roadmap-plan.ts';
import { loadPlanBundle } from './roadmap-plan-data.ts';
import { WEEK1_TEST_ID, januaryPlan } from './roadmap-n5.ts';

async function january() {
  const base = checkBundle(await loadPlanBundle());
  assert.ok(base.ok);
  return januaryPlan(base.value);
}

test('January plan: required minutes of each review day equal its total, ids are unique', async () => {
  const plan = await january();
  const ids = new Set<string>();
  for (const week of plan.weeks) {
    for (const day of week.days) {
      const required = day.tasks.reduce((n, t) => n + (t.optional ? 0 : t.minutes), 0);
      assert.equal(required, day.minutes, week.week + ' ' + day.date);
      for (const t of day.tasks) {
        assert.ok(!ids.has(t.id), 'duplicate id ' + t.id);
        ids.add(t.id);
      }
    }
  }
});

test('January plan: week 1 has the test on Monday, due cards Tuesday to Friday, closing Saturday', async () => {
  const [week1] = (await january()).weeks;
  assert.equal(week1.days[0].date, '2027-01-04');
  const shape = week1.days.map(d => d.tasks.filter(t => !t.optional).map(t => t.kind).join());
  assert.deepEqual(shape, ['exercise', 'anki', 'anki', 'anki', 'anki', 'exercise,review', '']);
  assert.equal(week1.days[5].tasks.filter(t => t.optional).length, 2);
});

test('January plan: lesson 15 still starts on 11 January', async () => {
  const week2 = (await january()).weeks[1];
  assert.equal(week2.days[0].date, '2027-01-11');
  assert.equal(week2.lesson?.number, 15);
});

test('January plan: the Monday test task has the id Today uses to confirm it', async () => {
  const [week1] = (await january()).weeks;
  assert.equal(week1.days[0].tasks[0].id, WEEK1_TEST_ID);
});
