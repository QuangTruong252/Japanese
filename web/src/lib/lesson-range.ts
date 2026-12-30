export const LAST_LESSON = 50;

export const LAST_N5_LESSON = 25;

export const isLessonNumber = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= LAST_LESSON;

export const AVAILABLE_LESSONS: readonly number[] = Object.freeze(Array.from({ length: LAST_LESSON }, (_, i) => i + 1));
