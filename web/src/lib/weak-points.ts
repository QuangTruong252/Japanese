import type { AnswerResult, PracticeConfig, QuestionItem, ReviewItem, TargetType } from '../types/index.ts';
import { answerText } from './practice.ts';
import { filterExercises } from './filter.ts';
import { localDayKey } from './stats.ts';

export interface AnswerHistoryEntry {
  id: string;
  sessionId: string;
  position: number;
  targetId: string;
  targetType: TargetType;
  lesson: number;
  occurredAt: string;
  day: string;
  isCorrect: boolean;
  usedHint: boolean;
  questionId: string;
  prompt: string;
  context?: string;
  answer: string;
  userAnswer?: string;
  explanationVi?: string;
  explanationJp?: string;
}

/** Snapshot đúng câu đã làm; nháp cũ thiếu questionId không được đoán câu trả lời. */
export function buildAnswerHistory(sessionId: string, questions: QuestionItem[], results: AnswerResult[], now: Date): AnswerHistoryEntry[] {
  const byId = new Map(questions.map((q) => [q.id, q]));
  return results.flatMap((result, position) => {
    const question = result.questionId ? byId.get(result.questionId) : undefined;
    if (!question) return [];
    const pair = question.type === 'matching' ? question.pairs?.find((p) => p.targetId === result.targetId) : undefined;
    if (question.type === 'matching' ? !pair : question.targetId !== result.targetId) return [];
    return [{
      id: `${sessionId}:${position}`, sessionId, position,
      targetId: result.targetId, targetType: result.targetType, lesson: question.lesson,
      occurredAt: now.toISOString(), day: localDayKey(now),
      isCorrect: result.isCorrect, usedHint: result.usedHint,
      questionId: question.id, prompt: pair?.jp ?? question.prompt,
      context: question.context, answer: pair ? `${pair.jp} ↔ ${pair.vi}` : answerText(question.answer),
      userAnswer: result.userAnswer, explanationVi: question.explanationVi, explanationJp: question.explanationJp,
    }];
  });
}

export interface WeakPoint {
  item: ReviewItem;
  latestMistake?: AnswerHistoryEntry;
  improved: boolean;
  correctDays: number;
  recentFailures: number;
  lastFailedAt?: string;
}

export function summarizeWeakPoints(items: ReviewItem[], history: AnswerHistoryEntry[], now = new Date()): WeakPoint[] {
  const byTarget = new Map<string, AnswerHistoryEntry[]>();
  for (const entry of history) {
    const entries = byTarget.get(entry.targetId) ?? [];
    entries.push(entry);
    byTarget.set(entry.targetId, entries);
  }
  return items.filter((item) => item.incorrectCount > 0).map((item) => {
    const entries = (byTarget.get(item.targetId) ?? []).sort((a, b) =>
      a.occurredAt.localeCompare(b.occurredAt) || a.sessionId.localeCompare(b.sessionId) || a.position - b.position);
    const mistakes = entries.filter((entry) => !entry.isCorrect);
    const latestMistake = mistakes.at(-1);
    const lastFailedAt = [item.lastFailedAt, latestMistake?.occurredAt].filter((s): s is string => !!s).sort().at(-1);
    const days = new Set<string>();
    // Một lỗi mới từ thiết bị khác vô hiệu hóa bằng chứng cải thiện cũ trên máy này.
    if (latestMistake && latestMistake.occurredAt === lastFailedAt) {
      for (const entry of entries.slice(entries.indexOf(latestMistake) + 1)) {
        if (entry.isCorrect && !entry.usedHint && entry.occurredAt >= lastFailedAt) days.add(entry.day);
      }
    } else if (lastFailedAt) {
      for (const entry of entries) {
        if (entry.isCorrect && !entry.usedHint && entry.occurredAt > lastFailedAt) days.add(entry.day);
      }
    }
    return {
      item, latestMistake: latestMistake?.occurredAt === lastFailedAt ? latestMistake : undefined,
      improved: !!lastFailedAt && days.size >= 2, correctDays: Math.min(2, days.size), lastFailedAt,
      recentFailures: mistakes.filter((entry) => now.getTime() - Date.parse(entry.occurredAt) <= 7 * 86400000).length,
    };
  }).sort((a, b) => Number(a.improved) - Number(b.improved)
    || (b.lastFailedAt ?? '').localeCompare(a.lastFailedAt ?? '')
    || b.recentFailures - a.recentFailures || b.item.incorrectCount - a.item.incorrectCount
    || a.item.targetId.localeCompare(b.item.targetId));
}

/** Giữ thứ tự ưu tiên, một câu mỗi mục, không kéo thêm các cặp ngoài phạm vi. */
export function selectWeakQuestions(questions: QuestionItem[], targetIds: string[], maxLearnedLesson: number, audioKeys: Set<string>): QuestionItem[] {
  const config: PracticeConfig = {
    mode: 'due', lessons: [], maxLearnedLesson,
    selectedTypes: ['mc', 'cloze', 'reorder', 'listening'], questionCount: 5,
  };
  const { eligibleQuestions } = filterExercises(questions, config, audioKeys, new Set(targetIds));
  return [...new Set(targetIds)].flatMap((id) => {
    const question = eligibleQuestions.find((q) => q.targetId === id && q.lesson <= maxLearnedLesson);
    return question ? [question] : [];
  }).slice(0, 5);
}

export function validateAnswerHistoryEntry(raw: unknown): AnswerHistoryEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  const strings = ['id', 'sessionId', 'targetId', 'questionId', 'prompt', 'answer', 'occurredAt', 'day'] as const;
  if (strings.some((key) => typeof e[key] !== 'string' || !(e[key] as string).length)) return null;
  if (!Number.isInteger(e.position) || (e.position as number) < 0 || e.id !== `${e.sessionId}:${e.position}`) return null;
  if (!Number.isInteger(e.lesson) || (e.lesson as number) < 1 || (e.lesson as number) > 25) return null;
  if (!['vocab', 'grammar', 'kanji', 'particle', 'listening'].includes(e.targetType as string)) return null;
  if (typeof e.isCorrect !== 'boolean' || typeof e.usedHint !== 'boolean') return null;
  if (!Number.isFinite(Date.parse(e.occurredAt as string)) || !Number.isFinite(Date.parse(`${e.day}T12:00:00Z`)) || !/^\d{4}-\d{2}-\d{2}$/.test(e.day as string)
    || new Date(`${e.day}T12:00:00Z`).toISOString().slice(0, 10) !== e.day) return null;
  const optional = ['context', 'userAnswer', 'explanationVi', 'explanationJp'] as const;
  if (optional.some((key) => e[key] !== undefined && typeof e[key] !== 'string')) return null;
  return {
    id: e.id as string, sessionId: e.sessionId as string, position: e.position as number,
    targetId: e.targetId as string, targetType: e.targetType as TargetType, lesson: e.lesson as number,
    occurredAt: new Date(e.occurredAt as string).toISOString(), day: e.day as string,
    isCorrect: e.isCorrect, usedHint: e.usedHint, questionId: e.questionId as string,
    prompt: e.prompt as string, answer: e.answer as string,
    ...Object.fromEntries(optional.filter((key) => e[key] !== undefined).map((key) => [key, e[key]])),
  };
}
