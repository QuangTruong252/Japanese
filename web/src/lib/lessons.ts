import type { IllustrationAsset, Lesson, LocalizedText, VocabWord } from '../types/index.ts';
import { validateIllustrationAsset } from './illustrations.ts';
import { AVAILABLE_LESSONS } from './lesson-range.ts';

export interface LessonSummary {
  number: number;
  level: 'n5' | 'n4';
  title: LocalizedText;
  jpTitle?: string;
  description: LocalizedText;
  verification: 'verified' | 'unverified';
  vocabCount: number;
  grammarCount: number;
  dialogueCount: number;
  /** Cảnh của bài, dùng cho sân khấu Bảng tin và lộ trình /hoc. */
  cover?: IllustrationAsset;
  /** Ảnh nhỏ cho hàng "Từ vựng" ở Bảng tin v3: minh họa của từ đầu tiên có ảnh (xem VOCAB_THUMB). */
  vocabThumb?: IllustrationAsset;
  /** Ảnh nhỏ cho hàng "Ngữ pháp": minh họa của mẫu đầu tiên có ảnh. */
  grammarThumb?: IllustrationAsset;
}

interface VocabFile {
  level: 'n5' | 'n4';
  lesson: number;
  words: VocabWord[];
}

export { AVAILABLE_LESSONS };

const LESSON_LOADERS: Record<number, () => Promise<{ default: unknown }>> = {
  1: () => import('../data/n5/lessons/lesson-01.json', { with: { type: 'json' } }),
  2: () => import('../data/n5/lessons/lesson-02.json', { with: { type: 'json' } }),
  3: () => import('../data/n5/lessons/lesson-03.json', { with: { type: 'json' } }),
  4: () => import('../data/n5/lessons/lesson-04.json', { with: { type: 'json' } }),
  5: () => import('../data/n5/lessons/lesson-05.json', { with: { type: 'json' } }),
  6: () => import('../data/n5/lessons/lesson-06.json', { with: { type: 'json' } }),
  7: () => import('../data/n5/lessons/lesson-07.json', { with: { type: 'json' } }),
  8: () => import('../data/n5/lessons/lesson-08.json', { with: { type: 'json' } }),
  9: () => import('../data/n5/lessons/lesson-09.json', { with: { type: 'json' } }),
  10: () => import('../data/n5/lessons/lesson-10.json', { with: { type: 'json' } }),
  11: () => import('../data/n5/lessons/lesson-11.json', { with: { type: 'json' } }),
  12: () => import('../data/n5/lessons/lesson-12.json', { with: { type: 'json' } }),
  13: () => import('../data/n5/lessons/lesson-13.json', { with: { type: 'json' } }),
  14: () => import('../data/n5/lessons/lesson-14.json', { with: { type: 'json' } }),
  15: () => import('../data/n5/lessons/lesson-15.json', { with: { type: 'json' } }),
  16: () => import('../data/n5/lessons/lesson-16.json', { with: { type: 'json' } }),
  17: () => import('../data/n5/lessons/lesson-17.json', { with: { type: 'json' } }),
  18: () => import('../data/n5/lessons/lesson-18.json', { with: { type: 'json' } }),
  19: () => import('../data/n5/lessons/lesson-19.json', { with: { type: 'json' } }),
  20: () => import('../data/n5/lessons/lesson-20.json', { with: { type: 'json' } }),
  21: () => import('../data/n5/lessons/lesson-21.json', { with: { type: 'json' } }),
  22: () => import('../data/n5/lessons/lesson-22.json', { with: { type: 'json' } }),
  23: () => import('../data/n5/lessons/lesson-23.json', { with: { type: 'json' } }),
  24: () => import('../data/n5/lessons/lesson-24.json', { with: { type: 'json' } }),
  25: () => import('../data/n5/lessons/lesson-25.json', { with: { type: 'json' } }),
  26: () => import('../data/n4/lessons/lesson-26.json', { with: { type: 'json' } }),
  27: () => import('../data/n4/lessons/lesson-27.json', { with: { type: 'json' } }),
  28: () => import('../data/n4/lessons/lesson-28.json', { with: { type: 'json' } }),
  29: () => import('../data/n4/lessons/lesson-29.json', { with: { type: 'json' } }),
  30: () => import('../data/n4/lessons/lesson-30.json', { with: { type: 'json' } }),
  31: () => import('../data/n4/lessons/lesson-31.json', { with: { type: 'json' } }),
  32: () => import('../data/n4/lessons/lesson-32.json', { with: { type: 'json' } }),
  33: () => import('../data/n4/lessons/lesson-33.json', { with: { type: 'json' } }),
  34: () => import('../data/n4/lessons/lesson-34.json', { with: { type: 'json' } }),
  35: () => import('../data/n4/lessons/lesson-35.json', { with: { type: 'json' } }),
  36: () => import('../data/n4/lessons/lesson-36.json', { with: { type: 'json' } }),
  37: () => import('../data/n4/lessons/lesson-37.json', { with: { type: 'json' } }),
  38: () => import('../data/n4/lessons/lesson-38.json', { with: { type: 'json' } }),
  39: () => import('../data/n4/lessons/lesson-39.json', { with: { type: 'json' } }),
  40: () => import('../data/n4/lessons/lesson-40.json', { with: { type: 'json' } }),
  41: () => import('../data/n4/lessons/lesson-41.json', { with: { type: 'json' } }),
  42: () => import('../data/n4/lessons/lesson-42.json', { with: { type: 'json' } }),
  43: () => import('../data/n4/lessons/lesson-43.json', { with: { type: 'json' } }),
  44: () => import('../data/n4/lessons/lesson-44.json', { with: { type: 'json' } }),
  45: () => import('../data/n4/lessons/lesson-45.json', { with: { type: 'json' } }),
  46: () => import('../data/n4/lessons/lesson-46.json', { with: { type: 'json' } }),
  47: () => import('../data/n4/lessons/lesson-47.json', { with: { type: 'json' } }),
  48: () => import('../data/n4/lessons/lesson-48.json', { with: { type: 'json' } }),
  49: () => import('../data/n4/lessons/lesson-49.json', { with: { type: 'json' } }),
  50: () => import('../data/n4/lessons/lesson-50.json', { with: { type: 'json' } }),
};

