import type {
  Assessment, AssessmentRequest, Day, ExamAttempt, ExamMistake, ExamSection, Milestone, Work,
} from './roadmap-contract.ts';
import { isDay } from './roadmap-main.ts';

export type MistakeGroup = ExamMistake['group'];
export type Scoring = ExamAttempt['scoring'];
export type AttemptStatus = ExamAttempt['status'];
export type Coverage = 'real' | 'partial' | 'full';

export const MISTAKE_GROUPS: readonly MistakeGroup[] = ['vocab', 'kanji', 'grammar', 'reading', 'listening'];
export const GROUP_LABEL: Record<MistakeGroup, string> = {
  vocab: 'Từ vựng', kanji: 'Chữ Hán', grammar: 'Ngữ pháp', reading: 'Đọc hiểu', listening: 'Nghe hiểu',
};
export const STATUS_LABEL: Record<AttemptStatus, string> = {
  draft: 'Nháp', partial: 'Thiếu phần', complete: 'Đủ phần', absent: 'Vắng',
};
export const SCORING_LABEL: Record<Scoring, string> = { correct: 'Số câu đúng', points: 'Điểm của đề' };

// ---- Nhóm việc theo đề ----

export type ExamGroup = {
  /** Khóa lần làm gốc: ngày gốc + examId. Cùng examId khác ngày gốc là hai nhóm. */
  key: string; examId: string; originalDay: Day;
  /** Mọi ID việc thuộc phần thi, kể cả bản nguồn đã dời, để I khớp với `workIds`. */
  workIds: string[]; sections: string[]; reviewWorkIds: string[]; minutes: number;
};

export const groupKey = (examId: string, originalDay: Day): string => originalDay + '|' + examId;

/**
 * Gom việc mock cùng examId và cùng ngày gốc thành một lần làm. Một việc gốc đã tách chỉ
 * đếm một lần: bản nguồn deferred bị bỏ khi còn bản con, các con cộng phút. Việc chữa đề
 * (kind review) chỉ được liên kết, nối vào nhóm cùng ngày gốc rồi mới đến nhóm duy nhất
 * cùng examId, và không bao giờ coi là xong khi nhập điểm. Việc không có examId bị bỏ.
 */
export function groupExamWork(work: readonly Work[]): ExamGroup[] {
  const groups = new Map<string, ExamGroup>();
  const parts = new Map<string, Map<string, Work[]>>();
  const ordered = [...work].sort((a, b) => a.originalDay.localeCompare(b.originalDay) || a.id.localeCompare(b.id));
  for (const w of ordered.filter(w => w.examId && w.kind === 'mock')) {
    const key = groupKey(w.examId!, w.originalDay);
    if (!groups.has(key)) {
      groups.set(key, { key, examId: w.examId!, originalDay: w.originalDay, workIds: [], sections: [], reviewWorkIds: [], minutes: 0 });
      parts.set(key, new Map());
    }
    groups.get(key)!.workIds.push(w.id);
    const byOrigin = parts.get(key)!;
    byOrigin.set(w.originId, [...(byOrigin.get(w.originId) ?? []), w]);
  }
  for (const [key, byOrigin] of parts) {
    const g = groups.get(key)!;
    for (const list of byOrigin.values()) {
      const live = list.filter(w => w.status !== 'deferred');
      const used = live.length ? live : list.slice(0, 1);
      g.sections.push(used[0].title);
      g.minutes += used.reduce((n, w) => n + w.minutes, 0);
    }
  }
  for (const w of ordered.filter(w => w.examId && w.kind === 'review')) {
    const same = groups.get(groupKey(w.examId!, w.originalDay));
    const byExam = [...groups.values()].filter(g => g.examId === w.examId);
    const target = same ?? (byExam.length === 1 ? byExam[0] : undefined);
    target?.reviewWorkIds.push(w.id);
  }
  return [...groups.values()];
}

/**
 * Một việc mock duy nhất là cả đề, tên việc không phải tên phần thi, nên để người học đặt tên.
 * Nhiều việc mock cùng đề (từng phần) thì lấy đúng danh sách phần đã giao, không thêm phần nghe.
 */
