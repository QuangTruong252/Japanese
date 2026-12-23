/** Bài cuối cùng đã có nội dung trong app. Thêm bài mới thì tăng số này cùng lúc với thêm file dữ liệu. */
export const LAST_LESSON = 50;

/** Bài cuối của Minna I. Từ bài 26 là Minna II, trình độ N4. */
export const LAST_N5_LESSON = 25;

/** Số bài có trong app. Dùng để lọc dữ liệu từ URL, localStorage, file sao lưu và đồng bộ. */
export const isLessonNumber = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= LAST_LESSON;

export const AVAILABLE_LESSONS: readonly number[] = Object.freeze(Array.from({ length: LAST_LESSON }, (_, i) => i + 1));
