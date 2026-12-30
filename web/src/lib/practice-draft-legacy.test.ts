import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AnswerResult, QuestionItem, VocabWord } from '../types/index.ts';
import { conjugationQuestions } from './conjugation.ts';
import { AVAILABLE_LESSONS, loadLessons, loadVocab } from './lessons.ts';
import { resolveListening } from './listening-readings.ts';
import { PRACTICE_DRAFT_VERSION, validatePracticeDraft } from './practice-draft.ts';
import { answeredQuestionIds, applyResults, summarizeIncorrect } from './practice.ts';
import { trimDraftPayload } from './roadmap-bridge-session.ts';

const lessons = await loadLessons([...AVAILABLE_LESSONS]);
const vocabByLesson = new Map<number, VocabWord[]>(
  await Promise.all(AVAILABLE_LESSONS.map(async (n) => [n, await loadVocab(n)] as const)),
);
const all = conjugationQuestions(lessons, vocabByLesson);
const staleLesson20 = all.filter((q) => q.lesson === 20 && q.targetId !== 'grammar-20-01').slice(0, 4).map((q) => ({ ...q, targetId: 'grammar-20-01' }));
const answered = (q: QuestionItem, isCorrect: boolean): AnswerResult => ({
  targetId: q.targetId, targetType: 'grammar', isCorrect, elapsedMs: 2000, usedHint: false, questionId: q.id,
});
const rawDraft = (extra: object = {}) => ({
  version: PRACTICE_DRAFT_VERSION, questions: staleLesson20, currentIndex: 3, elapsedSec: 4, savedAt: 1,
  results: staleLesson20.slice(0, 3).map((q) => answered(q, true)), ...extra,
});

test('nháp Lộ trình cũ giữ targetId đã giao: mở lại và tỉa không mất câu, không mất kết quả, giữ pendingCommit', () => {
  const owed = new Set(['grammar-20-01']);
  const pending = rawDraft({ pendingCommit: true, currentIndex: 3 });
  const restored = validatePracticeDraft(pending, { retargetConjugation: false })!;
  assert.ok(restored.questions.every((q) => owed.has(q.targetId)));
  assert.equal(restored.pendingCommit, true);
  const trimmed = trimDraftPayload(pending, owed)!;
  assert.equal(trimmed.questions.length, 4);
  assert.equal(trimmed.results.length, 3);
  assert.equal(trimmed.pendingCommit, true);
});

test('nháp luyện và ôn tự do vẫn gán lại điểm cho câu chia thể', () => {
  const restored = validatePracticeDraft(rawDraft())!;
  assert.ok(restored.questions.some((q) => q.targetId !== 'grammar-20-01'));
  assert.deepEqual(restored.results.map((r) => r.targetId), restored.questions.slice(0, 3).map((q) => q.targetId));
});

test('nháp thiếu questionId: không tạo ReviewItem bài 0 và không mất câu sai ở màn kết quả', () => {
  const lesson4 = all.filter((q) => q.lesson === 4).slice(0, 3).map((q) => ({ ...q, targetId: 'grammar-04-01' }));
  const legacyResult: AnswerResult = { targetId: 'grammar-04-01', targetType: 'grammar', isCorrect: false, elapsedMs: 1000, usedHint: false };
  const draft = validatePracticeDraft({ version: PRACTICE_DRAFT_VERSION, questions: lesson4, currentIndex: 1, results: [legacyResult], elapsedSec: 1, savedAt: 1 })!;
  const [item] = applyResults([], draft.results, new Map());
  assert.equal(item!.lesson, 4);
  assert.equal(summarizeIncorrect(draft.questions, draft.results).incorrectQuestions.length, draft.questions.length);
});

test('completedQuestionIds chỉ gồm câu đã trả lời, câu bị bỏ qua không tính', () => {
  const qs = staleLesson20.slice(0, 3);
  assert.deepEqual(answeredQuestionIds(qs, [answered(qs[0]!, true), answered(qs[2]!, false)]), [qs[0]!.id, qs[2]!.id]);
  assert.deepEqual(answeredQuestionIds(qs, [{ ...answered(qs[0]!, true), questionId: undefined }]), qs.map((q) => q.id));
});

test('nháp cũ: câu nghe đã duyệt được thay bằng bản duyệt, kết quả đã chấm giữ nguyên', () => {
  const old: QuestionItem = {
    id: 'listening-04-ima-nanji-1', type: 'listening', lesson: 4, auxiliaryLessons: [4], targetId: 'grammar-04-01',
    prompt: 'いま9 じ はんです。', context: 'Nghe và chép lại', answer: 'いま9 じ はんです。',
  };
  const result = answered(old, false);
  const draft = validatePracticeDraft({ version: PRACTICE_DRAFT_VERSION, questions: [old, old], currentIndex: 1, results: [result], elapsedSec: 1, savedAt: 1 })!;
  const reviewed = resolveListening(old)!;
  assert.notEqual(reviewed.answer, old.answer);
  assert.equal(draft.questions[0]!.answer, reviewed.answer);
  assert.deepEqual(draft.results, [result]);
});

test('đồ thị import tĩnh của practice-draft không kéo JSON động từ', () => {
  const root = dirname(fileURLToPath(import.meta.url));
  const seen = new Set<string>();
  const queue = [resolve(root, 'practice-draft.ts')];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file) || !existsSync(file)) continue;
    seen.add(file);
    if (!file.endsWith('.ts')) continue;
    for (const m of readFileSync(file, 'utf8').matchAll(/^import\s[^;]*?from\s+'(\.[^']+)'/gm)) queue.push(resolve(dirname(file), m[1]!));
  }
  assert.ok(seen.size > 4);
  assert.ok(![...seen].some((f) => /verbs\.json$/.test(f) || /[\\/]conjugation\.ts$/.test(f) || /[\\/]questions\.ts$/.test(f)), [...seen].join('\n'));
});
