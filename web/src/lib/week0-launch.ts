import { isCheckpointOnly, isKanjiReading } from './drill-kind.ts';
import { selectPracticeQuestions } from './lesson-set-practice.ts';
import { loadDrills } from './catalogs.ts';
import { loadLessons, loadVocabMap } from './lessons.ts';
import { shuffle } from './practice.ts';
import {
  PRACTICE_DRAFT_VERSION, loadPracticeDraft, savePracticeDraft,
} from './practice-draft.ts';
import type { PracticeConfig, QuestionItem } from '../types/index.ts';
import type { Week0Task } from './week0.ts';

export const SESSION_HREF = '/luyen-tap/phien';
const PRACTICE_SIZE = 10;

export async function loadPool(lessons: number[]): Promise<QuestionItem[]> {
  const [data, vocab, drills, { generateQuestions }] = await Promise.all([loadLessons(lessons), loadVocabMap(lessons), loadDrills(Math.max(...lessons)), import('./questions.ts')]);
  return generateQuestions(data, vocab, drills.items);
}

export function taskQuestions(task: Week0Task, pool: readonly QuestionItem[]): QuestionItem[] {
  if (task.kind === 'recheck') {
    const byId = new Map(pool.map(q => [q.id, q]));
    return task.targetIds.map(t => byId.get('mc-mean-' + t)).filter((q): q is QuestionItem => !!q);
  }
  const mine = pool.filter(q => q.lesson === task.lesson && !isCheckpointOnly(q));
  if (task.kind === 'reading') return shuffle(mine.filter(isKanjiReading)).slice(0, PRACTICE_SIZE);
  const weak = new Set(task.targetIds);
  const hits = shuffle(mine.filter(q => q.id.startsWith('drill-') && !isKanjiReading(q) &&
    (weak.has(q.targetId) || q.blanks?.some(b => weak.has(b.targetId)))));
  const fill = selectPracticeQuestions([...mine], task.lesson, 'grammar');
  const out: QuestionItem[] = [];
  for (const q of [...hits, ...fill]) if (out.length < PRACTICE_SIZE && !out.some(x => x.id === q.id)) out.push(q);
  return out;
}

export function foreignDraft(sessionId?: string): boolean {
  const draft = loadPracticeDraft();
  return !!draft && draft.questions.length > 0 && draft.sessionId !== sessionId;
}

export const ownDraft = (sessionId: string): boolean => loadPracticeDraft()?.sessionId === sessionId;

export function startPractice(input: {
  sessionId: string; questions: QuestionItem[]; source: NonNullable<PracticeConfig['source']>;
}): boolean {
  const { questions } = input;
  const lessons = [...new Set(questions.map(q => q.lesson))].sort((a, b) => a - b);
  const config: PracticeConfig = {
    source: input.source, mode: 'lesson', lessons, maxLearnedLesson: Math.max(0, ...lessons),
    selectedTypes: [...new Set(questions.map(q => q.type))], questionCount: questions.length,
  };
  return savePracticeDraft({
    version: PRACTICE_DRAFT_VERSION, sessionId: input.sessionId, questions, currentIndex: 0, results: [],
    elapsedSec: 0, savedAt: Date.now(), config,
  });
}

export const resumeHref = () => `${SESSION_HREF}?resume=${Date.now()}`;
