import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assembleCatalog, defineCatalog, itemById, joinNumbers, joinStrings, levelsFor, loadComprehension, loadDictation, loadDrills, loadReading, loadTranslation,
  type CatalogSource, type Level,
} from './catalogs.ts';
import { ALL, LEVELS } from './catalogs-all.ts';
import { comprehensionSessionScope, createFreeComprehensionSession, isComprehensionSessionOutdated } from './comprehension-session.ts';
import { selectDailyDictation } from './dictation.ts';
import { createDictationSession, validateDictationSession } from './dictation-session.ts';
import { LAST_LESSON, LAST_N5_LESSON } from './lesson-range.ts';
import { readingPassageLesson } from './reading.ts';
import { createLessonTranslationSession } from './translation-session.ts';

const source = <V>(items: string[], version: V): CatalogSource<{ id: string }, V> => ({ items: items.map((id) => ({ id })), version });

function spy<V>(n5: CatalogSource<{ id: string }, V>, n4: CatalogSource<{ id: string }, V>, join: (a: V, b: V) => V) {
  const calls: Level[] = [];
  const failures: Level[] = [];
  const load = defineCatalog<{ id: string }, V>({
    n5: async () => { calls.push('n5'); if (failures.includes('n5')) throw new Error('mạng'); return n5; },
    n4: async () => { calls.push('n4'); if (failures.includes('n4')) throw new Error('mạng'); return n4; },
  }, join);
  return { load, calls, failures };
}

test('phạm vi ≤ 25 không gọi nạp N4; vượt 25 nạp cả hai theo thứ tự N5 rồi N4', async () => {
  const { load, calls } = spy(source(['a', 'b'], 1), source(['c'], 1), joinNumbers);
  assert.deepEqual(levelsFor(LAST_N5_LESSON), ['n5']);
  assert.deepEqual(levelsFor(LAST_N5_LESSON + 1), ['n5', 'n4']);
  const small = await load(LAST_N5_LESSON);
  assert.deepEqual(calls, ['n5']);
  assert.deepEqual(small.items.map((i) => i.id), ['a', 'b']);
  const large = await load(LAST_N5_LESSON + 1);
  assert.deepEqual(calls, ['n5', 'n4']);
  assert.deepEqual(large.items.map((i) => i.id), ['a', 'b', 'c']);
  await load(LAST_LESSON);
  await load(1);
  assert.deepEqual(calls, ['n5', 'n4'], 'mỗi cấp chỉ nạp một lần');
});

test('nạp lỗi trả lỗi thật, không trả danh sách rỗng; thử lại được và không nạp lại cấp đã xong', async () => {
  const { load, calls, failures } = spy(source(['a'], 1), source(['c'], 1), joinNumbers);
  failures.push('n4');
  await assert.rejects(load(LAST_LESSON), /mạng/u);
  assert.deepEqual(calls, ['n5', 'n4']);
  failures.length = 0;
  const retried = await load(LAST_LESSON);
  assert.deepEqual(retried.items.map((i) => i.id), ['a', 'c']);
  assert.deepEqual(calls, ['n5', 'n4', 'n4']);

  const first = spy(source(['a'], 1), source([], 1), joinNumbers);
  first.failures.push('n5');
  await assert.rejects(first.load(1), /mạng/u);
  first.failures.length = 0;
  assert.deepEqual((await first.load(1)).items.map((i) => i.id), ['a']);
});

test('phiên bản: bài hoặc phạm vi ≤ 25 là phiên bản N5, không đổi khi N4 đổi; > 25 giữ giá trị nối', () => {
  const numbers = (n4Version: number, n4Items: string[]) => assembleCatalog(source(['a'], 3), source(n4Items, n4Version), joinNumbers);
  assert.equal(numbers(1, ['x']).versionFor(LAST_N5_LESSON), 3);
  assert.equal(numbers(9, ['x', 'y']).versionFor(1), 3);
  assert.equal(numbers(1, ['x']).versionFor(LAST_N5_LESSON + 1), 4);
  assert.equal(numbers(9, ['x']).versionFor(LAST_LESSON), 12);
  assert.equal(numbers(9, []).versionFor(LAST_LESSON), 3, 'N4 chưa có mục thì giữ phiên bản N5');

  const strings = (n4Version: string) => assembleCatalog(source(['a'], 'n5-v'), source(['x'], n4Version), joinStrings);
  assert.equal(strings('n4-1').versionFor(LAST_N5_LESSON), 'n5-v');
  assert.equal(strings('n4-2').versionFor(LAST_N5_LESSON), 'n5-v');
  assert.equal(strings('n4-1').versionFor(26), 'n5-v+n4-1');
  assert.equal(strings('n4-2').versionFor(26), 'n5-v+n4-2');

  const n5Only = assembleCatalog(source(['a'], 'n5-v'), undefined, joinStrings);
  assert.equal(n5Only.versionFor(LAST_N5_LESSON), 'n5-v');
  assert.throws(() => n5Only.versionFor(26), /N4/u);
});

test('kho thật: nạp theo cấp cho đúng cùng câu, cùng thứ tự và cùng phiên bản với kho nối đầy đủ', async () => {
  const pairs = [
    ['drills', loadDrills],
    ['comprehension', loadComprehension],
    ['dictation', loadDictation],
    ['translation', loadTranslation],
    ['reading', loadReading],
  ] as const;
  for (const [name, load] of pairs) {
    const small = await load(LAST_N5_LESSON);
    assert.deepEqual(small.items, LEVELS[name].n5.items, `${name} ≤ 25`);
    assert.equal(small.versionFor(1), LEVELS[name].n5.version, `${name} phiên bản ≤ 25`);
    const large = await load(LAST_LESSON);
    assert.deepEqual(large.items, ALL[name].items, `${name} đủ`);
    assert.equal(large.versionFor(LAST_LESSON), ALL[name].versionFor(LAST_LESSON), `${name} phiên bản > 25`);
    assert.equal(large.versionFor(LAST_N5_LESSON), LEVELS[name].n5.version);
  }
});

