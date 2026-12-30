import { test } from 'node:test';
import { ALL } from './catalogs-all.ts';
import assert from 'node:assert/strict';
import type { PracticeConfig, QuestionItem, ReviewItem } from '../types/index.ts';
import { filterExercises } from './filter.ts';
import { AVAILABLE_LESSONS, loadLessons, loadVocabMap } from './lessons.ts';
import { generateQuestions } from './questions.ts';
import { buildSession } from './practice.ts';
import { dueItemsWithQuestions, lessonFromTargetId, resolveNextBatchPlan } from './review-queue.ts';

const lessons = await loadLessons([...AVAILABLE_LESSONS]);
const pool = generateQuestions(lessons, await loadVocabMap([...AVAILABLE_LESSONS]), ALL.drills.items);

const dueConfig = (maxLearnedLesson: number): PracticeConfig => ({
  mode: 'due', lessons: [], maxLearnedLesson, selectedTypes: ['mc', 'matching', 'cloze', 'reorder', 'listening'], questionCount: 5, kanjiReading: false,
});
const askable = (targetId: string, lesson: number, hasVoice: boolean): QuestionItem[] =>
  filterExercises(pool, dueConfig(lesson), new Set(hasVoice ? ['tts'] : []), new Set([targetId])).eligibleQuestions;

const firstPoints = lessons.filter((l) => l.number >= 4).map((l) => ({ lesson: l.number, id: `grammar-${String(l.number).padStart(2, '0')}-01` }));
const unaskable = (hasVoice: boolean) => firstPoints.filter((p) => askable(p.id, p.lesson, hasVoice).length === 0).map((p) => p.id);

test('mọi mục grammar-LL-01 cũ đều hỏi được khi ôn đến hạn, kể cả khi máy không có giọng đọc', () => {
  assert.deepEqual(unaskable(true), []);
  assert.deepEqual(unaskable(false), []);
});

test('câu drill chỉ được dùng khi mục không có câu nào khác, và không phải ghép cặp hay chọn cách đọc', () => {
  for (const hasVoice of [true, false]) {
    for (const { id, lesson } of firstPoints) {
      const eligible = askable(id, lesson, hasVoice);
      const drills = eligible.filter((q) => q.id.startsWith('drill-'));
      if (drills.length === 0) continue;
      assert.equal(eligible.length, drills.length, `${id} lẫn drill với câu thường`);
      assert.ok(drills.every((q) => q.type !== 'matching' && !/^drill-d\d+-read-/.test(q.id)));
      assert.ok(drills.every((q) => (q.blanks ?? []).every((b) => b.targetId === id)), `${id}: drill chấm thêm mục khác`);
    }
  }
  const session = buildSession(pool, dueConfig(5), new Set(), new Set(['grammar-05-01']));
  assert.equal(session.questions.length, 1);
});

test('mẫu có câu chốt riêng luôn còn câu thường để ôn đến hạn, không cần giọng đọc', () => {
  const dedicated = pool.filter((q) => q.use === 'checkpoint');
  assert.ok(dedicated.length > 0);
  for (const q of dedicated) {
    const usable = askable(q.targetId, q.lesson, false);
    assert.ok(usable.length > 0 && usable.every((item) => item.use !== 'checkpoint'), q.id);
  }
});

const NO_QUESTIONS = 'grammar-14-01';
const LISTENING_ONLY = 'grammar-04-01';
const silentQuestions = new Set(askable(LISTENING_ONLY, 4, false).map((q) => q.id));
const poolWithGap = pool.filter((q) => q.targetId !== NO_QUESTIONS && !silentQuestions.has(q.id));

const now = new Date('2026-12-28T10:00:00Z');
const dueItem = (targetId: string, daysAgo: number): ReviewItem => ({
  targetId, targetType: targetId.startsWith('vocab-') ? 'vocab' : 'grammar', lesson: lessonFromTargetId(targetId),
  correctCount: 0, incorrectCount: 1, dueAt: new Date(now.getTime() - daysAgo * 86_400_000),
  updatedAt: '2026-12-20T00:00:00Z', createdAt: '2026-12-20T00:00:00Z', recentElapsedMs: [], fsrsCard: {} as ReviewItem['fsrsCard'],
});

test('ôn đến hạn không nhận câu nhiều chỗ trống: màn ôn không có nút chọn cho dạng này', () => {
  const ids = new Set(pool.filter((q) => q.targetId.startsWith('grammar-')).map((q) => q.targetId));
  for (const hasVoice of [true, false]) {
    for (const lesson of [1, 7, 50]) {
      for (const id of ids) {
        for (const q of askable(id, lesson, hasVoice)) assert.ok(!q.blanks && (q.type !== 'mc' || q.options?.length), q.id);
      }
    }
  }
});

test('mục không có câu nào bị bỏ khỏi hàng đợi; mục chỉ có câu nghe vẫn được đếm', () => {
  const kept = dueItemsWithQuestions([dueItem(NO_QUESTIONS, 3), dueItem(LISTENING_ONLY, 1)], poolWithGap, dueConfig(14));
  assert.deepEqual(kept.map((i) => i.targetId), [LISTENING_ONLY]);
});

test('lô tiếp theo: mục không có câu không chặn mục hỏi được, và một mình nó thì coi như đã xong', () => {
  const plan = (items: ReviewItem[], maxLearnedLesson: number, voice = true) => resolveNextBatchPlan({
    allReviewItems: items, poolQuestions: poolWithGap, dailyNewLimit: 0, reviewBatchSize: 1, now,
    availableAudioKeys: new Set(voice ? ['tts'] : []), config: dueConfig(maxLearnedLesson),
  });
  const mixed = plan([dueItem(NO_QUESTIONS, 3), dueItem('vocab-14-01', 1)], 14);
  assert.deepEqual([mixed.batchDue.map((i) => i.targetId), mixed.hasMore, mixed.totalDueCount], [['vocab-14-01'], true, 1]);
  const alone = plan([dueItem(NO_QUESTIONS, 3)], 14);
  assert.deepEqual([alone.totalDueCount, alone.hasMore, alone.blockedReason], [0, false, undefined]);
  assert.equal(plan([dueItem(LISTENING_ONLY, 1)], 4, false).blockedReason, 'no-audio');
  assert.equal(plan([dueItem('grammar-14-02', 1)], 5).hasMore, true);
});
