import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clipUrl, createClipPlayer } from './audio-clip.ts';

const clip = { source: 'dictation', id: 'l01-a', fallbackText: 'こんにちは' } as const;

const setup = (has: boolean) => {
  const log: string[] = [];
  const claims: Array<() => void> = [];
  const audios: Array<{ url: string; volume: number; playbackRate: number; onended: (() => void) | null; onerror: (() => void) | null; fail: boolean; paused: boolean }> = [];
  const utterances: Array<{ onend: (() => void) | null; onerror: (() => void) | null }> = [];
  const player = createClipPlayer({
    has: () => has,
    createAudio: (url) => {
      const a = {
        url, volume: 0, playbackRate: 1, onended: null, onerror: null, fail: false, paused: false,
        play() { return a.fail ? Promise.reject(new Error('x')) : Promise.resolve(); },
        pause() { a.paused = true; },
      };
      audios.push(a);
      return a;
    },
    speak: (text, rate, volume) => {
      log.push(`speak:${text}:${rate}:${volume}`);
      const u = { onend: null, onerror: null };
      utterances.push(u);
      return u;
    },
    cancelSpeech: () => log.push('cancel'),
    claim: (stop) => claims.push(stop),
  });
  return { claims, player, log, audios, utterances };
};

test('có trong chỉ mục: phát mp3 theo âm lượng và tốc độ, không gọi TTS', async () => {
  const { player, log, audios } = setup(true);
  const done = player.play(clip, 0.8, 0.5, 1);
  assert.equal(audios[0].url, clipUrl('dictation', 'l01-a'));
  assert.equal(audios[0].volume, 0.5);
  assert.equal(audios[0].playbackRate, 0.8);
  audios[0].onended?.();
  await done;
  assert.ok(!log.some((l) => l.startsWith('speak')));
});

test('không có trong chỉ mục: đọc bằng TTS, không tạo audio', async () => {
  const { player, log, audios, utterances } = setup(false);
  const done = player.play(clip, 1, 1, 1);
  assert.equal(audios.length, 0);
  assert.ok(log.includes('speak:こんにちは:1:1'));
  utterances[0].onend?.();
  await done;
});

test('mp3 lỗi tải: quay về TTS', async () => {
  const { player, log, audios, utterances } = setup(true);
  const done = player.play(clip, 1, 1, 1);
  audios[0].onerror?.();
  assert.ok(log.includes('speak:こんにちは:1:1'));
  utterances[0].onend?.();
  await done;
});

test('play() bị từ chối: quay về TTS', async () => {
  const { log, utterances } = setup(true);
  const player = createClipPlayer({
    has: () => true,
    createAudio: () => ({ volume: 0, playbackRate: 1, onended: null, onerror: null, play: () => Promise.reject(new Error('x')), pause() {} }),
    speak: (t) => { log.push(`speak:${t}`); const u = { onend: null, onerror: null }; utterances.push(u); return u; },
    cancelSpeech: () => {},
    claim: () => {},
  });
  const done = player.play(clip, 1, 1, 1);
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(log.includes('speak:こんにちは'));
  utterances[0].onend?.();
  await done;
});

test('gọi lần mới dừng lần cũ', async () => {
  const { player, audios } = setup(true);
  const first = player.play(clip, 1, 1, 1);
  const second = player.play(clip, 1, 1, 1);
  await first;
  assert.equal(audios[0].paused, true);
  assert.equal(audios[1].paused, false);
  audios[1].onended?.();
  await second;
});

test('câu thoại N4 có cả mục trong chỉ mục và tệp MP3', async () => {
  const { hasClip } = await import('./audio-clip.ts');
  const { statSync } = await import('node:fs');
  const { AVAILABLE_LESSONS, loadLessonData } = await import('./lessons.ts');
  const ids = new Set<string>();
  for (const number of AVAILABLE_LESSONS.filter(n => n >= 26)) {
    const { lesson } = await loadLessonData(number);
    for (const dialogue of lesson.dialogues ?? []) {
      dialogue.lines.forEach((_, i) => {
        const id = `${dialogue.id}-${i + 1}`;
        assert.ok(!ids.has(id), id);
        ids.add(id);
        assert.ok(hasClip('dialogues', id), id);
        assert.ok(statSync(new URL(`../../public/assets/audio/dialogues/${id}.mp3`, import.meta.url)).size > 0, id);
      });
    }
  }
  assert.ok(ids.size > 0);
});

test('mọi câu nghe chép, câu thoại bài 1–25 và câu bài đọc hội thoại đều có mp3 trong chỉ mục', async () => {
  const { hasClip } = await import('./audio-clip.ts');
  const { readFileSync, readdirSync } = await import('node:fs');
  const data = new URL('../data/n5/', import.meta.url);
  const json = (rel: string) => JSON.parse(readFileSync(new URL(rel, data), 'utf8'));
  const missing: string[] = [];
  for (const s of json('dictation.json').sentences) if (!hasClip('dictation', s.id)) missing.push(`dictation/${s.id}`);
  let dialogueIds = 0;
  for (const f of readdirSync(new URL('lessons/', data)).filter((n) => /^lesson-\d+\.json$/.test(n))) {
    for (const d of json(`lessons/${f}`).dialogues ?? []) {
      d.lines.forEach((_: unknown, i: number) => {
        dialogueIds++;
        if (!hasClip('dialogues', `${d.id}-${i + 1}`)) missing.push(`dialogues/${d.id}-${i + 1}`);
      });
    }
  }
  for (const p of json('reading.json').passages) {
    if (p.kind !== 'dialogue') continue;
    for (const s of p.sentences) if (!hasClip('dialogues', s.id)) missing.push(`reading/${s.id}`);
  }
  for (const p of json('reading.json').passages) {
    if (p.kind !== 'passage') continue;
    for (const s of p.sentences) for (const source of ['reading', 'reading-male'] as const) if (!hasClip(source, s.id)) missing.push(`${source}/${s.id}`);
  }
  for (const item of json('comprehension.json').items) {
    if (item.source.kind !== 'lines') continue;
    item.source.lines.forEach((_: unknown, i: number) => { if (!hasClip('listening', `${item.id}-${i + 1}`)) missing.push(`listening/${item.id}-${i + 1}`); });
  }
  assert.ok(dialogueIds > 0);
  assert.deepEqual(missing, []);
});

