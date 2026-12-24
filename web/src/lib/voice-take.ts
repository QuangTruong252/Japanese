export type TakeError = 'denied' | 'missing' | 'busy' | 'empty';
export type Take = { blob: Blob } | { error: TakeError };

type TakeMediaRecorder = Pick<MediaRecorder, 'state' | 'mimeType' | 'onstart' | 'ondataavailable' | 'onstop' | 'start' | 'stop'>;

interface TakeDeps {
  openMic: () => Promise<MediaStream>;
  createRecorder: (stream: MediaStream) => TakeMediaRecorder;
  /** Trả đường tiếng về loa sau khi micro tắt. */
  resetAudioSession: () => void;
  now: () => number;
}

const MAX_TAKE_MS = 60_000;
/** Máy ghi không báo dừng thì vẫn phải tắt micro và trả lời, vì nút sang câu đang chờ. */
const STOP_GRACE_MS = 1_000;
/** Dừng gần như ngay thì file chỉ có phần đầu: có dung lượng nhưng không phát được. */
const MIN_TAKE_MS = 300;

const reasonOf = (error: unknown): TakeError => {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing';
  return 'busy';
};

/** Mỗi lần thu mở micro riêng. Kết quả chỉ được trả sau khi mọi track đã tắt, nên phát tiếng ngay sau đó là an toàn. */
export const createTakeRecorder = (deps: TakeDeps) => {
  let active: { done: Promise<Take | null>; stop: () => void; cancel: () => void } | null = null;

  const release = (stream: MediaStream) => {
    for (const track of stream.getTracks()) track.stop();
    // Quyền của lần đã hủy có thể tới khi lần sau đang thu; đặt lại lúc đó sẽ cắt micro của lần sau.
    if (!active) deps.resetAudioSession();
  };

  /** null khi bị hủy, hoặc khi đang có lần thu khác. `onStart` chạy khi máy ghi báo đã bắt đầu. */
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
        // Rút micro hay cuộc gọi chen vào: giữ phần đã thu thay vì ghi tiếp khoảng lặng.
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
    /** Dừng và giữ bản thu; đang chờ quyền thì hủy. Xong khi micro đã tắt hẳn. */
    stop: async () => {
      const current = active;
      current?.stop();
      await current?.done;
    },
    /** Tắt micro ngay và bỏ bản đang thu. */
    cancel: () => active?.cancel(),
  };
};

// Khử vọng làm iPhone phát tiếng rè, và app không phát gì trong lúc thu nên không cần tới nó.
const ECHO_CANCELLATION = false;

export const takeRecorder = createTakeRecorder({
  openMic: () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: ECHO_CANCELLATION } }),
  createRecorder: (stream) => new MediaRecorder(stream, { audioBitsPerSecond: 64_000 }),
  resetAudioSession: () => {
    // iPhone có thể giữ âm lượng nhỏ của chế độ thu sau khi micro tắt; đổi qua 'playback' rồi trả về 'auto' để thoát ra.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (!session) return;
    session.type = 'playback';
    session.type = 'auto';
  },
  now: Date.now,
});

/** Ngoài HTTPS và localhost, trình duyệt không có `mediaDevices`. */
export const takeSupported = () => typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
