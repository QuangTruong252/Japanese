import audioIndex from '../data/n5/audio-index.json' with { type: 'json' };
import { loadSettings } from './settings.ts';
import { claimPlayback, speak } from './tts.ts';

export type ClipSource = 'dictation' | 'dialogues' | 'reading' | 'reading-male' | 'listening';
export interface Clip {
  source: ClipSource;
  id: string;
  /** Đọc bằng giọng trình duyệt khi câu chưa có file hoặc file lỗi. */
  fallbackText: string;
}

interface ClipAudio {
  volume: number;
  playbackRate: number;
  onended: ((ev: Event) => void) | null;
  onerror: OnErrorEventHandler;
  play(): Promise<void>;
  pause(): void;
}

interface ClipDeps {
  has: (source: ClipSource, id: string) => boolean;
  createAudio: (url: string) => ClipAudio;
  speak: (text: string, rate: number, volume: number, pitch: number) => { onend: unknown; onerror: unknown } | null;
  cancelSpeech: () => void;
  /** Báo cho bên đọc TTS biết mp3 đang phát để nó dừng mp3 trước khi đọc. */
  claim: (stop: () => void) => void;
}

export const clipUrl = (source: ClipSource, id: string) => `/assets/audio/${source}/${id}.mp3`;

/** Gọi lần mới dừng lần cũ. Promise xong khi phát hết (true), hoặc khi bị dừng/lỗi không còn đường lui (false). */
export const createClipPlayer = (deps: ClipDeps) => {
  let stopCurrent: (() => void) | null = null;

  const stop = () => {
    stopCurrent?.();
    stopCurrent = null;
    deps.cancelSpeech();
  };

  const playFile = (url: string, rate: number, volume: number, resolve: (ok: boolean) => void, onFail: () => void) => {
    const audio = deps.createAudio(url);
    audio.volume = volume;
    audio.playbackRate = rate;
    let settled = false;
    const finish = (failed: boolean) => {
      if (settled) return;
      settled = true;
      audio.onended = audio.onerror = null;
      if (stopCurrent === halt) stopCurrent = null;
      if (failed) onFail();
      else resolve(true);
    };
    const halt = () => {
      if (settled) return;
      settled = true;
      audio.onended = audio.onerror = null;
      audio.pause();
      resolve(false);
    };
    stopCurrent = halt;
    deps.claim(halt);
    audio.onended = () => finish(false);
    audio.onerror = () => finish(true);
    audio.play().catch(() => finish(true));
  };

  const play = (clip: Clip, rate: number, volume: number, pitch: number): Promise<boolean> => {
    stop();
    return new Promise<boolean>((resolve) => {
      const fallback = () => {
        const utterance = deps.speak(clip.fallbackText, rate, volume, pitch);
        if (!utterance) return resolve(false);
        utterance.onend = () => resolve(true);
        utterance.onerror = () => resolve(false);
        // Bị speak() khác thay thế thì kết thúc ngay, không chờ sự kiện hủy (trình duyệt không đảm bảo gửi).
        const halt = () => resolve(false);
        stopCurrent = halt;
        deps.claim(halt);
      };
      if (!deps.has(clip.source, clip.id)) return fallback();
      playFile(clipUrl(clip.source, clip.id), rate, volume, resolve, fallback);
    });
  };

  /** Phát một file bất kỳ (bản thu giọng); không có chữ để đọc thay nên lỗi là kết thúc. */
  const playUrl = (url: string, volume: number): Promise<boolean> => {
    stop();
    return new Promise<boolean>((resolve) => playFile(url, 1, volume, resolve, () => resolve(false)));
  };

  return { play, playUrl, stop };
};

const index = audioIndex as Record<ClipSource, string[]> & { credits: string[] };
const ids: Record<ClipSource, Set<string>> = {
  dictation: new Set(index.dictation),
  dialogues: new Set(index.dialogues),
  reading: new Set(index.reading),
  'reading-male': new Set(index['reading-male']),
  listening: new Set(index.listening),
};

export const audioCredits: string[] = index.credits;

// Một phần tử cho mọi file: Safari cho phép phát theo từng phần tử, nên tiếng thứ hai trong chuỗi (không còn nằm
// trong thao tác bấm) vẫn phát được nhờ lần bấm trước đã mở khóa chính phần tử này.
let element: HTMLAudioElement | undefined;

const player = createClipPlayer({
  has: (source, id) => ids[source].has(id),
  createAudio: (url) => {
    element ??= new Audio();
    element.src = url;
    return element;
  },
  speak: (text, rate, volume, pitch) => speak(text, rate, volume, pitch),
  claim: claimPlayback,
  cancelSpeech: () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  },
});

/** Tham số như `speak`; `volume` mặc định theo cài đặt, `pitch` chỉ áp cho giọng trình duyệt khi quay về TTS. */
export const playClip = (clip: Clip, rate = 1, volume: number = loadSettings().soundVolume, pitch = 1) =>
  player.play(clip, rate, volume, pitch);
export const playUrl = (url: string) => player.playUrl(url, loadSettings().soundVolume);
/** Dừng cả mp3 lẫn giọng trình duyệt. */
export const stopClip = player.stop;
export const hasClip = (source: ClipSource, id: string) => ids[source].has(id);

/** Nút nghe dùng được khi có giọng ja-JP, hoặc mọi câu cần phát đều có mp3. */
export const listenAvailable = (hasVoice: boolean, clips: { source: ClipSource; id: string }[]) =>
  hasVoice || (clips.length > 0 && clips.every((c) => hasClip(c.source, c.id)));

/** Mỗi lần gọi `begin()` trả hàm cho biết lần đó còn là lần mới nhất không; callback của lần cũ không được ghi đè trạng thái lần mới. */
export const createLatest = () => {
  let n = 0;
  return () => {
    const mine = ++n;
    return () => mine === n;
  };
};

/** Bọc kết quả `playClip` thành đối tượng có `addEventListener('end'|'error')` như utterance, cho `playLines`. */
export const clipEvents = (done: Promise<boolean>) => ({
  addEventListener(type: string, listener: () => void) {
    void done.then((ok) => {
      if ((type === 'end') === ok) listener();
    });
  },
});