test('mp3 đang phát đăng ký để speak() dừng được', async () => {
  const { player, claims, audios } = setup(true);
  const done = player.play(clip, 1, 1, 1);
  assert.equal(claims.length, 1);
  claims[0]();
  assert.equal(audios[0].paused, true);
  assert.equal(await done, false);
});

test('speak() dừng âm đã đăng ký rồi bỏ đăng ký', async () => {
  const { claimPlayback, speak } = await import('./tts.ts');
  let stopped = 0;
  claimPlayback(() => stopped++);
  speak('こんにちは');
  speak('こんにちは');
  assert.equal(stopped, 1);
});

test('nút nghe: có giọng hoặc mọi câu có mp3 mới dùng được', async () => {
  const { listenAvailable } = await import('./audio-clip.ts');
  const has = { source: 'dictation', id: 'l01-wa-desu-1' } as const;
  const none = { source: 'dictation', id: 'khong-co' } as const;
  assert.equal(listenAvailable(false, [has]), true);
  assert.equal(listenAvailable(false, [has, none]), false);
  assert.equal(listenAvailable(false, []), false);
  assert.equal(listenAvailable(true, [none]), true);
});

test('TTS dự phòng bị speak() khác thay thế thì promise kết thúc dù không có sự kiện hủy', async () => {
  let claimed: (() => void) | null = null;
  const player = createClipPlayer({
    has: () => true,
    createAudio: () => ({ volume: 0, playbackRate: 1, onended: null, onerror: null, play: () => Promise.reject(new Error('x')), pause() {} }),
    speak: () => ({ onend: null, onerror: null }), // utterance không bao giờ phát sự kiện
    cancelSpeech: () => {},
    claim: (stop) => { claimed = stop; },
  });
  const done = player.play(clip, 1, 1, 1);
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(claimed);
  (claimed as () => void)(); // speak() khác gọi hàm dừng đã đăng ký
  assert.equal(await done, false);
});

test('không có mp3 lẫn giọng trình duyệt: kết thúc false', async () => {
  const player = createClipPlayer({
    has: () => false, createAudio: () => { throw new Error('không dùng'); },
    speak: () => null, cancelSpeech: () => {}, claim: () => {},
  });
  assert.equal(await player.play(clip, 1, 1, 1), false);
});

test('createLatest: chỉ lần bấm mới nhất còn hiệu lực', async () => {
  const { createLatest } = await import('./audio-clip.ts');
  const begin = createLatest();
  const first = begin();
  const second = begin();
  assert.equal(first(), false);
  assert.equal(second(), true);
});

test('playUrl dừng mp3 đang phát, và mp3 dừng lại bản thu', async () => {
  const { player, audios } = setup(true);
  const sample = player.play(clip, 0.8, 0.5, 1);
  const take = player.playUrl('blob:take', 0.5);
  assert.equal(await sample, false);
  assert.equal(audios[0].paused, true);
  assert.deepEqual([audios[1].url, audios[1].volume, audios[1].playbackRate], ['blob:take', 0.5, 1]);
  const next = player.play(clip, 1, 1, 1);
  assert.equal(await take, false);
  assert.equal(audios[1].paused, true);
  audios[2].onended?.();
  assert.equal(await next, true);
});

test('playUrl lỗi thì kết thúc false, không đọc bằng giọng máy', async () => {
  const { player, log, audios } = setup(true);
  const done = player.playUrl('blob:take', 1);
  audios[0].onerror?.();
  assert.equal(await done, false);
  assert.ok(!log.some((entry) => entry.startsWith('speak')));
});

test('app dùng một phần tử audio cho mọi file: lỗi tới muộn của file trước không đụng tới file sau', async () => {
  let rejectFirst!: (reason: Error) => void;
  const plays = [new Promise<void>((_, reject) => { rejectFirst = reject; }), Promise.resolve()];
  const audio = {
    volume: 1, playbackRate: 1, onended: null as ((ev: Event) => void) | null, onerror: null as OnErrorEventHandler,
    play: () => plays.shift()!, pause() {},
  };
  const player = createClipPlayer({
    has: () => true, createAudio: () => audio, cancelSpeech: () => {}, claim: () => {},
    speak: () => assert.fail('không được chuyển sang giọng máy'),
  });
  const first = player.play(clip, 1, 1, 1);
  const second = player.play(clip, 1, 1, 1);
  rejectFirst(Object.assign(new Error(), { name: 'AbortError' }));
  assert.equal(await first, false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(audio.onended && audio.onerror);
  audio.onended({} as Event);
  assert.equal(await second, true);
});