const VOCAB_LOADERS: Record<number, () => Promise<{ default: unknown }>> = {
  1: () => import('../data/n5/vocab/lesson-01.json', { with: { type: 'json' } }),
  2: () => import('../data/n5/vocab/lesson-02.json', { with: { type: 'json' } }),
  3: () => import('../data/n5/vocab/lesson-03.json', { with: { type: 'json' } }),
  4: () => import('../data/n5/vocab/lesson-04.json', { with: { type: 'json' } }),
  5: () => import('../data/n5/vocab/lesson-05.json', { with: { type: 'json' } }),
  6: () => import('../data/n5/vocab/lesson-06.json', { with: { type: 'json' } }),
  7: () => import('../data/n5/vocab/lesson-07.json', { with: { type: 'json' } }),
  8: () => import('../data/n5/vocab/lesson-08.json', { with: { type: 'json' } }),
  9: () => import('../data/n5/vocab/lesson-09.json', { with: { type: 'json' } }),
  10: () => import('../data/n5/vocab/lesson-10.json', { with: { type: 'json' } }),
  11: () => import('../data/n5/vocab/lesson-11.json', { with: { type: 'json' } }),
  12: () => import('../data/n5/vocab/lesson-12.json', { with: { type: 'json' } }),
  13: () => import('../data/n5/vocab/lesson-13.json', { with: { type: 'json' } }),
  14: () => import('../data/n5/vocab/lesson-14.json', { with: { type: 'json' } }),
  15: () => import('../data/n5/vocab/lesson-15.json', { with: { type: 'json' } }),
  16: () => import('../data/n5/vocab/lesson-16.json', { with: { type: 'json' } }),
  17: () => import('../data/n5/vocab/lesson-17.json', { with: { type: 'json' } }),
  18: () => import('../data/n5/vocab/lesson-18.json', { with: { type: 'json' } }),
  19: () => import('../data/n5/vocab/lesson-19.json', { with: { type: 'json' } }),
  20: () => import('../data/n5/vocab/lesson-20.json', { with: { type: 'json' } }),
  21: () => import('../data/n5/vocab/lesson-21.json', { with: { type: 'json' } }),
  22: () => import('../data/n5/vocab/lesson-22.json', { with: { type: 'json' } }),
  23: () => import('../data/n5/vocab/lesson-23.json', { with: { type: 'json' } }),
  24: () => import('../data/n5/vocab/lesson-24.json', { with: { type: 'json' } }),
  25: () => import('../data/n5/vocab/lesson-25.json', { with: { type: 'json' } }),
  26: () => import('../data/n4/vocab/lesson-26.json', { with: { type: 'json' } }),
  27: () => import('../data/n4/vocab/lesson-27.json', { with: { type: 'json' } }),
  28: () => import('../data/n4/vocab/lesson-28.json', { with: { type: 'json' } }),
  29: () => import('../data/n4/vocab/lesson-29.json', { with: { type: 'json' } }),
  30: () => import('../data/n4/vocab/lesson-30.json', { with: { type: 'json' } }),
  31: () => import('../data/n4/vocab/lesson-31.json', { with: { type: 'json' } }),
  32: () => import('../data/n4/vocab/lesson-32.json', { with: { type: 'json' } }),
  33: () => import('../data/n4/vocab/lesson-33.json', { with: { type: 'json' } }),
  34: () => import('../data/n4/vocab/lesson-34.json', { with: { type: 'json' } }),
  35: () => import('../data/n4/vocab/lesson-35.json', { with: { type: 'json' } }),
  36: () => import('../data/n4/vocab/lesson-36.json', { with: { type: 'json' } }),
  37: () => import('../data/n4/vocab/lesson-37.json', { with: { type: 'json' } }),
  38: () => import('../data/n4/vocab/lesson-38.json', { with: { type: 'json' } }),
  39: () => import('../data/n4/vocab/lesson-39.json', { with: { type: 'json' } }),
  40: () => import('../data/n4/vocab/lesson-40.json', { with: { type: 'json' } }),
  41: () => import('../data/n4/vocab/lesson-41.json', { with: { type: 'json' } }),
  42: () => import('../data/n4/vocab/lesson-42.json', { with: { type: 'json' } }),
  43: () => import('../data/n4/vocab/lesson-43.json', { with: { type: 'json' } }),
  44: () => import('../data/n4/vocab/lesson-44.json', { with: { type: 'json' } }),
  45: () => import('../data/n4/vocab/lesson-45.json', { with: { type: 'json' } }),
  46: () => import('../data/n4/vocab/lesson-46.json', { with: { type: 'json' } }),
  47: () => import('../data/n4/vocab/lesson-47.json', { with: { type: 'json' } }),
  48: () => import('../data/n4/vocab/lesson-48.json', { with: { type: 'json' } }),
  49: () => import('../data/n4/vocab/lesson-49.json', { with: { type: 'json' } }),
  50: () => import('../data/n4/vocab/lesson-50.json', { with: { type: 'json' } }),
};