export const defaultSectionNames = (group: Pick<ExamGroup, 'sections'> | null): string[] =>
  group && group.sections.length > 1 ? [...group.sections] : [''];

/** Chỉ đề giao theo từng phần mới có danh sách phần bắt buộc; một việc cả đề thì để người học tự đặt. */
export const expectedSections = (group: Pick<ExamGroup, 'sections'> | null): string[] =>
  group && group.sections.length > 1 ? [...group.sections] : [];

export const isRealExam = (examId: string, milestone: Milestone | null): boolean =>
  milestone?.id === 'exam' || examId === 'exam';

// ponytail: phát hiện đề một phần bằng chữ trong scope của mốc; thêm trường riêng vào Milestone nếu cần chắc hơn.
export function coverageOf(examId: string, milestone: Milestone | null): Coverage {
  if (isRealExam(examId, milestone)) return 'real';
  return milestone && /nửa đề|một phần/i.test(milestone.scope) ? 'partial' : 'full';
}

// ---- Khóa và ID ----

export const assessmentId = (enrollmentId: string, examId: string, originalDay: Day, attempt: number): string =>
  [enrollmentId, 'mock', examId, originalDay, attempt].join(':');
export const attendanceId = (enrollmentId: string, examId: string): string =>
  [enrollmentId, 'exam', examId].join(':');

export function examAttempts(assessments: readonly Assessment[], examId: string, originalDay?: Day): (Assessment & { type: 'mock' })[] {
  return assessments
    .filter((a): a is Assessment & { type: 'mock' } =>
      a.type === 'mock' && a.payload.examId === examId && (originalDay === undefined || a.payload.originalDay === originalDay))
    .sort((a, b) => a.payload.attempt - b.payload.attempt);
}

export const nextAttempt = (assessments: readonly Assessment[], examId: string, originalDay?: Day): number =>
  examAttempts(assessments, examId, originalDay).reduce((m, a) => Math.max(m, a.payload.attempt), 0) + 1;

// ---- Nhập điểm ----

export type Issue = { path: string; code: 'required' | 'number' | 'range' | 'integer' | 'maximum' | 'minutes' | 'date' | 'target' | 'status' };

/** Ô trống là chưa nhập (null), không phải 0. Chữ không phải số hữu hạn thì lỗi. */
export function parseNumber(text: string): { ok: true; value: number | null } | { ok: false } {
  const t = text.trim();
  if (t === '') return { ok: true, value: null };
  if (!/^-?\d+([.,]\d+)?$/.test(t)) return { ok: false };
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
}

export type SectionForm = { name: string; score: string; maximum: string; minutes: string; note: string };
export type AttemptForm = {
  name: string; level: ExamAttempt['level']; scope: string; takenOn: string; scoring: Scoring;
  sections: SectionForm[]; mistakes: ExamMistake[]; reviewed: boolean;
  /** Người học xác nhận chỉ làm một phần: cho phép lưu phần đã nhập thành "Thiếu phần". */
  partial: boolean; absent: boolean;
};

export const emptySection = (name = ''): SectionForm => ({ name, score: '', maximum: '', minutes: '', note: '' });

export const emptyForm = (init: { name: string; level: ExamAttempt['level']; scope: string; sections: string[] }): AttemptForm => ({
  name: init.name, level: init.level, scope: init.scope, takenOn: '', scoring: 'correct',
  sections: init.sections.map(n => emptySection(n)), mistakes: [], reviewed: false, partial: false, absent: false,
});

const text = (n: number | null) => (n === null ? '' : String(n));

export function formFromAttempt(a: ExamAttempt): AttemptForm {
  return {
    name: a.name, level: a.level, scope: a.scope, takenOn: a.takenOn ?? '', scoring: a.scoring,
    sections: a.sections.map(s => ({ name: s.name, score: text(s.score), maximum: text(s.maximum), minutes: text(s.minutes), note: s.note })),
    mistakes: a.mistakes.map(m => ({ ...m })), reviewed: a.reviewed,
    partial: a.status === 'partial', absent: a.status === 'absent',
  };
}

const norm = (name: string) => name.trim().toLowerCase();

