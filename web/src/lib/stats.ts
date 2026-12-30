import type { PracticeSession, ReviewItem, TargetType } from '@/types';


export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function localDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDayShort(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${d}/${m}`;
}

const sessionDayKey = (session: PracticeSession): string =>
  localDayKey(new Date(session.createdAt));

export interface StreakResult {
  days: number;
  truncated: boolean;
}

export function currentStreak(sessions: PracticeSession[], now: Date): StreakResult {
  if (sessions.length === 0) return { days: 0, truncated: false };

  const days = new Set(sessions.map(sessionDayKey));
  const cursor = startOfLocalDay(now);

  if (!days.has(localDayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let count = 0;
  while (days.has(localDayKey(cursor))) {
    count++;
    cursor.setDate(cursor.getDate() - 1);
  }

  const oldest = [...days].sort()[0]!;
  const truncated = count > 0 && oldest === localDayKey(new Date(cursor.getTime() + 86400000));

  return { days: count, truncated };
}

export function secondsOnDay(sessions: PracticeSession[], day: Date): number {
  const key = localDayKey(day);
  return sessions
    .filter((s) => sessionDayKey(s) === key)
    .reduce((sum, s) => sum + (s.durationSeconds || 0), 0);
}

export function sessionCountOnDay(sessions: PracticeSession[], day: Date): number {
  const key = localDayKey(day);
  return sessions.filter((s) => sessionDayKey(s) === key).length;
}

export function hasStudiedOnDay(sessions: PracticeSession[], day: Date): boolean {
  return sessionCountOnDay(sessions, day) > 0;
}

export function minutesOnDay(sessions: PracticeSession[], day: Date): number {
  return Math.round(secondsOnDay(sessions, day) / 60);
}

export function formatStudyTimeToday(seconds: number): string {
  if (seconds > 0 && seconds < 60) {
    return 'Dưới 1 phút';
  }
  return `${Math.round(seconds / 60)} phút`;
}

export type SyncBadgeState = 'synced' | 'pending' | 'syncing' | 'offline' | 'unconfigured';

export interface SyncBadgeResolution {
  state: SyncBadgeState;
  label: string;
}

export function resolveSyncBadgeState({
  pendingCount,
  isLoggedIn,
  engineState = 'offline',
}: {
  pendingCount: number;
  isLoggedIn: boolean;
  engineState?: SyncBadgeState;
}): SyncBadgeResolution {
  if (!isLoggedIn) {
    return { state: 'offline', label: 'Chỉ lưu trên máy' };
  }
  if (engineState === 'syncing') {
    return { state: 'syncing', label: 'Đang đồng bộ…' };
  }
  if (pendingCount > 0) {
    return { state: 'pending', label: `Chờ đồng bộ (${pendingCount})` };
  }
  if (engineState === 'synced') {
    return { state: 'synced', label: 'Đã đồng bộ' };
  }
  if (engineState === 'unconfigured') {
    return { state: 'unconfigured', label: 'Đã lưu trên máy' };
  }
  return { state: 'offline', label: 'Ngoại tuyến — đã lưu trên máy' };
}


export function accuracyOverDays(
  sessions: PracticeSession[],
  days: number,
  now: Date,
): number | null {
  const cutoff = startOfLocalDay(now);
  cutoff.setDate(cutoff.getDate() - (days - 1));

  const inWindow = sessions.filter((s) => new Date(s.createdAt) >= cutoff);
  const total = inWindow.reduce((sum, s) => sum + s.totalQuestions, 0);
  if (total === 0) return null;

  const correct = inWindow.reduce((sum, s) => sum + s.correctCount, 0);
  return Math.round((correct / total) * 100);
}

export function countLearnedByLesson(targetIds: string[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const id of targetIds) {
    const m = /^vocab-(\d{2})-\d{2}$/.exec(id);
    if (!m) continue;
    const lesson = Number(m[1]);
    counts.set(lesson, (counts.get(lesson) ?? 0) + 1);
  }
  return counts;
}

export function pickActiveLesson(
  summaries: { number: number; vocabCount: number }[],
  learnedByLesson: Map<number, number>,
  learnedThroughLesson = 0,
): number {
  const candidates = summaries.filter((s) => s.number > learnedThroughLesson);
  const isDone = (s: { number: number; vocabCount: number }) =>
    s.vocabCount > 0 && (learnedByLesson.get(s.number) ?? 0) >= s.vocabCount;
  const inProgress = candidates.find((s) => !isDone(s) && (learnedByLesson.get(s.number) ?? 0) > 0);
  const notDone = candidates.find((s) => !isDone(s));
  return (inProgress ?? notDone ?? summaries[summaries.length - 1])?.number ?? 1;
}

export function secondsPerQuestion(
  sessions: { durationSeconds: number; totalQuestions: number }[],
): number | null {
  let seconds = 0;
  let questions = 0;
  for (const s of sessions) {
    if (s.totalQuestions <= 0) continue;
    seconds += s.durationSeconds;
    questions += s.totalQuestions;
  }
  return questions > 0 ? seconds / questions : null;
}

export interface DayValue {
  date: Date;
  dayKey: string;
  label: string;
  value: number;
  hasData: boolean;
  totalQuestions?: number;
  correctCount?: number;
  sessionCount?: number;
}

export function dailyMinutes(sessions: PracticeSession[], days: number, now: Date): DayValue[] {
  const results: DayValue[] = [];
  const startDay = startOfLocalDay(now);
  startDay.setDate(startDay.getDate() - (days - 1));

  for (let i = 0; i < days; i++) {
    const current = new Date(startDay);
    current.setDate(startDay.getDate() + i);
    const key = localDayKey(current);

    const daySessions = sessions.filter((s) => sessionDayKey(s) === key);
    const totalSecs = daySessions.reduce((sum, s) => sum + (s.durationSeconds || 0), 0);
    const mins = Math.round(totalSecs / 60);

    results.push({
      date: current,
      dayKey: key,
      label: formatDayShort(current),
      value: mins,
      hasData: daySessions.length > 0,
      sessionCount: daySessions.length,
    });
  }

  return results;
}

export function dailyAccuracy(sessions: PracticeSession[], days: number, now: Date): DayValue[] {
  const results: DayValue[] = [];
  const startDay = startOfLocalDay(now);
  startDay.setDate(startDay.getDate() - (days - 1));

  for (let i = 0; i < days; i++) {
    const current = new Date(startDay);
    current.setDate(startDay.getDate() + i);
    const key = localDayKey(current);

    const daySessions = sessions.filter((s) => sessionDayKey(s) === key);
    const totalQ = daySessions.reduce((sum, s) => sum + s.totalQuestions, 0);
    const correctQ = daySessions.reduce((sum, s) => sum + s.correctCount, 0);

    const acc = totalQ > 0 ? Math.round((correctQ / totalQ) * 100) : 0;

    results.push({
      date: current,
      dayKey: key,
      label: formatDayShort(current),
      value: acc,
      hasData: totalQ > 0,
      totalQuestions: totalQ,
      correctCount: correctQ,
      sessionCount: daySessions.length,
    });
  }

  return results;
}

export function targetsByType(items: ReviewItem[]): Record<TargetType, number> {
  const counts: Record<TargetType, number> = {
    vocab: 0,
    grammar: 0,
    kanji: 0,
    particle: 0,
    listening: 0,
  };

  for (const item of items) {
    if (item.targetType && counts[item.targetType] !== undefined) {
      counts[item.targetType]++;
    }
  }

  return counts;
}

export interface HeatmapDay {
  date: Date;
  dayKey: string;
  label: string;
  minutes: number;
  sessionCount: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface HeatmapWeek {
  days: HeatmapDay[];
}

export function activityHeatmap(
  sessions: PracticeSession[],
  weeksCount: number,
  now: Date,
): HeatmapWeek[] {
  const today = startOfLocalDay(now);
  const dayOfWeek = today.getDay();
  const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;

  const endSunday = new Date(today);
  endSunday.setDate(today.getDate() + daysUntilSunday);

  const totalDays = weeksCount * 7;
  const startMonday = new Date(endSunday);
  startMonday.setDate(endSunday.getDate() - totalDays + 1);

  const sessionMap = new Map<string, PracticeSession[]>();
  for (const s of sessions) {
    const key = sessionDayKey(s);
    const list = sessionMap.get(key) || [];
    list.push(s);
    sessionMap.set(key, list);
  }

  const weeks: HeatmapWeek[] = [];
  const currentDay = new Date(startMonday);

  for (let w = 0; w < weeksCount; w++) {
    const days: HeatmapDay[] = [];
    for (let d = 0; d < 7; d++) {
      const key = localDayKey(currentDay);
      const daySessions = sessionMap.get(key) || [];

      const totalSecs = daySessions.reduce((sum, s) => sum + (s.durationSeconds || 0), 0);
      const mins = Math.round(totalSecs / 60);
      const sCount = daySessions.length;

      let level: 0 | 1 | 2 | 3 | 4 = 0;
      if (sCount > 0) {
        if (mins <= 10) level = 1;
        else if (mins <= 20) level = 2;
        else if (mins <= 35) level = 3;
        else level = 4;
      }

      days.push({
        date: new Date(currentDay),
        dayKey: key,
        label: formatDayShort(currentDay),
        minutes: mins,
        sessionCount: sCount,
        level,
      });

      currentDay.setDate(currentDay.getDate() + 1);
    }
    weeks.push({ days });
  }

  return weeks;
}

export interface StatsEmptyStateInput {
  sessionCount: number;
  reviewItemCount: number;
  learnedThroughLesson?: number;
  dueCount?: number;
  activeLessonNum?: number;
}

export type StatsEmptyStateType = 'none' | 'brand_new' | 'has_progress_no_sessions';

export interface StatsEmptyStateResult {
  isEmpty: boolean;
  type: StatsEmptyStateType;
  title: string;
  description: string;
  cta: {
    label: string;
    href: string;
    action: 'start_lesson_1' | 'review' | 'practice';
  } | null;
}

export function resolveStatsEmptyState(input: StatsEmptyStateInput): StatsEmptyStateResult {
  if (input.sessionCount > 0) {
    return {
      isEmpty: false,
      type: 'none',
      title: '',
      description: '',
      cta: null,
    };
  }

  const hasProgress =
    input.reviewItemCount > 0 || (input.learnedThroughLesson ?? 0) > 0;

  if (!hasProgress) {
    return {
      isEmpty: true,
      type: 'brand_new',
      title: 'Chưa có dữ liệu thống kê',
      description:
        'Bắt đầu bài học đầu tiên để theo dõi thời gian học, mức độ ghi nhớ và phân bố kiến thức.',
      cta: {
        label: 'Bắt đầu Bài 1',
        href: '/hoc/1',
        action: 'start_lesson_1',
      },
    };
  }

  const hasDue = (input.dueCount ?? 0) > 0;
  if (hasDue) {
    return {
      isEmpty: true,
      type: 'has_progress_no_sessions',
      title: 'Chưa có dữ liệu phiên học',
      description:
        'Thống kê được tính từ các phiên luyện tập và ôn tập. Bạn đang có mục đến hạn trong lịch ôn — hãy bắt đầu để ghi nhận số liệu.',
      cta: {
        label: 'Ôn tập',
        href: '/on-tap',
        action: 'review',
      },
    };
  }

  const lesson =
    input.activeLessonNum && input.activeLessonNum > 0 ? input.activeLessonNum : 1;
  return {
    isEmpty: true,
    type: 'has_progress_no_sessions',
    title: 'Chưa có dữ liệu phiên học',
    description:
      'Thống kê được tính từ các phiên luyện tập và ôn tập. Hãy hoàn thành phiên luyện tập để bắt đầu theo dõi thời gian học và tỷ lệ chính xác.',
    cta: {
      label: `Luyện bài ${lesson}`,
      href: `/luyen-tap/bai-tap?lessons=${lesson}`,
      action: 'practice',
    },
  };
}
