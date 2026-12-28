import type {
  AnswerResult,
  MatchingMistake,
  PracticeConfig,
  PracticeSession,
  QuestionItem,
  ReviewItem,
  TargetType,
} from '../types/index.ts';
import { filterExercises } from './filter.ts';
import {
  applyReview,
  medianElapsedMs,
  pushElapsedSample,
  rateAnswer,
} from './fsrs.ts';
import { normalizeJapaneseInput } from './japanese.ts';

const TARGET_TYPES: readonly TargetType[] = ['vocab', 'grammar', 'kanji', 'particle', 'listening'];

export function targetTypeFromId(targetId: string): TargetType {
  const prefix = targetId.split('-')[0] as TargetType;
  if (isUntrackedTarget(targetId)) return 'grammar';
  return TARGET_TYPES.includes(prefix) ? prefix : 'vocab';
}

export const isUntrackedTarget = (targetId: string): boolean => targetId.startsWith('conj-');

export function targetLesson(question: QuestionItem): number {
  const m = question.id.startsWith('conj-') ? /^grammar-(\d{2})-\d{2}$/.exec(question.targetId) : null;
  return m ? Number(m[1]) : question.lesson;
}

export function lessonFromTargetId(targetId: string): number {
  const match = /^[a-z]+-(\d{2})-\d{2}$/.exec(targetId);
  return match ? Number(match[1]) : 0;
}

export function answeredQuestionIds(questions: QuestionItem[], results: AnswerResult[]): string[] {
  if (results.some((r) => !r.questionId)) return questions.map((q) => q.id);
  const answered = new Set(results.map((r) => r.questionId));
  return questions.filter((q) => answered.has(q.id)).map((q) => q.id);
}

export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function oneQuestionPerTarget(questions: QuestionItem[]): QuestionItem[] {
  const seen = new Set<string>();
  const picked: QuestionItem[] = [];
  for (const question of questions) {
    if (seen.has(question.targetId)) continue;
    seen.add(question.targetId);
    picked.push(question);
  }
  return picked;
}

export function buildSession(
  allQuestions: QuestionItem[],
  config: PracticeConfig,
  availableAudioKeys: Set<string>,
  dueTargetIds?: Set<string>,
  rng: () => number = Math.random,
): { questions: QuestionItem[]; excludedAudioCount: number; eligibleCount: number } {
  const { eligibleQuestions, excludedAudioCount } = filterExercises(
    allQuestions,
    config,
    availableAudioKeys,
    dueTargetIds,
  );
  const shuffled = shuffle(
    eligibleQuestions.filter((q) => q.type !== 'matching' || (q.pairs?.length ?? 0) > 0),
    rng,
  );
  const picked = config.mode === 'due' ? oneQuestionPerTarget(shuffled) : shuffled;

  return {
    questions: picked.slice(0, config.questionCount),
    excludedAudioCount,
    eligibleCount: eligibleQuestions.length,
  };
}

export function reorderUserAnswer(chosenWords: string[]): string {
  return chosenWords.join(' ');
}

export function answerText(answer: string | string[]): string {
  return Array.isArray(answer) ? answer.join(' ') : answer;
}

export function matchingUserAnswer(
  attempts: { leftTargetId: string; rightTargetId: string }[],
  pairs: { targetId: string; jp: string; vi: string }[],
): string {
  const byId = new Map(pairs.map((p) => [p.targetId, p]));
  return attempts
    .map((a) => `${byId.get(a.leftTargetId)?.jp ?? ''} ↔ ${byId.get(a.rightTargetId)?.vi ?? ''}`)
    .join(' · ');
}

const answerStrings = (question: QuestionItem): string[] =>
  Array.isArray(question.answer) ? question.answer : [question.answer];

export function checkTextAnswer(input: string, question: QuestionItem): boolean {
  const normalized = normalizeJapaneseInput(input);
  if (normalized.length === 0) return false;
  const accepted = [...answerStrings(question), ...(question.acceptedVariants ?? [])];
  return accepted.some((a) => normalizeJapaneseInput(a) === normalized);
}

export function checkOptionAnswer(chosen: string, question: QuestionItem): boolean {
  return answerStrings(question).includes(chosen);
}