/** Phần theo lịch chưa có hàng nào trên form. */
export const plannedMissing = (form: Pick<AttemptForm, 'sections'>, expected: readonly string[] = []): string[] =>
  expected.filter(n => !form.sections.some(s => norm(s.name) === norm(n)));

/** Còn thiếu điểm hoặc thiếu phần theo lịch, nên bản cuối cần xác nhận chỉ làm một phần. */
export const isIncomplete = (form: AttemptForm, expected: readonly string[] = []): boolean =>
  plannedMissing(form, expected).length > 0 || form.sections.some(s => s.score.trim() === '' || s.maximum.trim() === '');

export type BuildResult =
  | { ok: true; attempt: ExamAttempt }
  | { ok: false; issues: Issue[] };

/**
 * Chuyển biểu mẫu thành ExamAttempt. 'draft' cho phép thiếu, nhưng giá trị đã nhập vẫn phải hợp lệ.
 * 'final' cần đủ phần, trừ khi người học xác nhận một phần hoặc ghi vắng.
 */
export function buildAttempt(
  form: AttemptForm,
  key: { examId: string; originalDay: Day; attempt: number; expected?: readonly string[] },
  mode: 'draft' | 'final',
  knownTargets?: ReadonlySet<string>,
): BuildResult {
  const issues: Issue[] = [];
  const sections: ExamSection[] = [];
  let missing = 0;
  if (!form.name.trim()) issues.push({ path: 'name', code: 'required' });
  if (form.takenOn && !isDay(form.takenOn)) issues.push({ path: 'takenOn', code: 'date' });
  if (mode === 'final' && !form.takenOn && !form.absent) issues.push({ path: 'takenOn', code: 'required' });

  (form.absent ? [] : form.sections).forEach((s, i) => {
    const at = (f: string) => `sections.${i}.${f}`;
    const score = parseNumber(s.score);
    const maximum = parseNumber(s.maximum);
    const minutes = parseNumber(s.minutes);
    if (!s.name.trim()) issues.push({ path: at('name'), code: 'required' });
    if (!score.ok) issues.push({ path: at('score'), code: 'number' });
    if (!maximum.ok) issues.push({ path: at('maximum'), code: 'number' });
    if (!minutes.ok) issues.push({ path: at('minutes'), code: 'number' });
    const sc = score.ok ? score.value : null;
    const mx = maximum.ok ? maximum.value : null;
    const mi = minutes.ok ? minutes.value : null;
    if (mx !== null && mx <= 0) issues.push({ path: at('maximum'), code: 'maximum' });
    if (sc !== null && sc < 0) issues.push({ path: at('score'), code: 'range' });
    if (sc !== null && mx !== null && mx > 0 && sc > mx) issues.push({ path: at('score'), code: 'range' });
    if (form.scoring === 'correct') {
      if (sc !== null && !Number.isInteger(sc)) issues.push({ path: at('score'), code: 'integer' });
      if (mx !== null && !Number.isInteger(mx)) issues.push({ path: at('maximum'), code: 'integer' });
    }
    if (mi !== null && mi < 0) issues.push({ path: at('minutes'), code: 'minutes' });
    // Đạt mà chưa có tối đa (hoặc ngược lại) không so sánh được, tính là thiếu.
    if (score.ok && maximum.ok && (sc === null || mx === null)) missing++;
    sections.push({ name: s.name.trim(), score: sc, maximum: mx, minutes: mi, note: s.note.trim() });
  });

  const mistakes: ExamMistake[] = [];
  (form.absent ? [] : form.mistakes).forEach((m, i) => {
    if (!m.question.trim()) issues.push({ path: `mistakes.${i}.question`, code: 'required' });
    if (!MISTAKE_GROUPS.includes(m.group)) issues.push({ path: `mistakes.${i}.group`, code: 'required' });
    const targetId = m.targetId?.trim();
    // Chỉ nhận target có thật; ghi lỗi không có target vẫn hợp lệ.
    if (targetId && knownTargets && !knownTargets.has(targetId)) issues.push({ path: `mistakes.${i}.targetId`, code: 'target' });
    mistakes.push({
      question: m.question.trim(), group: m.group, cause: m.cause.trim(), note: m.note.trim(),
      ...(targetId ? { targetId } : {}),
    });
  });

  // Phần theo lịch mà người học đã xóa khỏi form cũng là phần còn thiếu.
  const planned = plannedMissing(form, key.expected);
  missing += planned.length;
  let status: AttemptStatus;
  if (form.absent) status = 'absent';
  else if (mode === 'draft') status = 'draft';
  else if (sections.length === 0 && planned.length === 0) { status = 'draft'; issues.push({ path: 'sections', code: 'required' }); }
  else if (missing === 0) status = 'complete';
  else if (form.partial) {
    status = 'partial';
    if (missing >= sections.length + planned.length) issues.push({ path: 'sections', code: 'required' });
  } else {
    status = 'draft';
    issues.push({ path: 'sections', code: 'required' });
  }
  if (form.reviewed && status !== 'complete' && status !== 'partial') issues.push({ path: 'reviewed', code: 'status' });
  if (issues.length) return { ok: false, issues };

  return {
    ok: true,
    attempt: {
      examId: key.examId, originalDay: key.originalDay, attempt: key.attempt, name: form.name.trim(),
      level: form.level, scope: form.scope.trim(), takenOn: form.takenOn || null, scoring: form.scoring,
      sections: form.absent ? [] : sections, mistakes: form.absent ? [] : mistakes,
      reviewed: form.reviewed, status,
    },
  };
}

