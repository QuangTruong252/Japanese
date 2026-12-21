import type {
  Catalog, Criterion, DayTemplate, Failure, Milestone, Mode, Phase, PhaseId, Plan, PlanWeek,
  Result, TaskTemplate,
} from './roadmap-contract.ts';

export const PLAN_ID = 'jlpt-n4-2027-full';
/** Bumps when the kind/lesson/mode mapping below changes, so the plan revision changes with it. */
export const MAPPING_REVISION = 3;
export const BUNDLE_SCHEMA = 1;
/** This plan ID is the 48-week N4 schedule; a shorter or longer calendar is a different plan. */
export const PLAN_WEEKS = 48;

export const KINDS = [
  'anki', 'vocab', 'kanji', 'grammar', 'production', 'listening', 'speaking', 'real-use',
  'review', 'exercise', 'selfcheck', 'plan', 'catch-up', 'mock', 'analysis', 'reading',
  'prepare', 'exam',
] as const;
export type Kind = (typeof KINDS)[number];
const DAY_TYPES = ['study', 'review', 'selfcheck', 'rest', 'mock', 'practice', 'light', 'prepare', 'exam'];
const WEEK_TYPES = ['lesson', 'review', 'practice', 'exam'] as const;
const PHASE_IDS: readonly PhaseId[] = ['n5', 'n4a', 'n4b', 'practice'];
// Same order as the six self-check criteria in the source checklist.
const CRITERIA: readonly Criterion[] = ['dialogue', 'grammar', 'recall', 'kanji', 'listening', 'speaking'];

/** Compact runtime form of the schedule: no reminders, no Japanese examples, details deduplicated. */
export type BundleTask = { id: string; kind: Kind; title: string; text: number; minutes: number; optional?: true;
  /** Bài tập của bài học tuần trước, chạy ở ngày ôn (khác bài tập của bài tuần này). */
  previous?: true };
export type BundleMilestone = { id: string; name: string; level: 'N5' | 'N4'; scope: string; date: string };
export type BundleDay = {
  date: string; type: string; minutes: number; checklist?: true; milestone?: string; tasks: BundleTask[];
};
export type BundleWeek = {
  week: number; phase: PhaseId; type: (typeof WEEK_TYPES)[number];
  lesson: { number: number; level: 'N5' | 'N4'; review: number } | null;
  start: string; end: string; milestones: BundleMilestone[]; days: BundleDay[];
};
export type Bundle = {
  schemaVersion: typeof BUNDLE_SCHEMA; planId: string; title: string; zone: string; start: string;
  exam: { date: string; tentative: boolean }; phases: Phase[]; checklist: string[];
  texts: string[]; weeks: BundleWeek[];
};

class Reject extends Error {
  readonly code: Failure['code'];
  constructor(code: Failure['code'], detail: string) { super(detail); this.code = code; }
}
export const bad = (detail: string): never => { throw new Reject('invalid', detail); };
export function toFailure(error: unknown): Failure {
  if (error instanceof Reject) return { ok: false, code: error.code, detail: error.message };
  throw error;
}

type Rec = Record<string, unknown>;
export const rec = (v: unknown, at: string): Rec =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Rec) : bad(at + ': cần đối tượng');
export const list = (v: unknown, at: string): unknown[] =>
  Array.isArray(v) ? v : bad(at + ': cần danh sách');
export const str = (v: unknown, at: string): string =>
  typeof v === 'string' && v !== '' ? v : bad(at + ': cần chuỗi không rỗng');
export const int = (v: unknown, at: string, min = 0): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min ? v : bad(at + ': cần số nguyên >= ' + min);
const oneOf = <T extends string>(v: unknown, set: readonly T[], at: string): T =>
  set.includes(v as T) ? (v as T) : bad(at + ': giá trị không hợp lệ ' + JSON.stringify(v));

/** Calendar day number (days since epoch) from YYYY-MM-DD, rejecting impossible dates. */
export function dayIndex(day: unknown, at: string): number {
  const m = typeof day === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) : null;
  if (!m) return bad(at + ': ngày phải dạng YYYY-MM-DD');
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  if (new Date(ms).toISOString().slice(0, 10) !== day) return bad(at + ': ngày không có thật ' + String(day));
  return ms / 86400000;
}
export const dayString = (index: number): string => new Date(index * 86400000).toISOString().slice(0, 10);
/** 0 = Monday. */
export const weekdayOf = (index: number): number => (((index + 3) % 7) + 7) % 7;

