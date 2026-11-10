import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filledAnswer, splitBlank } from './prompt-lines.ts';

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
