import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { db } from './db.ts';
import { currentLessons, pagesToKeep } from './offline.ts';

const ORIGIN = 'https://app.test';
const SW = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
const pathOf = (input: string | Request) => {
  const url = new URL(typeof input === 'string' ? input : input.url, ORIGIN);
  return url.pathname + url.search;
};

class FakeCache {
  static full = false;
  store = new Map<string, Response>();
  async match(input: string | Request) { return this.store.get(pathOf(input))?.clone(); }
  async put(input: string | Request, res: Response) {
    if (FakeCache.full) throw new DOMException('hết chỗ', 'QuotaExceededError');
    this.store.set(pathOf(input), new Response(await res.text(), res));
  }
  async keys() { return [...this.store.keys()].map((path) => ({ url: ORIGIN + path })); }
}

const page = (body: string, ...assets: string[]) => new Response(
  `${body}${assets.map((a) => `<script src="${a}"></script>`).join('')}`,
  { headers: { 'content-type': 'text/html; charset=utf-8', vary: 'rsc' } },
);

type Server = (path: string) => Response | Promise<Response>;

/** Service worker thật chạy trong vm với cache và mạng giả; `caches` truyền lại được để giả lập khởi động lại. */
function worker(server: Server, stores = new Map<string, FakeCache>()) {
  const handlers = new Map<string, (event: unknown) => void>();
  const timers: (() => void)[] = [];
  const requested: string[] = [];
  const net = { server };
  const caches = {
    open: async (name: string) => stores.get(name) ?? stores.set(name, new FakeCache()).get(name),
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (input: string) => {
      for (const cache of stores.values()) { const hit = await cache.match(input); if (hit) return hit; }
    },
  };
  vm.runInNewContext(SW, {
    self: {
      addEventListener: (type: string, fn: (event: unknown) => void) => handlers.set(type, fn),
      skipWaiting() {}, clients: { claim() {} }, location: new URL(ORIGIN),
    },
    caches, URL, Response, console: { warn() {} },
    setTimeout: (fn: () => void) => { timers.push(fn); },
    fetch: async (input: string | Request) => { requested.push(pathOf(input)); return net.server(pathOf(input)); },
  });
  const dispatch = (type: string, event: object) => {
    const waits: Promise<unknown>[] = [];
    let response: Promise<Response> | undefined;
    handlers.get(type)!({
      ...event,
      waitUntil: (p: Promise<unknown>) => { waits.push(p); },
      respondWith: (p: Promise<Response>) => { response = p; },
    });
    return { response, settled: () => Promise.all(waits) };
  };
  return {
    stores, requested, net, timers, dispatch,
    caches,
    navigate: (path: string, init: { mode?: string; destination?: string; headers?: Record<string, string> } = {}) => dispatch('fetch', {
      request: { url: ORIGIN + path, method: 'GET', mode: init.mode ?? 'navigate', destination: init.destination, headers: new Headers(init.headers) },
    }),
    precache: (build: string, files: string[], pages: string[], visited = '/', client = 'tab', replies: unknown[] = []) =>
      dispatch('message', {
        data: { type: 'precache', build, files, pages, visited }, source: { id: client },
        ports: [{ postMessage: (reply: unknown) => { replies.push(reply); } }],
      }).settled(),
    has: (name: string, path: string) => stores.get(name)?.store.has(path) ?? false,
  };
}

const JS1 = '/_next/static/chunks/a1.js';
const JS2 = '/_next/static/chunks/a2.js';
const SHARED = '/_next/static/chunks/shared.js';
const offline: Server = () => { throw new TypeError('Failed to fetch'); };
/** Một bản deploy: chỉ trả JS của chính nó. */
const deploy = (name: string, js: string): Server => (path) => {
  if (path === js || path === SHARED) return new Response(path);
  if (path.startsWith('/_next/')) return new Response('', { status: 404 });
  return page(`${name} ${path}`, js, SHARED);
};

function withFallback(sw: ReturnType<typeof worker>) {
  const cache = new FakeCache();
  void cache.put('/offline.html', page('FALLBACK'));
  sw.stores.set('fallback-v1', cache);
  return sw;
}

test('mất mạng: mở trang đã lưu bất kể query, trang chưa lưu ra offline.html', async () => {
  const sw = withFallback(worker(deploy('v1', JS1)));
  await sw.precache('b1', [JS1, SHARED], ['/', '/on-tap/phien']);
  sw.net.server = offline;
  assert.match(await (await sw.navigate('/on-tap/phien?resume=1').response)!.text(), /^v1 \/on-tap\/phien/);
  assert.equal(await (await sw.navigate('/hoc/40').response)!.text(), 'FALLBACK');
});

test('RSC, /auth/ và yêu cầu không phải mở trang thì không bị chặn', () => {
  const sw = worker(offline);
  assert.equal(sw.navigate('/hoc?_rsc=abc', { mode: 'cors', headers: { rsc: '1' } }).response, undefined);
  assert.equal(sw.navigate('/hoc?_rsc=abc').response, undefined);
  assert.equal(sw.navigate('/hoc', { headers: { rsc: '1' } }).response, undefined);
  assert.equal(sw.navigate('/auth/callback?code=1').response, undefined);
  assert.equal(sw.navigate('/offline-manifest.json', { mode: 'cors' }).response, undefined);
});

