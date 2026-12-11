import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultMasuPitch, pitchPattern, splitMorae } from './pitch.ts';

test('splitMorae gộp âm ghép và giữ っ, ん, ー thành mora riêng', () => {
  assert.deepEqual(splitMorae('しょくじします'), ['しょ', 'く', 'じ', 'し', 'ま', 'す']);
  assert.deepEqual(splitMorae('けっこんします'), ['け', 'っ', 'こ', 'ん', 'し', 'ま', 'す']);
  assert.deepEqual(splitMorae('コーヒー'), ['コ', 'ー', 'ヒ', 'ー']);
  assert.deepEqual(splitMorae('おちゃ'), ['お', 'ちゃ']);
  assert.deepEqual(splitMorae('ティ'), ['ティ']);
  assert.deepEqual(splitMorae('ファ'), ['ファ']);
  assert.deepEqual(splitMorae('パーティー'), ['パ', 'ー', 'ティ', 'ー']);
  assert.deepEqual(splitMorae('パー・ティー'), ['パ', 'ー', 'ティ', 'ー']);
  assert.deepEqual(splitMorae('ハ\u3099'), ['バ']);
  assert.deepEqual(splitMorae('ﾃｨ'), ['ティ']);
});

test('pitchPattern: Heiban (0)', () => {
  assert.deepEqual(pitchPattern('あそぶ', 0), [
    { mora: 'あ', high: false, drop: false },
    { mora: 'そ', high: true, drop: false },
    { mora: 'ぶ', high: true, drop: false },
  ]);
});

test('pitchPattern: Atamadaka (1)', () => {
  assert.deepEqual(pitchPattern('あめ', 1), [
    { mora: 'あ', high: true, drop: true },
    { mora: 'め', high: false, drop: false },
  ]);
});

test('pitchPattern: Nakadaka (4, 5)', () => {
  assert.deepEqual(pitchPattern('あそびます', 4), [
    { mora: 'あ', high: false, drop: false },
    { mora: 'そ', high: true, drop: false },
    { mora: 'び', high: true, drop: false },
    { mora: 'ま', high: true, drop: true },
    { mora: 'す', high: false, drop: false },
  ]);
  assert.deepEqual(pitchPattern('しょくじします', 5), [
    { mora: 'しょ', high: false, drop: false },
    { mora: 'く', high: true, drop: false },
    { mora: 'じ', high: true, drop: false },
    { mora: 'し', high: true, drop: false },
    { mora: 'ま', high: true, drop: true },
    { mora: 'す', high: false, drop: false },
  ]);
});

test('pitchPattern: Odaka (2)', () => {
  assert.deepEqual(pitchPattern('はし', 2), [
    { mora: 'は', high: false, drop: false },
    { mora: 'し', high: true, drop: true },
  ]);
});

test('pitchPattern: accent ngoài biên trả toàn bộ thấp', () => {
  assert.deepEqual(pitchPattern('あめ', 5), [
    { mora: 'あ', high: false, drop: false },
    { mora: 'め', high: false, drop: false },
  ]);
  assert.deepEqual(pitchPattern('', 0), []);
});

test('defaultMasuPitch tính đúng vị trí hạ giọng sau ま', () => {
  assert.equal(defaultMasuPitch('あそびます'), 4);
  assert.equal(defaultMasuPitch('たべます'), 3);
  assert.equal(defaultMasuPitch('します'), 2);
  assert.equal(defaultMasuPitch('あそぶ'), null);
});
