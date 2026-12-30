import type { PracticeConfig, QuestionItem, ReviewItem, TargetType } from '../types/index.ts';
import { describePracticeDraft } from './active-drafts.ts';
import { isCheckpointOnly } from './drill-kind.ts';
import { filterExercises, isConjugation } from './filter.ts';
import { buildSession, isUntrackedTarget, lessonFromTargetId, targetTypeFromId } from './practice.ts';
import { startOfLocalDay } from './stats.ts';

export interface TargetLabel {
  jp: string;
  vi: string;
}

const DAY_MS = 86_400_000;

export { lessonFromTargetId };

export function collectTargetIds(questions: QuestionItem[]): string[] {
  const ids = new Set<string>();
  for (const question of questions) {
    if (isCheckpointOnly(question)) continue;
    if (!isUntrackedTarget(question.targetId)) ids.add(question.targetId);
    for (const pair of question.pairs ?? []) {
      ids.add(pair.targetId);
    }
  }
  return [...ids].sort(
    (a, b) => lessonFromTargetId(a) - lessonFromTargetId(b) || (a < b ? -1 : a > b ? 1 : 0),
  );
}

export function selectNewTargetIds(
  poolTargetIds: string[],
  existingTargetIds: Set<string>,
  remaining: number,
): string[] {
  if (remaining <= 0) return [];
  const fresh: string[] = [];
  for (const id of poolTargetIds) {
    if (existingTargetIds.has(id)) continue;
    fresh.push(id);
    if (fresh.length >= remaining) break;
  }
  return fresh;
}

export function dueItemsWithQuestions(dueItems: ReviewItem[], questions: QuestionItem[], config: PracticeConfig): ReviewItem[] {
  const { eligibleQuestions } = filterExercises(
    questions,
    { ...config, mode: 'due' },
    new Set(['tts']),
    new Set(dueItems.map((item) => item.targetId)),
  );
  const asked = new Set(eligibleQuestions.map((q) => q.targetId));
  return dueItems.filter((item) => asked.has(item.targetId));
}

export function planReviewBatch<T>(
  dueItems: T[],
  poolTargetIds: string[],
  existingTargetIds: Set<string>,
  remainingNewQuota: number,
  batchSize: number,
): { batchDue: T[]; newTargetIds: string[]; remainingDue: number } {
  const batchDue = dueItems.slice(0, batchSize);
  const room = Math.min(remainingNewQuota, batchSize - batchDue.length);
  return {
    batchDue,
    newTargetIds: selectNewTargetIds(poolTargetIds, existingTargetIds, room),
    remainingDue: dueItems.length - batchDue.length,
  };
}

export interface NextBatchPlanResult {
  batchDue: ReviewItem[];
  newTargetIds: string[];
  sessionTargetIds: Set<string>;
  playableCount: number;
  remainingDue: number;
  totalDueCount: number;
  hasMore: boolean;
  blockedReason?: 'no-audio' | 'no-questions';
}

