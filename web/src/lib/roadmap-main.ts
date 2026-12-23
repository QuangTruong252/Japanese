import { DEFAULT_SETTINGS } from './roadmap-contract.ts';
import { estimateReviewMinutes } from './review-estimate.ts';
import type {
  Day, DayTemplate, Enrollment, Evidence, Milestone, Phase, PhaseId, Snapshot, Status, SettingsChanges, Work,
} from './roadmap-contract.ts';
import type { SettingsDraft } from '../components/roadmap/Provider.tsx';

// ---- Ngày: chỉ tính trên mã YYYY-MM-DD, không đi qua múi giờ thiết bị ----

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function toUtc(day: Day): number | null {
  const m = DAY_RE.exec(day);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? t : null;
}

export const isDay = (day: string): boolean => toUtc(day) !== null;

export function addDays(day: Day, n: number): Day {
  const t = toUtc(day);
  if (t === null) throw new Error('Ngày không hợp lệ: ' + day);
  return new Date(t + n * 86400000).toISOString().slice(0, 10);
}

export function daysBetween(from: Day, to: Day): number {
  const a = toUtc(from);
  const b = toUtc(to);
  if (a === null || b === null) throw new Error('Ngày không hợp lệ');
  return Math.round((b - a) / 86400000);
}

/** 0 = thứ Hai … 6 = Chủ nhật. */
export function weekdayIndex(day: Day): number {
  const t = toUtc(day);
  if (t === null) throw new Error('Ngày không hợp lệ: ' + day);
  return (new Date(t).getUTCDay() + 6) % 7;
}

export const isMonday = (day: Day): boolean => isDay(day) && weekdayIndex(day) === 0;
export const WEEKDAY_SHORT = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;
export const WEEKDAY_LONG = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'] as const;

export const formatDay = (day: Day): string => day.slice(8, 10) + '/' + day.slice(5, 7) + '/' + day.slice(0, 4);
export const formatDM = (day: Day): string => day.slice(8, 10) + '/' + day.slice(5, 7);

/** "04–10/01", hoặc "28/12–03/01" khi tuần qua tháng. */
export function weekRange(start: Day, end: Day): string {
  return start.slice(5, 7) === end.slice(5, 7)
    ? start.slice(8, 10) + '\u2060–\u2060' + formatDM(end)
    : formatDM(start) + '\u2060–\u2060' + formatDM(end);
}

/** Ngày kết thúc dự kiến khi bắt đầu ở `start` và chạy đủ `weeks` tuần. */
export const projectedEnd = (start: Day, weeks: number): Day => addDays(start, weeks * 7 - 1);

/** Dương = lịch kết thúc trước ngày thi (dư ngày), âm = thiếu ngày. */
export const examSlack = (start: Day, exam: Day, weeks: number): number =>
  daysBetween(projectedEnd(start, weeks), exam);

/** Giữ "Bài 13" và "13–25" khỏi bị tách dòng giữa số và chữ đi kèm. */
export function noBreak(text: string): string {
  return text
    .replace(/(\d)\s*[–-]\s*(\d)/g, '$1\u2060–\u2060$2')
    .replace(/(Bài|Tuần|phút)\s+(?=\d)/gi, '$1\u00a0')
    .replace(/(\d)\s+(phút|mục|việc|từ)(?![\p{L}])/gu, '$1\u00a0$2');
}

// ---- Chặng ----

/** Tên và phạm vi theo bản G1 đã duyệt; tách hai dòng, không ghép chung. */
export const PHASE_COPY: Record<PhaseId, { title: string; scope: string; art: 'lesson' | 'grammar' | 'listening' | 'practice' }> = {
  n5: { title: 'Hoàn thành N5', scope: 'Bài 13–25', art: 'lesson' },
  n4a: { title: 'N4 phần 1', scope: 'Bài 26–38', art: 'grammar' },
  n4b: { title: 'N4 phần 2', scope: 'Bài 39–50', art: 'listening' },
  practice: { title: 'Luyện đề', scope: '1–2 đề mỗi tuần', art: 'practice' },
};

export const phaseOfWeek = (phases: readonly Phase[], week: number): Phase | null =>
  phases.find(p => week >= p.weeks[0] && week <= p.weeks[1]) ?? null;

export const phaseWeeksLabel = (phase: Phase): string => 'Tuần ' + phase.weeks[0] + '–' + phase.weeks[1];

