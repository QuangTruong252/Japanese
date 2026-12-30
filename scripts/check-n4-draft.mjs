import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.argv[2];
if (!dir) {
  console.error('Dùng: node scripts/check-n4-draft.mjs <thư mục nháp>');
  process.exit(2);
}

const lib = path.resolve(import.meta.dirname, '../web/src/lib');
const load = (file) => import(pathToFileURL(path.join(lib, file)).href);
const h = await load('scope-check.test-helpers.ts');
const { ALL } = await load('catalogs-all.ts');
const DRILLS = ALL.drills.items;
const COMPREHENSION_ITEMS = ALL.comprehension.items;
const DICTATION_SENTENCES = ALL.dictation.items;
const TRANSLATION_SENTENCES = ALL.translation.items;
const publicDir = path.resolve(lib, '../../public');

const errors = [];
const report = (id, messages) => messages.forEach((m) => errors.push(m.startsWith(id) ? m : `${id}: ${m}`));

const read = async (name) => {
  const file = path.join(dir, name);
  if (!existsSync(file)) {
    errors.push(`${name}: thiếu file`);
    return null;
  }
  const text = await readFile(file, 'utf8');
  h.wrongKuruReadings(text).forEach((m) => errors.push(`${name}: cách đọc 来 sai: ${m}`));
  return JSON.parse(text);
};

const drafts = { drills: await read('drills.json'), dictation: await read('dictation.json'), comprehension: await read('comprehension.json') };
if (existsSync(path.join(dir, 'reading-draft.json'))) await read('reading-draft.json');
const drills = drafts.drills?.items ?? [];
const dictation = drafts.dictation?.sentences ?? [];
const comprehension = drafts.comprehension?.items ?? [];

const lessons = new Set([...drills, ...dictation, ...comprehension].map((x) => x.lesson));
if (lessons.size > 1) errors.push(`thư mục nháp: có mục của nhiều bài (${[...lessons].join(', ')}), chỉ được một bài`);

const duplicates = (ids, existing, label) => {
  const seen = new Set(existing);
  for (const id of ids) {
    if (seen.has(id)) errors.push(`${id}: id trùng (${label})`);
    seen.add(id);
  }
};
duplicates(drills.map((d) => d.id), DRILLS.map((d) => d.id), 'drills');
duplicates(comprehension.map((c) => c.id), COMPREHENSION_ITEMS.map((c) => c.id), 'comprehension');
duplicates(dictation.map((s) => s.id), DICTATION_SENTENCES.map((s) => s.id), 'dictation');

const known = await h.knownSentences([...DICTATION_SENTENCES, ...dictation, ...TRANSLATION_SENTENCES]);

for (const drill of drills) {
  report(drill.id, await h.checkDrill(drill, known, false));
  report(drill.id, await h.problemsOf(() => h.checkCheckpointDrill(drill), () => h.checkNotParticleAnswer(drill)));
}

const checkpoints = drills.filter((d) => d.use === 'checkpoint');
if (checkpoints.length && (checkpoints.length !== 2 || new Set(checkpoints.map((d) => d.grammarIds[0])).size !== 2)) {
  errors.push('thư mục nháp: cần đúng 2 câu chốt với hai grammarIds[0] khác nhau');
}

for (const item of comprehension) report(item.id, await h.checkComprehension(item, publicDir, false));

const evidence = drafts.dictation?.vocabulary ?? {};
const existingKana = new Set(DICTATION_SENTENCES.map((s) => h.compact(s.jp)));
for (const s of dictation) {
  report(s.id, await h.checkDictation(s, evidence));
  const key = h.compact(s.jp);
  if (existingKana.has(key)) errors.push(`${s.id}: câu trùng câu nghe chép đã có`);
  existingKana.add(key);
}

if (errors.length) {
  console.error(errors.join('\n'));
  console.error(`\n${errors.length} lỗi`);
  process.exit(1);
}
console.log(`OK: ${drills.length} drills, ${dictation.length} dictation, ${comprehension.length} comprehension`);
