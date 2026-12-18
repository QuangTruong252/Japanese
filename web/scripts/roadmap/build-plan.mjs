// Rebuilds web/src/data/roadmap/n4-2027-full.json from the authoring files.
// Run from web/:  node scripts/roadmap/build-plan.mjs [--check]
// --check validates and fails if the committed bundle or lesson signatures are stale, without writing.
// catalog-signature.json fingerprints each shipped N5 lesson so a temporary load error cannot change the catalog revision.
import { readFileSync, writeFileSync, readdirSync, realpathSync, existsSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSource } from '../../src/lib/roadmap-plan-source.ts';
import { lessonSignature } from '../../src/lib/roadmap-plan-catalog.ts';
import { knownKanji, lessonSource } from '../../src/lib/roadmap-plan-data.ts';
import { AVAILABLE_N5_LESSONS } from '../../src/lib/lessons.ts';

const here = dirname(fileURLToPath(import.meta.url));
const sourceDir = resolve(here, '../../../docs/roadmap/jlpt-n4-2027-full');
const output = resolve(here, '../../src/data/roadmap/n4-2027-full.json');
const signatureOutput = resolve(here, '../../src/data/roadmap/catalog-signature.json');
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));

export function readSource(dir = sourceDir) {
  const weeksDir = realpathSync(join(dir, 'weeks'));
  const plan = readJson(join(dir, 'plan.json'));
  const weeks = plan.weeks.map(row => {
    const target = resolve(dir, row.file);
    // Reject manifest paths that leave weeks/ lexically or through links.
    if (!target.startsWith(weeksDir + sep) || !target.startsWith(resolve(dir, 'weeks') + sep) || !existsSync(target) || !realpathSync(target).startsWith(weeksDir + sep)) {
      throw new Error('Đường dẫn ngoài thư mục weeks: ' + row.file);
    }
    return { file: row.file, data: readJson(target) };
  });
  return {
    schema: readJson(join(dir, 'schema.json')), plan, weeks, merged: readJson(join(dir, 'all-weeks.json')),
    listing: readdirSync(weeksDir),
  };
}

export function render(bundle) {
  // One line per week keeps diffs readable without bloating the file.
  const { weeks, ...head } = bundle;
  return JSON.stringify({ ...head, weeks: '@@' }).replace('"@@"', '[\n' + weeks.map(w => JSON.stringify(w)).join(',\n') + '\n]') + '\n';
}

export async function renderSignatures() {
  const out = {};
  for (const n of AVAILABLE_N5_LESSONS) out[n] = lessonSignature(n, await lessonSource(n), knownKanji);
  return JSON.stringify(out, null, 2) + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = validateSource(readSource());
  if (!result.ok) { console.error('Nguồn lộ trình không hợp lệ: ' + result.detail); process.exit(1); }
  const text = render(result.value);
  const signatures = await renderSignatures();
  if (process.argv.includes('--check')) {
    if (!existsSync(output) || readFileSync(output, 'utf8') !== text) { console.error('n4-2027-full.json đã cũ, chạy lại build-plan.mjs'); process.exit(1); }
    if (!existsSync(signatureOutput) || readFileSync(signatureOutput, 'utf8') !== signatures) { console.error('catalog-signature.json đã cũ, chạy lại build-plan.mjs'); process.exit(1); }
    console.log('OK, bundle và chữ ký bài khớp nguồn');
  } else {
    writeFileSync(output, text);
    writeFileSync(signatureOutput, signatures);
    console.log('Đã ghi ' + output + ' (' + text.length + ' byte) và ' + signatureOutput);
  }
}
