// Rebuilds web/src/data/roadmap/week0-core.json (core words of lessons 1–14 for Week 0) from the N5 data.
// Run from web/:  node scripts/roadmap/build-week0-core.mjs [--check]
// --check fails if the committed file is stale, without writing. pnpm test runs the same comparison.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeWeek0Core, renderWeek0Core } from '../../src/lib/week0-core.ts';

const here = dirname(fileURLToPath(import.meta.url));
const data = resolve(here, '../../src/data/n5');
const output = resolve(here, '../../src/data/roadmap/week0-core.json');
const readJson = path => JSON.parse(readFileSync(resolve(data, path), 'utf8'));
const pad2 = n => String(n).padStart(2, '0');

export function readWeek0Input() {
  const numbers = Array.from({ length: 25 }, (_, i) => i + 1);
  return {
    vocab: numbers.map(n => readJson(`vocab/lesson-${pad2(n)}.json`)),
    tagged: [...readJson('drills.json').items, ...readJson('comprehension.json').items],
    passages: readJson('reading.json').passages,
    lessons: numbers.map(n => readJson(`lessons/lesson-${pad2(n)}.json`)),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = renderWeek0Core(computeWeek0Core(readWeek0Input()));
  if (process.argv.includes('--check')) {
    if (readFileSync(output, 'utf8') !== text) {
      console.error('week0-core.json đã cũ. Chạy: node scripts/roadmap/build-week0-core.mjs');
      process.exit(1);
    }
    console.log('week0-core.json khớp dữ liệu.');
  } else {
    writeFileSync(output, text);
    console.log('Đã ghi ' + output);
  }
}
