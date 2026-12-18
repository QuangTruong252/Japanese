import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CriterionResult } from './roadmap-contract.ts';
import {
  buildRequest, confirmReinforce, editKey, requestFor, counts, findChecklist, isComplete, normalizeItems, payloadOf,
  recallStatus, requestSignature, setNote, setStatus, stateFrom,
} from './roadmap-progress-checklist.ts';

const filled = (statuses: CriterionResult['status'][]) => {
  let s = stateFrom(null);
  normalizeItems().forEach((item, i) => { s = setStatus(s, item.id, statuses[i]); });
  return s;
};

test('24/31 chưa đạt, 25/31 đạt, không làm tròn', () => {
  assert.equal(recallStatus({ correct: 24, total: 31 }), 'review');
  assert.equal(recallStatus({ correct: 25, total: 31 }), 'passed');
  assert.equal(recallStatus({ correct: 4, total: 5 }), 'passed');
  assert.equal(recallStatus({ correct: 0, total: 0 }), 'unchecked');
  assert.equal(recallStatus(undefined), 'unchecked');
});

test('điểm máy chấm không bị tự đánh giá ghi đè', () => {
  const items = normalizeItems([{ id: 'recall', status: 'passed', note: '', targetIds: [], recall: { correct: 24, total: 31 } }]);
  assert.equal(items[2].status, 'review');
  const s = setStatus({ items, confirmed: false }, 'recall', 'passed');
  assert.equal(s.items[2].status, 'review');
});

test('sáu tiêu chí cố định, 4 đạt + 2 cần ôn là hoàn tất, thiếu một mục thì chưa', () => {
  assert.equal(normalizeItems().length, 6);
  const part = filled(['passed', 'passed', 'passed', 'passed', 'review', 'unchecked']);
  assert.equal(isComplete(part.items), false);
  assert.deepEqual(counts(part.items), { checked: 5, passed: 4, review: 1 });
  assert.equal(confirmReinforce(part).confirmed, false);
  const all = filled(['passed', 'passed', 'passed', 'passed', 'review', 'review']);
  assert.equal(isComplete(all.items), true);
  assert.equal(payloadOf(all).complete, true);
  assert.equal(confirmReinforce(all).confirmed, true);
});

test('xác nhận củng cố mất khi danh sách cần ôn đổi, giữ khi chỉ sửa ghi chú', () => {
  let s = confirmReinforce(filled(['passed', 'passed', 'passed', 'passed', 'review', 'review']));
  s = setNote(s, 'kanji', 'ghi chú');
  assert.equal(s.confirmed, true);
  s = setStatus(s, 'listening', 'passed');
  assert.equal(s.confirmed, false);
  assert.equal(payloadOf(s).confirmed, false);
});

test('yêu cầu lưu: tạo mới dùng 0, sửa dùng version đang giữ, thử lại cùng nội dung giữ chữ ký', () => {
  const s = filled(['passed', 'passed', 'passed', 'passed', 'review', 'review']);
  const first = buildRequest({ enrollmentId: 'e', week: 3, version: 0, state: s, requestId: 'r1', now: 'n' });
  assert.equal(first.id, 'e:week-3');
  assert.equal(first.version, 0);
  assert.equal(first.expectedVersion, 0);
  const saved = { ...first, version: 1 } as never;
  assert.equal(findChecklist([saved], 3)?.version, 1);
  const next = buildRequest({ enrollmentId: 'e', week: 3, id: first.id, version: 1, state: s, requestId: 'r2', now: 'n' });
  assert.equal(next.expectedVersion, 1);
  assert.equal(requestSignature('x', 1, s), requestSignature('x', 1, s));
  assert.notEqual(requestSignature('x', 1, s), requestSignature('x', 2, s));
  assert.notEqual(requestSignature('x', 1, s), requestSignature('x', 1, setNote(s, 'dialogue', 'a')));
});

test('khóa nháp tách theo lần tham gia và tuần', () => {
  assert.notEqual(editKey('e', 1), editKey('e', 2));
  assert.notEqual(editKey('e', 1), editKey('f', 1));
  assert.equal(editKey('e', 1), editKey('e', 1));
});

test('thử lại cùng nội dung gửi nguyên request cũ, kể cả updatedAt', () => {
  const s = filled(['passed', 'passed', 'passed', 'passed', 'review', 'review']);
  const sig = requestSignature('x', 0, s);
  const make = (n: string, id: string) => () => buildRequest({ enrollmentId: 'e', week: 1, version: 0, state: s, requestId: id, now: n });
  const first = requestFor(null, sig, make('t1', 'r1'));
  const retry = requestFor(first, sig, make('t2', 'r2'));
  assert.equal(retry, first);
  assert.equal(retry.request.updatedAt, 't1');
  const edited = setNote(s, 'dialogue', 'đổi');
  const next = requestFor(first, requestSignature('x', 0, edited), make('t3', 'r3'));
  assert.equal(next.request.requestId, 'r3');
});
