import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTakeRecorder, type Take } from './voice-take.ts';

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
const error = (name: string) => Object.assign(new Error(name), { name });

const fakeRecorder = (log: string[]) => {
  const r = {
    state: 'inactive',
    mimeType: 'audio/mp4',
    sound: 'abc',
    silentStop: false,
    onstart: null as (() => void) | null,
    ondataavailable: null as ((event: { data: Blob }) => void) | null,
    onstop: null as (() => void) | null,
    start() { r.state = 'recording'; },
    stop() {
      r.state = 'inactive';
      log.push('recorder.stop');
      if (r.silentStop) return;
      queueMicrotask(() => {
        r.ondataavailable?.({ data: new Blob([r.sound]) });
        r.onstop?.();
      });
    },
  };
  return r;
};

interface FakeMic {
  grant: () => void;
  deny: (name: string) => void;
  track: { onended: (() => void) | null; onmute: (() => void) | null };
}

const setup = () => {
  const log: string[] = [];
  const mics: FakeMic[] = [];
  const recorders: ReturnType<typeof fakeRecorder>[] = [];
  const clock = { ms: 1_000 };
  const recorder = createTakeRecorder({
    openMic: () => new Promise((resolve, reject) => {
      const track = { onended: null, onmute: null, stop: () => log.push('track.stop') };
      mics.push({
        track,
        grant: () => resolve({ getTracks: () => [track, { stop: () => log.push('track.stop') }] } as never),
        deny: (name) => reject(error(name)),
      });
    }),
    createRecorder: () => {
      const r = fakeRecorder(log);
      recorders.push(r);
      return r as never;
    },
    resetAudioSession: () => log.push('session'),
    now: () => clock.ms,
  });
  /** Đưa một lần thu tới lúc máy ghi đã chạy; `result.take` có khi thu xong. */
  const begin = async () => {
    const result: { take?: Take | null } = {};
    void recorder.record(() => log.push('start')).then((take) => {
      log.push('take');
      result.take = take;
    });
    mics.at(-1)!.grant();
    await flush();
    recorders.at(-1)!.onstart?.();
    clock.ms += 2_000;
    return result;
  };
  return { recorder, log, mics, recorders, clock, begin };
};

test('dừng: tắt mọi track và đặt lại đường tiếng trước khi trả bản thu', async () => {
  const { recorder, log, begin } = setup();
  const result = await begin();
  await recorder.stop();
  await flush();
  assert.deepEqual(log, ['start', 'recorder.stop', 'track.stop', 'track.stop', 'session', 'take']);
  assert.ok(result.take && 'blob' in result.take);
  assert.equal(await result.take.blob.text(), 'abc');
  assert.equal(result.take.blob.type, 'audio/mp4');
  assert.equal(recorder.active(), false);
});

test('hủy khi chờ quyền: micro mở muộn bị tắt ngay, không tạo máy ghi', async () => {
  const { recorder, log, mics, recorders } = setup();
  const done = recorder.record(() => assert.fail('không được bắt đầu'));
  recorder.cancel();
  assert.equal(await done, null);
  mics[0].grant();
  await flush();
  assert.deepEqual(log, ['track.stop', 'track.stop', 'session']);
  assert.equal(recorders.length, 0);
});

test('micro mở muộn của lần đã hủy không đặt lại đường tiếng của lần đang thu', async () => {
  const { recorder, log, mics, begin } = setup();
  const first = recorder.record(() => {});
  await recorder.stop();
  assert.equal(await first, null);
  await begin();
  mics[0].grant();
  await flush();
  assert.deepEqual(log, ['start', 'track.stop', 'track.stop']);
  assert.equal(recorder.active(), true);
});

test('hủy khi đang thu: tắt micro ngay, không có bản thu', async () => {
  const { recorder, log, begin } = setup();
  const result = await begin();
  recorder.cancel();
  assert.deepEqual(log, ['start', 'track.stop', 'track.stop', 'session']);
  await flush();
  assert.equal(result.take, null);
});

test('tên lỗi của trình duyệt ra đúng lý do', async () => {
  for (const [name, reason] of [
    ['NotAllowedError', 'denied'], ['SecurityError', 'denied'],
    ['NotFoundError', 'missing'], ['OverconstrainedError', 'missing'],
    ['NotReadableError', 'busy'], ['AbortError', 'busy'],
  ]) {
    const { recorder, mics } = setup();
    const done = recorder.record(() => {});
    mics[0].deny(name);
    assert.deepEqual(await done, { error: reason });
    assert.equal(recorder.active(), false);
  }
});

test('không tạo được máy ghi: báo lỗi và vẫn tắt micro', async () => {
  let stopped = 0;
  const recorder = createTakeRecorder({
    openMic: async () => ({ getTracks: () => [{ stop: () => stopped++ }] }) as never,
    createRecorder: () => { throw error('NotSupportedError'); },
    resetAudioSession: () => {},
    now: Date.now,
  });
  assert.deepEqual(await recorder.record(() => {}), { error: 'busy' });
  assert.equal(stopped, 1);
});

test('bản thu rỗng thành lỗi empty', async () => {
  const { recorder, recorders, begin } = setup();
  const result = await begin();
  recorders[0].sound = '';
  await recorder.stop();
  await flush();
  assert.deepEqual(result.take, { error: 'empty' });
});

test('dừng gần như ngay: file có dung lượng nhưng không phát được, nên cũng là empty', async () => {
  const { recorder, clock, begin } = setup();
  const result = await begin();
  clock.ms -= 1_900;
  await recorder.stop();
  await flush();
  assert.deepEqual(result.take, { error: 'empty' });
});

test('bấm Thu hai lần chỉ mở một micro, bấm Dừng hai lần chỉ dừng một lần', async () => {
  const { recorder, log, mics, begin } = setup();
  await begin();
  assert.equal(await recorder.record(() => {}), null);
  assert.equal(mics.length, 1);
  await Promise.all([recorder.stop(), recorder.stop()]);
  assert.equal(log.filter((entry) => entry === 'recorder.stop').length, 1);
});

test('đủ 60 giây thì tự dừng và giữ bản thu', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { recorder, begin } = setup();
  const result = await begin();
  t.mock.timers.tick(59_999);
  assert.equal(recorder.active(), true);
  t.mock.timers.tick(1);
  await flush();
  assert.ok(result.take && 'blob' in result.take);
});

test('máy ghi không báo dừng: vẫn tắt micro sau thời gian chờ', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { recorder, log, recorders, begin } = setup();
  const result = await begin();
  recorders[0].silentStop = true;
  void recorder.stop();
  t.mock.timers.tick(1_000);
  await flush();
  assert.ok(log.includes('track.stop'));
  assert.deepEqual(result.take, { error: 'empty' });
});

test('track kết thúc hoặc bị ngắt tiếng giữa chừng: giữ phần đã thu', async () => {
  for (const event of ['onended', 'onmute'] as const) {
    const { mics, begin } = setup();
    const result = await begin();
    mics[0].track[event]?.();
    await flush();
    assert.ok(result.take && 'blob' in result.take);
  }
});
