import type { LessonSetPart, LessonSetRef, LessonSetResult, PracticeLessonSetPart, PracticeSession } from '../types/index.ts';
import type { ReadingSession } from '../types/reading.ts';
import type { DictationSession } from './dictation-session.ts';
import type { ComprehensionSession } from './comprehension-session.ts';
import type { TranslationSession } from './translation-session.ts';
import { isLessonNumber, LAST_N5_LESSON } from './lesson-range.ts';

// Phần thuần của lesson-set: không import dữ liệu nội dung, để lớp đồng bộ trong layout không kéo cả kho bài vào mọi route.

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

export const PART_NAMES = LESSON_SET_PARTS.map((p) => p.part);
const ALL_PART_NAMES: readonly LessonSetPart[] = [...PART_NAMES, CHECKPOINT_PART];

/** Bản ghi từ backup hay đồng bộ có thể sai hình dạng; trả null thay vì tin. */
export function parseLessonSet(raw: unknown): LessonSetRef | null {
  if (!raw || typeof raw !== 'object') return null;
  const { lesson, part } = raw as LessonSetRef;
  return isLessonNumber(lesson) && ALL_PART_NAMES.includes(part) ? { lesson, part } : null;
}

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

export const SOURCES: readonly ResultSource[] = [
  source(['vocab', 'particles', 'conjugation', 'grammar', CHECKPOINT_PART], (r) => r.practice, (s) => s.createdAt, (s) => ({ correct: s.correctCount, total: s.totalQuestions })),
  source(['dictation'], (r) => r.dictation, (s) => s.completedAt, (s) => ({ correct: correctCount(s.answers), total: s.sentences.length })),
  source(['comprehension'], (r) => r.comprehension, (s) => s.completedAt, (s) => ({ correct: correctCount(s.answers), total: s.items.length })),
  source(['translation'], (r) => r.translation, (s) => s.completedAt, (s) => ({ correct: correctCount(s.answers), total: s.items.length })),
  source(['reading'], (r) => r.reading, (s) => s.completedAt, (s) => ({ correct: s.answers.filter((a, i) => s.passage.questions[i]?.correctOptionId === a.selectedOptionId).length, total: s.passage.questions.length })),
];

export const resultKey = (r: LessonSetRef) => `${r.lesson}:${r.part}`;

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

/**
 * Phần của Bài tập mà một việc của Lộ trình yêu cầu, suy từ đuôi id việc (`...-translation`, `...-fri-checkpoint`).
 * Việc không nêu phần cụ thể (Bài tập bài N) trả null: người học tự chọn phần.
 */
export function workParts(templateId: string): LessonSetPart[] | null {
  if (/-translation$/.test(templateId)) return ['translation'];
  if (/-wed-reading$/.test(templateId)) return ['reading'];
  if (/-(comprehension|prev-listening)$/.test(templateId)) return ['comprehension'];
  if (/-checkpoint$/.test(templateId)) return [CHECKPOINT_PART];
  return null;
}

/** Điểm các phần hoàn thành từ mốc `sinceMs` trở đi (máy này và máy chủ), để không coi bài làm cũ là việc hôm nay. */
export function partScoresSince(
  lesson: number, parts: readonly LessonSetPart[], records: LessonSetRecords, sinceMs: number,
): { part: LessonSetPart; score: PartScore }[] {
  const out: { part: LessonSetPart; score: PartScore }[] = [];
  const local = new Map(latestResults(records).map((r) => [resultKey(r), r]));
  for (const part of parts) {
    const key = resultKey({ lesson, part });
    const remote = (records.remote ?? []).filter((r) => resultKey(r) === key && parseLessonSet(r));
    const best = remote.reduce<LessonSetResult | undefined>((a, r) => newerResult(a, r), local.get(key));
    if (best && Date.parse(best.completedAt) >= sinceMs) out.push({ part, score: { correct: best.correct, total: best.total } });
  }
  return out;
}

/** Phần cần kho câu soạn riêng (nghe chép, nghe hiểu, dịch, đọc); bài N4 chưa có kho này. */
const N5_ONLY_PARTS: readonly PracticeLessonSetPart[] = ['dictation', 'comprehension', 'translation', 'reading'];

/** Bài 1–3 chưa có động từ nên không có phần Chia thể; bài N4 chỉ có các phần tự sinh từ dữ liệu bài. */
export const expectedLessonPartCount = (lesson: number): number =>
  LESSON_SET_PARTS.filter(({ part }) =>
    lesson > LAST_N5_LESSON ? !N5_ONLY_PARTS.includes(part) : lesson >= 4 || part !== 'conjugation',
  ).length;

export const lessonSetHref = (lesson: number): string => `/hoc/${lesson}/bai-tap`;

export const TRANSLATION_PART_QUESTIONS = 5;

export const visibleParts = (counts: Record<PracticeLessonSetPart, number>): PracticeLessonSetPart[] =>
  PART_NAMES.filter((part) => counts[part] > 0);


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
