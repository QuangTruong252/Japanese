export type TakeError = 'denied' | 'missing' | 'busy' | 'empty';
export type Take = { blob: Blob } | { error: TakeError };

type TakeMediaRecorder = Pick<MediaRecorder, 'state' | 'mimeType' | 'onstart' | 'ondataavailable' | 'onstop' | 'start' | 'stop'>;

interface TakeDeps {
  openMic: () => Promise<MediaStream>;
  createRecorder: (stream: MediaStream) => TakeMediaRecorder;
  resetAudioSession: () => void;
  now: () => number;
}

const MAX_TAKE_MS = 60_000;
const STOP_GRACE_MS = 1_000;
const MIN_TAKE_MS = 300;

const reasonOf = (error: unknown): TakeError => {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing';
  return 'busy';
};

export const createTakeRecorder = (deps: TakeDeps) => {
  let active: { done: Promise<Take | null>; stop: () => void; cancel: () => void } | null = null;

  const release = (stream: MediaStream) => {
    for (const track of stream.getTracks()) track.stop();
    if (!active) deps.resetAudioSession();
  };

  const record = (onStart: () => void): Promise<Take | null> => {
    if (active) return Promise.resolve(null);
    let resolve!: (take: Take | null) => void;
    const done = new Promise<Take | null>((r) => { resolve = r; });
    let stream: MediaStream | null = null;
    let recorder: TakeMediaRecorder | null = null;
    let startedAt = 0;
    let tooShort = false;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const chunks: Blob[] = [];

    const settle = (take: Take | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      active = null;
      if (stream) release(stream);
      resolve(take);
    };
    const deliver = () => {
      const blob = new Blob(chunks, { type: recorder?.mimeType });
      settle(blob.size > 0 && !tooShort ? { blob } : { error: 'empty' });
    };
    const stop = () => {
      if (settled) return;
      if (!startedAt) return settle(null);
      tooShort = deps.now() - startedAt < MIN_TAKE_MS;
      clearTimeout(timer);
      timer = setTimeout(deliver, STOP_GRACE_MS);
      if (recorder!.state !== 'inactive') recorder!.stop();
    };
    const open = async () => {
      try {
        const opened = await deps.openMic();
        if (settled) return release(opened);
        stream = opened;
        recorder = deps.createRecorder(opened);
        recorder.onstart = () => {
          if (settled) return;
          startedAt = deps.now();
          onStart();
        };
        recorder.ondataavailable = (event) => { chunks.push(event.data); };
        recorder.onstop = deliver;
        const interrupted = () => { if (startedAt) stop(); };
        for (const track of opened.getTracks()) track.onended = track.onmute = interrupted;
        recorder.start();
        timer = setTimeout(stop, MAX_TAKE_MS);
      } catch (error) {
        settle({ error: reasonOf(error) });
      }
    };

    active = { done, stop, cancel: () => settle(null) };
    void open();
    return done;
  };

  return {
    record,
    active: () => active !== null,
    stop: async () => {
      const current = active;
      current?.stop();
      await current?.done;
    },
    cancel: () => active?.cancel(),
  };
};

const ECHO_CANCELLATION = false;

export const takeRecorder = createTakeRecorder({
  openMic: () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: ECHO_CANCELLATION } }),
  createRecorder: (stream) => new MediaRecorder(stream, { audioBitsPerSecond: 64_000 }),
  resetAudioSession: () => {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (!session) return;
    session.type = 'playback';
    session.type = 'auto';
  },
  now: Date.now,
});

export const takeSupported = () => typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
