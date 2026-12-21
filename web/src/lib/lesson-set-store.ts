import type { LessonSetRef } from '../types/index.ts';
import { db } from './db.ts';
import type { LessonSetRecords } from './lesson-set-core.ts';

export type LessonSetRecordsResult = { lesson: number; value?: LessonSetRecords; error: boolean };

const readFromDb = (lesson: number): Promise<LessonSetRecords> => {
  const mine = (s: { lessonSet?: LessonSetRef }) => s.lessonSet?.lesson === lesson;
  const mineResult = (r: { lesson: number }) => r.lesson === lesson;
  return Promise.all([
    db.practiceSessions.filter(mine).toArray(),
    db.dictationSessions.filter(mine).toArray(),
    db.comprehensionSessions.filter(mine).toArray(),
    db.translationSessions.filter(mine).toArray(),
    db.readingSessions.filter(mine).toArray(),
    db.lessonSetResults.filter(mineResult).toArray(),
  ]).then(([practice, dictation, comprehension, translation, reading, remote]) => ({ practice, dictation, comprehension, translation, reading, remote }));
};

/** Lỗi đọc trả về dạng `error`, không ném, để màn hình báo lỗi; gọi lại là đọc lại từ đầu. */
export async function loadLessonSetRecords(lesson: number, read: (lesson: number) => Promise<LessonSetRecords> = readFromDb): Promise<LessonSetRecordsResult> {
  try {
    return { lesson, value: await read(lesson), error: false };
  } catch {
    return { lesson, error: true };
  }
}
