import type { QuestionItem, PracticeConfig } from '../types/index.ts';
import { isDrill, isKanjiReading } from './drill-kind.ts';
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
  // 1. Khoanh vùng mục tiêu: theo bài đã chọn hoặc theo lịch ôn đến hạn
  let pool =
    config.mode === 'due' && dueTargetIds
      ? allQuestions.filter((q) => dueTargetIds.has(q.targetId))
      : allQuestions.filter((q) => config.lessons.includes(q.lesson));

  // 2. Rà soát kiến thức phụ trợ: Mọi bài phụ trợ trong câu phải <= maxLearnedLesson
  pool = pool.filter((q) => q.auxiliaryLessons.every((l) => l <= config.maxLearnedLesson));

  const dueDrills = config.mode === 'due' && dueTargetIds ? pool.filter(isDueFallbackDrill) : [];
  if (config.lessonSet?.part !== 'grammar' && config.lessonSet?.part !== 'particles') {
    pool = pool.filter((q) => !isDrill(q));
  }

  // 2b2. Câu chia thể trong Bài tập bài N chỉ dành riêng cho phần "Chia thể"; luyện tự do vẫn lọc theo selectedTypes.
  if (config.lessonSet && config.lessonSet.part !== 'conjugation') {
    pool = pool.filter((q) => !isConjugation(q));
  }

  // 2c. Câu chọn cách đọc kanji chỉ ra khi người học bật; test truyền thẳng qua config.
  if (!(config.kanjiReading ?? getSettingsSnapshot().kanjiReadingQuestions)) pool = pool.filter((q) => !isKanjiReading(q));

  // 3. Lọc theo dạng bài đã chọn
  pool = pool.filter((q) => config.selectedTypes.includes(q.type));

  // 3b. Ở chế độ ôn theo lịch, loại dạng ghép cặp: một lượt matching gom 4-5 mục tiêu có
  // hạn ôn khác nhau vào cùng một lần chấm.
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