test('không lưu phản hồi lỗi, chuyển hướng hoặc không phải HTML, nhưng vẫn trả nguyên cho trình duyệt', async () => {
  const redirected = Object.defineProperty(page('đích'), 'redirected', { value: true });
  const flight = new Response('0:{}', { headers: { 'content-type': 'text/x-component' } });
  // Trình duyệt trả opaqueredirect (ok = false) cho lượt mở trang gặp 307.
  const manual = new Response(null, { status: 307, headers: { location: '/ca-nhan/thong-ke' } });
  for (const res of [new Response('lỗi', { status: 500, headers: { 'content-type': 'text/html' } }), redirected, flight, manual]) {
    const sw = worker(() => res);
    const { response, settled } = sw.navigate('/thong-ke');
    assert.equal(await response, res);
    await settled();
    assert.equal([...sw.stores.values()].some((cache) => cache.store.has('/thong-ke')), false);
  }
});

test('trang mở khi chưa có bản tải sẵn được lưu kèm JS nó cần', async () => {
  const sw = worker(deploy('v1', JS1));
  await sw.navigate('/hoc/7?tab=1').settled();
  sw.net.server = offline;
  assert.match(await (await sw.navigate('/hoc/7').response)!.text(), /^v1 \/hoc\/7/);
  assert.equal(await (await sw.navigate(JS1, { mode: 'no-cors' }).response)!.text(), JS1);
});

test('bản build mới: giữ bản cũ đến khi tải đủ, dở dang thì tải tiếp, file trùng không tải lại', async () => {
  const sw = withFallback(worker(deploy('v1', JS1)));
  sw.stores.set('audio-v1', new FakeCache());
  await sw.precache('b1', [JS1, SHARED], ['/', '/hoc'], '/hoc/9');
  assert.equal(sw.has('offline-b1', '/offline-ready'), true);

  const v2 = deploy('v2', JS2);
  sw.net.server = (path) => (path === '/hoc' ? offline(path) : v2(path));
  sw.requested.length = 0;
  await sw.precache('b2', [JS2, SHARED], ['/', '/hoc']);
  assert.equal(sw.requested.includes(SHARED), false);
  assert.equal(sw.has('offline-b2', '/offline-ready'), false);
  sw.net.server = offline;
  assert.match(await (await sw.navigate('/').response)!.text(), /^v1/);

  // Trình duyệt đã dừng service worker: chỉ còn cache, mọi biến đều mới.
  const again = worker(v2, sw.stores);
  await again.precache('b2', [JS2, SHARED], ['/', '/hoc']);
  assert.deepEqual(again.requested, ['/hoc', '/hoc/9']);
  assert.deepEqual([...again.stores.keys()].sort(), ['audio-v1', 'fallback-v1', 'offline-b2']);
  again.net.server = offline;
  assert.match(await (await again.navigate('/hoc').response)!.text(), /^v2/);
  assert.match(await (await again.navigate('/hoc/9').response)!.text(), /^v2/);
});

test('server đổi bản build giữa chừng: không trộn HTML mới với JS cũ', async () => {
  const sw = worker(deploy('v1', JS1));
  await sw.precache('b1', [JS1, SHARED], ['/']);
  sw.net.server = deploy('v2', JS2);
  await sw.navigate('/').settled();
  await sw.precache('b1', [JS1, SHARED], ['/', '/hoc']);
  assert.equal(sw.has('offline-b1', '/hoc'), false);
  sw.net.server = offline;
  assert.match(await (await sw.navigate('/').response)!.text(), /^v1/);
});

test('hai tab cùng yêu cầu: mỗi file tải một lần', async () => {
  const sw = worker(deploy('v1', JS1));
  await Promise.all([sw.precache('b1', [JS1, SHARED], ['/']), sw.precache('b1', [JS1, SHARED], ['/'])]);
  assert.deepEqual(sw.requested.sort(), ['/', JS1, SHARED]);
});