test('mọi mục kho N4 thuộc bài > 25 nên người học N5 không cần kho N4', () => {
  assert.ok(LEVELS.drills.n4.items.every((d) => d.lesson > LAST_N5_LESSON));
  assert.ok(LEVELS.comprehension.n4.items.every((d) => d.lesson > LAST_N5_LESSON));
  assert.ok(LEVELS.dictation.n4.items.every((s) => s.minimumLesson > LAST_N5_LESSON));
  assert.ok(LEVELS.translation.n4.items.every((s) => s.minimumLesson > LAST_N5_LESSON));
  assert.ok(LEVELS.reading.n4.items.every((p) => (readingPassageLesson(p) ?? 0) > LAST_N5_LESSON));
  assert.ok(LEVELS.reading.n5.items.every((p) => (readingPassageLesson(p) ?? 0) <= LAST_N5_LESSON));
});

test('kho N5 không chứa mục mốc ≥ 26 nên phạm vi ≤ 25 không lộ nội dung N4', async () => {
  assert.ok((await loadDictation(LAST_N5_LESSON)).items.every((s) => s.minimumLesson <= LAST_N5_LESSON));
  assert.ok((await loadTranslation(LAST_N5_LESSON)).items.every((s) => s.minimumLesson <= LAST_N5_LESSON));
  assert.ok((await loadComprehension(LAST_N5_LESSON)).items.every((s) => s.lesson <= LAST_N5_LESSON));
  assert.ok(selectDailyDictation('2026-12-28', LAST_N5_LESSON, ALL.dictation).every((s) => s.minimumLesson <= LAST_N5_LESSON));
});

const withN4Version = <T extends { versionFor(scope: number): unknown }>(catalog: T, version: string): T =>
  ({ ...catalog, versionFor: (scope: number) => (scope <= LAST_N5_LESSON ? catalog.versionFor(scope) : version) });

test('seed câu nghe mỗi ngày và id phiên nghe ở phạm vi ≤ 25 không đổi khi kho N4 đổi phiên bản', () => {
  const changed = withN4Version(ALL.dictation, 'đổi-phiên-bản-n4');
  for (const scope of [1, 10, LAST_N5_LESSON]) {
    assert.deepEqual(selectDailyDictation('2026-12-28', scope, changed), selectDailyDictation('2026-12-28', scope, ALL.dictation));
    const a = createDictationSession('2026-12-28', scope, ALL.dictation);
    const b = createDictationSession('2026-12-28', scope, changed);
    assert.equal(a.id, b.id);
    assert.equal(a.dataVersion, LEVELS.dictation.n5.version);
  }
  const beyondOld = createDictationSession('2026-12-28', LAST_LESSON, ALL.dictation);
  const beyondNew = createDictationSession('2026-12-28', LAST_LESSON, changed);
  assert.notEqual(beyondOld.id, beyondNew.id);
  assert.ok(beyondOld.dataVersion.includes('+'));
});

test('phiên N5 mang phiên bản N5 vẫn hợp lệ và không bị coi là cũ khi kho N4 đổi', () => {
  const changedDictation = withN4Version(ALL.dictation, 'n4-mới');
  const dictation = createDictationSession('2026-12-28', 10, ALL.dictation);
  assert.deepEqual(validateDictationSession(dictation, changedDictation), dictation);

  const changedComprehension = withN4Version(ALL.comprehension, 'n4-mới');
  const comprehension = createFreeComprehensionSession(10, 5, ALL.comprehension);
  assert.equal(comprehension.dataVersion, String(LEVELS.comprehension.n5.version));
  assert.equal(isComprehensionSessionOutdated(comprehension, ALL.comprehension), false);
  assert.equal(isComprehensionSessionOutdated(comprehension, changedComprehension), false);
  assert.equal(comprehensionSessionScope(comprehension), 10);

  const changedTranslation = withN4Version(ALL.translation, 'n4-mới');
  const translation = createLessonTranslationSession(12, ALL.translation);
  assert.equal(translation.dataVersion, LEVELS.translation.n5.version);
  assert.equal(createLessonTranslationSession(12, changedTranslation).dataVersion, translation.dataVersion);
});

test('phiên bản nối cho phạm vi > 25 được tính theo phạm vi của chính phiên', () => {
  const joined = createFreeComprehensionSession(LAST_LESSON, 5, ALL.comprehension);
  assert.equal(joined.dataVersion, String(ALL.comprehension.versionFor(LAST_LESSON)));
  assert.equal(isComprehensionSessionOutdated(joined, ALL.comprehension), false);
  assert.equal(isComprehensionSessionOutdated({ ...joined, dataVersion: String(LEVELS.comprehension.n5.version) }, ALL.comprehension), ALL.comprehension.versionFor(LAST_LESSON) !== LEVELS.comprehension.n5.version);
  assert.equal(isComprehensionSessionOutdated({ ...joined, scope: undefined }, ALL.comprehension), true);
});

test('itemById tra theo id và không tìm thấy thì undefined', () => {
  const items = [{ id: 'a' }, { id: 'b' }];
  assert.equal(itemById(items, 'b'), items[1]);
  assert.equal(itemById(items, 'z'), undefined);
});
