const CACHE = 'illustrations-v1';
const AUDIO_CACHE = 'audio-v1';
const FONT_CACHE = 'fonts-v1';
const FALLBACK_CACHE = 'fallback-v1';
const FALLBACK = '/offline.html';
const OFFLINE = 'offline-';
const READY = '/offline-ready';
const VISITED = 'offline-visited';

const NETWORK_WAIT_MS = 3000;
const PARALLEL = 6;
const ANY = { ignoreVary: true };

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(FALLBACK_CACHE).then((cache) => cache.add(new Request(FALLBACK, { cache: 'reload' }))),
  );
});

self.addEventListener('activate', (event) => {
  const keep = [CACHE, AUDIO_CACHE, FONT_CACHE, FALLBACK_CACHE];
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => !keep.includes(k) && !k.startsWith(OFFLINE)).map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

const offlineNames = async () => (await caches.keys()).filter((name) => name.startsWith(OFFLINE));
const pathsIn = async (cache) => (await cache.keys()).map((request) => new URL(request.url).pathname);

async function readyCache() {
  for (const name of (await offlineNames()).reverse()) {
    const cache = await caches.open(name);
    if (await cache.match(READY)) return cache;
  }
  return null;
}

async function each(items, work) {
  const left = [...items];
  const results = await Promise.allSettled(Array.from({ length: PARALLEL }, async () => {
    try {
      while (left.length) await work(left.shift());
    } catch (error) {
      left.length = 0;
      throw error;
    }
  }));
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
}

const isPage = (res) =>
  res.ok && !res.redirected && (res.headers.get('content-type') ?? '').startsWith('text/html');

const assetsOf = (html) => [...new Set(html.match(/\/_next\/static\/[^"'\\<>\s?]+\.(?:js|css)/g))];

async function putFile(cache, path) {
  const hit = path.startsWith('/_next/static/') && await caches.match(path, ANY);
  const res = hit || await fetch(path, { priority: 'low' });
  if (!res.ok || res.redirected) throw new Error(`Không tải được ${path}`);
  await cache.put(path, res);
}

async function putPage(cache, path, res) {
  if (!isPage(res)) return false;
  for (const asset of assetsOf(await res.clone().text())) {
    if (!await cache.match(asset, ANY)) return false;
  }
  await cache.put(path, res);
  return true;
}

async function dropIfFull(error, name) {
  if (error?.name === 'QuotaExceededError') await caches.delete(name);
  throw error;
}

async function keepVisited(path, res) {
  const ready = await readyCache();
  if (ready) return putPage(ready, path, res);
  const cache = await caches.open(VISITED);
  try {
    await each(assetsOf(await res.clone().text()), (asset) => putFile(cache, asset));
    return await putPage(cache, path, res);
  } catch (error) {
    return dropIfFull(error, VISITED);
  }
}

async function precache({ build, files, pages, visited }) {
  const name = OFFLINE + build;
  const removeOthers = (names) => Promise.all(names.filter((other) => other !== name).map((other) => caches.delete(other)));
  const cache = await caches.open(name);
  const have = new Set(await pathsIn(cache));
  const done = have.has(READY);
  const missing = (paths) => [...new Set(paths)].filter((path) => !have.has(path));

  const opened = [visited];
  if (done) {
    const names = await offlineNames();
    await removeOthers(names.slice(0, names.indexOf(name)));
  } else {
    for (const other of await offlineNames()) {
      if (other !== name) opened.push(...await pathsIn(await caches.open(other)));
    }
  }

  try {
    await each(missing(files), (path) => putFile(cache, path));
    const savePage = async (path) => putPage(cache, path, await fetch(path, { cache: 'no-cache', priority: 'low' }));
    await each(missing(pages), async (path) => {
      if (!await savePage(path)) throw new Error(`Không lưu được ${path}`);
    });
    await each(
      missing(opened).filter((path) =>
        path !== READY && !path.startsWith('/_next/') && !files.includes(path) && !pages.includes(path)),
      savePage,
    );
    if (done) return;
    await cache.put(READY, new Response(build));
  } catch (error) {
    if (done) throw error;
    return dropIfFull(error, name);
  }
  await removeOthers(await offlineNames());
}

let queue = Promise.resolve();
const full = new Set();

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'precache') return;
  const client = event.source?.id;
  queue = queue.then(() => (full.has(client) ? undefined : precache(event.data))).catch((error) => {
    console.warn('Tải sẵn chưa xong:', error);
    if (error?.name !== 'QuotaExceededError') return;
    full.add(client);
    event.ports[0]?.postMessage('full');
  });
  event.waitUntil(queue);
});

const savedPage = async (path) => (await (await readyCache())?.match(path, ANY)) ?? caches.match(path, ANY);

function openPage(event, path) {
  let saving;
  const live = fetch(event.request).then((res) => {
    if (isPage(res)) saving = keepVisited(path, res.clone());
    return res;
  });
  event.waitUntil(live.then(() => saving).catch(() => {}));

  const late = new Promise((resolve) => setTimeout(resolve, NETWORK_WAIT_MS));
  return Promise.race([live.catch(() => {}), late]).then(async (res) => {
    if (res) return res;
    return await savedPage(path).catch(() => {}) ?? live.catch(() => caches.match(FALLBACK, ANY));
  });
}

async function cacheFirst(event, name, key, input = event.request) {
  const hit = await caches.match(key, ANY).catch(() => {});
  if (hit) return hit;
  const res = await fetch(input);
  if (res.ok) {
    const copy = res.clone();
    event.waitUntil(caches.open(name).then((cache) => cache.put(key, copy)).catch(() => {}));
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (['worker', 'sharedworker'].includes(request.destination)) return;

  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/brand/')) {
    const name = url.pathname.startsWith('/_next/static/media/') ? FONT_CACHE : VISITED;
    event.respondWith(cacheFirst(event, name, url.pathname));
    return;
  }
  if (request.mode === 'navigate') {
    if (url.pathname.startsWith('/auth/') || request.headers.has('rsc') || url.searchParams.has('_rsc')) return;
    event.respondWith(openPage(event, url.pathname));
    return;
  }

  const isAudio = url.pathname.startsWith('/assets/audio/');
  const isIllustration =
    url.pathname.startsWith('/assets/illustrations/') ||
    (url.pathname === '/_next/image' && url.searchParams.get('url')?.startsWith('/assets/illustrations/'));
  if (!isIllustration && !isAudio) return;

  event.respondWith(cacheFirst(event, isAudio ? AUDIO_CACHE : CACHE, request, isAudio ? request.url : request));
});
