import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ComprehensionItem } from '../types/drills.ts';
import { choiceState, comprehensionInstruction, comprehensionLines, correctAnswerLabel, formatAnswerNumber, pictureLabel } from './comprehension-view.ts';
import { loadLesson } from './lessons.ts';

const dialogue = (await loadLesson(1)).dialogues!.find((d) => d.id === 'l01-hajimemashite')!;
const base = { lesson: 1, grammarIds: [], vocabIds: [], origin: 'reuse' as const, questionVi: 'q' };
const fromDialogue = (from: number, to: number): ComprehensionItem => ({
  ...base, id: 'c01-90', mode: 'text', source: { kind: 'dialogue', dialogueId: 'l01-hajimemashite', from, to },
  options: [{ id: 'a', kind: 'text', jp: '田中[たなか]' }, { id: 'b', kind: 'text', jp: 'マイ' }], answerId: 'b',
});

test('nguồn dialogue: cắt đúng dòng from..to, clip theo số dòng của hội thoại, chữ đọc lấy kana nếu có', () => {
  const lines = comprehensionLines(fromDialogue(3, 4), dialogue)!;
  assert.equal(lines.length, 2);
  assert.deepEqual(lines.map((l) => l.clip.id), ['l01-hajimemashite-3', 'l01-hajimemashite-4']);
  assert.ok(lines.every((l) => l.clip.source === 'dialogues' && l.clip.fallbackText.length > 0 && !l.clip.fallbackText.includes('[')));
  assert.equal(lines[0]!.jp, dialogue.lines[2]!.jp);
  assert.equal(lines[0]!.vi, dialogue.lines[2]!.translation.vi);
  assert.equal(lines[0]!.speaker, dialogue.lines[2]!.speaker);
});

test('nguồn dialogue: chưa nạp, sai hội thoại hoặc vượt số dòng thì null', () => {
  assert.equal(comprehensionLines(fromDialogue(1, 1)), null);
  assert.equal(comprehensionLines(fromDialogue(1, 1), { ...dialogue, id: 'khac' }), null);
  assert.equal(comprehensionLines(fromDialogue(dialogue.lines.length, dialogue.lines.length + 1), dialogue), null);
});

test('nguồn lines: đọc kana từ furigana, không cần hội thoại', () => {
  const item: ComprehensionItem = {
    ...fromDialogue(1, 1), id: 'c01-91',
    source: { kind: 'lines', lines: [{ speaker: 'mai', jp: '学生[がくせい]です。', vi: 'Tôi là sinh viên.' }, { speaker: 'tanaka', jp: 'そうですか。', vi: 'Vậy à.' }] },
  };
  const lines = comprehensionLines(item)!;
  assert.deepEqual(lines.map((l) => l.clip.fallbackText), ['がくせいです。', 'そうですか。']);
  assert.deepEqual(lines.map((l) => l.clip.id), ['c01-91-1', 'c01-91-2']);
  assert.notEqual(lines[0]!.name, '');
});

test('trạng thái lựa chọn: lộ đáp án đúng khi chọn sai, chưa trả lời thì idle', () => {
  const item = fromDialogue(1, 1);
  assert.equal(choiceState(item, 'a', undefined), 'idle');
  assert.equal(choiceState(item, 'b', 'b'), 'correct');
  assert.equal(choiceState(item, 'a', 'b'), 'idle');
  assert.equal(choiceState(item, 'a', 'a'), 'incorrect');
  assert.equal(choiceState(item, 'b', 'a'), 'revealed-correct');
});

test('nhãn đáp án, số và chỉ dẫn theo dạng', () => {
  const number: ComprehensionItem = { ...base, id: 'c01-92', mode: 'number', source: { kind: 'lines', lines: [] }, answerNumber: { value: 12000, unit: '円' } };
  assert.equal(formatAnswerNumber(number), '12.000 円');
  assert.equal(formatAnswerNumber({ ...number, answerNumber: { value: 19, unit: '歳' } }), '19 歳');
  assert.equal(correctAnswerLabel(number), '12.000 円');
  assert.equal(correctAnswerLabel(fromDialogue(1, 1)), 'マイ');
  const picture: ComprehensionItem = {
    ...base, id: 'c01-93', mode: 'picture', source: { kind: 'lines', lines: [] }, answerId: 'a',
    options: [{ id: 'a', kind: 'picture', label: 'Sinh viên', image: { src: '/x.webp', width: 1, height: 1, alt: { vi: 'Một sinh viên.' } } }, { id: 'b', kind: 'picture', image: { src: '/y.webp', width: 1, height: 1, alt: { vi: 'Một bác sĩ.' } } }],
  };
  assert.deepEqual(picture.options!.map(pictureLabel), ['Sinh viên', 'Một bác sĩ.']);
  assert.equal(correctAnswerLabel(picture), 'Sinh viên');
  assert.deepEqual([number, picture, fromDialogue(1, 1)].map(comprehensionInstruction), ['Nghe rồi điền số.', 'Nghe rồi chọn tranh đúng.', 'Nghe rồi chọn đáp án đúng.']);
});