export function resolveNextBatchPlan({
  allReviewItems,
  poolQuestions,
  dailyNewLimit,
  reviewBatchSize,
  now,
  availableAudioKeys,
  config,
}: {
  allReviewItems: ReviewItem[];
  poolQuestions: QuestionItem[];
  dailyNewLimit: number;
  reviewBatchSize: number;
  now: Date;
  availableAudioKeys: Set<string>;
  config?: PracticeConfig;
}): NextBatchPlanResult {
  const startTodayIso = startOfLocalDay(now).toISOString();
  const newLoadedToday = allReviewItems.filter((item) => item.createdAt >= startTodayIso).length;
  const remainingNewQuota = Math.max(0, dailyNewLimit - newLoadedToday);

  const maxLearnedLesson = Math.max(
    0,
    ...allReviewItems.map((item) => item.lesson),
    ...(config?.maxLearnedLesson ? [config.maxLearnedLesson] : poolQuestions.map((item) => item.lesson)),
    ...(config?.lessons ?? []),
  );
  const batchConfig: PracticeConfig = {
    mode: 'due',
    lessons:
      config?.lessons && config.lessons.length > 0
        ? config.lessons
        : [...new Set(poolQuestions.map((item) => item.lesson))],
    maxLearnedLesson,
    selectedTypes: config?.selectedTypes ?? ['mc', 'matching', 'cloze', 'reorder', 'listening'],
    questionCount: reviewBatchSize,
  };

  const allDueItems = dueItemsWithQuestions(
    allReviewItems
      .filter((item) => item.dueAt.getTime() <= now.getTime())
      .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime()),
    poolQuestions,
    batchConfig,
  );

  const existingTargetIds = new Set(allReviewItems.map((item) => item.targetId));
  const poolTargetIds = collectTargetIds(poolQuestions);

  const plan = planReviewBatch(
    allDueItems,
    poolTargetIds,
    existingTargetIds,
    remainingNewQuota,
    reviewBatchSize,
  );

  const sessionTargetIds = new Set([
    ...plan.batchDue.map((item) => item.targetId),
    ...plan.newTargetIds,
  ]);

  if (sessionTargetIds.size === 0) {
    return {
      batchDue: [],
      newTargetIds: [],
      sessionTargetIds,
      playableCount: 0,
      remainingDue: 0,
      totalDueCount: 0,
      hasMore: false,
    };
  }

  const { questions: playableQuestions, excludedAudioCount } = buildSession(
    poolQuestions,
    { ...batchConfig, questionCount: sessionTargetIds.size },
    availableAudioKeys,
    sessionTargetIds,
  );

  let blockedReason: 'no-audio' | 'no-questions' | undefined;
  if (playableQuestions.length === 0) {
    if (excludedAudioCount > 0 && availableAudioKeys.size === 0) {
      blockedReason = 'no-audio';
    } else {
      blockedReason = 'no-questions';
    }
  }

  return {
    batchDue: plan.batchDue,
    newTargetIds: plan.newTargetIds,
    sessionTargetIds,
    playableCount: playableQuestions.length,
    remainingDue: plan.remainingDue,
    totalDueCount: allDueItems.length,
    hasMore: playableQuestions.length > 0,
    blockedReason,
  };
}

export function describeSessionLine(sessionCount: number, totalCount: number, minutes: number | null): string {
  return [
    sessionCount < totalCount ? `Ôn ${sessionCount} trong ${totalCount} mục` : null,
    minutes === null ? null : `khoảng ${minutes} phút`,
  ].filter(Boolean).join(' · ');
}

export function withDeclaredLessons(learnedLessons: number[], learnedThroughLesson: number): number[] {
  const all = new Set(learnedLessons);
  for (let lesson = 1; lesson <= learnedThroughLesson; lesson++) all.add(lesson);
  return [...all].sort((a, b) => a - b);
}

export function countByTargetType(targetIds: string[]): Record<TargetType, number> {
  const counts: Record<TargetType, number> = {
    vocab: 0,
    grammar: 0,
    kanji: 0,
    particle: 0,
    listening: 0,
  };
  for (const id of targetIds) {
    counts[targetTypeFromId(id)] += 1;
  }
  return counts;
}

export function overdueDays(dueAt: Date, now: Date): number {
  const diff = startOfLocalDay(now).getTime() - startOfLocalDay(dueAt).getTime();
  return diff <= 0 ? 0 : Math.round(diff / DAY_MS);
}

export function describeNextReviews(dueDates: Date[], now: Date, maxGroups = 3): string {
  const today = startOfLocalDay(now).getTime();
  const byOffset = new Map<number, number>();
  const dueNow = dueDates.filter((due) => due.getTime() <= now.getTime()).length;

  for (const due of dueDates) {
    if (due.getTime() <= now.getTime()) continue;
    const offset = Math.max(0, Math.round((startOfLocalDay(due).getTime() - today) / DAY_MS));
    byOffset.set(offset, (byOffset.get(offset) ?? 0) + 1);
  }

  const groups = [...byOffset.entries()].sort((a, b) => a[0] - b[0]).map(([offset, count]) => {
    const when = offset === 0 ? 'lát nữa' : offset === 1 ? 'ngày mai' : `sau ${offset} ngày`;
    return `${count} mục ${when}`;
  });
  if (dueNow > 0) groups.unshift(`${dueNow} mục đến hạn`);
  return groups.slice(0, maxGroups).join(', ');
}

