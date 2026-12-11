import type { LessonSetPart, LessonSetRef, LessonSetResult, PracticeConfig, PracticeLessonSetPart, PracticeSession, QuestionItem } from '../types/index.ts';
import type { ReadingPassage, ReadingSession } from '../types/reading.ts';
import { DICTATION_SENTENCES, type DictationSentence } from './dictation.ts';
import type { DictationSession } from './dictation-session.ts';
import { isDrill } from './drills.ts';
import { isConjugation } from './filter.ts';
import { COMPREHENSION_ITEMS } from './comprehension-data.ts';
import type { ComprehensionCatalog } from './comprehension.ts';
import type { ComprehensionSession } from './comprehension-session.ts';
import { buildSession, shuffle } from './practice.ts';
import { READING_PASSAGES } from './reading-data.ts';
import { readingPassageLesson } from './reading.ts';
import { TRANSLATION_SENTENCES } from './translation-data.ts';
import type { TranslationSession } from './translation-session.ts';

export interface LessonSetPartInfo {
  part: PracticeLessonSetPart;
  title: string;
}

export const CHECKPOINT_PART = 'checkpoint' as const;

/** Thứ tự cũng là thứ tự "Tiếp theo". */
export const LESSON_SET_PARTS: readonly LessonSetPartInfo[] = [
  { part: 'vocab', title: 'Từ vựng' },
  { part: 'particles', title: 'Điền trợ từ' },
  { part: 'conjugation', title: 'Chia thể' },
  { part: 'grammar', title: 'Mẫu câu & hội thoại' },
  { part: 'dictation', title: 'Nghe chép' },
  { part: 'comprehension', title: 'Nghe hiểu' },
  { part: 'translation', title: 'Dịch câu' },
  { part: 'reading', title: 'Đọc hiểu' },
];

/** Bài 1–3 chưa có động từ nên không có phần Chia thể. */
export const expectedLessonPartCount = (lesson: number): number =>
  lesson >= 4 ? LESSON_SET_PARTS.length : LESSON_SET_PARTS.length - 1;

const PRACTICE_PART_QUESTIONS = 10;
export const TRANSLATION_PART_QUESTIONS = 5;

const PART_NAMES = LESSON_SET_PARTS.map((p) => p.part);
const ALL_PART_NAMES: readonly LessonSetPart[] = [...PART_NAMES, CHECKPOINT_PART];

export const lessonSetHref = (lesson: number): string => `/hoc/${lesson}/bai-tap`;

/** Bản ghi từ backup hay đồng bộ có thể sai hình dạng; trả null thay vì tin. */
export function parseLessonSet(raw: unknown): LessonSetRef | null {
  if (!raw || typeof raw !== 'object') return null;
  const { lesson, part } = raw as LessonSetRef;
  return Number.isInteger(lesson) && lesson >= 1 && lesson <= 25 && ALL_PART_NAMES.includes(part) ? { lesson, part } : null;
}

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

const isSingleParticle = (q: QuestionItem): boolean =>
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

/** Mục nghe hiểu của bài; `catalog` chỉ để test truyền dữ liệu giả. */
export const comprehensionIdsForLesson = (lesson: number, catalog: ComprehensionCatalog = COMPREHENSION_ITEMS): string[] =>
  catalog.filter((item) => item.lesson === lesson).map((item) => item.id);

export const dictationForLesson = (lesson: number): DictationSentence[] => DICTATION_SENTENCES.filter((s) => s.lesson === lesson);

/** Toàn bộ bài đọc gắn với bài N (hội thoại Minna đứng đầu, sau đó là đoạn văn biên soạn theo id). */
export const readingsForLesson = (lesson: number, passages: readonly ReadingPassage[] = READING_PASSAGES): ReadingPassage[] =>
  passages
    .filter((p) => readingPassageLesson(p) === lesson)
    .sort((a, b) => {
      const aMinna = a.source.kind === 'minna-dialogue' ? 0 : 1;
      const bMinna = b.source.kind === 'minna-dialogue' ? 0 : 1;
      return aMinna - bMinna || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });

/** Bài đọc đầu tiên của bài (ưu tiên hội thoại Minna). */
export const readingForLesson = (lesson: number): ReadingPassage | undefined => readingsForLesson(lesson)[0];

export const translationIdsForLesson = (lesson: number): string[] =>
  TRANSLATION_SENTENCES.filter((s) => s.minimumLesson === lesson).map((s) => s.id);