test('mạng quá 3 giây: dùng bản lưu rồi cập nhật sau; chưa có bản lưu thì đợi mạng', async () => {
  const sw = withFallback(worker(deploy('v1', JS1)));
  await sw.precache('b1', [JS1, SHARED], ['/']);
  let answer: (res: Response) => void = () => {};
  sw.net.server = () => new Promise<Response>((resolve) => { answer = resolve; });

  const saved = sw.navigate('/');
  sw.timers.pop()!();
  assert.match(await (await saved.response)!.text(), /^v1 \//);
  answer(page('chậm', JS1));
  await saved.settled();
  assert.match(await (await sw.stores.get('offline-b1')!.match('/'))!.text(), /^chậm/);

  const unsaved = sw.navigate('/hoc/40');
  sw.timers.pop()!();
  await new Promise((resolve) => setImmediate(resolve));
  answer(page('chậm nhưng có', JS1));
  assert.match(await (await unsaved.response)!.text(), /^chậm nhưng có/);
});

test('bị dừng sau khi ghi READY, chưa kịp xóa bản cũ: mở bản mới nhất, lần gọi sau dọn bản cũ và giữ bản đang tải', async () => {
  const sw = worker(deploy('v1', JS1));
  await sw.precache('b1', [JS1, SHARED], ['/']);
  const old = sw.stores.get('offline-b1')!;
  sw.stores.clear();
  sw.net.server = deploy('v2', JS2);
  await sw.precache('b2', [JS2, SHARED], ['/']);
  const both = new Map([['offline-b1', old], ...sw.stores, ['offline-b3', new FakeCache()]]);
  const again = worker(offline, both);
  assert.match(await (await again.navigate('/').response)!.text(), /^v2/);
  await again.precache('b2', [JS2, SHARED], ['/']);
  assert.deepEqual([...both.keys()], ['offline-b2', 'offline-b3']);
});

test('kho cache lỗi: có mạng thì vẫn mở trang, tải JS, ảnh và audio', async () => {
  const sw = worker((path) => (path === '/hoc' ? page('mạng') : new Response(path)));
  const broken = async () => { throw new Error('kho hỏng'); };
  Object.assign(sw.caches, { open: broken, match: broken, keys: broken });
  const opened = sw.navigate('/hoc');
  assert.equal(await (await opened.response)!.text(), 'mạng');
  await opened.settled();
  for (const path of [JS1, '/assets/illustrations/a-v1.webp', '/assets/audio/a.mp3']) {
    const { response, settled } = sw.navigate(path, { mode: 'no-cors' });
    assert.equal(await (await response)!.text(), path);
    await settled();
  }
  const slow = sw.navigate('/hoc');
  sw.timers.pop()!();
  assert.equal(await (await slow.response)!.text(), 'mạng');
});

test('hết chỗ: xóa bản tải dở, giữ bản đã đủ, và thôi tải đến lần mở app sau', async (t) => {
  t.after(() => { FakeCache.full = false; });
  const sw = worker(deploy('v1', JS1));
  await sw.precache('b1', [JS1, SHARED], ['/']);
  sw.net.server = deploy('v2', JS2);
  FakeCache.full = true;
  const replies: unknown[] = [];
  await sw.precache('b2', [JS2, SHARED], ['/'], '/', 'tab', replies);
  assert.deepEqual(replies, ['full']);
  assert.deepEqual([...sw.stores.keys()], ['offline-b1']);

  FakeCache.full = false;
  sw.requested.length = 0;
  await sw.precache('b2', [JS2, SHARED], ['/']);
  assert.deepEqual(sw.requested, []);
  await sw.precache('b2', [JS2, SHARED], ['/'], '/', 'lần mở sau');
  assert.deepEqual([...sw.stores.keys()], ['offline-b2']);
});

test('không chặn script của worker', () => {
  const sw = worker(offline);
  for (const destination of ['worker', 'sharedworker']) {
    assert.equal(sw.navigate(JS1, { mode: 'same-origin', destination }).response, undefined);
  }
});

test('activate chỉ xóa cache lạ', async () => {
  const names = ['illustrations-v1', 'audio-v1', 'fonts-v1', 'fallback-v1', 'offline-b1'];
  const sw = worker(offline, new Map([...names, 'la'].map((name) => [name, new FakeCache()])));
  await sw.dispatch('activate', {}).settled();
  assert.deepEqual([...sw.stores.keys()], names);
});

test('trang tải sẵn: trang chung và bài lân cận, không gồm từng chữ kanji', () => {
  const pages = ['/', '/hoc', '/hoc/tra-cuu', '/hoc/tra-cuu/kanji', '/hoc/tra-cuu/kanji/%E4%B8%80',
    '/hoc/3', '/hoc/4', '/hoc/4/ngu-phap/x', '/hoc/5', '/hoc/7', '/hoc/8', '/hoc/50/tu-vung'];
  assert.deepEqual(pagesToKeep(pages, [5]), ['/', '/hoc', '/hoc/tra-cuu', '/hoc/tra-cuu/kanji',
    '/hoc/4', '/hoc/4/ngu-phap/x', '/hoc/5', '/hoc/7']);
});

test('bài đang học lấy từ số từ đã học và việc Lộ trình mới nhất có bài', async () => {
  const card = (targetId: string) => ({ targetId, dueAt: new Date() }) as never;
  await db.reviewItems.bulkPut([card('vocab-01-01'), card('vocab-01-02'), card('vocab-02-01')]);
  const counts = { 1: 2, 2: 2, 3: 2, 26: 2 };
  assert.deepEqual(await currentLessons(counts), [2]);

  await db.roadmapEnrollments.put({ id: 'e', state: 'active' } as never);
  const work = (id: string, day: string, lesson: number | null) => ({ id, enrollmentId: 'e', day, lesson, originId: id }) as never;
  await db.roadmapWork.bulkPut([work('a', '2027-01-04', 1), work('b', '2027-01-11', 26), work('c', '2027-01-12', null)]);
  assert.deepEqual(await currentLessons(counts), [2, 26]);
});