export function buildTargetLabels(questions: QuestionItem[]): Map<string, TargetLabel> {
  const best = new Map<string, { score: number; label: TargetLabel }>();

  const put = (targetId: string, score: number, label: TargetLabel): void => {
    const current = best.get(targetId);
    if (!current || score > current.score) {
      best.set(targetId, { score, label });
    }
  };

  const answerText = (question: QuestionItem): string =>
    Array.isArray(question.answer) ? question.answer.join(' ') : question.answer;

  for (const question of questions) {
    if (question.pairs && question.pairs.length > 0) {
      for (const pair of question.pairs) {
        put(pair.targetId, 3, { jp: pair.jp, vi: pair.vi });
      }
      continue;
    }

    switch (question.type) {
      case 'mc':
        if (question.id.startsWith('mc-mean-')) {
          put(question.targetId, 3, { jp: question.prompt, vi: answerText(question) });
        } else {
          put(question.targetId, 0, { jp: question.prompt, vi: '' });
        }
        break;
      case 'cloze':
        put(question.targetId, 1, isConjugation(question)
          ? { jp: question.explanationJp ?? answerText(question), vi: question.explanationVi ?? '' }
          : { jp: answerText(question), vi: 'Trợ từ' });
        break;
      case 'reorder':
      case 'listening':
        put(question.targetId, 2, {
          jp: question.explanationJp ?? question.prompt,
          vi: question.explanationVi ?? '',
        });
        break;
      default:
        break;
    }
  }

  const labels = new Map<string, TargetLabel>();
  for (const [targetId, entry] of best) {
    labels.set(targetId, entry.label);
  }
  return labels;
}

export type ReviewSyncNotice =
  | {
      kind: 'anonymous';
      count: number;
      text: string;
      actionText: string;
      actionHref: string;
    }
  | {
      kind: 'pending';
      count: number;
      text: string;
    };

export function resolveReviewSyncNotice({
  pendingSyncCount,
  isOnline,
  isConfigured,
  isLoggedIn,
}: {
  pendingSyncCount: number;
  isOnline: boolean;
  isConfigured: boolean;
  isLoggedIn: boolean;
}): ReviewSyncNotice | null {
  if (!Number.isFinite(pendingSyncCount) || pendingSyncCount <= 0 || !isOnline) {
    return null;
  }
  if (!isConfigured) {
    return null;
  }
  if (!isLoggedIn) {
    return {
      kind: 'anonymous',
      count: pendingSyncCount,
      text: `${pendingSyncCount} kết quả lưu trên máy; `,
      actionText: 'đăng nhập để đồng bộ',
      actionHref: '/ca-nhan',
    };
  }
  return {
    kind: 'pending',
    count: pendingSyncCount,
    text: `${pendingSyncCount} kết quả ôn đang chờ đồng bộ lên máy chủ.`,
  };
}

export function hasActiveReviewDraft(
  draft: { currentIndex: number; questions: unknown[] } | null | undefined,
): boolean {
  return Boolean(
    draft &&
      Array.isArray(draft.questions) &&
      draft.questions.length > 0 &&
      draft.currentIndex < draft.questions.length,
  );
}

export interface ReviewStartActionConfig {
  hasActiveDraft: boolean;
  buttonVariant: 'default' | 'outline';
  requiresConfirmation: boolean;
}

export function resolveReviewStartAction(hasActiveDraft: boolean): ReviewStartActionConfig {
  return {
    hasActiveDraft,
    buttonVariant: hasActiveDraft ? 'outline' : 'default',
    requiresConfirmation: hasActiveDraft,
  };
}

export function formatDraftOverwriteWarning(
  info: Parameters<typeof describePracticeDraft>[0] | null,
  action = 'Bắt đầu mới',
): string {
  return info
    ? `${describePracticeDraft(info)}. ${action} sẽ xóa phiên này.`
    : `${action} sẽ xóa phiên đang dở.`;
}