/** Tổng chỉ có khi mọi phần đã có điểm. Không quy đổi sang thang JLPT. */
export function totalOf(a: ExamAttempt): { score: number; maximum: number } | null {
  if (a.status !== 'complete' || !a.sections.length) return null;
  let score = 0;
  let maximum = 0;
  for (const s of a.sections) {
    if (s.score === null || s.maximum === null) return null;
    score += s.score;
    maximum += s.maximum;
  }
  return { score, maximum };
}

export const totalMinutes = (a: ExamAttempt): number | null => {
  const m = a.sections.map(s => s.minutes);
  return m.length && m.every((x): x is number => x !== null) ? m.reduce((x, y) => x + y, 0) : null;
};

// ---- So sánh và điểm yếu ----

/** Cùng cấp, phạm vi, hệ điểm và đúng cùng các phần với cùng thang đo thì mới so được. */
export const comparableKey = (a: ExamAttempt): string =>
  JSON.stringify([a.level, a.scope.trim().toLowerCase(), a.scoring, a.sections.map(s => [s.name.trim().toLowerCase(), s.maximum])]);

export type Series = { key: string; attempts: ExamAttempt[]; change: { score: number; maximum: number } | null };

/** Chuỗi các lần đủ phần cùng thang đo, từ cũ đến mới. `change` là hiệu của hai lần mới nhất. */
export function compareAttempts(attempts: readonly ExamAttempt[]): Series[] {
  const byKey = new Map<string, ExamAttempt[]>();
  for (const a of [...attempts].sort(byOrder)) {
    if (!totalOf(a)) continue;
    const key = comparableKey(a);
    byKey.set(key, [...(byKey.get(key) ?? []), a]);
  }
  return [...byKey].map(([key, list]) => {
    const last = totalOf(list[list.length - 1]);
    const prev = list.length > 1 ? totalOf(list[list.length - 2]) : null;
    return { key, attempts: list, change: last && prev ? { score: last.score - prev.score, maximum: last.maximum } : null };
  });
}

function byOrder(a: ExamAttempt, b: ExamAttempt): number {
  return (a.takenOn ?? '').localeCompare(b.takenOn ?? '') || a.examId.localeCompare(b.examId) || a.attempt - b.attempt;
}

export type Weakness = { group: MistakeGroup; count: number; attempts: number; lastIndex: number };

/**
 * Tối đa 3 nhóm theo số lần sai. Hòa thì nhóm có lỗi ở lần làm mới hơn đứng trước,
 * còn hòa nữa thì theo thứ tự nhóm cố định để kết quả ổn định. Chỉ nhận các lần cùng phạm vi.
 */
