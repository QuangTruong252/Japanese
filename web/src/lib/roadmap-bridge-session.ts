import { filterExercises } from './filter.ts';
import { buildSession, shuffle } from './practice.ts';
import { validatePracticeDraft, type PracticeDraft } from './practice-draft.ts';
import type { PracticeConfig, QuestionItem } from '../types/index.ts';

/**
 * Đọc `work` từ query. null = không có query, luồng tự do. Chuỗi rỗng (`?work=` hoặc lặp nhiều lần)
 * là link hỏng chứ không phải "không có", nên gate chặn thay vì mở luồng tự do.
 */
export function workQuery(params: { getAll(name: string): string[] }): string | null {
  const all = params.getAll('work');
  if (!all.length) return null;
  return all.length === 1 ? all[0] : '';
}

/** Mục tiêu mà một câu hỏi chấm: các cặp thật của câu ghép cặp, còn lại là targetId của chính câu. */
export function questionTargets(q: QuestionItem): string[] {
  return q.type === 'matching' ? (q.pairs ?? []).map(p => p.targetId) : [q.targetId];
}

export type RoadmapSessionPlan = {
  questions: QuestionItem[];
  /** Mục còn nợ mà máy này chưa dựng được câu: giữ nguyên là chưa làm, không bị ghi gì. */
  unaskable: string[];
};

/**
 * Lô ôn của một việc Lộ trình: mỗi mục còn nợ đúng một câu. Mục có câu thường dùng câu thường như
 * ôn tự do; mục chỉ có trong câu ghép cặp được dựng thành câu ghép cặp chỉ gồm các cặp còn nợ, nên
 * câu hỏi không chạm tới mục ngoài lô và không có mục nào nhận hai kết quả.
 */
export function buildRoadmapSession(
  all: QuestionItem[],
  config: PracticeConfig,
  audioKeys: Set<string>,
  owed: Set<string>,
  rng: () => number = Math.random,
): RoadmapSessionPlan {
  const plain = buildSession(all, { ...config, questionCount: owed.size }, audioKeys, owed, rng).questions;
  const open = new Set([...owed].filter(id => !plain.some(q => q.targetId === id)));
  const matching: QuestionItem[] = [];
  if (open.size) {
    // Cùng bộ lọc bài phụ trợ, bài tập sách và cài đặt như ôn tự do, chỉ giữ lại dạng ghép cặp.
    const { eligibleQuestions } = filterExercises(
      all,
      { ...config, mode: 'lesson', lessons: [...new Set(all.map(q => q.lesson))], selectedTypes: ['matching'] },
      audioKeys,
    );
    const candidates = shuffle(eligibleQuestions.filter(q => (q.pairs?.length ?? 0) > 0), rng);
    while (open.size) {
      let best: QuestionItem | null = null;
      let bestCount = 0;
      for (const q of candidates) {
        const count = (q.pairs ?? []).filter(p => open.has(p.targetId)).length;
        if (count > bestCount) { best = q; bestCount = count; }
      }
      if (!best) break;
      const pairs = (best.pairs ?? []).filter(p => open.has(p.targetId));
      pairs.forEach(p => open.delete(p.targetId));
      const whole = pairs.length === best.pairs?.length;
      matching.push(whole ? best : {
        ...best, id: best.id + '~' + pairs.map(p => p.targetId).join('+'), targetId: pairs[0].targetId, pairs,
      });
    }
  }
  return { questions: shuffle([...plain, ...matching], rng), unaskable: [...open] };
}

/**
 * Giữ phần nháp còn hợp lệ khi một số mục đã được ghi nhận ở nơi khác: bỏ câu và cặp không còn nợ,
 * giữ câu trả lời của các mục còn lại và đưa vị trí về đúng câu tương ứng.
 */
export function trimDraftPayload(payload: unknown, owed: ReadonlySet<string>): PracticeDraft | null {
  const draft = validatePracticeDraft(payload, { retargetConjugation: false });
  if (!draft) return null;
  const kept: number[] = [];
  const questions: QuestionItem[] = [];
  draft.questions.forEach((q, i) => {
    if (q.type === 'matching' && q.pairs) {
      const pairs = q.pairs.filter(p => owed.has(p.targetId));
      if (!pairs.length) return;
      questions.push(pairs.length === q.pairs.length ? q : { ...q, pairs });
    } else if (owed.has(q.targetId)) {
      questions.push(q);
    } else {
      return;
    }
    kept.push(i);
  });
  if (!questions.length) return null;
  const results = draft.results.filter(r => owed.has(r.targetId));
  const { pendingCommit, ...rest } = draft;
  return {
    ...rest, questions, results,
    currentIndex: Math.min(kept.filter(i => i < draft.currentIndex).length, questions.length - 1),
    ...(pendingCommit && results.length ? { pendingCommit: true } : {}),
  };
}
