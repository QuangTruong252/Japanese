import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadCatalog, lessonSource } from './roadmap-plan-data.ts';
import { createFixture } from './roadmap-fixtures.ts';
import type { Catalog, DueInputs, Evidence, Work } from './roadmap-contract.ts';
import {
  exemptionCandidates, matchDraft, reconcileEvidence, resolveLaunch, selectDue,
} from './roadmap-study.ts';

const dueInputs = (id: Parameters<typeof createFixture>[0], extra: Partial<DueInputs> = {}): DueInputs => {
  const { now, due, reviewBatchSize, reviewMinutes } = createFixture(id).inputs;
  return { now, due, reviewBatchSize, reviewMinutes, ...extra };
};
const row = (targetId: string, dueAt: string, askable = true) => ({ targetId, dueAt, askable });

function find(id: Parameters<typeof createFixture>[0], mode: Work['mode']) {
  const fx = createFixture(id);
  const work = fx.preview.work.find(w => w.mode === mode)!;
  return { fx, work: structuredClone(work), catalog: fx.inputs.catalog };
}

describe('selectDue', () => {
  it('normal: 24 due, batch 20, 15 minutes gives 20', () => {
    const ids = selectDue(dueInputs('normal'));
    assert.equal(ids.length, 20);
    assert.equal(new Set(ids).size, 20);
  });

  it('time limits the batch at 30 seconds per item, minimum 1', () => {
    assert.equal(selectDue(dueInputs('normal', { reviewMinutes: 5 })).length, 10);
    assert.equal(selectDue(dueInputs('normal', { reviewMinutes: 0.1 })).length, 1);
  });

  it('zero budget or batch gives nothing', () => {
    assert.deepEqual(selectDue(dueInputs('normal', { reviewMinutes: 0 })), []);
    assert.deepEqual(selectDue(dueInputs('normal', { reviewBatchSize: 0 })), []);
    assert.deepEqual(selectDue(dueInputs('empty')), []);
  });

  it('late: 149 askable of 150, hands out one batch of 20, most overdue first', () => {
    const inputs = dueInputs('late');
    const ids = selectDue({ ...inputs, reviewBatchSize: 500, reviewMinutes: 1000 });
    assert.equal(ids.length, 149);
    assert.ok(!ids.includes(inputs.due[0].targetId));
    const batch = selectDue(inputs);
    assert.equal(batch.length, 20);
    const at = (id: string) => inputs.due.find(d => d.targetId === id)!.dueAt;
    assert.ok(batch.every(id => at(id).startsWith('2027-01-05')));
  });

  it('dedupes, keeps the earliest dueAt, ties by ID', () => {
    const ids = selectDue({
      now: '2027-01-08T00:00:00Z', reviewBatchSize: 10, reviewMinutes: 10,
      due: [
        row('b', '2027-01-07T00:00:00Z'), row('a', '2027-01-07T00:00:00Z'),
        row('c', '2027-01-08T00:00:00Z'), row('c', '2027-01-01T00:00:00Z'),
      ],
    });
    assert.deepEqual(ids, ['c', 'a', 'b']);
  });

  it('a target any row marks unaskable is dropped', () => {
    const ids = selectDue({
      now: '2027-01-08T00:00:00Z', reviewBatchSize: 10, reviewMinutes: 10,
      due: [row('a', '2027-01-01T00:00:00Z'), row('a', '2027-01-02T00:00:00Z', false),
        row('b', '2027-01-01T00:00:00Z')],
    });
    assert.deepEqual(ids, ['b']);
  });

  it('compares instants across time zones and skips future or invalid rows', () => {
    const ids = selectDue({
      now: '2027-01-08T00:00:00Z', reviewBatchSize: 10, reviewMinutes: 10,
      due: [
        row('past', '2027-01-08T06:59:00+07:00'), // 23:59Z the day before: due
        row('future', '2027-01-08T07:01:00+07:00'), // 00:01Z: not yet
        row('later', '2027-01-09T00:00:00Z'), row('bad', 'nope'),
      ],
    });
    assert.deepEqual(ids, ['past']);
  });
});

