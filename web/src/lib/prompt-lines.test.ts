import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filledAnswer, splitBlank, splitBlanks } from './prompt-lines.ts';

test('tách dòng đề tại chỗ trống; dòng không có chỗ trống giữ nguyên', () => {
  assert.deepEqual(splitBlank('田中[たなか]さん＿＿＿ 学生[がくせい]ですか。'), ['田中[たなか]さん', '学生[がくせい]ですか。']);
  assert.deepEqual(splitBlank('＿＿＿です。'), ['', 'です。']);
  assert.deepEqual(splitBlank('学生[がくせい]＿＿＿'), ['学生[がくせい]', '']);
  assert.deepEqual(splitBlank('はい、学生です。'), ['はい、学生です。', null]);
});

test('chữ điền vào chỗ trống: đáp án đầu tiên, bỏ furigana', () => {
  assert.equal(filledAnswer('も'), 'も');
  assert.equal(filledAnswer(['学生', '学生[がくせい]']), '学生');
  assert.equal(filledAnswer(['学生[がくせい]']), '学生');
  assert.equal(filledAnswer([]), '');
});

test('splitBlanks: tách nhiều {0}/{1}, nhiều ＿＿＿, không có chỗ trống, và chỗ trống ở đầu/cuối', () => {
  assert.deepEqual(splitBlanks('わたし{0} 日本[にほん]{1} 来[き]ました。'), [
    { kind: 'text', text: 'わたし' },
    { kind: 'blank', index: 0 },
    { kind: 'text', text: '日本[にほん]' },
    { kind: 'blank', index: 1 },
    { kind: 'text', text: '来[き]ました。' },
  ]);

  assert.deepEqual(splitBlanks('田中[たなか]さん ＿＿＿ 会社員[かいしゃいん] ＿＿＿ です。'), [
    { kind: 'text', text: '田中[たなか]さん' },
    { kind: 'blank', index: 0 },
    { kind: 'text', text: '会社員[かいしゃいん]' },
    { kind: 'blank', index: 1 },
    { kind: 'text', text: 'です。' },
  ]);

  assert.deepEqual(splitBlanks('はい、学生です。'), [
    { kind: 'text', text: 'はい、学生です。' },
  ]);

  assert.deepEqual(splitBlanks('{0} です。'), [
    { kind: 'blank', index: 0 },
    { kind: 'text', text: 'です。' },
  ]);

  assert.deepEqual(splitBlanks('学生[がくせい] {2}'), [
    { kind: 'text', text: '学生[がくせい]' },
    { kind: 'blank', index: 2 },
  ]);

  assert.deepEqual(splitBlanks('＿＿＿ ＿＿＿'), [
    { kind: 'blank', index: 0 },
    { kind: 'blank', index: 1 },
  ]);

  assert.deepEqual(splitBlanks('   '), []);
});
