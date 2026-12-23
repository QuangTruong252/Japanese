import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db } from './db.ts';
import { partScore, type LessonSetRecords } from './lesson-set.ts';
import { syncLessonSetResults } from './lesson-set-sync.ts';

// Hai "máy" = hai bộ bảng Dexie giả đổi vào `db` lần lượt; máy chủ giả giữ bảng lesson_set_results và chạy đúng luật LWW của RPC.

type Row = Record<string, unknown>;

interface Device {
  practice: Row[];
  dictation: Row[];
  comprehension: Row[];
  translation: Row[];
  reading: Row[];
  cache: Row[];
}

const newDevice = (over: Partial<Device> = {}): Device => ({ practice: [], dictation: [], comprehension: [], translation: [], reading: [], cache: [], ...over });

const readOnly = (rows: () => Row[]) => ({ filter: (f: (r: Row) => boolean) => ({ toArray: async () => rows().filter(f) }) });

async function onDevice<T>(dev: Device, fn: () => Promise<T>): Promise<T> {
  const tables: Record<string, unknown> = {
    practiceSessions: readOnly(() => dev.practice),
    dictationSessions: readOnly(() => dev.dictation),
    comprehensionSessions: readOnly(() => dev.comprehension),
    translationSessions: readOnly(() => dev.translation),
    readingSessions: readOnly(() => dev.reading),
    lessonSetResults: {
      ...readOnly(() => dev.cache),
      clear: async () => void (dev.cache = []),
      bulkPut: async (rows: Row[]) => void dev.cache.push(...rows),
    },
    transaction: async (_mode: string, ...rest: unknown[]) => (rest[rest.length - 1] as () => Promise<void>)(),
  };
  const saved = new Map<string, PropertyDescriptor | undefined>();
  for (const [k, v] of Object.entries(tables)) {
    saved.set(k, Object.getOwnPropertyDescriptor(db, k));
    Object.defineProperty(db, k, { value: v, configurable: true, writable: true });
  }
  try {
    return await fn();
  } finally {
    for (const [k, d] of saved) {
      if (d) Object.defineProperty(db, k, d);
      else delete (db as unknown as Record<string, unknown>)[k];
    }
  }
}

function fakeServer(opts: { migrated: boolean } = { migrated: true }) {
  const rows = new Map<string, Row>();
  const calls = { rpc: [] as Row[][] };
  const client = {
    from: () => ({
      select: async () =>
        opts.migrated
          ? { data: [...rows.values()].map((r) => ({ ...r })), error: null }
          : { data: null, error: { code: 'PGRST205', message: 'Could not find the table' } },
    }),
    rpc: async (_name: string, args: { rows: Row[] }) => {
      if (!opts.migrated) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
      calls.rpc.push(args.rows);
      for (const r of args.rows) {
        const key = `${r.lesson}:${r.part}`;
        const cur = rows.get(key);
        // Luật của RPC: chỉ ghi khi completed_at mới hơn.
        if (!cur || Date.parse(cur.completed_at as string) < Date.parse(r.completedAt as string)) {
          rows.set(key, { lesson: r.lesson, part: r.part, session_id: r.sessionId, correct: r.correct, total: r.total, completed_at: r.completedAt });
        }
      }
      return { data: { status: 'ok' }, error: null };
    },
  };
  return { client: client as never, raw: client, rows, calls };
}

const always = () => true;
const dictation = (id: string, lesson: number, correct: number, total: number, completedAt?: string): Row => ({
  id,
  lessonSet: { lesson, part: 'dictation' },
  sentences: Array.from({ length: total }, () => ({})),
  answers: Array.from({ length: total }, (_, i) => ({ correct: i < correct })),
  ...(completedAt ? { completedAt } : {}),
});

const records = (dev: Device): LessonSetRecords => ({
  practice: dev.practice as never,
  dictation: dev.dictation as never,
  comprehension: dev.comprehension as never,
  translation: dev.translation as never,
  reading: dev.reading as never,
  remote: dev.cache as never,
});

test('hai máy: A đẩy điểm, B kéo về và hub thấy dấu đã làm (không cần con trỏ)', async () => {
  const server = fakeServer();
  const a = newDevice({ dictation: [dictation('d1', 3, 4, 5, '2026-11-01T10:00:00.000Z')] });
  const b = newDevice();

  assert.equal(await onDevice(a, () => syncLessonSetResults(server.client, always)), 'ok');
  assert.equal(await onDevice(b, () => syncLessonSetResults(server.client, always)), 'ok');

  assert.deepEqual(partScore(3, 'dictation', records(b)), { correct: 4, total: 5 });
  assert.equal(partScore(4, 'dictation', records(b)), undefined);
});

