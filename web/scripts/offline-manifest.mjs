import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const list = (dir, pattern) => readdirSync(dir, { recursive: true })
  .map((path) => `${dir}/${path.replaceAll('\\', '/')}`).filter((path) => pattern.test(path)).sort();

const files = [
  ...list('.next/static', /\.(js|css)$/).map((path) => encodeURI(path.replace('.next/', '/_next/'))),
  '/brand/maipace-mark.svg',
];

const pages = Object.entries(json('.next/prerender-manifest.json').routes)
  .filter(([path, route]) => route.dataRoute && !path.startsWith('/_') &&
    (json(`.next/server/app${path === '/' ? '/index' : path}.meta`).status ?? 200) === 200)
  .map(([path]) => encodeURI(path));

const vocabCounts = Object.fromEntries(
  list('src/data', /\/n[45]\/vocab\/lesson-\d+\.json$/).map((path) => [Number(/(\d+)\.json$/.exec(path)[1]), json(path).words.length]),
);

if (files.length < 2 || !pages.includes('/') || !Object.values(vocabCounts).length) {
  throw new Error('Bản build thiếu JS/CSS, trang chủ dựng sẵn hoặc số từ mỗi bài.');
}
const build = randomUUID();
writeFileSync('public/offline-manifest.json', JSON.stringify({ build, files, pages, vocabCounts }));
console.log(`offline-manifest: ${files.length} file, ${pages.length} trang, ${Object.keys(vocabCounts).length} bài`);