/** Số câu mỗi phần của bài; 0 nghĩa là bài không có dữ liệu cho phần đó. */
export function partCounts(lesson: number, pool: QuestionItem[]): Record<PracticeLessonSetPart, number> {
  const practice = (part: PracticePart) => selectPracticeQuestions(pool, lesson, part).length;
  return {
    vocab: practice('vocab'),
    particles: practice('particles'),
    conjugation: practice('conjugation'),
    grammar: practice('grammar'),
    dictation: dictationForLesson(lesson).length,
    comprehension: comprehensionIdsForLesson(lesson).length,
    translation: Math.min(TRANSLATION_PART_QUESTIONS, translationIdsForLesson(lesson).length),
    reading: readingsForLesson(lesson).length,
  };
}

/** Tổng số câu sẵn có trong kho của mỗi phần (không cắt theo giới hạn mỗi lượt). */
export function partPoolSizes(lesson: number, pool: QuestionItem[]): Record<PracticeLessonSetPart, number> {
  const countAll = (part: PracticePart, subset: QuestionItem[]) =>
    buildSession(subset, { ...practiceConfig(lesson, part), questionCount: Math.max(pool.length, 1) }, new Set()).questions.length;
  return {
    vocab: countAll('vocab', pool.filter((q) => !isDrill(q) && !isConjugation(q))),
    particles: countAll('particles', pool.filter(isSingleParticle)),
    conjugation: countAll('conjugation', pool.filter(isConjugation)),
    grammar: countAll(
      'grammar',
      pool.filter(
        (q) =>
          (isDrill(q) && !isSingleParticle(q)) ||
          (!isDrill(q) && !isConjugation(q) && (q.type === 'reorder' || (q.type === 'cloze' && !q.targetId.startsWith('particle-')))),
      ),
    ),
    dictation: dictationForLesson(lesson).length,
    comprehension: comprehensionIdsForLesson(lesson).length,
    translation: translationIdsForLesson(lesson).length,
    reading: readingsForLesson(lesson).length,
  };
}

export const visibleParts = (counts: Record<PracticeLessonSetPart, number>): PracticeLessonSetPart[] =>
  PART_NAMES.filter((part) => counts[part] > 0);

export interface PartScore {
  correct: number;
  total: number;
}

export interface LessonSetRecords {
  practice: readonly PracticeSession[];
  dictation: readonly DictationSession[];
  comprehension: readonly ComprehensionSession[];
  translation: readonly TranslationSession[];
  reading: readonly ReadingSession[];
  /** Kết quả kéo từ máy chủ (phiên làm trên máy khác); thiếu thì chỉ tính phiên trên máy này. */
  remote?: readonly LessonSetResult[];
}

/** Một loại phiên: các phần nó chấm điểm và cách lấy (id, mốc hoàn thành, điểm) từ một phiên. */
interface ResultSource {
  parts: readonly LessonSetPart[];
  finished: (r: LessonSetRecords) => { lessonSet?: LessonSetRef; id: string; at: string | undefined; score: PartScore }[];
}

function source<T extends { id: string; lessonSet?: LessonSetRef }>(
  parts: readonly LessonSetPart[],
  sessions: (r: LessonSetRecords) => readonly T[],
  finishedAt: (s: T) => string | undefined,
  score: (s: T) => PartScore,
): ResultSource {
  return { parts, finished: (r) => sessions(r).map((s) => ({ lessonSet: s.lessonSet, id: s.id, at: finishedAt(s), score: score(s) })) };
}

const correctCount = (answers: readonly { correct: boolean }[]) => answers.filter((a) => a.correct).length;

const SOURCES: readonly ResultSource[] = [
  source(['vocab', 'particles', 'conjugation', 'grammar', CHECKPOINT_PART], (r) => r.practice, (s) => s.createdAt, (s) => ({ correct: s.correctCount, total: s.totalQuestions })),
  source(['dictation'], (r) => r.dictation, (s) => s.completedAt, (s) => ({ correct: correctCount(s.answers), total: s.sentences.length })),
  source(['comprehension'], (r) => r.comprehension, (s) => s.completedAt, (s) => ({ correct: correctCount(s.answers), total: s.items.length })),
  source(['translation'], (r) => r.translation, (s) => s.completedAt, (s) => ({ correct: correctCount(s.answers), total: s.items.length })),
  source(['reading'], (r) => r.reading, (s) => s.completedAt, (s) => ({ correct: s.answers.filter((a, i) => s.passage.questions[i]?.correctOptionId === a.selectedOptionId).length, total: s.passage.questions.length })),
];

const resultKey = (r: LessonSetRef) => `${r.lesson}:${r.part}`;