test('A làm lại sau đó: B kéo lại thấy điểm mới dù đã đồng bộ trước đó (hàng cũ vẫn tới)', async () => {
  const server = fakeServer();
  const a = newDevice({ dictation: [dictation('d1', 3, 2, 5, '2026-11-01T10:00:00.000Z')] });
  const b = newDevice();
  await onDevice(a, () => syncLessonSetResults(server.client, always));
  await onDevice(b, () => syncLessonSetResults(server.client, always));

  a.dictation.push(dictation('d2', 3, 5, 5, '2026-11-02T10:00:00.000Z'));
  await onDevice(a, () => syncLessonSetResults(server.client, always));
  await onDevice(b, () => syncLessonSetResults(server.client, always));

  assert.deepEqual(partScore(3, 'dictation', records(b)), { correct: 5, total: 5 });
});

test('chỉ đẩy hàng máy chủ chưa có hoặc cũ hơn; hàng bằng nhau không gửi lại', async () => {
  const server = fakeServer();
  const a = newDevice({ dictation: [dictation('d1', 3, 4, 5, '2026-11-01T10:00:00.000Z')] });
  await onDevice(a, () => syncLessonSetResults(server.client, always));
  await onDevice(a, () => syncLessonSetResults(server.client, always));
  assert.equal(server.calls.rpc.length, 1);

  a.dictation.push(dictation('d2', 3, 1, 5, '2026-11-02T10:00:00.000Z'), dictation('d3', 4, 5, 5, '2026-11-02T11:00:00.000Z'));
  await onDevice(a, () => syncLessonSetResults(server.client, always));
  assert.equal(server.calls.rpc.length, 2);
  assert.deepEqual(server.calls.rpc[1].map((r) => `${r.lesson}:${r.part}`).sort(), ['3:dictation', '4:dictation']);
});

test('hai máy làm cùng phần: kết quả mới hơn theo đồng hồ thắng, kể cả điểm thấp hơn', async () => {
  const server = fakeServer();
  const a = newDevice({ dictation: [dictation('a', 3, 5, 5, '2026-11-01T10:00:00.000Z')] });
  const b = newDevice({ dictation: [dictation('b', 3, 1, 5, '2026-11-03T10:00:00.000Z')] });
  await onDevice(b, () => syncLessonSetResults(server.client, always));
  await onDevice(a, () => syncLessonSetResults(server.client, always));

  assert.deepEqual(partScore(3, 'dictation', records(a)), { correct: 1, total: 5 });
  assert.equal(server.rows.get('3:dictation')?.session_id, 'b');
});

test('server chưa migrate: bỏ qua im lặng, dữ liệu cục bộ còn nguyên, không bị coi là đã đẩy', async () => {
  const old = fakeServer({ migrated: false });
  const a = newDevice({ dictation: [dictation('d1', 3, 4, 5, '2026-11-01T10:00:00.000Z')] });

  assert.equal(await onDevice(a, () => syncLessonSetResults(old.client, always)), 'unsupported');
  assert.deepEqual(partScore(3, 'dictation', records(a)), { correct: 4, total: 5 });

  // Cũng đúng khi bảng có nhưng hàm RPC chưa có.
  const noRpc = fakeServer();
  noRpc.raw.rpc = async () => ({ data: null, error: { code: '42883', message: 'function does not exist' } }) as never;
  assert.equal(await onDevice(a, () => syncLessonSetResults(noRpc.client, always)), 'unsupported');
});

test('chuyển từ server cũ sang server mới: lượt sync kế tiếp đẩy hết phiên làm từ trước (backfill)', async () => {
  const a = newDevice({
    dictation: [dictation('d1', 3, 4, 5, '2026-10-20T10:00:00.000Z')],
    practice: [{ id: 'p1', lessonSet: { lesson: 3, part: 'vocab' }, correctCount: 7, totalQuestions: 10, createdAt: '2026-10-21T10:00:00.000Z' }],
  });
  const old = fakeServer({ migrated: false });
  await onDevice(a, () => syncLessonSetResults(old.client, always));

  const fresh = fakeServer(); // server vừa chạy migration, bảng trống
  assert.equal(await onDevice(a, () => syncLessonSetResults(fresh.client, always)), 'ok');
  assert.deepEqual([...fresh.rows.keys()].sort(), ['3:dictation', '3:vocab']);

  const b = newDevice();
  await onDevice(b, () => syncLessonSetResults(fresh.client, always));
  assert.deepEqual(partScore(3, 'vocab', records(b)), { correct: 7, total: 10 });
});