/** Mốc nằm trong chặng; kỳ thi chính là đích cuối bản đồ nên không lặp trong chặng. */
export const phaseMilestones = (phase: Phase, milestones: readonly Milestone[]): Milestone[] =>
  milestones.filter(m => m.id !== 'exam' && m.week >= phase.weeks[0] && m.week <= phase.weeks[1])
    .sort((a, b) => a.date.localeCompare(b.date));

export const milestoneLabel = (m: Milestone): string => m.id.startsWith('mock') ? 'Thi thử ' + m.level : m.name;

export const totalWeeks = (phases: readonly Phase[]): number => phases[phases.length - 1].weeks[1];

/** Giá trị nhớ khi người học thu gọn, để khác với "chưa từng chọn". */
export const PHASE_COLLAPSED = 'none';

/** Chặng mở sẵn: đã nhớ, rồi chặng hiện tại, rồi chặng đầu (chưa bắt đầu hoặc chưa tham gia). */
export function initialPhase(stored: string | null, current: PhaseId | null, phases: readonly Phase[]): PhaseId | null {
  if (stored === PHASE_COLLAPSED) return null;
  return phases.find(p => p.id === stored)?.id ?? current ?? phases[0].id;
}

// ---- Việc trong ngày ----

const left = (work: Work): number =>
  Math.max(0, work.targetIds.filter(id => !work.completedIds.includes(id) && !work.exemptIds.includes(id)).length);

/** ceil(phút × còn lại / được giao). Việc không có mục tiêu giữ nguyên dự toán đến khi xác nhận. */
export function remainingMinutes(work: Work): number {
  if (work.status === 'done' || work.status === 'skipped') return 0;
  if (!work.targetIds.length || work.mode === 'manual' || work.mode === 'checklist' || work.mode === 'mock') {
    return work.minutes;
  }
  // Ôn thẻ co theo số thẻ thật; khung của ngày chỉ là trần, không phải thời lượng.
  if (work.mode === 'due') return Math.min(work.minutes, dueMinutes(left(work)));
  return Math.ceil(work.minutes * left(work) / work.targetIds.length);
}

/** Số thẻ còn lại của việc. */
export const cardsLeft = left;
/** Phút ước cho `count` thẻ đến hạn: cùng bảng giây với /on-tap (thẻ chọn nghĩa), không có hằng số riêng. */
const dueMinutes = (count: number): number =>
  estimateReviewMinutes(Array.from({ length: count }, (_, i) => ({ type: 'mc' as const, targetId: String(i) })));

/** "7/15" khi việc có mục tiêu; ngược lại null (không dựng tiến độ giả). */
export function progressText(work: Work): string | null {
  if (!work.targetIds.length || work.mode === 'manual' || work.mode === 'checklist' || work.mode === 'mock') return null;
  const done = work.targetIds.length - left(work);
  return done + '/' + work.targetIds.length;
}

export const LAUNCH_MODES: readonly Work['mode'][] = ['due', 'vocab', 'linked'];
export const launchable = (work: Work): boolean => LAUNCH_MODES.includes(work.mode);

const settled = (s: Status) => s === 'done' || s === 'skipped';

/** Việc phụ thuộc chưa xong thì chưa bắt đầu được; trả tên việc cần xong trước. */
export function waitingFor(work: Work, all: readonly Work[]): Work | null {
  for (const id of work.dependsOn) {
    const dep = all.find(w => w.id === id);
    if (dep && !settled(dep.status)) return dep;
  }
  return null;
}

export type TodayView =
  | { kind: 'none' }
  | { kind: 'before'; days: number }
  | { kind: 'ended' }
  | { kind: 'paused' }
  | { kind: 'rest' }
  | { kind: 'unplanned' }
  | { kind: 'resume'; work: Work; minutes: number }
  | { kind: 'next'; work: Work; minutes: number }
  | { kind: 'attention'; blocked: Work[]; unplaced: number }
  | { kind: 'moved'; count: number }
  | { kind: 'done' };

/**
 * Trạng thái khối Hôm nay. CTA theo thứ tự: việc đang dở, việc bắt buộc đầu tiên đủ điều kiện, sau cùng mới là
 * "cần xử lý". Không dùng số mục ôn để kết luận cả ngày xong.
 */
