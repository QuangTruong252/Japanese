import type { PracticeConfig, QuestionItem } from '../types/index.ts';
import { isDrill } from './drill-kind.ts';
import { isConjugation } from './filter.ts';
import { buildSession, shuffle } from './practice.ts';

// Chọn câu luyện chỉ cần kho câu hỏi (drills/practice), không cần kho nghe/đọc/dịch; tách riêng để màn không dùng chúng khỏi kéo theo.
export const PRACTICE_PART_QUESTIONS = 10;

export type PracticePart = 'vocab' | 'particles' | 'conjugation' | 'grammar';

const PRACTICE_TYPES = {
  vocab: ['mc', 'matching'],
  particles: ['cloze', 'mc'],
  conjugation: ['mc', 'cloze'],
  // mc, matching, reorder còn dùng cho câu drill kiểu sách; câu mc/matching từ vựng bị loại ở bước chọn.
  grammar: ['cloze', 'reorder', 'mc', 'matching'],
} as const;

/** Khi bài có đủ câu kiểu sách, ít nhất chừng này câu trong phần "Mẫu câu & hội thoại" là câu kiểu sách. */
const MIN_DRILL_QUESTIONS = 6;

export function practiceConfig(lesson: number, part: PracticePart): PracticeConfig {
  return {
    mode: 'lesson',
    lessons: [lesson],
    maxLearnedLesson: lesson,
    selectedTypes: [...PRACTICE_TYPES[part]],
    questionCount: PRACTICE_PART_QUESTIONS,
    lessonSet: { lesson, part },
  };
}

export const isSingleParticle = (q: QuestionItem): boolean =>
  q.targetId.startsWith('particle-') && !(q.blanks && q.blanks.length > 1);

function prioritizeUnseen<T extends { id: string }>(
  items: readonly T[],
  excludeIds?: ReadonlySet<string>,
  rng: () => number = Math.random,
): T[] {
  if (!excludeIds || excludeIds.size === 0) return shuffle([...items], rng);
  const unseen: T[] = [];
  const seen: T[] = [];
  for (const item of items) {
    if (excludeIds.has(item.id)) seen.push(item);
    else unseen.push(item);
  }
  return [...shuffle(unseen, rng), ...shuffle(seen, rng)];
}

/**
 * Không có dạng nghe nên không cần giọng đọc: tập khóa âm thanh rỗng.
 * Từ vựng bỏ câu drill và chia thể; Điền trợ từ lấy câu trợ từ 1 chỗ trống; Chia thể lấy câu `conj-*`;
 * "Mẫu câu & hội thoại" lấy tối thiểu MIN_DRILL_QUESTIONS câu drill còn lại khi bài có đủ,
 * phần còn lại là câu cloze/reorder tự sinh không phải trợ từ/chia thể (hoặc thêm drill khi câu tự sinh không đủ).
 * Khi truyền `excludeIds`, ưu tiên các câu chưa làm trước khi quay vòng câu cũ.
 */
export function selectPracticeQuestions(
  pool: QuestionItem[],
  lesson: number,
  part: PracticePart,
  rng: () => number = Math.random,
  excludeIds?: ReadonlySet<string>,
): QuestionItem[] {
  const baseConfig = practiceConfig(lesson, part);
  const allConfig: PracticeConfig = { ...baseConfig, questionCount: Math.max(pool.length, PRACTICE_PART_QUESTIONS) };
  const pickAll = (questions: QuestionItem[]) =>
    prioritizeUnseen(buildSession(questions, allConfig, new Set(), undefined, rng).questions, excludeIds, rng);

  if (part === 'vocab') return pickAll(pool.filter((q) => !isDrill(q) && !isConjugation(q))).slice(0, PRACTICE_PART_QUESTIONS);
  if (part === 'particles') return pickAll(pool.filter(isSingleParticle)).slice(0, PRACTICE_PART_QUESTIONS);
  if (part === 'conjugation') return pickAll(pool.filter(isConjugation)).slice(0, PRACTICE_PART_QUESTIONS);
  // Câu mc/matching không phải drill là câu từ vựng; câu trợ từ 1 chỗ trống đã sang phần "Điền trợ từ".
  const drills = pickAll(pool.filter((q) => isDrill(q) && !isSingleParticle(q)));
  const generated = pickAll(
    pool.filter(
      (q) =>
        !isDrill(q) &&
        !isConjugation(q) &&
        (q.type === 'reorder' || (q.type === 'cloze' && !q.targetId.startsWith('particle-'))),
    ),
  );
  const drillTake = Math.min(drills.length, Math.max(MIN_DRILL_QUESTIONS, PRACTICE_PART_QUESTIONS - generated.length));
  const chosen = [...drills.slice(0, drillTake), ...generated.slice(0, PRACTICE_PART_QUESTIONS - drillTake)];
  return shuffle(chosen, rng);
}