test('phiên dở, nhãn sai dạng, phiên 0 câu và dữ liệu cũ không có lessonSet không bị đẩy', async () => {
  const server = fakeServer();
  const a = newDevice({
    dictation: [
      dictation('draft', 1, 1, 5), // chưa completedAt
      dictation('bad', 99, 1, 5, '2026-11-01T10:00:00.000Z'), // bài ngoài 1..25
      { id: 'old', sentences: [], answers: [], completedAt: '2026-11-01T10:00:00.000Z' }, // không có lessonSet
      dictation('empty', 2, 0, 0, '2026-11-01T10:00:00.000Z'), // 0 câu: máy chủ từ chối total <= 0
    ],
  });
  assert.equal(await onDevice(a, () => syncLessonSetResults(server.client, always)), 'ok');
  assert.equal(server.rows.size, 0);
  assert.equal(server.calls.rpc.length, 0);
});

test('hàng máy chủ sai dạng bị bỏ, hàng đúng vẫn vào cache', async () => {
  const server = fakeServer();
  const at = '2026-11-01T10:00:00.000Z';
  server.rows.set('1:vocab', { lesson: 1, part: 'vocab', session_id: 's', correct: 3, total: 4, completed_at: at });
  server.rows.set('9:nonsense', { lesson: 9, part: 'nonsense', session_id: 's', correct: 1, total: 1, completed_at: at });
  server.rows.set('2:vocab', { lesson: 2, part: 'vocab', session_id: 's', correct: 5, total: 4, completed_at: at });
  const b = newDevice();
  await onDevice(b, () => syncLessonSetResults(server.client, always));
  assert.deepEqual(b.cache.map((r) => r.lesson), [1]);
});

test('xóa dữ liệu/gỡ liên kết giữa lúc kéo: không ghi cache, không đẩy', async () => {
  const server = fakeServer();
  server.rows.set('1:vocab', { lesson: 1, part: 'vocab', session_id: 's', correct: 3, total: 4, completed_at: '2026-11-01T10:00:00.000Z' });
  const a = newDevice({ dictation: [dictation('d1', 3, 4, 5, '2026-11-01T10:00:00.000Z')] });
  let current = true;
  const client = {
    ...server.raw,
    from: () => ({
      select: async () => {
        const result = { data: [...server.rows.values()], error: null };
        current = false;
        return result;
      },
    }),
  } as never;

  assert.equal(await onDevice(a, () => syncLessonSetResults(client, () => current)), 'ok');
  assert.equal(a.cache.length, 0);
  assert.equal(server.calls.rpc.length, 0);
});

test('lỗi mạng hoặc lỗi khác không ném, trả error để thử lại', async () => {
  const a = newDevice();
  const failing = { from: () => ({ select: async () => { throw new Error('network'); } }) } as never;
  assert.equal(await onDevice(a, () => syncLessonSetResults(failing, always)), 'error');
  const rejecting = { from: () => ({ select: async () => ({ data: null, error: { code: '500', message: 'x' } }) }) } as never;
  assert.equal(await onDevice(a, () => syncLessonSetResults(rejecting, always)), 'error');
});

test('checkpoint: server đã migrate (0003) đồng bộ hai chiều giữa A và B', async () => {
  const server = fakeServer();
  const a = newDevice({
    practice: [{ id: 'c1', lessonSet: { lesson: 5, part: 'checkpoint' }, correctCount: 10, totalQuestions: 12, createdAt: '2026-12-01T10:00:00.000Z' }],
  });
  const b = newDevice();

  assert.equal(await onDevice(a, () => syncLessonSetResults(server.client, always)), 'ok');
  assert.equal(await onDevice(b, () => syncLessonSetResults(server.client, always)), 'ok');

  assert.deepEqual(partScore(5, 'checkpoint', records(b)), { correct: 10, total: 12 });
});

test('checkpoint: server cũ (0002 trả 23514) vẫn đẩy được các phần cũ và tự backfill khi nâng cấp', async () => {
  const rows = new Map<string, Row>();
  let migrated0003 = false;
  const server = {
    from: () => ({
      select: async () => ({ data: [...rows.values()].map((r) => ({ ...r })), error: null }),
    }),
    rpc: async (_name: string, args: { rows: Row[] }) => {
      if (!migrated0003 && args.rows.some((r) => r.part === 'checkpoint')) {
        return { data: null, error: { code: '23514', message: 'violates check constraint' } };
      }
      for (const r of args.rows) {
        rows.set(`${r.lesson}:${r.part}`, {
          lesson: r.lesson,
          part: r.part,
          session_id: r.sessionId,
          correct: r.correct,
          total: r.total,
          completed_at: r.completedAt,
        });
      }
      return { data: { status: 'ok' }, error: null };
    },
  } as never;

  const a = newDevice({
    dictation: [dictation('d1', 2, 4, 5, '2026-12-01T10:00:00.000Z')],
    practice: [{ id: 'c1', lessonSet: { lesson: 2, part: 'checkpoint' }, correctCount: 9, totalQuestions: 12, createdAt: '2026-12-01T10:05:00.000Z' }],
  });

  assert.equal(await onDevice(a, () => syncLessonSetResults(server, always)), 'ok');
  assert.deepEqual([...rows.keys()], ['2:dictation']);

  migrated0003 = true;
  assert.equal(await onDevice(a, () => syncLessonSetResults(server, always)), 'ok');
  assert.deepEqual([...rows.keys()].sort(), ['2:checkpoint', '2:dictation']);
});

