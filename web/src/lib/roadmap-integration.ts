import type {
  Calendar, PhaseId, Catalog, ChangeSet, Day, DayTemplate, Enrollment, Failure, History, Inputs, Launch, Plan, PlanWeek,
  Result, RoadmapStore, SessionDraft, Snapshot, TaskTemplate, Work,
} from './roadmap-contract.ts';
import { addDays, daysBetween, isDay, shiftTemplate } from './roadmap-main.ts';
import type { SettingsDraft } from '../components/roadmap/Provider.tsx';
import { matchDraft, resolveLaunch } from './roadmap-study.ts';

const fail = (code: Failure['code'], detail: string): Failure => ({ ok: false, code, detail });
const OPEN: readonly Work['status'][] = ['pending', 'active', 'blocked'];

/** Ngày địa phương của múi giờ cho trước (en-CA cho ra YYYY-MM-DD). Múi giờ lạ thì dùng múi giờ máy. */
export function dayInZone(now: Date, zone: string): Day {
  const parts = (timeZone?: string) => new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  try { return parts(zone); } catch { return parts(undefined); }
}

// ---- Lịch theo lần tham gia ----

/** Số ngày lịch của lần tham gia lệch so với lịch mẫu (0 khi bắt đầu đúng ngày gốc). */
export const planShift = (plan: Plan, enrollment: Enrollment | null): number =>
  enrollment ? daysBetween(plan.start, enrollment.start) : 0;

export function shiftWeek(week: PlanWeek, shift: number): PlanWeek {
  if (!shift) return week;
  return {
    ...week, start: addDays(week.start, shift), end: addDays(week.end, shift),
    days: week.days.map(d => shiftTemplate(d, shift)),
    milestones: week.milestones.map(m => ({ ...m, date: addDays(m.date, shift) })),
  };
}

/** Mẫu của một ngày trong lịch của lần tham gia, hoặc null khi ngoài lịch. */
export function templateFor(plan: Plan, shift: number, day: Day): DayTemplate | null {
  for (const week of plan.weeks) {
    const found = week.days.find(d => addDays(d.day, shift) === day);
    if (found) return shiftTemplate(found, shift);
  }
  return null;
}

export const weekOfPlan = (plan: Plan, shift: number, day: Day): PlanWeek | null => {
  const hit = plan.weeks.find(w => day >= addDays(w.start, shift) && day <= addDays(w.end, shift));
  return hit ? shiftWeek(hit, shift) : null;
};

/** Mẫu việc theo templateId (để lấy hướng dẫn và cờ ngoài app). */
export function taskOf(plan: Plan, templateId: string): TaskTemplate | null {
  for (const w of plan.weeks) for (const d of w.days) {
    const t = d.tasks.find(x => x.id === templateId);
    if (t) return t;
  }
  return null;
}

// ---- Đọc query /lo-trinh ----

export type MapQuery = { tuan?: string | null; ngay?: string | null; work?: string | null };
export type MapView =
  | { kind: 'map' }
  | { kind: 'work'; id: string }
  | { kind: 'week'; week: number; day: Day; canonical: boolean }
  | { kind: 'outside'; reason: string };

/**
 * Chọn màn cho /lo-trinh. Ngày hợp lệ quyết định tuần và sửa URL khi mâu thuẫn (canonical=false);
 * ngoài lịch thì báo, không đoán tuần khác.
 */
export function resolveMapQuery(query: MapQuery, plan: Plan, shift: number): MapView {
  if (query.work) return { kind: 'work', id: query.work };
  const { tuan, ngay } = query;
  if (!tuan && !ngay) return { kind: 'map' };
  const weeks = plan.weeks.length;
  if (ngay) {
    if (!isDay(ngay)) return { kind: 'outside', reason: 'Ngày trong link không hợp lệ.' };
    const w = weekOfPlan(plan, shift, ngay);
    if (!w) return { kind: 'outside', reason: 'Ngày này nằm ngoài lịch của lộ trình.' };
    return { kind: 'week', week: w.week, day: ngay, canonical: !tuan || Number(tuan) === w.week };
  }
  const n = Number(tuan);
  if (!/^\d{1,2}$/.test(tuan ?? '') || n < 1 || n > weeks) return { kind: 'outside', reason: 'Tuần này không có trong lịch.' };
  const w = shiftWeek(plan.weeks[n - 1], shift);
  return { kind: 'week', week: n, day: w.days[0].day, canonical: true };
}

// ---- Dữ liệu cho màn Hôm nay và lịch tuần ----

