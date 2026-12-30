import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'web/src/data');
const targetFile = path.join(dataDir, 'kanji-index.ts');

const files = ['n5', 'n4'].flatMap((level) =>
  fs.readdirSync(path.join(dataDir, level, 'kanji')).filter((f) => f.endsWith('.json')).sort().map((f) => `${level}/kanji/${f}`),
);

let out = '';
out += `import type { KanjiData } from '../types/lookup.ts';\n\n`;

files.forEach((f, i) => {
  out += `import kanji_${i} from './${f}' with { type: 'json' };\n`;
});

out += `\nexport const ALL_KANJI: KanjiData[] = [\n`;
files.forEach((_, i) => {
  out += `  kanji_${i} as unknown as KanjiData,\n`;
});
out += `];\n\n`;
out += `export const KANJI_MAP: Map<string, KanjiData> = new Map(\n`;
out += `  ALL_KANJI.map((k) => [k.character, k])\n`;
out += `);\n`;

fs.writeFileSync(targetFile, out, 'utf-8');
console.log(`Wrote ${targetFile} with ${files.length} kanji.`);
