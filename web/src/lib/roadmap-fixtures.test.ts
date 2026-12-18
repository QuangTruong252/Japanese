import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createFixture, fixtureIds, isFixtureId } from './roadmap-fixtures.ts';

test('all scenarios have isolated snapshots and real original vocabulary indices', () => {
  assert.deepEqual(fixtureIds, ['start', 'normal', 'resume', 'empty', 'busy', 'late', 'done', 'rest', 'week', 'external', 'mock', 'error']);
  assert.equal(isFixtureId('constructor'), false);
  const targets = new Set<string>();
  for (const lesson of ['01', '02', '03', '04', '05', '13']) {
    const file = new URL('../data/n5/vocab/lesson-' + lesson + '.json', import.meta.url);
    const data: { words: unknown[] } = JSON.parse(readFileSync(file, 'utf8'));
    if (lesson === '13') assert.equal(data.words.length, 31);
    data.words.forEach((_, i) => targets.add('vocab-' + lesson + '-' + String(i + 1).padStart(2, '0')));
  }
  for (const id of fixtureIds) {
    assert.ok(isFixtureId(id));
    const f = createFixture(id);
    assert.equal(f.inputs.enrollment.zone, 'Asia/Bangkok');
    assert.match(f.inputs.today, /^2027-/);
    assert.ok(f.inputs.due.every(d => targets.has(d.targetId)));
    for (const s of f.history?.snapshots ?? [f.preview]) {
      assert.deepEqual(s.daily.workIds, s.work.map(w => w.id));
      for (const w of s.work) {
        assert.equal(w.enrollmentId, f.inputs.enrollment.id);
        assert.equal(w.day, s.daily.day);
        assert.ok(w.targetIds.every(t => targets.has(t)));
        assert.ok(w.completedIds.every(t => w.targetIds.includes(t)));
        const saved = f.history?.evidence.filter(e => e.workId === w.id) ?? [];
        assert.deepEqual(saved.flatMap(e => e.targetIds), w.completedIds);
        if (w.status === 'done') assert.ok(saved.length);
      }
    }
    f.inputs.enrollment.version++;
    f.preview.work.length = 0;
    assert.equal(createFixture(id).inputs.enrollment.version, 1);
    assert.equal(createFixture(id).preview.work.length, f.preview.daily.workIds.length);
  }
});

test('start, normal, resume and error distinguish draft, assignment and evidence', () => {
  const start = createFixture('start');
  assert.equal(start.history, null);
  assert.equal(start.inputs.enrollment.learnedThroughLesson, 12);
  const { inputs, preview } = createFixture('normal');
  assert.equal(inputs.due.length, 24);
  assert.equal(inputs.remainingQuota, 20);
  assert.equal(inputs.catalog.lessons[13]?.words.length, 31);
  assert.deepEqual(preview.work.map(w => w.targetIds.length), [20, 15, 0]);
  assert.equal(preview.outstandingDue, 4);
  assert.equal(preview.work[2].kind, 'kanji');
  for (const id of ['resume', 'error'] as const) {
    const f = createFixture(id);
    const [due, vocab] = f.preview.work;
    assert.equal(due.status, 'done');
    assert.equal(vocab.completedIds.length, 7);
    assert.equal(vocab.status, 'active');
    assert.deepEqual(f.inputs.drafts[0].targetIds, vocab.targetIds.slice(7));
    assert.equal(f.inputs.drafts[0].targetIds.length, 8);
    assert.equal(f.failNextWrite, id === 'error');
  }
});

test('no due obligation, busy preview, missed days, optional work and rest', () => {
  assert.ok(!createFixture('empty').preview.work.some(w => w.mode === 'due'));
  const busy = createFixture('busy');
  assert.equal(busy.inputs.budget, 15);
  assert.equal(busy.inputs.due.length, 20);
  assert.equal(busy.preview.daily.budget, 15);
  assert.deepEqual(busy.preview.work.map(w => [w.mode, w.minutes, w.targetIds.length]), [['due', 15, 20]]);
  assert.deepEqual(busy.preview.unplaced?.map(w => [w.kind, w.targetIds.length]), [['vocab', 15], ['kanji', 0]]);
  assert.ok(busy.preview.unplaced?.every(w => w.reason));
  assert.equal(busy.history?.snapshots[0].daily.budget, 60);
  assert.equal(busy.history?.snapshots[0].work.length, 3);
  assert.deepEqual(busy.history?.unplaced, []);
  const late = createFixture('late');
  assert.equal(late.missed.length, 3);
  assert.equal(late.inputs.due.length, 150);
  assert.equal(late.preview.outstandingDue, 129);
  assert.equal(new Set(late.inputs.due.map(d => d.dueAt)).size, 4);
  const eligible = late.inputs.due.filter(d => d.askable && d.dueAt <= late.inputs.now);
  assert.equal(eligible.length, 149);
  assert.deepEqual(late.preview.unaskableIds, [late.inputs.due[0].targetId]);
  eligible.sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.targetId.localeCompare(b.targetId));
  assert.deepEqual(late.preview.work[0].targetIds, eligible.slice(0, 20).map(d => d.targetId));
  assert.equal(late.preview.work.filter(w => w.mode === 'due').length, 1);
  assert.deepEqual(createFixture('done').preview.work.filter(w => w.status !== 'done').map(w => [w.kind, w.required]), [['real-use', false]]);
  assert.deepEqual(createFixture('rest').preview.work, []);
});

test('weekly checklist, external lesson and independent exam keys', () => {
  const a = createFixture('week').history?.assessments[0];
  assert.ok(a?.type === 'checklist' && a.payload.complete);
  assert.equal(a.payload.items.filter(i => i.status === 'passed').length, 4);
  assert.equal(a.payload.items.filter(i => i.status === 'review').length, 2);
  const external = createFixture('external');
  assert.equal(external.inputs.catalog.lessons[26], undefined);
  assert.deepEqual(external.inputs.catalog.unsupportedLessons, [26]);
  assert.deepEqual(external.inputs.catalog.unavailableLessons, []);
  assert.ok(external.preview.work.every(w => w.lesson === 26 && w.mode === 'manual' && !w.targetIds.length));
  const mocks = createFixture('mock').history?.snapshots;
  assert.deepEqual(mocks?.map(s => [s.daily.day, ...new Set(s.work.map(w => w.examId))]),
    [['2027-11-20', 'w46-sat-1'], ['2027-11-21', 'mock-4']]);
});
