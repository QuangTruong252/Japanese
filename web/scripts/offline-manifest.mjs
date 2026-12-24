// Chạy sau `next build`: ghi danh sách JS/CSS và trang dựng sẵn để service worker tải trước cho lúc mất mạng.
// Phải chạy sau build vì tên file có mã băm và danh sách trang dựng sẵn chỉ có khi build xong.
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
// globSync của node:fs chỉ có từ Node 22; readdirSync đệ quy chạy được cả trên Node 20.
const list = (dir, pattern) => readdirSync(dir, { recursive: true })
  .map((path) => `${dir}/${path.replaceAll('\\', '/')}`).filter((path) => pattern.test(path)).sort();

// Font không vào danh sách vì nặng hơn cả app: font nào đã dùng thì service worker giữ, thiếu thì dùng font máy.
// Logo nằm trên mọi trang mà không có mã băm nên phải kể riêng.
const files = [
  ...list('.next/static', /\.(js|css)$/).map((path) => encodeURI(path.replace('.next/', '/_next/'))),
  '/brand/maipace-mark.svg',
];

// `dataRoute` chỉ có ở trang, không có ở icon hay manifest. Trang trả 404 thì không lưu được.
const pages = Object.entries(json('.next/prerender-manifest.json').routes)
  .filter(([path, route]) => route.dataRoute && !path.startsWith('/_') &&
    (json(`.next/server/app${path === '/' ? '/index' : path}.meta`).status ?? 200) === 200)
  .map(([path]) => encodeURI(path));

// Số từ mỗi bài để trang tính được bài đang học mà không phải nạp cả kho học liệu.
const vocabCounts = Object.fromEntries(
  list('src/data', /\/n[45]\/vocab\/lesson-\d+\.json$/).map((path) => [Number(/(\d+)\.json$/.exec(path)[1]), json(path).words.length]),
);

if (files.length < 2 || !pages.includes('/') || !Object.values(vocabCounts).length) {
  throw new Error('Bản build thiếu JS/CSS, trang chủ dựng sẵn hoặc số từ mỗi bài.');
}
// Không dùng .next/BUILD_ID: khi host bật skew protection, Next ghi cùng một chuỗi cho mọi bản build,
// nên máy người học sẽ không bao giờ thấy có bản mới.
const build = randomUUID();
writeFileSync('public/offline-manifest.json', JSON.stringify({ build, files, pages, vocabCounts }));
console.log(`offline-manifest: ${files.length} file, ${pages.length} trang, ${Object.keys(vocabCounts).length} bài`);
