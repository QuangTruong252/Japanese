export interface LessonProgress {
  number: number;
  learned: number;
  total: number;
  ratio: number;
  done: boolean;
}

export function lessonProgress(
  number: number,
  learned: number,
  total: number,
  learnedThroughLesson = 0,
): LessonProgress {
  const declared = number <= learnedThroughLesson;
  const done = declared || (total > 0 && learned >= total);
  const ratio = done ? 1 : total > 0 ? Math.min(1, learned / total) : 0;
  return { number, learned, total, ratio, done };
}

export function n5Progress(
  learnedByLesson: Map<number, number>,
  vocabCountByLesson: Map<number, number>,
  learnedThroughLesson = 0,
): LessonProgress[] {
  return [...vocabCountByLesson.keys()]
    .sort((a, b) => a - b)
    .map((n) =>
      lessonProgress(n, learnedByLesson.get(n) ?? 0, vocabCountByLesson.get(n) ?? 0, learnedThroughLesson),
    );
}
