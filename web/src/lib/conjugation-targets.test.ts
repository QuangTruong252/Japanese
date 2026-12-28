import { test } from 'node:test';
import { ALL } from './catalogs-all.ts';
import assert from 'node:assert/strict';
import type { AnswerResult, PracticeConfig, QuestionItem, VocabWord } from '../types/index.ts';
import { conjugationQuestions } from './conjugation.ts';
import { filterExercises } from './filter.ts';
import { AVAILABLE_LESSONS, loadLessons, loadVocab } from './lessons.ts';
import { applyResults, targetLesson, targetTypeFromId } from './practice.ts';
import { validatePracticeDraft, PRACTICE_DRAFT_VERSION } from './practice-draft.ts';
import { collectTargetIds } from './review-queue.ts';
import { buildAnswerHistory } from './weak-points.ts';

const lessons = await loadLessons([...AVAILABLE_LESSONS]);
const vocabByLesson = new Map<number, VocabWord[]>(
  await Promise.all(AVAILABLE_LESSONS.map(async (n) => [n, await loadVocab(n)] as const)),
);
const all = conjugationQuestions(lessons, vocabByLesson);

const result = (q: QuestionItem, isCorrect: boolean): AnswerResult => ({
  targetId: q.targetId, targetType: targetTypeFromId(q.targetId), isCorrect, elapsedMs: 3000, usedHint: false, questionId: q.id,
});
const lessonMap = (qs: QuestionItem[]) => new Map(qs.map((q) => [q.targetId, targetLesson(q)]));

test('bài 4: 10 câu đúng rồi 10 câu xen kẽ sai chỉ cộng vào điểm 02, không có điểm 01', () => {
  const qs = all.filter((q) => q.lesson === 4).slice(0, 10);
  const first = applyResults([], qs.map((q) => result(q, true)), lessonMap(qs));
  const second = applyResults(first, qs.map((q, i) => result(q, i % 2 === 0)), lessonMap(qs));
  assert.deepEqual(second.map((i) => i.targetId), ['grammar-04-02']);
  assert.equal(second[0]!.correctCount, 15);
  assert.equal(second[0]!.incorrectCount, 5);
  assert.equal(second[0]!.lesson, 4);
});

test('câu bài 20 trỏ điểm của bài 14 thì ReviewItem.lesson là 14', () => {
  const q = all.find((x) => x.lesson === 29 && x.targetId === 'grammar-14-02')!;
  assert.equal(targetLesson(q), 14);
  const [item] = applyResults([], [result(q, true)], lessonMap([q]));
  assert.equal(item!.lesson, 14);
  assert.equal(targetLesson({ ...q, id: 'drill-x' }), q.lesson);
});

test('conj-<thể>: tính điểm phiên và lịch sử trả lời, nhưng không tạo reviewItem và không thành mục mới', () => {
  const q: QuestionItem = { ...all.find((x) => x.lesson === 20)!, targetId: 'conj-dictionary' };
  assert.equal(targetTypeFromId(q.targetId), 'grammar');
  assert.deepEqual(applyResults([], [result(q, false)], lessonMap([q])), []);
  assert.equal(buildAnswerHistory('s', [q], [result(q, false)], new Date()).length, 1);
  assert.deepEqual(collectTargetIds([q]), []);
});

test('ôn đến hạn của người mới học tới bài 14 không nhận câu bài 20, nhưng vẫn tìm lại được câu cho mục 14-02', () => {
  const config: PracticeConfig = { mode: 'due', lessons: [], maxLearnedLesson: 14, selectedTypes: ['mc', 'cloze'], questionCount: 5 };
  const { eligibleQuestions } = filterExercises(all, config, new Set(), new Set(['grammar-14-02', 'grammar-18-01', 'grammar-17-01']));
  assert.ok(eligibleQuestions.length > 0);
  assert.ok(eligibleQuestions.every((q) => q.lesson <= 14));
  assert.ok(eligibleQuestions.some((q) => q.targetId === 'grammar-14-02'));
});

test('nháp cũ: câu chia thể gán lại điểm theo ID câu, kết quả đã chấm theo questionId, không đổi điểm', () => {
  const fresh = all.filter((q) => q.lesson === 20);
  const stale = fresh.slice(0, 6).map((q) => ({ ...q, targetId: 'grammar-20-01' }));
  const results = stale.slice(0, 3).map((q, i) => result({ ...q, targetId: 'grammar-20-01' }, i !== 1));
  const draft = validatePracticeDraft({ version: PRACTICE_DRAFT_VERSION, questions: stale, currentIndex: 3, results, elapsedSec: 5, savedAt: 1 })!;
  assert.deepEqual(draft.questions.map((q) => q.targetId), fresh.slice(0, 6).map((q) => q.targetId));
  assert.deepEqual(draft.results.map((r) => r.targetId), draft.questions.slice(0, 3).map((q) => q.targetId));
  assert.deepEqual(draft.results.map((r) => r.isCorrect), [true, false, true]);
  assert.equal(buildAnswerHistory('s', draft.questions, draft.results, new Date()).length, 3);
  assert.equal(draft.questions.length, 6);
  assert.equal(draft.currentIndex, 3);
});

test('mục tiêu chia thể có nhãn và câu tìm lại được khi chỉ tải bài chứa điểm đó (Ôn tập, Điểm yếu, Củng cố tải theo item.lesson)', async () => {
  const { generateQuestions } = await import('./questions.ts');
  const { buildTargetLabels, collectTargetIds } = await import('./review-queue.ts');
  const { selectWeakQuestions } = await import('./weak-points.ts');
  const targets = [...new Set(all.map((q) => q.targetId))];
  for (const target of targets) {
    const lesson = Number(target.slice(8, 10));
    const pool = generateQuestions(await loadLessons([lesson]), new Map([[lesson, vocabByLesson.get(lesson)!]]), ALL.drills.items);
    assert.ok(collectTargetIds(pool).includes(target), `${target} không có trong bể bài ${lesson}`);
    const label = buildTargetLabels(pool).get(target);
    assert.ok(label?.jp && label.vi !== 'Trợ từ', `${target} không có nhãn đúng: ${JSON.stringify(label)}`);
    assert.ok(selectWeakQuestions(pool, [target], lesson, new Set(['tts'])).length === 1, `${target} không tìm lại được câu`);
  }
});