export function checkReorderAnswer(chosen: string[], question: QuestionItem): boolean {
  const expected = answerStrings(question);
  return (
    chosen.length === expected.length && chosen.every((token, i) => token === expected[i])
  );
}

export function applyResults(
  existing: ReviewItem[],
  results: AnswerResult[],
  lessonByTargetId: Map<string, number>,
  now: Date = new Date(),
): ReviewItem[] {
  const iso = now.toISOString();
  const draft = new Map<string, ReviewItem>(existing.map((item) => [item.targetId, item]));

  for (const result of results) {
    if (isUntrackedTarget(result.targetId)) continue;
    const previous = draft.get(result.targetId);
    const rating = rateAnswer(
      result.isCorrect,
      result.elapsedMs,
      medianElapsedMs(previous?.recentElapsedMs ?? []),
      result.usedHint,
    );
    const { card, dueAt } = applyReview(previous?.fsrsCard, rating, now);

    draft.set(result.targetId, {
      targetId: result.targetId,
      targetType: previous?.targetType ?? result.targetType,
      lesson: previous?.lesson ?? lessonByTargetId.get(result.targetId) ?? lessonFromTargetId(result.targetId),
      correctCount: (previous?.correctCount ?? 0) + (result.isCorrect ? 1 : 0),
      incorrectCount: (previous?.incorrectCount ?? 0) + (result.isCorrect ? 0 : 1),
      lastFailedAt: result.isCorrect ? previous?.lastFailedAt : iso,
      dueAt,
      fsrsCard: card,
      updatedAt: iso,
      createdAt: previous?.createdAt ?? iso,
      recentElapsedMs: result.isCorrect
        ? pushElapsedSample(previous?.recentElapsedMs ?? [], result.elapsedMs)
        : (previous?.recentElapsedMs ?? []),
    });
  }

  return [...draft.values()];
}

export function summarizeSession(
  config: PracticeConfig,
  results: AnswerResult[],
  durationSeconds: number,
  now: Date = new Date(),
): PracticeSession {
  const correctCount = results.filter((r) => r.isCorrect).length;
  const totalQuestions = results.length;
  return {
    id: `session-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    ...(config.lessonSet ? { lessonSet: config.lessonSet } : {}),
    selectedLessons: [...config.lessons],
    exerciseTypes: [...config.selectedTypes],
    totalQuestions,
    correctCount,
    accuracyRate: results.length === 0 ? 0 : correctCount / results.length,
    durationSeconds,
    createdAt: now.toISOString(),
  };
}

export function scoreUnit(gradedCount: number, questionCount: number): 'câu' | 'mục' {
  return gradedCount === questionCount ? 'câu' : 'mục';
}

export function summarizeIncorrect(
  questions: QuestionItem[],
  results: AnswerResult[],
): { incorrectQuestions: QuestionItem[]; userAnswers: Record<string, string>; matchingMistakes: Record<string, MatchingMistake[]> } {
  const wrongQuestionIds = new Set<string>();
  const legacyWrongTargetIds = new Set<string>();
  const userAnswers: Record<string, string> = {};
  const matchingMistakes: Record<string, MatchingMistake[]> = {};
  for (const r of results) {
    if (r.mistakes?.length) matchingMistakes[r.questionId ?? r.targetId] = [...(matchingMistakes[r.questionId ?? r.targetId] ?? []), ...r.mistakes];
    if (!r.isCorrect) {
      if (r.questionId) wrongQuestionIds.add(r.questionId);
      else legacyWrongTargetIds.add(r.targetId);
    }
    if (r.userAnswer !== undefined) {
      const key = r.questionId ?? r.targetId;
      userAnswers[key] = r.questionId && userAnswers[key] ? `${userAnswers[key]} · ${r.userAnswer}` : r.userAnswer;
    }
  }
  const incorrectQuestions = questions.filter((q) =>
    wrongQuestionIds.has(q.id) ||
    (q.pairs && q.pairs.length > 0
      ? q.pairs.some((p) => legacyWrongTargetIds.has(p.targetId))
      : legacyWrongTargetIds.has(q.targetId)),
  );
  return { incorrectQuestions, userAnswers, matchingMistakes };
}

export function userAnswerFor(userAnswers: Record<string, string>, q: QuestionItem): string | undefined {
  return userAnswers[q.id] ?? userAnswers[q.targetId];
}