describe('resolveLaunch', () => {
  it('due: remaining targets from the work, not the URL', () => {
    const { work, catalog } = find('normal', 'due');
    const r = resolveLaunch(work, catalog);
    assert.ok(r.ok);
    assert.equal(r.value.mode, 'due');
    assert.equal(r.value.href, '/on-tap/phien?work=' + encodeURIComponent(work.id));
    assert.deepEqual(r.value.targetIds, work.targetIds);
  });

  it('resume 7/15: 8 remaining in original order with the original resumeKey', () => {
    const { work, catalog } = find('resume', 'vocab');
    const r = resolveLaunch(work, catalog);
    assert.ok(r.ok);
    assert.deepEqual(r.value.targetIds, work.targetIds.slice(7));
    assert.equal(r.value.targetIds.length, 8);
    assert.equal(r.value.resumeKey, work.resumeKey);
    assert.equal(r.value.href, '/hoc/13/tu-vung?work=' + encodeURIComponent(work.id));
  });

  it('pending work gets a stable resumeKey; active without one is invalid', () => {
    const { work, catalog } = find('normal', 'vocab');
    const r = resolveLaunch(work, catalog);
    assert.ok(r.ok && r.value.resumeKey === work.id + ':session' && r.value.targetIds.length === 15);
    const bad = resolveLaunch({ ...work, status: 'active' }, catalog);
    assert.ok(!bad.ok && bad.code === 'invalid');
  });

  it('keeps original target IDs and rejects unknown ones', () => {
    const { work, catalog } = find('normal', 'vocab');
    const r = resolveLaunch({ ...work, targetIds: ['vocab-13-31', 'vocab-13-02'], completedIds: [] }, catalog);
    assert.ok(r.ok);
    assert.deepEqual(r.value.targetIds, ['vocab-13-31', 'vocab-13-02']);
    const bad = resolveLaunch({ ...work, targetIds: ['vocab-13-99'] }, catalog);
    assert.ok(!bad.ok && bad.code === 'invalid');
    const stray = resolveLaunch({ ...work, completedIds: ['vocab-13-31'] }, catalog);
    assert.ok(!stray.ok && stray.code === 'invalid');
  });

  it('duplicate target IDs launch once', () => {
    const { work, catalog } = find('normal', 'vocab');
    const r = resolveLaunch({ ...work, targetIds: ['vocab-13-01', 'vocab-13-01'] }, catalog);
    assert.ok(r.ok);
    assert.deepEqual(r.value.targetIds, ['vocab-13-01']);
  });

  it('moved, done, skipped or blocked work explains instead of launching', () => {
    const { work, catalog } = find('normal', 'vocab');
    for (const status of ['done', 'deferred', 'skipped'] as const) {
      const r = resolveLaunch({ ...work, status }, catalog);
      assert.ok(!r.ok && r.code === 'conflict' && r.detail === status);
    }
    const blocked = resolveLaunch({ ...work, status: 'blocked' }, catalog);
    assert.ok(!blocked.ok && blocked.code === 'unavailable');
    const all = resolveLaunch({ ...work, completedIds: [...work.targetIds] }, catalog);
    assert.ok(!all.ok && all.code === 'conflict' && all.detail === 'done');
  });

  it('exempt targets count as covered', () => {
    const { work, catalog } = find('normal', 'vocab');
    const r = resolveLaunch({ ...work, exemptIds: work.targetIds.slice(0, 15) }, catalog);
    assert.ok(!r.ok && r.detail === 'done');
  });

  it('old catalog revision is a conflict', () => {
    const { work, catalog } = find('normal', 'vocab');
    const r = resolveLaunch({ ...work, catalogRevision: 'older' }, catalog);
    assert.ok(!r.ok && r.code === 'conflict' && r.detail === 'revision');
  });

  it('catalog failures: unavailable lesson, unknown lesson, missing lesson number', () => {
    const { work, catalog } = find('normal', 'vocab');
    const down: Catalog = { ...catalog, unavailableLessons: [13] };
    const a = resolveLaunch(work, down);
    assert.ok(!a.ok && a.code === 'unavailable');
    const b = resolveLaunch({ ...work, lesson: 99 }, catalog);
    assert.ok(!b.ok && b.code === 'invalid');
    const c = resolveLaunch({ ...work, lesson: null }, catalog);
    assert.ok(!c.ok && c.code === 'invalid');
  });

  it('external lesson opens the detail page and ignores catalog data', () => {
    const { work, catalog } = find('external', 'manual');
    assert.equal(work.lesson, 26);
    const ext = resolveLaunch({ ...work, mode: 'vocab', targetIds: [] }, catalog);
    assert.ok(ext.ok && ext.value.mode === 'manual');
    assert.ok(ext.ok && ext.value.href === '/lo-trinh?work=' + encodeURIComponent(work.id));
    const plain = resolveLaunch(work, catalog);
    assert.ok(plain.ok && plain.value.mode === 'manual');
  });

  it('manual, checklist and mock go to the detail page', () => {
    const { work, catalog } = find('done', 'manual');
    const r = resolveLaunch({ ...work, status: 'pending', completedIds: [] }, catalog);
    assert.ok(r.ok && r.value.mode === 'manual');
    for (const mode of ['checklist', 'mock'] as const) {
      const m = resolveLaunch({ ...work, mode, status: 'pending', completedIds: [] }, catalog);
      assert.ok(m.ok && m.value.mode === mode);
    }
  });

  it('linked uses the catalog link only when it is a real same-site path', () => {
    const { work, catalog } = find('normal', 'vocab');
    const linked = { ...work, mode: 'linked' as const, kind: 'grammar', targetIds: [], completedIds: [] };
    const withLink = (link?: string): Catalog => ({
      ...catalog,
      lessons: { ...catalog.lessons, 13: { ...catalog.lessons[13]!, links: link === undefined ? {} : { grammar: link } } },
    });
    const ok = resolveLaunch(linked, withLink('/hoc/13/ngu-phap?tab=1#ngu-phap'));
    assert.ok(ok.ok);
    assert.equal(ok.value.href, '/hoc/13/ngu-phap?tab=1&work=' + encodeURIComponent(work.id) + '#ngu-phap');
    for (const bad of ['/hoc/14#ngu-phap', '/hoc/13/ngu-phap#kanji', '/hoc/13/tu-vung', '/hoc/13/khong-co', '/hoc/013/ngu-phap', 'https://evil.test/x', '//evil.test/x', 'javascript:alert(1)', '/\\evil.test']) {
      const r = resolveLaunch(linked, withLink(bad));
      assert.ok(!r.ok && r.code === 'invalid', bad);
    }
    const none = resolveLaunch(linked, withLink());
    assert.ok(!none.ok && none.code === 'unavailable');
  });

  it('unknown mode is invalid', () => {
    const { work, catalog } = find('normal', 'due');
    const r = resolveLaunch({ ...work, mode: 'weird' as Work['mode'] }, catalog);
    assert.ok(!r.ok && r.code === 'invalid');
  });
});