/**
 * Cache theo khóa, nhưng Promise lỗi bị gỡ khỏi cache: nếu giữ lại thì "Thử lại" nhận
 * đúng Promise đã reject và không bao giờ gọi lại nguồn tải.
 */
export function memoizeUntilFailure<K, V>(cache: Map<K, Promise<V>>, key: K, load: () => Promise<V>): Promise<V> {
  let cached = cache.get(key);
  if (!cached) {
    const created: Promise<V> = load().catch((err: unknown) => {
      if (cache.get(key) === created) cache.delete(key);
      throw err;
    });
    cached = created;
    cache.set(key, created);
  }
  return cached;
}

const lessonCache = new Map<number, Promise<Lesson>>();
const vocabCache = new Map<number, Promise<VocabWord[]>>();

/**
 * Nạp động dữ liệu ngữ pháp và câu ví dụ của một bài học.
 * Được cache trong bộ nhớ (memoize) để không parse lại.
 */
export function loadLesson(lessonNum: number): Promise<Lesson> {
  const loader = LESSON_LOADERS[lessonNum];
  if (!loader) {
    return Promise.reject(
      new Error(`Bài học không tồn tại hoặc chưa hỗ trợ: bài ${lessonNum}`)
    );
  }

  return memoizeUntilFailure(lessonCache, lessonNum, () =>
    loader().then((mod) => {
      const lesson = mod.default as Lesson;
      if (lesson.cover !== undefined) validateIllustrationAsset(lesson.cover);
      for (const point of lesson.grammar) {
        if (point.illustration !== undefined) validateIllustrationAsset(point.illustration);
        if (point.illustrationCaption !== undefined && typeof point.illustrationCaption?.vi !== 'string') {
          throw new Error('Chú thích ảnh ngữ pháp không hợp lệ.');
        }
      }
      for (const dialogue of lesson.dialogues ?? []) {
        if (dialogue.illustration !== undefined) validateIllustrationAsset(dialogue.illustration);
      }
      return lesson;
    }),
  );
}

/**
 * Nạp động dữ liệu từ vựng của một bài học.
 */