function milestone(v: unknown, at: string): BundleMilestone {
  const m = rec(v, at);
  dayIndex(m.date, at + '.date');
  return {
    id: str(m.id, at + '.id'), name: str(m.name, at + '.name'), level: oneOf(m.level, ['N5', 'N4'], at + '.level'),
    scope: str(m.scope, at + '.scope'), date: m.date as string,
  };
}

/** Structural and cross-field checks of the runtime bundle. Throws on the first problem. */
export function parseBundle(raw: unknown): Bundle {
  const b = rec(raw, 'plan');
  if (b.schemaVersion !== BUNDLE_SCHEMA) bad('plan: schemaVersion không được hỗ trợ ' + String(b.schemaVersion));
  if (b.planId !== PLAN_ID) bad('plan: planId phải là ' + PLAN_ID);
  const first = dayIndex(b.start, 'plan.start');
  if (weekdayOf(first) !== 0) bad('plan.start: phải là thứ Hai');
  const examRaw = rec(b.exam, 'plan.exam');
  dayIndex(examRaw.date, 'plan.exam.date');
  if (typeof examRaw.tentative !== 'boolean') bad('plan.exam.tentative: cần boolean');
  const phases = list(b.phases, 'plan.phases').map((v, i): Phase => {
    const p = rec(v, 'phases[' + i + ']');
    const weeks = list(p.weeks, 'phases[' + i + '].weeks');
    if (weeks.length !== 2) bad('phases[' + i + '].weeks: cần 2 số');
    return {
      id: oneOf(p.id, PHASE_IDS, 'phases[' + i + '].id'), name: str(p.name, 'phases[' + i + '].name'),
      weeks: [int(weeks[0], 'phases[' + i + '].weeks[0]', 1), int(weeks[1], 'phases[' + i + '].weeks[1]', 1)],
      summary: str(p.summary, 'phases[' + i + '].summary'),
    };
  });
  if (phases.length !== 4 || phases.some((p, i) => p.id !== PHASE_IDS[i])) bad('plan.phases: cần đúng 4 chặng n5, n4a, n4b, practice');
  phases.forEach((p, i) => {
    const expected = i === 0 ? 1 : phases[i - 1].weeks[1] + 1;
    if (p.weeks[0] !== expected || p.weeks[1] < p.weeks[0]) bad('phases[' + i + ']: các chặng phải liền nhau theo tuần');
  });
  const checklist = list(b.checklist, 'plan.checklist').map((v, i) => str(v, 'checklist[' + i + ']'));
  if (checklist.length !== CRITERIA.length) bad('plan.checklist: cần đúng 6 tiêu chí');
  const texts = list(b.texts, 'plan.texts').map((v, i) => (typeof v === 'string' ? v : bad('texts[' + i + ']: cần chuỗi')));

  const ids = new Set<string>();
  const milestoneIds = new Set<string>();
  let expectedStart = first;
  const weeks = list(b.weeks, 'plan.weeks').map((wRaw, wi): BundleWeek => {
    const w = rec(wRaw, 'weeks[' + wi + ']');
    const week = int(w.week, 'weeks[' + wi + '].week', 1);
    const at = 'tuần ' + week;
    if (week !== wi + 1) bad(at + ': thứ tự tuần phải liên tục từ 1, đang ở vị trí ' + (wi + 1));
    const start = dayIndex(w.start, at + '.start');
    if (start !== expectedStart) bad(at + ': ngày bắt đầu ' + String(w.start) + ' không nối tiếp tuần trước');
    if (dayIndex(w.end, at + '.end') !== start + 6) bad(at + ': ngày kết thúc phải cách ngày bắt đầu 6 ngày');
    expectedStart = start + 7;
    const phase = oneOf(w.phase, PHASE_IDS, at + '.phase');
    const owner = phases.find(p => week >= p.weeks[0] && week <= p.weeks[1]);
    if (!owner || owner.id !== phase) bad(at + ': chặng ' + phase + ' không khớp khoảng tuần của chặng');
    const type = oneOf(w.type, WEEK_TYPES, at + '.type');
    let lesson: BundleWeek['lesson'] = null;
    if (w.lesson !== null) {
      const l = rec(w.lesson, at + '.lesson');
      lesson = {
        number: int(l.number, at + '.lesson.number', 1), level: oneOf(l.level, ['N5', 'N4'], at + '.lesson.level'),
        review: int(l.review, at + '.lesson.review', 1),
      };
    }
    if ((type === 'lesson') !== (lesson !== null)) bad(at + ': chỉ tuần học bài mới có lesson');
    const milestones = list(w.milestones, at + '.milestones').map((m, i) => milestone(m, at + '.milestones[' + i + ']'));
    for (const m of milestones) {
      if (milestoneIds.has(m.id)) bad(at + ': milestone trùng ID ' + m.id);
      milestoneIds.add(m.id);
      if (dayIndex(m.date, at + ' ' + m.id) < start || dayIndex(m.date, at + ' ' + m.id) > start + 6) bad(at + ' ' + m.id + ': ngày milestone ngoài tuần');
    }
    const placed = new Set<string>();
    const days = list(w.days, at + '.days').map((dRaw, di): BundleDay => {
      const d = rec(dRaw, at + '.days[' + di + ']');
      if (dayIndex(d.date, at + '.days[' + di + '].date') !== start + di) bad(at + ': ngày thứ ' + (di + 1) + ' phải là ' + dayString(start + di) + ', đang là ' + String(d.date));
      const date = d.date as string;
      const where = at + ' ' + date;
      const type = oneOf(d.type, DAY_TYPES, where + '.type');
      const minutes = int(d.minutes, where + '.minutes');
      const tasks = list(d.tasks, where + '.tasks').map((tRaw, ti): BundleTask => {
        const t = rec(tRaw, where + '.tasks[' + ti + ']');
        const id = str(t.id, where + '.tasks[' + ti + '].id');
        if (ids.has(id)) bad(where + ' ' + id + ': ID việc trùng');
        ids.add(id);
        const text = int(t.text, where + ' ' + id + '.text');
        if (text >= texts.length) bad(where + ' ' + id + ': mô tả ngoài bảng texts');
        const optional = t.optional === undefined ? undefined : t.optional === true ? (true as const) : bad(where + ' ' + id + ': optional chỉ nhận true');
        const previous = t.previous === undefined ? undefined : t.previous === true ? (true as const) : bad(where + ' ' + id + ': previous chỉ nhận true');
        const taskMinutes = int(t.minutes, where + ' ' + id + '.minutes');
        if (!optional && taskMinutes === 0) bad(where + ' ' + id + ': việc bắt buộc không được 0 phút');
        return {
          id, kind: oneOf(t.kind, KINDS, where + ' ' + id + '.kind'), title: str(t.title, where + ' ' + id + '.title'),
          text, minutes: taskMinutes, ...(optional ? { optional } : {}), ...(previous ? { previous } : {}),
        };
      });
      const required = tasks.reduce((n, t) => n + (t.optional ? 0 : t.minutes), 0);
      if (required !== minutes) bad(where + ': tổng phút bắt buộc ' + required + ' khác totalMinutes ' + minutes);
      if (type === 'rest' && minutes !== 0) bad(where + ': ngày nghỉ không được có việc bắt buộc');
      const hasSelfcheck = tasks.some(t => t.kind === 'selfcheck');
      if ((d.checklist === true) !== hasSelfcheck) bad(where + ': checklist phải đi cùng việc selfcheck');
      let milestoneId: string | undefined;
      if (d.milestone !== undefined) {
        milestoneId = str(d.milestone, where + '.milestone');
        const m = milestones.find(x => x.id === milestoneId);
        if (!m || m.date !== date) bad(where + ': milestone ' + milestoneId + ' không khớp mốc của tuần');
        if (placed.has(milestoneId)) bad(where + ': milestone ' + milestoneId + ' xuất hiện hai lần');
        placed.add(milestoneId);
        if (!tasks.some(t => t.kind === 'mock' || t.kind === 'exam')) bad(where + ': ngày có milestone nhưng thiếu việc thi');
      }
      return { date, type, minutes, ...(hasSelfcheck ? { checklist: true as const } : {}), ...(milestoneId ? { milestone: milestoneId } : {}), tasks };
    });
    if (days.length !== 7) bad(at + ': cần đủ 7 ngày liên tục');
    for (const m of milestones) if (!placed.has(m.id)) bad(at + ': milestone ' + m.id + ' không gắn vào ngày nào');
    return { week, phase, type, lesson, start: w.start as string, end: w.end as string, milestones, days };
  });
  if (weeks.length !== PLAN_WEEKS) bad('plan: ' + PLAN_ID + ' cần đúng ' + PLAN_WEEKS + ' tuần, đang có ' + weeks.length);
  if (weeks.length !== phases[3].weeks[1]) bad('plan: số tuần ' + weeks.length + ' không khớp chặng cuối ' + phases[3].weeks[1]);
  if (dayIndex(examRaw.date, 'plan.exam.date') !== dayIndex(weeks[weeks.length - 1].end, 'end')) bad('plan: ngày thi không trùng ngày cuối của tuần cuối');
  return {
    schemaVersion: BUNDLE_SCHEMA, planId: PLAN_ID, title: str(b.title, 'plan.title'), zone: str(b.zone, 'plan.zone'),
    start: b.start as string, exam: { date: examRaw.date as string, tentative: examRaw.tentative as boolean },
    phases, checklist, texts, weeks,
  };
}