describe('reconcileEvidence', () => {
  const base = (): Work => ({ ...find('normal', 'due').work, id: 'w', targetIds: ['a', 'b', 'c'], completedIds: [], exemptIds: [] });
  const ev = (id: string, source: Evidence['source'], targetIds: string[], extra: Partial<Evidence> = {}): Evidence =>
    ({ id, workId: 'w', at: '2027-01-04T05:00:00Z', source, targetIds, ...extra });

  it('counts answers, including matching pairs, and reports the rest as missing', () => {
    const rec = reconcileEvidence(base(), [ev('1', 'session', ['a', 'b'])]);
    assert.deepEqual(rec.answered, ['a', 'b']);
    assert.deepEqual(rec.missing, ['c']);
    assert.equal(rec.complete, false);
  });

  it('exemption needs a reason and does not hide an answer', () => {
    const w = base();
    const noReason = reconcileEvidence(w, [ev('1', 'exemption', ['a'])]);
    assert.deepEqual(noReason.missing, ['a', 'b', 'c']);
    const rec = reconcileEvidence(w, [
      ev('1', 'session', ['a']), ev('2', 'exemption', ['a', 'b', 'c'], { reason: 'đã ôn ở phiên khác' }),
    ]);
    assert.deepEqual(rec.answered, ['a']);
    assert.deepEqual(rec.exempt, ['b', 'c']);
    assert.ok(rec.complete && !rec.allExempt);
  });

  it('all exempt is flagged separately', () => {
    const rec = reconcileEvidence(base(), [ev('1', 'exemption', ['a', 'b', 'c'], { reason: 'x' })]);
    assert.ok(rec.complete && rec.allExempt && rec.answered.length === 0);
  });

  it('undo cancels the evidence it reverses', () => {
    const rec = reconcileEvidence(base(), [
      ev('1', 'session', ['a', 'b', 'c']), ev('2', 'undo', ['a', 'b', 'c'], { reverses: '1' }),
    ]);
    assert.equal(rec.answered.length, 0);
    assert.equal(rec.complete, false);
  });

  it('ignores other works, other targets and answers before the handout', () => {
    const rec = reconcileEvidence(base(), [
      ev('1', 'session', ['a'], { workId: 'other' }),
      ev('2', 'session', ['zzz']),
      ev('3', 'recall', ['b'], { at: '2027-01-03T00:00:00Z' }),
      ev('4', 'recall', ['c']),
    ], { since: '2027-01-04T01:00:00Z' });
    assert.deepEqual(rec.answered, ['c']);
  });

  it('flags stored completedIds that no evidence backs; due dates never count', () => {
    const w = { ...base(), completedIds: ['a', 'b'] };
    const rec = reconcileEvidence(w, [ev('1', 'recall', ['a'])]);
    assert.deepEqual(rec.unsupported, ['b']);
    assert.equal(reconcileEvidence(w, []).answered.length, 0);
  });

  it('work without targets completes on any live result and reopens after undo', () => {
    const w = { ...base(), targetIds: [] };
    assert.equal(reconcileEvidence(w, []).complete, false);
    const done = [ev('1', 'manual', [])];
    assert.equal(reconcileEvidence(w, done).complete, true);
    assert.equal(reconcileEvidence(w, [...done, ev('2', 'undo', [], { reverses: '1' })]).complete, false);
  });

  it('exemption candidates exclude items still due', () => {
    const rec = reconcileEvidence(base(), [ev('1', 'session', ['a'])]);
    assert.deepEqual(exemptionCandidates(rec, ['b']), ['c']);
  });
});

