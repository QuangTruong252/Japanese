// Chỉ cache ảnh minh họa và audio câu để học offline vẫn thấy tranh, nghe được. Mọi request khác (trang, JS, API) không bị
// chặn, để điều hướng offline vẫn do Next xử lý như cũ.
// Tên ảnh có hậu tố -vN và /_next/image khóa theo URL, nên ảnh đã cache không bao giờ cũ: cache-first.
// Audio đặt tên theo id câu; sửa nội dung một câu thì đổi id hoặc tăng AUDIO_CACHE để máy cũ lấy bản mới.
// ponytail: cache không giới hạn (tối đa vài chục MB cho toàn bộ ảnh N5, ~9 MB audio), thêm dọn LRU nếu kho lớn lên.
const CACHE = 'illustrations-v1';
const AUDIO_CACHE = 'audio-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== AUDIO_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const isAudio = url.pathname.startsWith('/assets/audio/');
  const isIllustration =
    url.pathname.startsWith('/assets/illustrations/') ||
    (url.pathname === '/_next/image' && url.searchParams.get('url')?.startsWith('/assets/illustrations/'));
  if (!isIllustration && !isAudio) return;

  event.respondWith(
    caches.open(isAudio ? AUDIO_CACHE : CACHE).then(async (cache) => {
      // /_next/image trả Vary: Accept; cùng một trình duyệt luôn nhận cùng định dạng nên bỏ qua Vary.
      const hit = await cache.match(request, { ignoreVary: true });
      if (hit) return hit;
      // Audio được phát qua Range request (206), không cache được; bỏ header Range để lấy trọn file rồi cache.
      const res = await fetch(isAudio ? request.url : request);
      if (res.ok) cache.put(request, res.clone());
      return res;
    }),
  );
});
