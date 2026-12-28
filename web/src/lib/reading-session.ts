import type { ReadingPassage, ReadingQuestion, ReadingSession } from '../types/reading.ts';
import { itemById, type ReadingData } from './catalogs.ts';
import { validateReadingPassage } from './reading-data.ts';
import type { ReadingScope } from './reading.ts';
import { readingPassageLesson } from './reading.ts';
import { parseLessonSet } from './lesson-set-core.ts';
import type { LessonSetRef } from '../types/index.ts';
import { isLessonNumber } from './lesson-range.ts';

export const READING_QUESTION_COUNT = 3;

export type ReadingAction =
  | { type: 'select'; optionId: string }
  | { type: 'submit' }
  | { type: 'next' };

export type ReadingActionRef = { revision: number; questionIndex: number };

export type ReadingActionResult = { status: 'applied' | 'noop' | 'stale'; session: ReadingSession };

function newId(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `rd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function startSession(passage: ReadingPassage, scope: ReadingScope, data: ReadingData, now: Date, lessonSet?: LessonSetRef): ReadingSession {
  const errors = validateReadingPassage(passage);
  if (errors.length) throw new Error(`Bài đọc không hợp lệ: ${errors[0]}`);
  const stamp = now.toISOString();
  return {
    id: newId(),
    ...(lessonSet ? { lessonSet } : {}),
    scope: scope.lesson,
    filter: { minCoverage: scope.minCoverage, maxNewGrammar: scope.maxNewGrammar },
    dataVersion: data.versionFor(scope.lesson),
    passage: structuredClone(passage),
    questionIndex: 0,
    selectedOptionId: null,
    answers: [],
    startedAt: stamp,
    updatedAt: stamp,
    revision: 0,
  };
}

export function createReadingSession(passage: ReadingPassage, scope: ReadingScope, data: ReadingData, now = new Date(), lessonSet?: LessonSetRef): ReadingSession {
  return startSession(passage, scope, data, now, lessonSet);
}

export const isReadingSessionOutdated = (session: ReadingSession, data: ReadingData): boolean => session.dataVersion !== data.versionFor(session.scope);

export function restartReadingSession(session: ReadingSession, data: ReadingData, now = new Date()): ReadingSession | null {
  const current = itemById(data.items, session.passage.id);
  return current ? startSession(current, { lesson: session.scope, ...session.filter }, data, now, session.lessonSet) : null;
}

const questionAt = (session: ReadingSession, index = session.questionIndex): ReadingQuestion | undefined => session.passage.questions[index];

export const isReadingAnswerCorrect = (question: ReadingQuestion, selectedOptionId: string): boolean => question.correctOptionId === selectedOptionId;

export const isReadingAwaitingNext = (session: ReadingSession): boolean => !session.completedAt && session.answers.length > session.questionIndex;

export function applyReadingAction(session: ReadingSession, action: ReadingAction, ref: ReadingActionRef, now = new Date()): ReadingActionResult {
  const noop: ReadingActionResult = { status: 'noop', session };
  const question = questionAt(session);
  if (session.completedAt || !question) return noop;
  if (action.type === 'submit' && ref.questionIndex === session.questionIndex && session.answers.length > session.questionIndex) return noop;
  if (ref.revision !== session.revision || ref.questionIndex !== session.questionIndex) return { status: 'stale', session };

  const stamp = now.toISOString();
  const base = { ...session, updatedAt: stamp, revision: session.revision + 1 };
  const answered = session.answers.length > session.questionIndex;

  switch (action.type) {
    case 'select':
      if (answered || session.selectedOptionId === action.optionId || !question.options.some((o) => o.id === action.optionId)) return noop;
      return { status: 'applied', session: { ...base, selectedOptionId: action.optionId } };
    case 'submit': {
      if (!session.selectedOptionId) return noop;
      const answers = [...session.answers, { questionId: question.id, selectedOptionId: session.selectedOptionId }];
      const finished = session.questionIndex === session.passage.questions.length - 1;
      return { status: 'applied', session: { ...base, answers, selectedOptionId: null, ...(finished ? { completedAt: stamp } : {}) } };
    }
    case 'next':
      if (!answered) return noop;
      return { status: 'applied', session: { ...base, questionIndex: session.questionIndex + 1, selectedOptionId: null } };
  }
}

export interface ReadingQuestionResult {
  question: ReadingQuestion;
  selectedOptionId: string;
  correct: boolean;
}

export function readingResults(session: ReadingSession): ReadingQuestionResult[] {
  return session.answers.flatMap((answer, i) => {
    const question = questionAt(session, i);
    return question ? [{ question, selectedOptionId: answer.selectedOptionId, correct: isReadingAnswerCorrect(question, answer.selectedOptionId) }] : [];
  });
}

export const readingScore = (session: ReadingSession): { correct: number; total: number } =>
  ({ correct: readingResults(session).filter((r) => r.correct).length, total: session.passage.questions.length });

export function pickResumableSession<T extends Pick<ReadingSession, 'id' | 'updatedAt' | 'completedAt' | 'passage'>>(sessions: readonly T[], passageId: string): T | undefined {
  return sessions
    .filter((s) => !s.completedAt && s.passage.id === passageId)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];
}

const timestamp = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));

export function validateReadingSession(raw: unknown): ReadingSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as ReadingSession;
  const f = s.filter as Partial<ReadingSession['filter']> | undefined;
  const set = s.lessonSet === undefined ? undefined : parseLessonSet(s.lessonSet);
  if (s.lessonSet !== undefined && (set?.part !== 'reading' || !s.passage || readingPassageLesson(s.passage) !== set.lesson)) return null;
  if (typeof s.id !== 'string' || !s.id || !isLessonNumber(s.scope) ||
      !f || !Number.isInteger(f.minCoverage) || f.minCoverage! < 80 || f.minCoverage! > 100 || !Number.isInteger(f.maxNewGrammar) || f.maxNewGrammar! < 0 || f.maxNewGrammar! > 2 ||
      !Number.isInteger(s.dataVersion) || s.dataVersion < 1 || !timestamp(s.startedAt) || !timestamp(s.updatedAt) ||
      (s.completedAt !== undefined && !timestamp(s.completedAt)) || !Number.isInteger(s.revision) || s.revision < 0 ||
      !Array.isArray(s.answers) || validateReadingPassage(s.passage).length > 0) return null;
  const questions = s.passage.questions;
  const optionOf = (q: ReadingQuestion, id: unknown) => q.options.some((o) => o.id === id);
  if (!Number.isInteger(s.questionIndex) || s.questionIndex < 0 || s.questionIndex >= questions.length) return null;
  if (s.answers.length > questions.length || !s.answers.every((a, i) => a && a.questionId === questions[i]!.id && optionOf(questions[i]!, a.selectedOptionId))) return null;

  if (s.completedAt) {
    return s.answers.length === questions.length && s.questionIndex === questions.length - 1 && s.selectedOptionId === null ? s : null;
  }
  if (s.answers.length !== s.questionIndex && s.answers.length !== s.questionIndex + 1) return null;
  if (s.answers.length === questions.length) return null;
  if (s.answers.length === s.questionIndex + 1) return s.selectedOptionId === null ? s : null;
  return s.selectedOptionId === null || optionOf(questions[s.questionIndex]!, s.selectedOptionId) ? s : null;
}

export function mergeReadingSessions(existing: readonly ReadingSession[], incoming: readonly ReadingSession[]): { added: ReadingSession[]; duplicates: number } {
  const ids = new Set(existing.map((s) => s.id));
  const added: ReadingSession[] = [];
  let duplicates = 0;
  for (const next of incoming) {
    if (ids.has(next.id)) duplicates++;
    else { ids.add(next.id); added.push(next); }
  }
  return { added, duplicates };
}