describe('review regressions', () => {
  it('#13 kanji link must be the work lesson and kanji tab', () => {
    const { work, catalog } = find('normal', 'vocab');
    const kanji = { ...work, mode: 'linked' as const, kind: 'kanji', targetIds: [], completedIds: [] };
    const withLink = (link: string): Catalog => ({
      ...catalog,
      lessons: { ...catalog.lessons, 13: { ...catalog.lessons[13]!, links: { kanji: link } } },
    });
    const ok = resolveLaunch(kanji, withLink('/hoc/13#kanji'));
    assert.ok(ok.ok && ok.value.href === '/hoc/13?work=' + encodeURIComponent(work.id) + '#kanji');
    for (const bad of ['/hoc/14#kanji', '/hoc/13', '/hoc/13#ngu-phap', '/hoc/13/bai-tap#kanji']) {
      const r = resolveLaunch(kanji, withLink(bad));
      assert.ok(!r.ok && r.code === 'invalid', bad);
    }
  });

  it('#9 in-app review or vocab work with no targets is invalid, external stays openable', () => {
    for (const mode of ['due', 'vocab'] as const) {
      const { work, catalog } = find('normal', mode);
      const r = resolveLaunch({ ...work, targetIds: [], completedIds: [], exemptIds: [] }, catalog);
      assert.ok(!r.ok && r.code === 'invalid' && r.detail === 'empty', mode);
    }
    const { work, catalog } = find('external', 'manual');
    assert.ok(resolveLaunch({ ...work, mode: 'vocab', targetIds: [] }, catalog).ok);
  });

  it('#4 real catalog: a plain lesson 5 load failure keeps issued lesson 13 work openable', async () => {
    const full = await loadCatalog();
    const { work } = find('normal', 'vocab');
    const issued = { ...work, catalogRevision: full.revision };
    const failed = await loadCatalog(undefined, async n => {
      if (n === 5) throw new Error('offline');
      return lessonSource(n);
    });
    assert.deepEqual(failed.unavailableLessons, [5]);
    assert.equal(failed.revision, full.revision);
    assert.ok(resolveLaunch(issued, failed).ok);
    const own = await loadCatalog(undefined, async n => {
      if (n === 13) throw new Error('offline');
      return lessonSource(n);
    });
    const r = resolveLaunch(issued, own);
    assert.ok(!r.ok && r.code === 'unavailable');
  });

  it('real catalog: releasing a later lesson keeps work issued before it openable', async () => {
    const full = await loadCatalog();
    // Revision the app reported when lessons 1-25 were the whole catalog.
    const before = 'c2-0e928f7fd3b11a';
    assert.ok(full.priorRevisions?.includes(before));
    const { work } = find('normal', 'vocab');
    assert.ok(resolveLaunch({ ...work, catalogRevision: before }, full).ok);
  });

  it('#4 real catalog: lesson 5 failing while lesson 13 reorders still conflicts on revision', async () => {
    const full = await loadCatalog();
    const { work } = find('normal', 'vocab');
    const issued = { ...work, catalogRevision: full.revision };
    // In-memory swap of the first two words; the N5 data files are untouched.
    const swapped = (fail: boolean) => loadCatalog(undefined, async n => {
      if (fail && n === 5) throw new Error('offline');
      const data = await lessonSource(n);
      if (n !== 13) return data;
      const vocab = [...data.vocab];
      [vocab[0], vocab[1]] = [vocab[1], vocab[0]];
      return { ...data, vocab };
    });
    for (const fail of [false, true]) {
      const catalog = await swapped(fail);
      assert.notEqual(catalog.revision, full.revision);
      assert.ok(catalog.lessons[13]!.words.some(w => w.targetId === issued.targetIds[0]));
      const r = resolveLaunch(issued, catalog);
      assert.ok(!r.ok && r.code === 'conflict' && r.detail === 'revision', 'fail=' + fail);
    }
  });

  it('#10 stored answered and exempt claims are each checked against their own proof', () => {
    const w: Work = { ...find('normal', 'due').work, id: 'w', targetIds: ['a'], completedIds: ['a'], exemptIds: [] };
    const at = '2027-01-04T05:00:00Z';
    const afterUndo = reconcileEvidence(w, [
      { id: '1', workId: 'w', at, source: 'session', targetIds: ['a'] },
      { id: '2', workId: 'w', at, source: 'undo', targetIds: ['a'], reverses: '1' },
      { id: '3', workId: 'w', at, source: 'exemption', targetIds: ['a'], reason: 'x' },
    ]);
    assert.deepEqual(afterUndo.answered, []);
    assert.ok(afterUndo.allExempt);
    assert.deepEqual(afterUndo.unsupported, ['a']);
    const masked = reconcileEvidence({ ...w, completedIds: [], exemptIds: ['a'] },
      [{ id: '1', workId: 'w', at, source: 'session', targetIds: ['a'] }]);
    assert.deepEqual(masked.unsupported, ['a']);
    assert.ok(masked.complete);
  });

  it('#2 a draft only resumes its own work, key and owed targets', () => {
    const { work } = find('resume', 'vocab');
    const draft = (extra: Record<string, unknown> = {}) =>
      ({ resumeKey: work.resumeKey!, workId: work.id, targetIds: work.targetIds.slice(7), position: 0, answers: [], ...extra });
    const ok = matchDraft(work, [draft()]);
    assert.ok(ok.ok && ok.value !== null);
    assert.deepEqual(matchDraft(work, []), { ok: true, value: null });
    assert.deepEqual(matchDraft(work, [draft({ workId: 'other' })]), { ok: true, value: null });
    for (const bad of [{ resumeKey: 'old' }, { targetIds: ['vocab-25-17'] }, { targetIds: [work.targetIds[0]] }]) {
      const r = matchDraft(work, [draft(bad)]);
      assert.ok(!r.ok && r.code === 'conflict', JSON.stringify(bad));
    }
    const twice = matchDraft(work, [draft(), draft()]);
    assert.ok(!twice.ok && twice.code === 'invalid');
    // Launch keeps the stored work's targets, never a draft's.
    const r = resolveLaunch(work, find('resume', 'vocab').catalog);
    assert.ok(r.ok && r.value.targetIds.join() === work.targetIds.slice(7).join());
  });
});