export function weakGroups(attempts: readonly ExamAttempt[], limit = 3): Weakness[] {
  const stats = new Map<MistakeGroup, Weakness>();
  [...attempts].sort(byOrder).forEach((a, index) => {
    const seen = new Set<MistakeGroup>();
    for (const m of a.mistakes) {
      const w = stats.get(m.group) ?? { group: m.group, count: 0, attempts: 0, lastIndex: -1 };
      w.count++;
      w.lastIndex = index;
      if (!seen.has(m.group)) { w.attempts++; seen.add(m.group); }
      stats.set(m.group, w);
    }
  });
  return [...stats.values()]
    .sort((a, b) => b.count - a.count || b.lastIndex - a.lastIndex || MISTAKE_GROUPS.indexOf(a.group) - MISTAKE_GROUPS.indexOf(b.group))
    .slice(0, limit);
}

/** Lần làm cùng khóa so sánh với `attempt`, kể cả chính nó. */
export const sameScope = (attempts: readonly ExamAttempt[], attempt: ExamAttempt): ExamAttempt[] =>
  attempts.filter(a => a.level === attempt.level && a.scope.trim().toLowerCase() === attempt.scope.trim().toLowerCase() && a.scoring === attempt.scoring);

// ---- Lưu ----

export type ExamContext = {
  enrollmentId: string; week: number;
  /** Ngày gốc của đề trong lịch; thiếu thì dùng ngày mốc, rồi ngày đang mở. */
  originalDay?: Day;
  /** Việc của đề này (từ lịch sử), dùng để lấy danh sách phần và việc chữa đề. */
  work?: readonly Work[];
  /** Ngày thi chính thức còn dự kiến. */
  tentative?: boolean;
  /** ID mục tiêu có thật; có thì chỉ nhận liên kết nằm trong tập này. */
  knownTargets?: ReadonlySet<string>;
  /** Bật nhập kết quả (R2). Tắt thì chỉ lịch và xác nhận dự thi (R1). */
  results?: boolean;
  newRequestId?: () => string;
  /** Gọi khi xung đột để đọc lại bản mới; nháp trong form được giữ nguyên. */
  reload?: () => void;
};

export function attemptRequest(
  ctx: Pick<ExamContext, 'enrollmentId' | 'week'>, attempt: ExamAttempt,
  existing: Assessment | undefined, requestId: string, at: string,
): AssessmentRequest {
  const version = existing?.version ?? 0;
  return {
    id: assessmentId(ctx.enrollmentId, attempt.examId, attempt.originalDay, attempt.attempt),
    enrollmentId: ctx.enrollmentId, week: ctx.week, version, updatedAt: at,
    type: 'mock', payload: attempt, expectedVersion: version, requestId,
  };
}

export function attendanceRequest(
  ctx: Pick<ExamContext, 'enrollmentId' | 'week'>, examId: string, attendance: 'pending' | 'attended' | 'absent',
  existing: Assessment | undefined, requestId: string, at: string,
): AssessmentRequest {
  const version = existing?.version ?? 0;
  return {
    id: attendanceId(ctx.enrollmentId, examId), enrollmentId: ctx.enrollmentId, week: ctx.week,
    version, updatedAt: at, type: 'exam', payload: { attendance }, expectedVersion: version, requestId,
  };
}

/**
 * Giữ nguyên cả yêu cầu đã gửi (requestId, updatedAt, kiểu lưu) cho đến khi gửi xong hoặc bị
 * từ chối vì lý do khác lỗi lưu, vì store so toàn bộ nội dung khi replay. `intent` mô tả
 * điều người học muốn gửi (kiểu lưu, bản gốc, nội dung); đổi intent thì dựng yêu cầu mới.
 */
export function createRetryable(fresh: () => string) {
  let held: { intent: string; request: AssessmentRequest } | null = null;
  return {
    prepare(intent: string, build: (requestId: string) => AssessmentRequest): AssessmentRequest {
      if (held?.intent === intent) return held.request;
      held = { intent, request: build(fresh()) };
      return held.request;
    },
    release() { held = null; },
  };
}

/** Bản đang xem đã đổi so với bản mở ra (hoặc xuất hiện khi mở lần mới): không được ghi đè lặng lẽ. */
export const changedElsewhere = (base: Assessment | null, current: Assessment | undefined): boolean =>
  !!current && (!base || current.version > base.version);