const open = (w: Work) => OPEN.includes(w.status);

/** Việc bắt buộc đang chờ xếp theo ngày gốc, để lịch không nhầm với ngày nghỉ. */
export function waitingByDay(history: History | null): Record<Day, number> {
  const out: Record<Day, number> = {};
  for (const w of history?.unplaced ?? []) if (w.required && open(w)) out[w.originalDay] = (out[w.originalDay] ?? 0) + 1;
  return out;
}

export const unplacedOpen = (history: History | null): number => (history?.unplaced ?? []).filter(open).length;

/** Ngày nhận sớm nhất của phần đã dời từ hôm nay, nếu đã có chỗ. */
export function movedTo(history: History | null, today: Day): Day | null {
  if (!history) return null;
  const moved = new Set(history.snapshots.find(s => s.daily.day === today)?.work
    .filter(w => w.status === 'deferred').map(w => w.originId));
  let best: Day | null = null;
  for (const s of history.snapshots) {
    if (s.daily.day <= today) continue;
    if (s.work.some(w => moved.has(w.originId) && w.originId !== w.id) && (best === null || s.daily.day < best)) best = s.daily.day;
  }
  return best;
}

export function snapshotMap(history: History | null): Record<Day, Snapshot | null | undefined> {
  const out: Record<Day, Snapshot | null | undefined> = {};
  for (const s of history?.snapshots ?? []) out[s.daily.day] = s;
  return out;
}

export function findWork(history: History | null, id: string): Work | null {
  if (!history) return null;
  for (const s of history.snapshots) {
    const hit = s.work.find(w => w.id === id);
    if (hit) return hit;
  }
  return history.unplaced.find(w => w.id === id) ?? null;
}

// ---- Đầu vào lập ngày ----

export type AppReads = {
  /** Mọi thẻ đến hạn (không chỉ một lô); askable theo bể câu hỏi hiện có. */
  due: Inputs['due'];
  /** Từ đã vào lịch ôn, để không giao lại như từ mới. */
  learnedIds: string[];
  /** Số từ mới đã vào lịch ôn trong ngày địa phương này. */
  newWordsToday: number;
  /** Phần còn lại của hạn mức mục mới chung của app (mọi loại mục, theo ngày máy), cùng định nghĩa với hàng đợi ôn. */
  globalNewRemaining?: number;
  reviewBatchSize: number;
};

/**
 * Ngân sách của một ngày. Định mức cá nhân (thứ Bảy riêng) chỉ áp cho ngày học bài; ngày luyện đề và ngày
 * thi thử (có việc `mock`) giữ `totalMinutes` của nguồn vì đề có thời lượng cố định. Ngày nghỉ mở riêng dùng định mức cá nhân.
 */
export function dayBudget(enrollment: Enrollment, day: Day, source?: { template: DayTemplate; phase: PhaseId | undefined }): number {
  if (source && !source.template.rest && (source.phase === 'practice' || source.template.tasks.some(t => t.mode === 'mock'))) {
    return source.template.totalMinutes;
  }
  return new Date(day + 'T00:00:00Z').getUTCDay() === 6 ? enrollment.saturdayMinutes : enrollment.weekdayMinutes;
}

export const phaseOfTemplate = (plan: Plan, template: DayTemplate): PhaseId | undefined =>
  plan.weeks.find(w => w.week === template.week)?.phase;


/**
 * Mục tiêu đang giữ chỗ ở nơi khác: việc chờ xếp và việc còn mở của mọi ngày khác hôm nay, kể cả ngày trước
 * (từ giao hôm qua mà chưa học không được giao lại như từ mới).
 */
export function reservedTargets(history: History | null, today: Day): string[] {
  if (!history) return [];
  const ids = new Set<string>();
  for (const w of history.unplaced) if (open(w)) w.targetIds.forEach(t => ids.add(t));
  for (const s of history.snapshots) {
    if (s.daily.day === today) continue;
    for (const w of s.work) if (open(w)) w.targetIds.forEach(t => ids.add(t));
  }
  return [...ids];
}

/** Số buổi học từ còn lại của bài đang học (kể cả hôm nay), để chia đều từ mới. */
export function remainingVocabSessions(plan: Plan, shift: number, template: DayTemplate, today: Day): number {
  const lesson = template.tasks.find(t => t.mode === 'vocab' && t.lesson !== null)?.lesson;
  if (lesson === undefined || lesson === null) return 1;
  let n = 0;
  for (const week of plan.weeks) {
    for (const d of week.days) {
      if (addDays(d.day, shift) >= today && d.tasks.some(t => t.mode === 'vocab' && t.lesson === lesson)) n++;
    }
  }
  return Math.max(1, n);
}

