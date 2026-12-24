import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  createExportData, executeImport, executeWipeAllData, parseAndValidateImport, saveBackup,
} from './backup.ts';
import { backedUpRecently, LAST_BACKUP_KEY, lastBackupText, readLastBackup, requestPersistentStorage } from './backup-status.ts';
import { db } from './db.ts';
import { emptyWeek0, readWeek0, WEEK0_KEY, writeWeek0, type Week0State } from './week0-storage.ts';

const stored = new Map<string, string>();
const localStorage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => { stored.set(key, value); },
  removeItem: (key: string) => { stored.delete(key); },
};
let coarse = false;
let downloads: string[] = [];
let share: () => Promise<void> = async () => {};
const storage = { persisted: async () => false, persist: async () => true };
const define = (key: string, value: unknown) => Object.defineProperty(globalThis, key, { value, configurable: true });
define('window', { localStorage, matchMedia: () => ({ matches: coarse }) });
define('navigator', { canShare: () => true, share: () => share(), storage });
define('document', {
  createElement: () => ({ download: '', click() { downloads.push(this.download); } }),
  body: { appendChild() {}, removeChild() {} },
});

// Lệnh thu hồi blob hoãn 60 giây không được giữ tiến trình test sống tới lúc đó.
const realSetTimeout = globalThis.setTimeout;
define('setTimeout', (fn: () => void, ms?: number) => {
  const timer = realSetTimeout(fn, ms);
  return (ms ?? 0) >= 60_000 ? timer.unref() : timer;
});

beforeEach(async () => {
  stored.clear();
  downloads = [];
  coarse = false;
  await Promise.all(db.tables.map((table) => table.clear()));
});

const withResult = (sessionId: string): Week0State => ({
  ...emptyWeek0(),
  ratings: { 'vocab-01-01': 'unsure' },
  test: { sessionId, groups: { q1: 'verify' }, lastLesson: 14 },
  result: {
    sessionId, completedAt: '2027-01-04T02:00:00.000Z',
    vocab: { core: 1, know: 0, unsure: 1, unknown: 0, checked: 0, checkedCorrect: 0, estimated: 0 },
    weakWords: ['vocab-01-01'], grammar: { correct: 1, total: 2, weak: [{ targetId: 'grammar-01-01', lesson: 1 }] },
    listening: null, reading: { correct: 1, total: 1, weakLessons: [] }, verdict: 'review',
  },
  tasks: [{ id: 'v1', kind: 'vocab', lesson: 1, targetIds: ['vocab-01-01'], minutes: 1 }],
  manual: { l: '2027-01-05' },
});
const parsed = (value: object) => {
  const result = parseAndValidateImport(JSON.stringify(value));
  assert.ok(result.ok);
  return result.data;
};
const exportWith = async (week0: Week0State) => { writeWeek0(week0); return createExportData(); };

test('week0: xuất rồi nhập thay thế khôi phục nguyên trạng, kể cả bản chưa làm kiểm tra', async () => {
  const file = await exportWith(withResult('a'));
  await executeWipeAllData();
  assert.equal(stored.has(WEEK0_KEY), false);
  const result = await executeImport(parsed(file), 'replace');
  assert.equal(result.week0Saved, true);
  assert.deepEqual(readWeek0(), withResult('a'));

  await executeImport(parsed({ ...file, week0: emptyWeek0() }), 'replace');
  assert.deepEqual(readWeek0(), emptyWeek0());
});

test('week0: gộp chỉ lấy của file khi máy chưa có kết quả, không đè bài đang làm bằng bản trống', async () => {
  const file = parsed(await exportWith(withResult('file')));
  writeWeek0(withResult('local'));
  await executeImport(file, 'merge');
  assert.equal(readWeek0().result?.sessionId, 'local');

  stored.clear();
  await executeImport(file, 'merge');
  assert.equal(readWeek0().result?.sessionId, 'file');

  const started: Week0State = { ...emptyWeek0(), ratings: { 'vocab-01-02': 'know' } };
  writeWeek0(started);
  await executeImport({ ...file, week0: emptyWeek0() }, 'merge');
  assert.deepEqual(readWeek0(), started);

  // Làm lại kiểm tra: kết quả cũ đã xóa nhưng bài đang dở không được mất vì file cũ có kết quả.
  const retake: Week0State = { ...started, test: { sessionId: 'retake', groups: { q1: 'verify' }, lastLesson: 14 } };
  writeWeek0(retake);
  await executeImport(file, 'merge');
  assert.deepEqual(readWeek0(), retake);
});

test('week0: không ghi được vào máy thì báo lại, phần học vẫn nhập', async (t) => {
  const file = parsed(await exportWith(withResult('file')));
  t.mock.method(localStorage, 'setItem', () => { throw new DOMException('', 'QuotaExceededError'); });
  assert.equal((await executeImport(file, 'replace')).week0Saved, false);
});

