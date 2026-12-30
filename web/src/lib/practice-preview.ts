import type { ExerciseType } from '../types/index.ts';
import {
  VALID_PRACTICE_EXERCISE_TYPES,
  VALID_PRACTICE_QUESTION_COUNTS,
  isDefaultPracticePreset,
  validatePracticePreset,
  type PracticePreset,
} from './settings.ts';
import { isLessonNumber, LAST_LESSON } from './lesson-range.ts';

export interface ResolveInitialPracticeConfigOptions {
  lessonsParam?: string | null;
  typeParam?: string | null;
  savedPreset?: unknown;
  activeLessonNum?: number | null;
}

export interface PracticeInitialConfig {
  lessons: number[];
  types: ExerciseType[];
  questionCount: number;
}

export function parseLessonsParam(param?: string | null): number[] {
  if (!param) return [];
  const parsed = param
    .split(',')
    .map((s) => Number(s.trim()))
    .filter(isLessonNumber);
  return parsed.length > 0 ? [...new Set(parsed)].sort((a, b) => a - b) : [];
}

export function resolveInitialPracticeConfig(
  options: ResolveInitialPracticeConfigOptions,
): PracticeInitialConfig {
  const rawPreset =
    options.savedPreset && typeof options.savedPreset === 'object'
      ? (options.savedPreset as Partial<PracticePreset>)
      : null;
  const isDefault = rawPreset ? isDefaultPracticePreset(validatePracticePreset(rawPreset)) : false;
  const usefulPreset = rawPreset && !isDefault ? rawPreset : null;

  let lessons: number[] = [1];
  const fromParam = parseLessonsParam(options.lessonsParam);

  if (fromParam.length > 0) {
    lessons = fromParam;
  } else if (usefulPreset && Array.isArray(usefulPreset.lessons)) {
    const validPresetLessons = usefulPreset.lessons.filter(
      isLessonNumber,
    );
    if (validPresetLessons.length > 0) {
      lessons = [...new Set(validPresetLessons)].sort((a, b) => a - b);
    } else if (
      isLessonNumber(options.activeLessonNum)
    ) {
      lessons = [options.activeLessonNum];
    }
  } else if (
    isLessonNumber(options.activeLessonNum)
  ) {
    lessons = [options.activeLessonNum];
  }

  let types: ExerciseType[] = [...VALID_PRACTICE_EXERCISE_TYPES];
  if (
    options.typeParam &&
    VALID_PRACTICE_EXERCISE_TYPES.includes(options.typeParam as ExerciseType)
  ) {
    types = [options.typeParam as ExerciseType];
  } else if (usefulPreset && Array.isArray(usefulPreset.types)) {
    const validPresetTypes = usefulPreset.types.filter((t): t is ExerciseType =>
      typeof t === 'string' && VALID_PRACTICE_EXERCISE_TYPES.includes(t as ExerciseType),
    );
    if (validPresetTypes.length > 0) {
      types = [...new Set(validPresetTypes)];
    }
  }

  let questionCount = 15;
  if (
    usefulPreset &&
    typeof usefulPreset.questionCount === 'number' &&
    VALID_PRACTICE_QUESTION_COUNTS.includes(
      usefulPreset.questionCount as 10 | 15 | 20 | 30,
    )
  ) {
    questionCount = usefulPreset.questionCount;
  }

  return { lessons, types, questionCount };
}

export function computeActualQuestionCount(
  requestedCount: number,
  eligibleCount: number,
): number {
  if (eligibleCount <= 0 || requestedCount <= 0) return 0;
  return Math.min(requestedCount, eligibleCount);
}

export function getPracticeStartButtonText(
  actualCount: number,
  blockedReason?: string | null,
): string {
  if (blockedReason || actualCount <= 0) {
    return 'Bắt đầu';
  }
  return `Bắt đầu ${actualCount} câu`;
}

export function getPracticeBlockedReason(options: {
  selectedLessons: number[];
  selectedTypes: ExerciseType[];
  eligibleCount: number;
  loading?: boolean;
}): string | null {
  if (options.selectedLessons.length === 0) {
    return 'Chưa chọn bài nào. Vui lòng chọn ít nhất một bài học.';
  }
  if (options.selectedTypes.length === 0) {
    return 'Chưa chọn dạng bài nào. Vui lòng chọn ít nhất một dạng bài.';
  }
  if (!options.loading && options.eligibleCount === 0) {
    return 'Không có câu nào hợp lệ với lựa chọn hiện tại. Thử chọn thêm bài hoặc thêm dạng bài.';
  }
  return null;
}

export function formatPracticeSummaryTitle(
  lessons: number[],
  actualCount: number,
  typesCount: number,
): string {
  if (lessons.length === 0) {
    return 'Chưa chọn bài học';
  }
  const lessonText =
    lessons.length === 1
      ? `Bài ${lessons[0]}`
      : lessons.length === LAST_LESSON
        ? `Tất cả ${LAST_LESSON} bài`
        : `Bài ${lessons.join(', ')}`;

  const countText = `${actualCount} câu`;
  const typeText = `${typesCount} dạng`;

  return `Sẵn sàng luyện ${lessonText} · ${countText} · ${typeText}`;
}