export function todayView(input: {
  enrollment: Enrollment | null; snapshot: Snapshot | null; today: Day; template: DayTemplate | null;
  /** Việc bắt buộc của chính hôm nay đang chờ xếp (History.unplaced theo ngày gốc). */
  unplacedToday?: number;
}): TodayView {
  const { enrollment, snapshot, today, template } = input;
  const waiting = input.unplacedToday ?? 0;
  if (!enrollment) return { kind: 'none' };
  if (enrollment.state === 'ended' || today > enrollment.exam) return { kind: 'ended' };
  if (today < enrollment.start) return { kind: 'before', days: daysBetween(today, enrollment.start) };
  if (enrollment.state === 'paused') return { kind: 'paused' };
  const works = snapshot?.work ?? [];
  if (template?.rest && !works.some(w => w.required) && !waiting) return { kind: 'rest' };
  if (!snapshot && !waiting) return { kind: 'unplanned' };
  const active = works.find(w => w.status === 'active');
  if (active) return { kind: 'resume', work: active, minutes: remainingMinutes(active) };
  const next = works.find(w => w.required && w.status === 'pending' && !waitingFor(w, works));
  if (next) return { kind: 'next', work: next, minutes: remainingMinutes(next) };
  const open = works.filter(w => w.required && (w.status === 'pending' || w.status === 'blocked'));
  if (open.length || waiting) return { kind: 'attention', blocked: open, unplaced: waiting };
  const moved = works.filter(w => w.required && w.status === 'deferred').length;
  return moved ? { kind: 'moved', count: moved } : { kind: 'done' };
}

/** Tiến độ ngày chỉ đếm việc bắt buộc còn thuộc ngày này (bỏ việc đã dời). */
export function dayProgress(works: readonly Work[]): { done: number; total: number } {
  const own = works.filter(w => w.required && w.status !== 'deferred');
  return { done: own.filter(w => w.status === 'done').length, total: own.length };
}

/** Hàng hiển thị khi thu gọn: giữ việc chính và việc đang dở luôn thấy, còn lại theo thứ tự ngày. */
export function visibleWork(works: readonly Work[], mainId: string | null, limit: number, expanded: boolean): Work[] {
  if (expanded || works.length <= limit) return [...works];
  const keep = new Set(works.filter(w => w.id === mainId || w.status === 'active').map(w => w.id));
  for (const w of works) if (keep.size < limit) keep.add(w.id);
  return works.filter(w => keep.has(w.id));
}

// ---- Dòng việc cho lịch tuần/ngày ----

export type DayRow = {
  key: string; title: string; minutes: number; required: boolean; status: Status | null;
  progress: string | null; workId: string | null; reason: string | null;
};

/** Ngày đã giao dùng việc thật; ngày chưa giao chỉ xem trước mẫu, không có ID để mở. */
export function dayRows(template: DayTemplate, snapshot: Snapshot | null): DayRow[] {
  if (!snapshot) {
    return template.tasks.map(t => ({
      key: t.id, title: t.title, minutes: t.minutes, required: t.required, status: null,
      progress: null, workId: null, reason: null,
    }));
  }
  const order = new Map(snapshot.daily.workIds.map((id, i) => [id, i]));
  return [...snapshot.work]
    .sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9))
    .map(w => ({
      key: w.id, title: w.title, minutes: w.minutes, required: w.required, status: w.status,
      progress: progressText(w), workId: w.id, reason: w.reason ?? null,
    }));
}

export type DayContent = 'rest' | 'waiting' | 'empty' | 'list';

/**
 * Nghỉ chỉ khi mẫu báo nghỉ. Snapshot không còn việc nhưng có phần chờ xếp là "waiting", không phải nghỉ;
 * không có gì cả là "empty".
 */
export function dayContent(template: DayTemplate, rows: readonly DayRow[], waiting: number): DayContent {
  const required = rows.some(r => r.required && r.status !== 'deferred');
  if (required) return 'list';
  if (waiting > 0) return 'waiting';
  if (template.rest) return 'rest';
  return rows.length ? 'list' : 'empty';
}

export function dayTotals(rows: readonly DayRow[]): { required: number; minutes: number } {
  const own = rows.filter(r => r.required && r.status !== 'deferred');
  return { required: own.length, minutes: own.reduce((sum, r) => sum + r.minutes, 0) };
}

export type DayTense = 'past' | 'today' | 'future' | 'preview';

/** Không có lần tham gia thì mọi ngày chỉ là xem trước. */
export function dayTense(day: Day, today: Day | null): DayTense {
  if (!today) return 'preview';
  return day < today ? 'past' : day === today ? 'today' : 'future';
}

/** Ngày quá khứ còn việc bắt buộc chưa xong để mở lối xếp bù. */
export const hasOpenWork = (rows: readonly DayRow[]): boolean =>
  rows.some(r => r.required && (r.status === 'pending' || r.status === 'active' || r.status === 'blocked'));

export const STATUS_LABEL: Record<Status, string> = {
  pending: 'Chưa làm', active: 'Đang làm', done: 'Đã xong', deferred: 'Đã dời', skipped: 'Đã bỏ qua', blocked: 'Cần xử lý',
};