/** Phiên hoàn thành gần nhất của mỗi (bài, phần) trong các phiên trên máy này (phiên dở và nhãn sai dạng bị bỏ). */
export function latestResults(records: LessonSetRecords): LessonSetResult[] {
  const best = new Map<string, { at: number; result: LessonSetResult }>();
  for (const src of SOURCES) {
    for (const s of src.finished(records)) {
      const ref = parseLessonSet(s.lessonSet);
      const at = Date.parse(s.at ?? '');
      if (!ref || !s.at || !src.parts.includes(ref.part) || !Number.isFinite(at)) continue;
      const cur = best.get(resultKey(ref));
      if (!cur || at > cur.at) best.set(resultKey(ref), { at, result: { ...ref, sessionId: s.id, ...s.score, completedAt: s.at } });
    }
  }
  return [...best.values()].map((b) => b.result);
}

/** Kết quả mới hơn thắng giữa phiên trên máy này và bản từ máy chủ; hòa thì giữ bản trên máy này. */
export function newerResult(local: LessonSetResult | undefined, remote: LessonSetResult | undefined): LessonSetResult | undefined {
  if (!local || !remote) return local ?? remote;
  return Date.parse(remote.completedAt) > Date.parse(local.completedAt) ? remote : local;
}

function bestResults(records: LessonSetRecords): Map<string, LessonSetResult> {
  const local = new Map(latestResults(records).map((r) => [resultKey(r), r]));
  const merged = new Map(local);
  for (const r of records.remote ?? []) {
    const parsed = parseLessonSet(r);
    if (parsed && Number.isFinite(Date.parse(r.completedAt))) merged.set(resultKey(r), newerResult(local.get(resultKey(r)), r)!);
  }
  return merged;
}

const toScore = (r: LessonSetResult | undefined): PartScore | undefined => r && { correct: r.correct, total: r.total };

/** Điểm của phiên hoàn thành gần nhất của phần; undefined khi chưa làm. */
export function partScore(lesson: number, part: LessonSetPart, records: LessonSetRecords): PartScore | undefined {
  return toScore(bestResults(records).get(resultKey({ lesson, part })));
}

export function partScores<P extends LessonSetPart>(lesson: number, parts: readonly P[], records: LessonSetRecords): Partial<Record<P, PartScore>> {
  const scores: Partial<Record<P, PartScore>> = {};
  const results = bestResults(records);
  for (const part of parts) {
    const score = toScore(results.get(resultKey({ lesson, part })));
    if (score) scores[part] = score;
  }
  return scores;
}

/** Số phiên đã hoàn thành của mỗi phần trong bài (từ lịch sử máy này; có remote mà chưa có phiên máy này thì tính 1). */
export function partAttempts<P extends LessonSetPart>(
  lesson: number,
  parts: readonly P[],
  records: LessonSetRecords,
): Partial<Record<P, number>> {
  const partSet = new Set<LessonSetPart>(parts);
  const counts = new Map<LessonSetPart, number>();
  for (const src of SOURCES) {
    for (const s of src.finished(records)) {
      const ref = parseLessonSet(s.lessonSet);
      const at = Date.parse(s.at ?? '');
      if (!ref || ref.lesson !== lesson || !s.at || !src.parts.includes(ref.part) || !partSet.has(ref.part) || !Number.isFinite(at)) {
        continue;
      }
      counts.set(ref.part, (counts.get(ref.part) ?? 0) + 1);
    }
  }
  for (const r of records.remote ?? []) {
    const ref = parseLessonSet(r);
    if (ref && ref.lesson === lesson && partSet.has(ref.part) && Number.isFinite(Date.parse(r.completedAt)) && !counts.has(ref.part)) {
      counts.set(ref.part, 1);
    }
  }
  const out: Partial<Record<P, number>> = {};
  for (const part of parts) {
    const n = counts.get(part);
    if (n) out[part] = n;
  }
  return out;
}

/** Phần chưa làm đầu tiên theo thứ tự; null khi đã làm hết. */
export const nextPart = <P extends LessonSetPart>(parts: readonly P[], scores: Partial<Record<P, PartScore>>): P | null =>
  parts.find((part) => !scores[part]) ?? null;

/** Phần có tỷ lệ đúng thấp nhất (hòa thì phần đứng trước); dùng khi đã làm đủ để gợi ý làm lại. */
export function weakestPart<P extends LessonSetPart>(parts: readonly P[], scores: Partial<Record<P, PartScore>>): P | null {
  const ratio = (part: P) => {
    const s = scores[part];
    return s && s.total > 0 ? s.correct / s.total : 0;
  };
  let weakest: P | null = null;
  for (const part of parts) {
    if (scores[part] && (weakest === null || ratio(part) < ratio(weakest))) weakest = part;
  }
  return weakest;
}
