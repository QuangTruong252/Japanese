import audioIndex from '../data/n5/audio-index.json' with { type: 'json' };
import { loadSettings } from './settings.ts';
import { claimPlayback, speak } from './tts.ts';

export type ClipSource = 'dictation' | 'dialogues' | 'reading' | 'reading-male' | 'listening';
export interface Clip {
  source: ClipSource;
  id: string;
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
  claim: (stop: () => void) => void;
}

export const clipUrl = (source: ClipSource, id: string) => `/assets/audio/${source}/${id}.mp3`;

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
        const halt = () => resolve(false);
        stopCurrent = halt;
        deps.claim(halt);
      };
      if (!deps.has(clip.source, clip.id)) return fallback();
      playFile(clipUrl(clip.source, clip.id), rate, volume, resolve, fallback);
    });
  };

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

export const playClip = (clip: Clip, rate = 1, volume: number = loadSettings().soundVolume, pitch = 1) =>
  player.play(clip, rate, volume, pitch);
export const playUrl = (url: string) => player.playUrl(url, loadSettings().soundVolume);
export const stopClip = player.stop;
export const hasClip = (source: ClipSource, id: string) => ids[source].has(id);

export const listenAvailable = (hasVoice: boolean, clips: { source: ClipSource; id: string }[]) =>
  hasVoice || (clips.length > 0 && clips.every((c) => hasClip(c.source, c.id)));

export const createLatest = () => {
  let n = 0;
  return () => {
    const mine = ++n;
    return () => mine === n;
  };
};

export const clipEvents = (done: Promise<boolean>) => ({
  addEventListener(type: string, listener: () => void) {
    void done.then((ok) => {
      if ((type === 'end') === ok) listener();
    });
  },
});