// ---- Cấu hình ----

export const SETTING_CHOICES = {
  dailyWordCap: [10, 15, 20, 25],
  weekdayMinutes: [30, 45, 60, 90],
  saturdayMinutes: [60, 90, 120, 150],
} as const;
export type SettingKey = keyof typeof SETTING_CHOICES;

/** Giá trị đang có ngoài danh sách (dữ liệu cũ) vẫn phải chọn được, nên được chèn vào. */
export function choicesFor(key: SettingKey, current: number): number[] {
  const base: number[] = [...SETTING_CHOICES[key]];
  return base.includes(current) ? base : [...base, current].sort((a, b) => a - b);
}

export const defaultDraft = (start: Day): SettingsDraft => ({ ...DEFAULT_SETTINGS, start, state: 'active' });

export const draftFromEnrollment = (e: Enrollment): SettingsDraft => ({
  dailyWordCap: e.dailyWordCap, weekdayMinutes: e.weekdayMinutes, saturdayMinutes: e.saturdayMinutes,
  start: e.start, state: e.state === 'paused' ? 'paused' : 'active',
});

/** Chỉ các trường thật sự đổi; start chỉ đọc sau đăng ký nên không bao giờ nằm trong đây. */
export function changedSettings(e: Enrollment, draft: SettingsDraft): SettingsChanges {
  const out: SettingsChanges = {};
  if (draft.dailyWordCap !== e.dailyWordCap) out.dailyWordCap = draft.dailyWordCap;
  if (draft.weekdayMinutes !== e.weekdayMinutes) out.weekdayMinutes = draft.weekdayMinutes;
  if (draft.saturdayMinutes !== e.saturdayMinutes) out.saturdayMinutes = draft.saturdayMinutes;
  if (e.state !== 'ended' && draft.state !== (e.state === 'paused' ? 'paused' : 'active')) out.state = draft.state;
  return out;
}

export type DraftErrors = Partial<Record<'start' | SettingKey, string>>;

export function draftErrors(draft: SettingsDraft, enrolled: boolean): DraftErrors {
  const errors: DraftErrors = {};
  if (!enrolled) {
    if (!isDay(draft.start)) errors.start = 'Chọn ngày hợp lệ';
    else if (!isMonday(draft.start)) errors.start = 'Chọn một ngày thứ Hai';
  }
  for (const key of Object.keys(SETTING_CHOICES) as SettingKey[]) {
    if (!Number.isInteger(draft[key]) || draft[key] <= 0) errors[key] = 'Chọn một giá trị';
  }
  return errors;
}

// ---- Đăng ký ----

export type EnrollJoin =
  | { mode: 'fresh' }
  | { mode: 'current'; joinedOn: Day; learnedThroughLesson: number };

export type EnrollCheck = {
  /** Lịch gốc đã bắt đầu, nên có lựa chọn vào giữa kỳ. */
  midTerm: boolean;
  /** Ngày dịch của lịch khi bắt đầu ở ngày đã chọn. */
  shift: number;
  /** Dương = dư ngày so với ngày thi, âm = thiếu. */
  slack: number;
  /** Lịch dịch kết thúc đúng ngày thi. */
  fits: boolean;
  /** Ngày bắt đầu đã chọn nằm trước hôm nay: học từ đầu không kích hoạt được lịch đã qua. */
  past: boolean;
  /** Tuần của lịch gốc chứa hôm nay (chỉ khi vào giữa kỳ). */
  currentWeek: number | null;
};

export function enrollCheck(input: {
  planStart: Day; exam: Day; weeks: number; draftStart: Day; today: Day;
  weekRanges: readonly { week: number; start: Day; end: Day }[];
}): EnrollCheck {
  const { planStart, exam, weeks, draftStart, today, weekRanges } = input;
  const slack = examSlack(draftStart, exam, weeks);
  const midTerm = today > planStart;
  const cur = midTerm ? weekRanges.find(w => today >= w.start && today <= w.end) : undefined;
  return {
    midTerm, shift: daysBetween(planStart, draftStart), slack, fits: slack === 0, past: draftStart < today,
    currentWeek: cur?.week ?? null,
  };
}

/** Xem thử phải theo ngày đã chọn, không theo ngày gốc của mẫu. */
export function shiftTemplate(template: DayTemplate, shift: number): DayTemplate {
  return { ...template, day: addDays(template.day, shift) };
}

