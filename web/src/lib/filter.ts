import type { QuestionItem, PracticeConfig } from '../types/index.ts';
import { isCheckpointOnly, isDrill, isKanjiReading } from './drill-kind.ts';
import { getSettingsSnapshot } from './settings.ts';

export const isConjugation = (q: { id: string }): boolean => q.id.startsWith('conj-');

const isDueFallbackDrill = (q: QuestionItem): boolean =>
  isDrill(q) && q.type !== 'matching' && !isKanjiReading(q) && !q.blanks;

export interface FilterResult {
  eligibleQuestions: QuestionItem[];
  excludedAudioCount: number;
}

export const filterExercises = (
  allQuestions: QuestionItem[],
  config: PracticeConfig,
  availableAudioKeys: Set<string>,
  dueTargetIds?: Set<string>
): FilterResult => {
  const practiceQuestions = allQuestions.filter((q) => !isCheckpointOnly(q));
  let pool =
    config.mode === 'due' && dueTargetIds
      ? practiceQuestions.filter((q) => dueTargetIds.has(q.targetId))
      : practiceQuestions.filter((q) => config.lessons.includes(q.lesson));

  pool = pool.filter((q) => q.auxiliaryLessons.every((l) => l <= config.maxLearnedLesson));

  const dueDrills = config.mode === 'due' && dueTargetIds ? pool.filter(isDueFallbackDrill) : [];
  if (config.lessonSet?.part !== 'grammar' && config.lessonSet?.part !== 'particles') {
    pool = pool.filter((q) => !isDrill(q));
  }

  if (config.lessonSet && config.lessonSet.part !== 'conjugation') {
    pool = pool.filter((q) => !isConjugation(q));
  }

  if (!(config.kanjiReading ?? getSettingsSnapshot().kanjiReadingQuestions)) pool = pool.filter((q) => !isKanjiReading(q));

  pool = pool.filter((q) => config.selectedTypes.includes(q.type));

  if (config.mode === 'due') {
    pool = pool.filter((q) => q.type !== 'matching');
  }

  let excludedAudioCount = 0;
  const eligibleQuestions: QuestionItem[] = [];

  for (const q of pool) {
    if (q.type === 'listening' || q.audioKey) {
      const audioKey = q.audioKey ?? 'tts';
      if (availableAudioKeys.has(audioKey)) {
        eligibleQuestions.push(q);
      } else {
        excludedAudioCount++;
      }
    } else {
      eligibleQuestions.push(q);
    }
  }

  const askedTargets = new Set(eligibleQuestions.map((q) => q.targetId));
  for (const q of dueDrills) {
    if (!askedTargets.has(q.targetId) && config.selectedTypes.includes(q.type)) eligibleQuestions.push(q);
  }

  return { eligibleQuestions, excludedAudioCount };
};
