import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENCODE_ARGS, fingerprint, upToDate } from './export-cache.mjs';

const wav = Buffer.from('RIFF-a');

test('khớp dấu vân tay và mp3 còn: bỏ qua', () => {
  assert.equal(upToDate({ k: fingerprint(wav) }, 'k', wav, true), true);
});

test('WAV đổi nội dung (dù mtime giữ nguyên) thì phải xuất lại', () => {
  assert.equal(upToDate({ k: fingerprint(wav) }, 'k', Buffer.from('RIFF-b'), true), false);
});

test('mp3 mất hoặc chưa từng xuất thì xuất', () => {
  assert.equal(upToDate({ k: fingerprint(wav) }, 'k', wav, false), false);
  assert.equal(upToDate({}, 'k', wav, true), false);
});

test('dấu vân tay gắn với tham số mã hóa', () => {
  assert.ok(ENCODE_ARGS.includes('32k'));
  assert.notEqual(fingerprint(wav), fingerprint(Buffer.from('RIFF-a ')));
});