export function loadVocab(lessonNum: number): Promise<VocabWord[]> {
  const loader = VOCAB_LOADERS[lessonNum];
  if (!loader) {
    return Promise.reject(
      new Error(`Từ vựng bài học không tồn tại hoặc chưa hỗ trợ: bài ${lessonNum}`)
    );
  }

  return memoizeUntilFailure(vocabCache, lessonNum, () =>
    loader().then((mod) => {
      const words = (mod.default as VocabFile).words;
      for (const word of words) {
        if (word.illustration !== undefined) validateIllustrationAsset(word.illustration);
      }
      return words;
    }),
  );
}

/**
 * Nạp đồng thời bài học và từ vựng của một bài.
 */
export async function loadLessonData(
  lessonNum: number
): Promise<{ lesson: Lesson; vocab: VocabWord[] }> {
  const [lesson, vocab] = await Promise.all([
    loadLesson(lessonNum),
    loadVocab(lessonNum),
  ]);
  return { lesson, vocab };
}

/**
 * Nạp danh sách các bài học đã chọn (phục vụ luyện tập theo bài).
 */
export async function loadLessons(lessonNums: number[]): Promise<Lesson[]> {
  return Promise.all(lessonNums.map((n) => loadLesson(n)));
}

/**
 * Nạp từ vựng của nhiều bài học dưới dạng Map<lessonNumber, VocabWord[]>.
 */
export async function loadVocabMap(
  lessonNums: number[]
): Promise<Map<number, VocabWord[]>> {
  const entries = await Promise.all(
    lessonNums.map(async (n) => [n, await loadVocab(n)] as const)
  );
  return new Map(entries);
}

/**
 * Ảnh nhỏ Từ vựng khi ảnh đầu tiên của bài là hình đứng hẹp (người), trông lọt thỏm trong ô vuông.
 * `null` = bài chỉ có tranh người: không trả ảnh, Bảng tin dùng ảnh chung `ui/sections/vocabulary`.
 * ponytail: chọn tay theo đo khung nội dung ảnh 08/10/2026; bài mới có ảnh hẹp thì thêm vào đây.
 */
const VOCAB_THUMB: Record<number, string | null> = {
  1: null,
  10: 'panda-v1.webp',
  21: 'tv-news-v1.webp',
  22: 'strawberry-cake-v1.webp',
  24: 'bringing-friend-v1.webp',
  25: 'arriving-station-v1.webp',
};

function pickVocabThumb(lesson: Lesson, vocab: VocabWord[]): IllustrationAsset | undefined {
  const pick = VOCAB_THUMB[lesson.number];
  if (pick === null) return undefined;
  return (
    (pick && vocab.find((w) => w.illustration?.src.endsWith(`/${pick}`))?.illustration) ||
    vocab.find((w) => w.illustration)?.illustration
  );
}

/**
 * Nạp thông tin tóm tắt của một bài học (cho danh sách /hoc).
 */
export async function loadLessonSummary(lessonNum: number): Promise<LessonSummary> {
  const { lesson, vocab } = await loadLessonData(lessonNum);
  return {
    number: lesson.number,
    level: lesson.level,
    title: lesson.title,
    jpTitle: lesson.jpTitle,
    description: lesson.description,
    verification: lesson.verification ?? 'unverified',
    vocabCount: vocab.length,
    grammarCount: lesson.grammar.length,
    dialogueCount: lesson.dialogues?.length ?? 0,
    cover: lesson.cover,
    vocabThumb: pickVocabThumb(lesson, vocab),
    grammarThumb: lesson.grammar.find((g) => g.illustration)?.illustration,
  };
}

/**
 * Nạp danh sách tóm tắt toàn bộ bài học phục vụ màn /hoc.
 */
export async function loadLessonSummaries(): Promise<LessonSummary[]> {
  return Promise.all(AVAILABLE_LESSONS.map((n) => loadLessonSummary(n)));
}

/**
 * Xóa bộ nhớ cache (dùng trong test hoặc khi nạp lại dữ liệu).
 */
export function clearLessonCache(): void {
  lessonCache.clear();
  vocabCache.clear();
}

/**
 * Đổi tham số route `/hoc/[so]` thành số bài, hoặc null nếu không hợp lệ.
 * Regex chặn cả '01', '1.5', '1e1', ' 1 ' — Number() một mình nhận hết những thứ đó.
 */
export function parseLessonNumber(raw: string): number | null {
  const n = /^[1-9][0-9]*$/.test(raw) ? Number(raw) : NaN;
  return AVAILABLE_LESSONS.includes(n) ? n : null;
}