/**
 * Xác nhận được khi lịch dịch khớp ngày thi và chưa bắt đầu trong quá khứ, hoặc khi giữ lịch gốc và vào giữa kỳ
 * (lúc đó ngày vào là hôm nay).
 */
export const canEnroll = (check: EnrollCheck, join: EnrollJoin): boolean =>
  join.mode === 'current' ? check.midTerm && check.currentWeek !== null : check.fits && !check.past;

// ---- Chi tiết việc (?work=) ----

export type WorkAccess =
  | { ok: true; action: 'start' | 'resume' | 'confirm' | 'undo' | 'none' }
  | { ok: false; reason: string };

/**
 * Link ?work= chỉ cho hành động khi đúng lần tham gia, đang hoạt động và trạng thái hợp lệ. Ngày tương lai chỉ xem;
 * việc chưa làm của ngày đã qua được bắt đầu (học muộn); việc đang dở của ngày đã qua tiếp tục được nếu còn nháp hợp lệ. Trả lý do ngắn để chi tiết báo thay vì tự ghi.
 */
export function workAccess(input: {
  work: Work | null; enrollment: Enrollment | null; today: Day; latestManual: Evidence | null;
  /** Việc `active` của ngày trước còn nháp hợp lệ (cùng điều kiện với thẻ Tiếp tục ở Hôm nay); do bên gọi tính. */
  resumable?: boolean;
}): WorkAccess {
  const { work, enrollment, today, latestManual } = input;
  if (!work) return { ok: false, reason: 'Không tìm thấy việc này.' };
  if (!enrollment || work.enrollmentId !== enrollment.id) return { ok: false, reason: 'Việc này thuộc lộ trình khác.' };
  if (enrollment.state !== 'active') return { ok: true, action: 'none' };
  // Ngoài kỳ (trước ngày bắt đầu hoặc sau ngày thi) chỉ xem, kể cả khi việc còn pending.
  if (today < enrollment.start || today > enrollment.exam || work.day > enrollment.exam) return { ok: true, action: 'none' };
  if (work.day !== today) {
    if (work.day > today) return { ok: true, action: 'none' };
    // Việc của ngày đã qua mà chưa làm vẫn học được ngay; bằng chứng ghi vào việc gốc như phiên hoàn tất muộn.
    if (work.status === 'pending' && launchable(work)) return { ok: true, action: 'start' };
    return { ok: true, action: input.resumable && work.status === 'active' && launchable(work) ? 'resume' : 'none' };
  }
  if (work.status === 'blocked' || work.status === 'deferred' || work.status === 'skipped') return { ok: true, action: 'none' };
  if (work.status === 'done') {
    return { ok: true, action: work.mode === 'manual' && latestManual ? 'undo' : 'none' };
  }
  if (launchable(work)) return { ok: true, action: work.status === 'active' ? 'resume' : 'start' };
  return { ok: true, action: 'confirm' };
}

/** Bằng chứng xác nhận tay mới nhất chưa bị đảo, để hoàn tác đúng bản ghi. */
export function latestManualEvidence(evidence: readonly Evidence[], workId: string): Evidence | null {
  const mine = evidence.filter(e => e.workId === workId);
  const reversed = new Set(mine.map(e => e.reverses).filter((id): id is string => !!id));
  const live = mine.filter(e => e.source === 'manual' && !reversed.has(e.id));
  return live.length ? live[live.length - 1] : null;
}

// ---- Địa chỉ dự kiến; I quyết định route thật ----

export const ROUTES = {
  map: '/lo-trinh',
  enroll: '/lo-trinh/bat-dau',
  settings: '/lo-trinh/cau-hinh',
  today: '/',
  week: (week: number, day?: Day) => '/lo-trinh?tuan=' + week + (day ? '&ngay=' + day : ''),
  work: (id: string) => '/lo-trinh?work=' + encodeURIComponent(id),
} as const;

/**
 * Dòng "Ôn thêm": số thẻ đến hạn vượt lô đã giao, tách khỏi mẫu số của ngày. Chỉ thành lối vào ôn tự do khi lô
 * đã giao xong, vì mở sớm sẽ chọn lại chính các thẻ còn dở trong lô.
 */
export function extraReview(works: readonly Work[], outstanding: number, href?: string) {
  const batchDone = works.every(w => w.mode !== 'due' || w.status === 'done');
  return { count: Math.max(0, outstanding), href: batchDone ? href : undefined };
}

/** Bản thử chạy theo đồng hồ cố định của tình huống; giờ máy sẽ làm ngày thử không bao giờ khớp "hôm nay". */
export const clockFor = (preview: boolean, now: string) => (): Date => preview ? new Date(now) : new Date();
