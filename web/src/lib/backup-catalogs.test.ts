import 'fake-indexeddb/auto';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { BACKUP_CATALOGS } from './catalogs-all.ts';
import { db } from './db.ts';
import { loadBackupCatalogs, parseAndValidateImport, type BackupCatalogLoaders } from './backup.ts';
import { fakeCatalog } from './catalog.test-helpers.ts';
import { LAST_LESSON } from './lesson-range.ts';

after(() => db.close());

const spyLoaders = () => {
  const calls: { kind: string; scope: number }[] = [];
  const loaders: BackupCatalogLoaders = {
    dictation: async (scope) => { calls.push({ kind: 'dictation', scope }); return fakeCatalog([], 'd'); },
    translation: async (scope) => { calls.push({ kind: 'translation', scope }); return fakeCatalog([], 't'); },
    comprehension: async (scope) => { calls.push({ kind: 'comprehension', scope }); return fakeCatalog([], 1); },
  };
  return { calls, loaders };
};

const file = (extra: Record<string, unknown>) => JSON.stringify({ app: 'minna-n5', schemaVersion: 1, exportedAt: '2026-12-28T00:00:00.000Z', ...extra });
const sessionAt = (scope: number) => ({ scope });
const lessonSession = (lesson: number) => ({ lessonSet: { lesson }, scope: lesson });

test('file không có phiên nghe chép, dịch, nghe hiểu thì không nạp kho nào', async () => {
  for (const text of [file({}), file({ readingSessions: [] }), file({ reviewItems: [] }), 'không phải JSON', '[]', 'null']) {
    const { calls, loaders } = spyLoaders();
    assert.deepEqual(await loadBackupCatalogs(text, loaders), {});
    assert.deepEqual(calls, [], text);
  }
});

test('mảng phiên rỗng không nạp kho; chỉ loại có phiên mới nạp, đúng phạm vi lớn nhất của chính loại đó', async () => {
  const empty = spyLoaders();
  assert.deepEqual(await loadBackupCatalogs(file({ dictationSessions: [], translationSessions: [], comprehensionSessions: [] }), empty.loaders), {});
  assert.deepEqual(empty.calls, []);

  const onlyTranslation = spyLoaders();
  const loadedTranslation = await loadBackupCatalogs(file({ translationSessions: [sessionAt(10), sessionAt(12)] }), onlyTranslation.loaders);
  assert.deepEqual(onlyTranslation.calls, [{ kind: 'translation', scope: 12 }]);
  assert.ok(loadedTranslation.translation && !loadedTranslation.dictation && !loadedTranslation.comprehension);

  const mixed = spyLoaders();
  await loadBackupCatalogs(file({
    dictationSessions: [sessionAt(5)],
    comprehensionSessions: [lessonSession(3), lessonSession(30)],
    translationSessions: [{ scope: 'x' }, {}],
  }), mixed.loaders);
  assert.deepEqual(mixed.calls.sort((a, b) => a.kind.localeCompare(b.kind)), [
    { kind: 'comprehension', scope: 30 },
    { kind: 'dictation', scope: 5 },
    { kind: 'translation', scope: 1 },
  ]);

  const beyond = spyLoaders();
  await loadBackupCatalogs(file({ dictationSessions: [sessionAt(LAST_LESSON + 1), sessionAt(26)] }), beyond.loaders);
  assert.deepEqual(beyond.calls, [{ kind: 'dictation', scope: 26 }]);
});

test('nhập khi không có kho: file không phiên vẫn kiểm được, phân biệt trường vắng và mảng rỗng như khi có kho', async () => {
  const withoutSessions = file({ answerHistory: [] });
  const empty = file({ answerHistory: [], dictationSessions: [], translationSessions: [], comprehensionSessions: [] });
  for (const text of [withoutSessions, empty, file({ readingSessions: [] })]) {
    assert.deepEqual(parseAndValidateImport(text, {}), parseAndValidateImport(text, BACKUP_CATALOGS), text);
  }
  const absent = parseAndValidateImport(withoutSessions, {});
  const cleared = parseAndValidateImport(empty, {});
  assert.ok(absent.ok && cleared.ok);
  if (absent.ok && cleared.ok) {
    assert.ok(!('translationSessions' in absent.data));
    assert.deepEqual(cleared.data.translationSessions, []);
    assert.deepEqual(cleared.data.dictationSessions, []);
    assert.deepEqual(cleared.data.comprehensionSessions, []);
  }
});

test('file có phiên mà thiếu kho tương ứng thì báo lỗi rõ thay vì coi phiên là hỏng', () => {
  assert.throws(() => parseAndValidateImport(file({ translationSessions: [{ id: 'x' }] }), {}), /Thiếu kho/u);
});