export function checkBundle(raw: unknown): Result<Bundle> {
  try { return { ok: true, value: parseBundle(raw) }; } catch (error) { return toFailure(error); }
}

function canonical(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') {
    const o = v as Rec;
    return '{' + Object.keys(o).sort().map(k => JSON.stringify(k) + ':' + canonical(o[k])).join(',') + '}';
  }
  return JSON.stringify(v) ?? 'null';
}
/** 53-bit string hash (cyrb53); stable across runtimes and not for security. */
export function contentHash(value: unknown): string {
  const s = canonical(value);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

// Study text owned by the app for work it opens itself. The authoring files describe the same
// activities as outside-app tasks (Anki cards), which would contradict what the session does.
const DUE_TEXT = {
  title: 'Ôn thẻ đến hạn',
  details: 'Ôn các thẻ đến hạn ngay trong app: che tiếng Nhật, nhìn nghĩa và tự nói ra trước khi lật thẻ. App tự lên lịch ôn tiếp.',
};
const VOCAB_TEXT =
  'Học lô từ mới của hôm nay trong app: đọc to từng từ, đoán nghĩa qua âm Hán Việt nếu có kanji. Từ đã học tự vào lịch ôn, không cần tạo thẻ riêng ngoài app.';

// Kinds whose content comes from the app catalog when the lesson is supported.
const CONTENT_KINDS: readonly Kind[] = ['vocab', 'kanji', 'grammar', 'listening', 'exercise'];
// Kinds that are not about the week's lesson.
const NO_LESSON: readonly Kind[] = ['anki', 'mock', 'analysis', 'exam'];

function lessonState(catalog: Catalog, lesson: number): 'ok' | 'unavailable' | 'unsupported' {
  if (catalog.lessons[lesson]) return 'ok';
  if (catalog.unsupportedLessons.includes(lesson)) return 'unsupported';
  if (catalog.unavailableLessons.includes(lesson)) return 'unavailable';
  throw new Reject('unavailable', 'catalog: bài ' + lesson + ' không có trong lessons, unavailableLessons hay unsupportedLessons');
}

function checkCatalog(catalog: Catalog): void {
  for (const n of [...catalog.unavailableLessons, ...catalog.unsupportedLessons]) {
    if (catalog.lessons[n]) bad('catalog: bài ' + n + ' vừa có nội dung vừa bị đánh dấu thiếu');
  }
  for (const n of catalog.unsupportedLessons) {
    if (catalog.unavailableLessons.includes(n)) bad('catalog: bài ' + n + ' vừa unsupported vừa unavailable');
  }
}

function mapDay(
  bundle: Bundle, week: BundleWeek, day: BundleDay, catalog: Catalog, lastExam: string | undefined,
): { template: DayTemplate; exam: string | undefined } {
  const weekLesson = week.lesson?.number ?? null;
  // Weekend mocks carry the milestone ID; ordinary mocks use the ID of their first mock task.
  const firstMock = day.tasks.find(t => t.kind === 'mock');
  const dayExam = day.milestone ?? firstMock?.id;
  const hasExam = day.tasks.some(t => t.kind === 'mock' || t.kind === 'exam');
  const tasks: TaskTemplate[] = [];
  for (const t of day.tasks) {
    // Review of the previous lesson is the Friday review of a lesson week, identified by day type.
    const reviewLesson = (t.kind === 'review' || t.kind === 'exercise' && t.previous) && week.type === 'lesson' && day.type === 'review' ? week.lesson?.review : undefined;
    // Its scope is the reviewed lesson, not the lesson being studied this week.
    const lesson = reviewLesson ?? (NO_LESSON.includes(t.kind) ? null : weekLesson);
    const state = lesson === null ? null : lessonState(catalog, lesson);
    const links = lesson === null ? undefined : catalog.lessons[lesson]?.links;
    let mode: Mode = 'manual';
    let external = false;
    if (t.kind === 'anki') mode = 'due';
    else if (t.kind === 'mock') mode = 'mock';
    else if (t.kind === 'selfcheck' || t.kind === 'plan') mode = 'checklist';
    else if (CONTENT_KINDS.includes(t.kind) && state === 'unsupported') external = true;
    else if (CONTENT_KINDS.includes(t.kind) && (state === 'unavailable' || links?.[t.kind])) {
      mode = t.kind === 'vocab' ? 'vocab' : 'linked';
    }
    const template: TaskTemplate = {
      id: t.id, kind: t.kind, title: mode === 'due' ? DUE_TEXT.title : t.title,
      details: mode === 'due' ? DUE_TEXT.details : mode === 'vocab' ? VOCAB_TEXT : bundle.texts[t.text], mode, lesson,
      minutes: t.minutes, required: !t.optional, dependsOn: [],
    };
    if (external) template.external = true;
    if (reviewLesson !== undefined) template.reviewLesson = reviewLesson;
    if (hasExam && (t.kind === 'mock' || t.kind === 'exam' || t.kind === 'review' && firstMock)) {
      template.examId = dayExam;
    } else if (t.kind === 'analysis' && lastExam) template.examId = lastExam;
    tasks.push(template);
  }
  const vocab = tasks.filter(t => t.kind === 'vocab' && t.mode === 'vocab').map(t => t.id);
  for (const t of tasks) if (t.kind === 'kanji' && t.mode === 'linked') t.dependsOn = [...vocab];
  return {
    template: {
      day: day.date, week: week.week, totalMinutes: day.minutes, rest: day.type === 'rest', tasks,
    },
    exam: hasExam ? dayExam : undefined,
  };
}

/**
 * Turns the runtime bundle into the Plan. Lesson content, links and external-study decisions
 * come from the catalog, never from titles or Japanese strings in the schedule.
 */
export function normalizePlan(raw: unknown, catalog: Catalog): Result<Plan> {
  try {
    const bundle = parseBundle(raw);
    checkCatalog(catalog);
    let lastExam: string | undefined;
    const milestones: Milestone[] = [];
    const weeks: PlanWeek[] = bundle.weeks.map(w => {
      if (w.lesson) { lessonState(catalog, w.lesson.number); lessonState(catalog, w.lesson.review); }
      const days = w.days.map(d => {
        const mapped = mapDay(bundle, w, d, catalog, lastExam);
        lastExam = mapped.exam ?? lastExam;
        return mapped.template;
      });
      const own: Milestone[] = w.milestones.map(m => ({ ...m, week: w.week }));
      milestones.push(...own);
      return {
        week: w.week, phase: w.phase, weekType: w.type, lesson: w.lesson?.number ?? null,
        start: w.start, end: w.end, days, milestones: own,
      };
    });
    const [p0, p1, p2, p3] = bundle.phases;
    return {
      ok: true,
      value: {
        planId: PLAN_ID, schemaVersion: bundle.schemaVersion,
        revision: 'm' + MAPPING_REVISION + '-' + contentHash(bundle),
        title: bundle.title, zone: bundle.zone, start: bundle.start, exam: bundle.exam.date,
        tentative: bundle.exam.tentative, phases: [p0, p1, p2, p3], weeks,
        checklist: bundle.checklist.map((title, i) => ({ id: CRITERIA[i], title })), milestones,
      },
    };
  } catch (error) {
    return toFailure(error);
  }
}
