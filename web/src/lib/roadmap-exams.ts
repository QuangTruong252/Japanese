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


export type ExamGroup = {
  key: string; examId: string; originalDay: Day;
  workIds: string[]; sections: string[]; reviewWorkIds: string[]; minutes: number;
};

export const groupKey = (examId: string, originalDay: Day): string => originalDay + '|' + examId;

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

export const defaultSectionNames = (group: Pick<ExamGroup, 'sections'> | null): string[] =>
  group && group.sections.length > 1 ? [...group.sections] : [''];

export const expectedSections = (group: Pick<ExamGroup, 'sections'> | null): string[] =>
  group && group.sections.length > 1 ? [...group.sections] : [];

export const isRealExam = (examId: string, milestone: Milestone | null): boolean =>
  milestone?.id === 'exam' || examId === 'exam';

export function coverageOf(examId: string, milestone: Milestone | null): Coverage {
  if (isRealExam(examId, milestone)) return 'real';
  return milestone && /nửa đề|một phần/i.test(milestone.scope) ? 'partial' : 'full';
}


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


export type Issue = { path: string; code: 'required' | 'number' | 'range' | 'integer' | 'maximum' | 'minutes' | 'date' | 'target' | 'status' };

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

export const plannedMissing = (form: Pick<AttemptForm, 'sections'>, expected: readonly string[] = []): string[] =>
  expected.filter(n => !form.sections.some(s => norm(s.name) === norm(n)));

export const isIncomplete = (form: AttemptForm, expected: readonly string[] = []): boolean =>
  plannedMissing(form, expected).length > 0 || form.sections.some(s => s.score.trim() === '' || s.maximum.trim() === '');

export type BuildResult =
  | { ok: true; attempt: ExamAttempt }
  | { ok: false; issues: Issue[] };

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
    if (score.ok && maximum.ok && (sc === null || mx === null)) missing++;
    sections.push({ name: s.name.trim(), score: sc, maximum: mx, minutes: mi, note: s.note.trim() });
  });

  const mistakes: ExamMistake[] = [];
  (form.absent ? [] : form.mistakes).forEach((m, i) => {
    if (!m.question.trim()) issues.push({ path: `mistakes.${i}.question`, code: 'required' });
    if (!MISTAKE_GROUPS.includes(m.group)) issues.push({ path: `mistakes.${i}.group`, code: 'required' });
    const targetId = m.targetId?.trim();
    if (targetId && knownTargets && !knownTargets.has(targetId)) issues.push({ path: `mistakes.${i}.targetId`, code: 'target' });
    mistakes.push({
      question: m.question.trim(), group: m.group, cause: m.cause.trim(), note: m.note.trim(),
      ...(targetId ? { targetId } : {}),
    });
  });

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


export const comparableKey = (a: ExamAttempt): string =>
  JSON.stringify([a.level, a.scope.trim().toLowerCase(), a.scoring, a.sections.map(s => [s.name.trim().toLowerCase(), s.maximum])]);

export type Series = { key: string; attempts: ExamAttempt[]; change: { score: number; maximum: number } | null };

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

export const sameScope = (attempts: readonly ExamAttempt[], attempt: ExamAttempt): ExamAttempt[] =>
  attempts.filter(a => a.level === attempt.level && a.scope.trim().toLowerCase() === attempt.scope.trim().toLowerCase() && a.scoring === attempt.scoring);


export type ExamContext = {
  enrollmentId: string; week: number;
  originalDay?: Day;
  work?: readonly Work[];
  tentative?: boolean;
  knownTargets?: ReadonlySet<string>;
  results?: boolean;
  newRequestId?: () => string;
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

export const changedElsewhere = (base: Assessment | null, current: Assessment | undefined): boolean =>
  !!current && (!base || current.version > base.version);