test('particles và conjugation: server cũ trả 23514 vẫn đẩy phần cũ (hoặc ok khi chỉ có phần mới) và tự backfill khi nâng cấp', async () => {
  const legacyParts = new Set(['vocab', 'grammar', 'dictation', 'comprehension', 'translation', 'reading']);
  const rows = new Map<string, Row>();
  let migrated = false;
  const server = {
    from: () => ({
      select: async () => ({ data: [...rows.values()].map((r) => ({ ...r })), error: null }),
    }),
    rpc: async (_name: string, args: { rows: Row[] }) => {
      if (!migrated && args.rows.some((r) => !legacyParts.has(r.part as string))) {
        return { data: null, error: { code: '23514', message: 'violates check constraint' } };
      }
      for (const r of args.rows) {
        rows.set(`${r.lesson}:${r.part}`, {
          lesson: r.lesson,
          part: r.part,
          session_id: r.sessionId,
          correct: r.correct,
          total: r.total,
          completed_at: r.completedAt,
        });
      }
      return { data: { status: 'ok' }, error: null };
    },
  } as never;

  const onlyNew = newDevice({
    practice: [
      { id: 'pt1', lessonSet: { lesson: 4, part: 'particles' }, correctCount: 8, totalQuestions: 10, createdAt: '2026-12-01T10:00:00.000Z' },
      { id: 'cj1', lessonSet: { lesson: 4, part: 'conjugation' }, correctCount: 9, totalQuestions: 10, createdAt: '2026-12-01T10:05:00.000Z' },
    ],
  });
  assert.equal(await onDevice(onlyNew, () => syncLessonSetResults(server, always)), 'ok');
  assert.equal(rows.size, 0);

  onlyNew.dictation.push(dictation('d1', 4, 5, 5, '2026-12-01T10:10:00.000Z'));
  assert.equal(await onDevice(onlyNew, () => syncLessonSetResults(server, always)), 'ok');
  assert.deepEqual([...rows.keys()], ['4:dictation']);

  migrated = true;
  assert.equal(await onDevice(onlyNew, () => syncLessonSetResults(server, always)), 'ok');
  assert.deepEqual([...rows.keys()].sort(), ['4:conjugation', '4:dictation', '4:particles']);
});

test('bài N4: server chưa có 0004 trả 23514 vẫn nhận điểm N5, bài 26 tự backfill khi nâng cấp', async () => {
  const rows = new Map<string, Row>();
  let lastLesson = 25;
  const server = {
    from: () => ({ select: async () => ({ data: [...rows.values()].map((r) => ({ ...r })), error: null }) }),
    rpc: async (_name: string, args: { rows: Row[] }) => {
      if (args.rows.some((r) => (r.lesson as number) > lastLesson)) {
        return { data: null, error: { code: '23514', message: 'violates check constraint' } };
      }
      for (const r of args.rows) {
        rows.set(`${r.lesson}:${r.part}`, { lesson: r.lesson, part: r.part, session_id: r.sessionId, correct: r.correct, total: r.total, completed_at: r.completedAt });
      }
      return { data: { status: 'ok' }, error: null };
    },
  } as never;
  const practice = (id: string, lesson: number, part: string) =>
    ({ id, lessonSet: { lesson, part }, correctCount: 9, totalQuestions: 12, createdAt: '2026-12-23T10:00:00.000Z' });
  const a = newDevice({ practice: [practice('p1', 25, 'checkpoint'), practice('p2', 26, 'vocab')] });

  assert.equal(await onDevice(a, () => syncLessonSetResults(server, always)), 'ok');
  assert.deepEqual([...rows.keys()], ['25:checkpoint']);

  lastLesson = 50;
  assert.equal(await onDevice(a, () => syncLessonSetResults(server, always)), 'ok');
  assert.deepEqual([...rows.keys()].sort(), ['25:checkpoint', '26:vocab']);
});