export function buildInputs(a: {
  enrollment: Enrollment; plan: Plan; catalog: Catalog; history: History | null;
  today: Day; now: string; reads: AppReads; drafts: SessionDraft[];
}): Result<Inputs> {
  const { enrollment, plan, catalog, history, today, now, reads, drafts } = a;
  const shift = planShift(plan, enrollment);
  const template = templateFor(plan, shift, today);
  if (!template) return fail('invalid', 'day-range');
  const dueTask = template.tasks.find(t => t.mode === 'due');
  return {
    ok: true,
    value: {
      enrollment, template, today, now, budget: dayBudget(enrollment, today, { template, phase: phaseOfTemplate(plan, template) }),
      due: reads.due, reviewBatchSize: reads.reviewBatchSize, reviewMinutes: dueTask?.minutes ?? 15,
      learnedIds: reads.learnedIds, reservedIds: reservedTargets(history, today),
      remainingQuota: Math.max(0, Math.min(enrollment.dailyWordCap - reads.newWordsToday, reads.globalNewRemaining ?? Infinity)),
      remainingVocabSessions: remainingVocabSessions(plan, shift, template, today),
      catalog, incoming: [], drafts: drafts.filter(d => !!d.workId),
    },
  };
}

// ---- Lịch cho học bù ----

/**
 * Lịch từ mai đến trước ngày thi. Ngày nghỉ mang sức chứa của ngày thường để panel có thể mời người học
 * dùng nó; panel chỉ dùng khi người học chọn. Kiểm khi ghi dùng `closeRest` để chỉ ngày được chọn mới mở.
 */
export function buildCalendar(a: {
  enrollment: Enrollment; plan: Plan; history: History; today: Day; requestId: string; drafts: SessionDraft[];
}): Calendar {
  const { enrollment, plan, history, today, requestId, drafts } = a;
  const shift = planShift(plan, enrollment);
  const stored = new Map(history.snapshots.map(s => [s.daily.day, s] as const));
  const days: Calendar['days'] = [];
  for (const week of plan.weeks) {
    for (const d of week.days) {
      const day = addDays(d.day, shift);
      if (day <= today || day >= enrollment.exam) continue;
      days.push({ template: shiftTemplate(d, shift), snapshot: stored.get(day) ?? null, capacity: dayBudget(enrollment, day, { template: d, phase: week.phase }) });
    }
  }
  return {
    enrollmentId: enrollment.id, requestId, expectedVersion: enrollment.version, today, exam: enrollment.exam,
    drafts, unplaced: history.unplaced, days,
  };
}

/** Ngày nghỉ chỉ mở khi chính thay đổi đang ghi chuyển việc vào đó (panel chỉ làm vậy khi người học đồng ý). */
export function closeRest(calendar: Calendar, change: ChangeSet): Calendar {
  return keepRestOpen(calendar, change.moves.map(m => m.to).filter((d): d is Day => !!d));
}

/** Đóng mọi ngày nghỉ trừ những ngày trong `agreed`. */
export function keepRestOpen(calendar: Calendar, agreed: Iterable<Day>): Calendar {
  const open = new Set(agreed);
  return { ...calendar, days: calendar.days.map(d => (d.template.rest && !open.has(d.template.day) ? { ...d, capacity: 0 } : d)) };
}

/** Ngày nghỉ còn sức chứa trong lịch người học đã xác nhận: đây là tập ngày nghỉ được phép mở, không suy từ `moves`. */
export const openRestDays = (calendar: Calendar): Day[] =>
  calendar.days.filter(d => d.template.rest && d.capacity > 0).map(d => d.template.day);

/**
 * Lịch dùng để kiểm đúng lúc ghi, dựng từ lịch sử vừa đọc trong transaction: ngày hôm nay theo múi giờ hiện hành
 * của lần tham gia, nháp mới nhất, sức chứa hiện tại. Ngày nghỉ chỉ mở khi lịch `offered` (đã thu hẹp theo phương án người học xác nhận) còn
 * sức chứa cho nó. Qua nửa đêm hoặc đổi múi giờ từ lúc xem thì báo xung đột, không đoán lại.
 */
