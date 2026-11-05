// Tạo audio VOICEVOX cho câu thoại và câu nghe, kèm kiểm cách đọc so với furigana.
//   node scripts/voicevox/build-audio.mjs <dialogues|dictation> [--lessons 1-3] [--out <thư mục>]
// Cần engine đang chạy: D:\Tools\voicevox-engine\windows-cpu\run.exe --host 127.0.0.1 --port 50021
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cacheHit, kanaSpeechText, readingMatches, recheckReading, speechText } from './reading-check.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const data = path.join(root, 'web/src/data/n5');
const API = 'http://127.0.0.1:50021';

// Câu nghe không thuộc nhân vật nào nên dùng một người dẫn cố định.
const NARRATOR = { speaker: 'No.7', style: 'ノーマル' };

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};

function parseArgs(argv) {
  const [source, ...rest] = argv;
  if (source !== 'dialogues' && source !== 'dictation') fail('Dùng: build-audio.mjs <dialogues|dictation> [--lessons 1-3] [--out <thư mục>]');
  const opts = { source, lessons: null, out: path.join(root, '.work/20261105-after-lesson/audio') };
  for (let i = 0; i < rest.length; i += 2) {
    if (rest[i] === '--lessons') {
      const [from, to = from] = rest[i + 1].split('-').map(Number);
      opts.lessons = (n) => n >= from && n <= to;
    } else if (rest[i] === '--out') opts.out = path.resolve(rest[i + 1]);
    else fail(`Tham số lạ: ${rest[i]}`);
  }
  return opts;
}

async function call(route, params, body) {
  const res = await fetch(`${API}${route}?${new URLSearchParams(params)}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${route} → ${res.status} ${await res.text()}`);
  return res;
}

async function loadStyles() {
  try {
    await call('/version', {});
  } catch {
    fail(`Engine VOICEVOX chưa chạy. Chạy: D:\Tools\voicevox-engine\windows-cpu\run.exe --host 127.0.0.1 --port 50021 (khoảng 4 giây), rồi thử lại.`);
  }
  const speakers = await (await call('/speakers', {})).json();
  return new Map(speakers.flatMap((s) => s.styles.map((st) => [`${s.name}/${st.name}`, st.id])));
}

function collectItems({ source, lessons }) {
  if (source === 'dictation') {
    return readJson(path.join(data, 'dictation.json'))
      .sentences.filter((s) => !lessons || lessons(s.lesson))
      .map((s) => ({ id: s.id, jp: s.jp, voice: NARRATOR }));
  }
  const characters = readJson(path.join(data, 'characters.json'));
  const items = [];
  for (let n = 1; ; n++) {
    const file = path.join(data, 'lessons', `lesson-${String(n).padStart(2, '0')}.json`);
    if (!existsSync(file)) break;
    if (lessons && !lessons(n)) continue;
    for (const dialogue of readJson(file).dialogues ?? []) {
      dialogue.lines.forEach((line, i) => {
        const voice = characters[line.speaker]?.voice;
        if (!voice) fail(`Nhân vật "${line.speaker}" (${dialogue.id}) chưa có voice trong characters.json`);
        items.push({ id: `${dialogue.id}-${i + 1}`, jp: line.jp, voice });
      });
    }
  }
  return items;
}

async function speak(text, styleId) {
  const query = await (await call('/audio_query', { text, speaker: styleId }, {})).json();
  const wav = Buffer.from(await (await call('/synthesis', { speaker: styleId }, query)).arrayBuffer());
  const engine = query.accent_phrases.flatMap((ap) => ap.moras.map((m) => m.text)).join('');
  return { wav, engine };
}

/** Đọc lệch thì thử lại với chữ Hán thay bằng furigana; vẫn lệch thì giữ bản đầu và đánh dấu cần duyệt. */
async function synthesize(jp, styleId) {
  const first = await speak(speechText(jp), styleId);
  if (readingMatches(jp, first.engine)) return { ...first, reading: 'ok' };
  const kana = await speak(kanaSpeechText(jp), styleId);
  if (readingMatches(jp, kana.engine)) return { ...kana, reading: 'fixed-kana' };
  return { ...first, reading: 'needs-review' };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const styles = await loadStyles();
  const items = collectItems(opts);
  const dir = path.join(opts.out, opts.source);
  mkdirSync(dir, { recursive: true });

  const manifestFile = path.join(opts.out, 'manifest.json');
  const previous = existsSync(manifestFile) ? readJson(manifestFile).sentences : [];
  const entries = new Map(previous.map((e) => [`${e.source}/${e.id}`, e]));

  let generated = 0;
  for (const item of items) {
    const key = `${opts.source}/${item.id}`;
    const text = speechText(item.jp);
    const expected = kanaSpeechText(item.jp);
    const old = entries.get(key);
    const file = `${opts.source}/${item.id}.wav`;
    if (cacheHit(old, { text, voice: item.voice, expected }) && existsSync(path.join(opts.out, file))) {
      const reading = recheckReading(old, item.jp);
      if (reading) {
        entries.set(key, { ...old, reading });
        continue;
      }
    }

    const styleId = styles.get(`${item.voice.speaker}/${item.voice.style}`);
    if (styleId === undefined) fail(`Không có giọng "${item.voice.speaker}" / "${item.voice.style}" trong engine (${item.id})`);
    const { wav, engine, reading } = await synthesize(item.jp, styleId);
    writeFileSync(path.join(opts.out, file), wav);
    entries.set(key, { id: item.id, source: opts.source, text, voice: item.voice, file, reading, expected, engine });
    generated++;
  }

  const sentences = [...entries.values()];
  const credits = [...new Set(sentences.map((e) => `VOICEVOX:${e.voice.speaker}`))].sort();
  writeFileSync(manifestFile, JSON.stringify({ credits, sentences }, null, 2) + '\n');

  const mine = items.map((i) => entries.get(`${opts.source}/${i.id}`));
  const count = (r) => mine.filter((e) => e.reading === r).length;
  console.log(`${opts.source}: ${mine.length} câu (tạo mới ${generated}, giữ nguyên ${mine.length - generated}); ok ${count('ok')}, fixed-kana ${count('fixed-kana')}, needs-review ${count('needs-review')}`);
  for (const e of mine.filter((e) => e.reading === 'needs-review')) console.log(` - ${e.id}: ${e.text}\n   mong đợi ${e.expected}\n   engine   ${e.engine}`);
}

main();
