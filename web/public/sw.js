// Giữ app dùng được khi mất mạng: ảnh, audio, và các trang đã lưu kèm đủ JS/CSS của đúng bản build đó.
// Dữ liệu RSC không bao giờ bị chặn hay lưu: khi yêu cầu RSC lỗi, Next tự mở lại cả trang và nhận HTML đã lưu ở đây.

// Tên ảnh có hậu tố -vN và /_next/image khóa theo URL, nên ảnh đã cache không bao giờ cũ: cache-first.
// Audio đặt tên theo id câu; sửa nội dung một câu thì đổi id hoặc tăng AUDIO_CACHE để máy cũ lấy bản mới.
// ponytail: cache không giới hạn (tối đa vài chục MB cho toàn bộ ảnh N5, ~9 MB audio), thêm dọn LRU nếu kho lớn lên.
const CACHE = 'illustrations-v1';
const AUDIO_CACHE = 'audio-v1';
// Font không nằm trong danh sách tải sẵn vì quá nặng. Tên file có mã băm nên giữ qua các bản build.
const FONT_CACHE = 'fonts-v1';
// Đổi offline.html thì tăng số này: trình duyệt chỉ cài lại service worker khi chính file sw.js đổi.
const FALLBACK_CACHE = 'fallback-v1';
const FALLBACK = '/offline.html';
// Mỗi bản build một cache `offline-<mã build>`. Có READY nghĩa là đã tải đủ.
const OFFLINE = 'offline-';
const READY = '/offline-ready';
// Trang và JS gặp lúc duyệt khi chưa có bản build nào tải đủ.
const VISITED = 'offline-visited';

const NETWORK_WAIT_MS = 3000;
const PARALLEL = 6;
// Next trả Vary theo header RSC; ở đây khóa cache chỉ là đường dẫn và chỉ có HTML, nên bỏ qua Vary.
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

/** caches.keys() xếp theo lúc tạo, nên đi từ cuối là gặp bản mới nhất trước. */
async function readyCache() {
  for (const name of (await offlineNames()).reverse()) {
    const cache = await caches.open(name);
    if (await cache.match(READY)) return cache;
  }
  return null;
}

/** Chạy tối đa PARALLEL việc cùng lúc. Một việc lỗi thì không nhận việc mới, đợi việc đang chạy xong rồi mới báo lỗi. */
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
  // Chỉ file có mã băm trong tên mới chắc chắn giống bản ở cache cũ.
  const hit = path.startsWith('/_next/static/') && await caches.match(path, ANY);
  const res = hit || await fetch(path, { priority: 'low' });
  if (!res.ok || res.redirected) throw new Error(`Không tải được ${path}`);
  await cache.put(path, res);
}

/**
 * Chỉ lưu trang khi cache đã có đủ JS/CSS mà HTML nhắc tới. Server vừa đổi bản build thì HTML mới bị loại ở đây,
 * nhờ vậy một cache không bao giờ lẫn trang của bản này với JS của bản khác.
 */
async function putPage(cache, path, res) {
  if (!isPage(res)) return false;
  for (const asset of assetsOf(await res.clone().text())) {
    if (!await cache.match(asset, ANY)) return false;
  }
  await cache.put(path, res);
  return true;
}

/** Hết chỗ thì xóa bản tải dở, vì nó chưa dùng được mà lại chiếm chỗ của dữ liệu học trong IndexedDB. */
async function dropIfFull(error, name) {
  if (error?.name === 'QuotaExceededError') await caches.delete(name);
  throw error;
}

async function keepVisited(path, res) {
  const ready = await readyCache();
  // Trang của bản build mới hơn không vào được cache này; lượt tải sẵn ngay sau đó sẽ lưu nó vào cache mới.
  if (ready) return putPage(ready, path, res);
  const cache = await caches.open(VISITED);
  try {
    await each(assetsOf(await res.clone().text()), (asset) => putFile(cache, asset));
    return await putPage(cache, path, res);
  } catch (error) {
    return dropIfFull(error, VISITED);
  }
}

/**
 * Tải sẵn một bản build. Bị dừng giữa chừng thì lần gọi sau bỏ qua phần đã có.
 * `pages` phải đủ hết mới tính là xong; trang người học từng mở thì lấy được trang nào hay trang đó.
 */
async function precache({ build, files, pages, visited }) {
  const name = OFFLINE + build;
  const removeOthers = (names) => Promise.all(names.filter((other) => other !== name).map((other) => caches.delete(other)));
  const cache = await caches.open(name);
  const have = new Set(await pathsIn(cache));
  const done = have.has(READY);
  const missing = (paths) => [...new Set(paths)].filter((path) => !have.has(path));

  const opened = [visited];
  if (done) {
    // Lần trước có thể bị dừng ngay sau khi ghi READY. Chỉ xóa bản tạo trước bản này: bản tạo sau là bản mới đang tải dở.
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

// Hai tab cùng gửi yêu cầu thì chạy lần lượt: lượt sau thấy đủ file nên xong ngay, không tải trùng hay xóa nhầm.
let queue = Promise.resolve();
// Mỗi lần mở app là một client mới, nên hết chỗ thì chỉ thôi tải cho đến lần mở app sau.
// Trang cũng được báo để ngừng gửi, vì trình duyệt dừng service worker là danh sách này mất.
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
  // Trang trả về sau khi đã dùng bản lưu vẫn phải kịp vào cache.
  event.waitUntil(live.then(() => saving).catch(() => {}));

  const late = new Promise((resolve) => setTimeout(resolve, NETWORK_WAIT_MS));
  return Promise.race([live.catch(() => {}), late]).then(async (res) => {
    if (res) return res;
    // Không có bản lưu thì mạng chậm vẫn tốt hơn trang báo lỗi: đợi đến khi mạng trả lời hoặc hỏng hẳn.
    // Kho cache hỏng cũng coi như chưa có bản lưu.
    return await savedPage(path).catch(() => {}) ?? live.catch(() => caches.match(FALLBACK, ANY));
  });
}

/** Kho cache lỗi (hết chỗ, bị trình duyệt chặn) không được làm hỏng phản hồi: có mạng thì luôn trả bản từ mạng. */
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
  // Worker của Turbopack đọc cấu hình ở phần # trong địa chỉ; phản hồi lấy từ cache làm mất phần đó và worker không chạy.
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

  // /_next/image trả Vary: Accept; cùng một trình duyệt luôn nhận cùng định dạng nên bỏ qua Vary.
  // Audio được phát qua Range request (206), không cache được; bỏ header Range để lấy trọn file rồi cache.
  event.respondWith(cacheFirst(event, isAudio ? AUDIO_CACHE : CACHE, request, isAudio ? request.url : request));
});