export function calendarForWrite(a: {
  offered: Calendar; history: History; plan: Plan; change: ChangeSet; now: Date; drafts: SessionDraft[];
}): Result<Calendar> {
  const { offered, history, plan } = a;
  const enrollment = history.enrollment;
  const today = dayInZone(a.now, enrollment.zone);
  if (offered.enrollmentId !== enrollment.id || today !== offered.today) return fail('conflict', 'day');
  // `offered` là lịch mà người học đã xác nhận: chỉ ngày nghỉ còn sức chứa trong đó mới được mở, bất kể `moves`.
  const fresh = buildCalendar({ enrollment, plan, history, today, requestId: offered.requestId, drafts: a.drafts });
  return { ok: true, value: keepRestOpen(fresh, openRestDays(offered)) };
}

// ---- Kiểm trước khi mở phiên học ----

export type LaunchCheck = { launch: Launch; draft: SessionDraft | null };

/**
 * Chặn trước khi đi vào runner: đúng lần tham gia đang hoạt động, đúng ngày hôm nay, việc còn mở, route và tập đích
 * theo resolveLaunch, nháp (nếu có) khớp resumeKey. Không ghi gì.
 */
export function checkLaunch(a: {
  work: Work | null; enrollment: Enrollment | null; today: Day; catalog: Catalog; drafts: readonly SessionDraft[];
}): Result<LaunchCheck> {
  const { work, enrollment, today, catalog, drafts } = a;
  if (!work) return fail('invalid', 'work');
  if (!enrollment || work.enrollmentId !== enrollment.id) return fail('invalid', 'enrollment');
  if (enrollment.state !== 'active') return fail('unavailable', 'state');
  const launch = resolveLaunch(work, catalog);
  const draft = matchDraft(work, drafts);
  // Việc đã mở của ngày trước vẫn tiếp tục được khi còn nháp khớp resumeKey; mở việc mới thì phải đúng hôm nay.
  const resumable = work.status === 'active' && draft.ok && draft.value !== null;
  if (work.day !== today && !resumable) return fail('conflict', 'day');
  if (!launch.ok) return launch;
  if (!draft.ok) return draft;
  return { ok: true, value: { launch: launch.value, draft: draft.value } };
}

const REASON: Record<string, string> = {
  state: 'Lộ trình đang tạm dừng hoặc đã kết thúc.',
  day: 'Việc này không thuộc hôm nay. Mở lại từ Hôm nay.',
  enrollment: 'Việc này thuộc lộ trình khác.',
  work: 'Không tìm thấy việc này.',
  draft: 'Bản nháp đang dở không khớp việc này nên chưa mở được.',
  revision: 'Học liệu đã đổi so với lúc giao việc. Tải lại rồi thử lại.',
  catalog: 'Chưa tải được bài học. Thử lại sau.',
  blocked: 'Việc này đang chờ việc khác.',
  done: 'Việc này đã xong.',
  link: 'Việc này chưa có trang học trong app.',
  'preview-runner-blocked': 'Bản thử chỉ xem giao diện, không mở phiên học thật.',
};
/** Lý do ngắn cho người học từ một lỗi chặn mở phiên. */
export function launchReason(failure: Failure): string {
  if (failure.code === 'storage') return 'Chưa lưu được. Dữ liệu cũ còn nguyên, thử lại.';
  if (failure.code === 'conflict' && failure.detail === undefined) return 'Dữ liệu vừa đổi ở nơi khác. Tải lại rồi thử lại.';
  return REASON[failure.detail ?? ''] ?? 'Chưa mở được việc này.';
}

// ---- Mã yêu cầu ----

/** requestId cố định cho cùng một ý định, để lặp lại khi lỗi lưu không nhân đôi. */
export const startRequestId = (work: Work): string => 'start:' + work.id + ':' + work.version;
export const manualRequestId = (work: Work): string => 'manual:' + work.id + ':' + work.version;
export const undoRequestId = (work: Work, evidenceId: string): string => 'undo:' + work.id + ':' + work.version + ':' + evidenceId;

export type StartOutcome = { ok: true; launch: Launch } | Failure;

/** Việc đã mở của một ngày trước hôm nay mà nháp còn khớp: người học vẫn tiếp tục được, kèm ngày gốc. */
export function canResumeStale(work: Work, today: Day, drafts: readonly SessionDraft[]): boolean {
  if (work.status !== 'active' || !work.resumeKey || work.day >= today) return false;
  const draft = matchDraft(work, drafts);
  return draft.ok && draft.value !== null;
}

export function staleResume(history: History | null, today: Day, drafts: readonly SessionDraft[]): Work | null {
  const days = [...(history?.snapshots ?? [])].filter(s => s.daily.day < today).sort((x, y) => y.daily.day.localeCompare(x.daily.day));
  for (const s of days) {
    for (const w of s.work) {
      if (canResumeStale(w, today, drafts)) return w;
    }
  }
  return null;
}