test('week0: file cũ thiếu trường và file sai hình dạng giữ nguyên bản trên máy, phần còn lại vẫn nhập', async () => {
  const { week0, ...old } = await exportWith(withResult('local'));
  assert.ok(week0?.result);
  const absent = parsed(old);
  assert.equal(absent.week0, undefined);
  assert.equal(absent.skippedWeek0Count, 0);
  const bad: unknown[] = [
    null, 'x', { ...week0, version: 2 }, { ...week0, tasks: [{ id: 'v1' }] },
    { ...week0, result: { ...week0.result, completedAt: 'hôm qua' } },
    { ...week0, result: { ...week0.result, vocab: undefined } },
  ];
  for (const data of [absent, ...bad.map((value) => parsed({ ...old, week0: value }))]) {
    if (data !== absent) assert.equal(data.skippedWeek0Count, 1);
    await executeImport(data, 'replace');
    assert.equal(readWeek0().result?.sessionId, 'local');
  }
});

test('week0: nhập lỗi giữa chừng thì không ghi, vì localStorage nằm ngoài transaction', async (t) => {
  const file = parsed(await exportWith(withResult('file')));
  writeWeek0(withResult('local'));
  t.mock.method(db.pendingSync, 'add', async () => { throw new Error('quota'); });
  await assert.rejects(executeImport(file, 'replace'));
  assert.equal(readWeek0().result?.sessionId, 'local');
});

test('saveBackup: đóng bảng chia sẻ không ghi ngày; không chia sẻ được thì tải file', async () => {
  coarse = true;
  share = async () => { throw new DOMException('', 'AbortError'); };
  assert.equal(await saveBackup(), 'cancelled');
  assert.equal(stored.has(LAST_BACKUP_KEY), false);
  assert.deepEqual(downloads, []);

  share = async () => {};
  assert.equal(await saveBackup(), 'saved');
  assert.ok(readLastBackup());
  assert.deepEqual(downloads, []);

  stored.clear();
  share = async () => { throw new DOMException('', 'NotAllowedError'); };
  assert.equal(await saveBackup(), 'saved');
  assert.ok(readLastBackup());
  assert.equal(downloads.length, 1);

  coarse = false;
  share = async () => { throw new Error('máy có chuột không mở bảng chia sẻ'); };
  await saveBackup();
  assert.match(downloads[1], /^minna-tien-do-\d{4}-\d{2}-\d{2}\.json$/);

  await executeWipeAllData();
  assert.equal(stored.has(LAST_BACKUP_KEY), false);
});

test('ngày sao lưu: giá trị hỏng hoặc bộ nhớ bị chặn coi như chưa sao lưu', (t) => {
  for (const bad of ['', 'abc 1', '2027-13-40', '03/01/2027', 'null']) {
    stored.set(LAST_BACKUP_KEY, bad);
    assert.equal(readLastBackup(), null, bad);
  }
  stored.set(LAST_BACKUP_KEY, '2027-01-03T05:00:00.000Z');
  assert.equal(readLastBackup(), '2027-01-03T05:00:00.000Z');
  t.mock.method(localStorage, 'getItem', () => { throw new DOMException('', 'SecurityError'); });
  assert.equal(readLastBackup(), null);
  assert.deepEqual(readWeek0(), emptyWeek0());
});

test('ngày sao lưu: đếm theo ngày địa phương, hiện nút lại từ ngày thứ 7', () => {
  const at = new Date(2027, 0, 3, 23, 50).toISOString();
  assert.equal(lastBackupText(at), 'Lần gần nhất: 03/01');
  assert.equal(lastBackupText(null), 'Chưa sao lưu lần nào');
  assert.equal(backedUpRecently(at, new Date(2027, 0, 4, 0, 5)), true);
  assert.equal(backedUpRecently(at, new Date(2027, 0, 9, 23, 59)), true);
  assert.equal(backedUpRecently(at, new Date(2027, 0, 10, 0, 1)), false);
  assert.equal(backedUpRecently(null), false);
});

test('requestPersistentStorage: chỉ xin khi đã có dữ liệu học và chưa được giữ', async (t) => {
  const persist = t.mock.method(storage, 'persist', async () => true);
  await requestPersistentStorage();
  assert.equal(persist.mock.callCount(), 0);
  await db.practiceSessions.put({ id: 's', selectedLessons: [1], exerciseTypes: [], totalQuestions: 1, correctCount: 1, accuracyRate: 1, durationSeconds: 1, createdAt: '2027-01-03T00:00:00.000Z' });
  await requestPersistentStorage();
  assert.equal(persist.mock.callCount(), 1);
  t.mock.method(storage, 'persisted', async () => true);
  await requestPersistentStorage();
  assert.equal(persist.mock.callCount(), 1);
});
