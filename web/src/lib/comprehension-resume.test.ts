import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ComprehensionItem } from '../types/drills.ts';
import { applyComprehensionAction, createLessonComprehensionSession, findResumableComprehension } from './comprehension-session.ts';

const item: ComprehensionItem = {
  lesson: 1, grammarIds: [], vocabIds: [], origin: 'reuse', questionVi: 'q', id: 'c01-01', mode: 'text',
  source: { kind: 'dialogue', dialogueId: 'x', from: 1, to: 1 },
  options: [{ id: 'a', kind: 'text', jp: 'あ' }, { id: 'b', kind: 'text', jp: 'い' }], answerId: 'a',
};
const catalog = [item, { ...item, id: 'c01-02' }];
const fresh = () => createLessonComprehensionSession(1, new Date(), Math.random, catalog);

test('phiên dở cùng phiên bản được làm tiếp', () => {
  const s = fresh();
  assert.equal(findResumableComprehension([s]), s);
});

test('phiên dở lệch phiên bản không được mở lại, phiên đã xong cũng không', () => {
  const stale = { ...fresh(), dataVersion: 'cũ' };
  const done = { ...fresh(), index: 2, completedAt: '2026-11-10T10:00:00.000Z' };
  assert.equal(findResumableComprehension([stale, done]), undefined);
});

test('có phiên cũ lẫn phiên hợp lệ thì lấy phiên hợp lệ; phiên cũ không nhận thêm câu trả lời', () => {
  const stale = { ...fresh(), dataVersion: 'cũ' };
  const good = fresh();
  assert.equal(findResumableComprehension([stale, good]), good);
  assert.equal(applyComprehensionAction(stale, 0, { type: 'answer', choice: 'a' }, catalog), stale);
});