/**
 * Mở việc: kiểm, đưa pending → active với resumeKey của launch, rồi mới điều hướng. Việc đang dở dùng lại resumeKey
 * cũ. Việc không có runner (manual, checklist, mock) chỉ điều hướng tới trang chi tiết, không ghi.
 * `clock` được hỏi lại sau các lượt đọc: qua nửa đêm thì không mở việc mới của ngày đã qua. Việc đã mở có nháp
 * đi qua ngoại lệ riêng. Bản thử ghi vào store giả, kể cả việc đang dở, để kịch bản lỗi lưu có thao tác thật để thử lại.
 */
export async function startWork(a: {
  store: RoadmapStore; work: Work; today: Day; catalog: Catalog; readDrafts: (enrollmentId: string) => SessionDraft[];
  go: (launch: Launch) => Promise<Result<void>> | Result<void>;
  preview?: boolean;
  clock?: () => Date;
}): Promise<Result<Launch>> {
  const { store, today, catalog } = a;
  const enrollment = await store.getEnrollment();
  if (!enrollment.ok) return enrollment;
  const history = enrollment.value ? await store.history(enrollment.value.id) : null;
  if (history && !history.ok) return history;
  // Luôn đọc lại việc: nút trên màn có thể cũ so với dữ liệu vừa đổi ở tab khác.
  const fresh = history?.ok ? findWork(history.value, a.work.id) : null;
  const drafts = enrollment.value ? a.readDrafts(enrollment.value.id) : [];
  const checked = checkLaunch({ work: fresh, enrollment: enrollment.value, today, catalog, drafts });
  if (!checked.ok) return checked;
  const { launch } = checked.value;
  const work = fresh!;
  const e = enrollment.value!;
  const carried = work.day !== today;
  if (!a.preview && !carried && a.clock && dayInZone(a.clock(), e.zone) !== today) return fail('conflict', 'day');
  const writes = work.status === 'pending' || (a.preview === true && work.status === 'active');
  if (writes && ['due', 'vocab', 'linked'].includes(launch.mode)) {
    const started = await store.startWork({
      enrollmentId: e.id, requestId: startRequestId(work), expectedVersion: work.version,
      workId: work.id, resumeKey: launch.resumeKey,
    });
    if (!started.ok) return started;
  }
  const went = await a.go(launch);
  return went.ok ? { ok: true, value: launch } : went;
}

// ---- Dấu trạng thái lịch ----

/**
 * Chuỗi ngắn đổi mỗi khi lịch đã lưu hoặc phần chờ xếp đổi. Dùng làm requestId của panel học bù: cùng trạng thái thì
 * thử lại giữ nguyên mã, sau một lần ghi thành công thì mã đổi nên không bị coi là lặp lại lần trước.
 */
export function stateStamp(history: History): string {
  const text = history.snapshots.map(s => s.daily.day + ':' + s.daily.version + ':' +
    s.work.map(w => w.id + '.' + w.version + w.status).join(',')).join('|') +
    '#' + history.unplaced.map(w => w.id + '.' + w.version).join(',') + '#' + history.enrollment.version;
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

// ---- Nháp đăng ký giữa hai trang ----

const DRAFT_KEY = 'maipace.roadmap.enroll-draft';
type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const positive = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0;

/** Nháp cấu hình trước đăng ký, giữ khi đi qua trang Cấu hình. Dữ liệu hỏng hoặc sai dạng thì dùng mặc định. */
export function loadDraft(storage: DraftStorage | null, fallback: SettingsDraft): SettingsDraft {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(DRAFT_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return fallback;
    const d = raw as Record<string, unknown>;
    if (!positive(d.dailyWordCap) || !positive(d.weekdayMinutes) || !positive(d.saturdayMinutes) ||
      typeof d.start !== 'string' || !isDay(d.start) || (d.state !== 'active' && d.state !== 'paused')) return fallback;
    return {
      dailyWordCap: d.dailyWordCap, weekdayMinutes: d.weekdayMinutes, saturdayMinutes: d.saturdayMinutes,
      start: d.start, state: d.state,
    };
  } catch { return fallback; }
}
export function saveDraft(storage: DraftStorage | null, draft: SettingsDraft) {
  try { storage?.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* Mất nháp chỉ là phải chọn lại. */ }
}
export function clearDraft(storage: DraftStorage | null) {
  try { storage?.removeItem(DRAFT_KEY); } catch { /* Không có gì để dọn. */ }
}
