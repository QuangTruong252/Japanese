import type { Result } from './roadmap-contract.ts';
import {
  BUNDLE_SCHEMA, PLAN_ID, bad, checkBundle, dayIndex, dayString, int, list, rec, str, toFailure, weekdayOf,
} from './roadmap-plan.ts';
import type { Bundle, BundleDay, BundleWeek } from './roadmap-plan.ts';

const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const WEEK_FILE = /^weeks\/week-(\d{2})\.json$/;

/** Minimal JSON-schema subset (the keywords the week schema uses). Returns the first violation. */
export function checkSchema(
  schema: Record<string, unknown>, value: unknown, at = '$', root: Record<string, unknown> = schema,
): string | null {
  const s = schema;
  if (typeof s.$ref === 'string') {
    const target = s.$ref.replace('#/', '').split('/').reduce<unknown>(
      (node, key) => (node as Record<string, unknown> | undefined)?.[key], root);
    return target ? checkSchema(target as Record<string, unknown>, value, at, root) : at + ': $ref không phân giải được ' + s.$ref;
  }
  if ('const' in s && value !== s.const) return at + ': phải bằng ' + JSON.stringify(s.const);
  if (Array.isArray(s.enum) && !s.enum.includes(value)) return at + ': ngoài enum, nhận ' + JSON.stringify(value);
  if (s.type !== undefined) {
    const types = Array.isArray(s.type) ? s.type : [s.type];
    const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value === 'number' && Number.isInteger(value) ? 'integer' : typeof value;
    if (!types.includes(actual) && !(actual === 'integer' && types.includes('number'))) return at + ': kiểu ' + actual + ', cần ' + types.join('|');
  }
  if (typeof value === 'string') {
    if (typeof s.pattern === 'string' && !new RegExp(s.pattern).test(value)) return at + ': không khớp pattern';
    if (s.format === 'date') { try { dayIndex(value, at); } catch { return at + ': ngày không hợp lệ ' + value; } }
  }
  if (typeof value === 'number' && typeof s.minimum === 'number' && value < s.minimum) return at + ': nhỏ hơn ' + s.minimum;
  if (Array.isArray(value)) {
    if (typeof s.minItems === 'number' && value.length < s.minItems) return at + ': cần ít nhất ' + s.minItems + ' phần tử';
    if (typeof s.maxItems === 'number' && value.length > s.maxItems) return at + ': nhiều hơn ' + s.maxItems + ' phần tử';
    if (s.items) for (let i = 0; i < value.length; i++) {
      const e = checkSchema(s.items as Record<string, unknown>, value[i], at + '[' + i + ']', root);
      if (e) return e;
    }
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const o = value as Record<string, unknown>;
    for (const key of (s.required as string[] | undefined) ?? []) if (!(key in o)) return at + ': thiếu trường ' + key;
    const props = (s.properties ?? {}) as Record<string, Record<string, unknown>>;
    for (const key of Object.keys(props)) if (key in o) {
      const e = checkSchema(props[key], o[key], at + '.' + key, root);
      if (e) return e;
    }
  }
  return null;
}

function firstDiff(a: unknown, b: unknown, at: string): string | null {
  if (a === b) return null;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return at + ': độ dài ' + a.length + ' khác ' + b.length;
    for (let i = 0; i < a.length; i++) { const d = firstDiff(a[i], b[i], at + '[' + i + ']'); if (d) return d; }
    return null;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) { const d = firstDiff((a as Rec)[k], (b as Rec)[k], at + '.' + k); if (d) return d; }
    return null;
  }
  return at + ': ' + JSON.stringify(a) + ' khác ' + JSON.stringify(b);
}
type Rec = Record<string, unknown>;

export type SourceFiles = {
  schema: Record<string, unknown>;
  plan: unknown;
  /** One entry per manifest row, in manifest order, with the manifest path it was read from. */
  weeks: { file: string; data: unknown }[];
  /** all-weeks.json, kept only as a cross-check copy. */
  merged: unknown;
  /** Names found in the weeks directory, to catch files the manifest does not mention. */
  listing?: string[];
};

/** Validates the authoring files and builds the compact runtime bundle. Pure: no filesystem. */
export function validateSource(files: SourceFiles): Result<Bundle> {
  try {
    const plan = rec(files.plan, 'plan.json');
    const manifest = list(plan.weeks, 'plan.json weeks');
    if (files.weeks.length !== manifest.length) bad('plan.json: manifest có ' + manifest.length + ' tuần nhưng đọc được ' + files.weeks.length + ' file');
    const checklist = list(plan.selfCheckChecklist, 'plan.json selfCheckChecklist').map((v, i) => str(v, 'selfCheckChecklist[' + i + ']'));
    const texts: string[] = [];
    const textIndex = new Map<string, number>();
    const intern = (s: string) => {
      let i = textIndex.get(s);
      if (i === undefined) { i = texts.length; texts.push(s); textIndex.set(s, i); }
      return i;
    };
    const exam = rec(plan.exam, 'plan.json exam');

    const weeks = files.weeks.map((entry, i): BundleWeek => {
      const row = rec(manifest[i], 'plan.json weeks[' + i + ']');
      const week = int(row.week, 'plan.json weeks[' + i + '].week', 1);
      const at = 'tuần ' + week + ' (' + entry.file + ')';
      const file = str(row.file, at + ' file');
      const match = WEEK_FILE.exec(file);
      if (!match || file !== 'weeks/week-' + String(week).padStart(2, '0') + '.json') bad(at + ': đường dẫn ngoài thư mục weeks hoặc sai tên ' + file);
      if (entry.file !== file) bad(at + ': file đọc được ' + entry.file + ' khác manifest ' + file);
      const schemaError = checkSchema(files.schema, entry.data);
      if (schemaError) bad(at + ': sai schema, ' + schemaError);
      const w = rec(entry.data, at);
      if (w.week !== week) bad(at + ': số tuần trong file là ' + String(w.week));
      for (const [field, key] of [['startDate', 'startDate'], ['endDate', 'endDate'], ['weekType', 'weekType']] as const) {
        if (w[field] !== row[key]) bad(at + ': ' + field + ' lệch manifest');
      }
      const phase = rec(w.phase, at + '.phase');
      if (phase.id !== row.phaseId) bad(at + ': phase lệch manifest');
      const lessonRaw = w.lesson === null ? null : rec(w.lesson, at + '.lesson');
      if ((lessonRaw ? lessonRaw.number : null) !== row.lesson) bad(at + ': bài học lệch manifest');
      const milestonesRaw = list(w.milestones, at + '.milestones').map(m => rec(m, at + ' milestone'));
      const ids = list(row.milestones, at + ' manifest milestones');
      if (milestonesRaw.map(m => m.id).join() !== ids.join()) bad(at + ': milestone lệch manifest');
      const start = dayIndex(w.startDate, at);
      const days = list(w.days, at + '.days').map((dRaw, di): BundleDay => {
        const d = rec(dRaw, at + ' day ' + di);
        const date = str(d.date, at + ' date');
        if (d.weekday !== WEEKDAYS[di] || weekdayOf(dayIndex(date, at)) !== di) bad(at + ' ' + date + ': thứ ' + String(d.weekday) + ' không khớp lịch thật');
        if (dayIndex(date, at) !== start + di) bad(at + ' ' + date + ': ngày không liên tục, cần ' + dayString(start + di));
        if (d.checklist !== undefined && firstDiff(d.checklist, checklist, 'checklist')) bad(at + ' ' + date + ': checklist lệch checklist của plan.json');
        const tasks = list(d.tasks, at + ' ' + date + ' tasks').map(tRaw => {
          const t = rec(tRaw, at + ' ' + date + ' task');
          const id = str(t.id, at + ' ' + date + ' id');
          if (!id.startsWith('w' + String(week).padStart(2, '0') + '-' + WEEKDAYS[di] + '-')) bad(at + ' ' + date + ' ' + id + ': ID không khớp tuần và thứ');
          return {
            id, kind: t.kind as never, title: str(t.title, id + '.title'), text: intern(typeof t.details === 'string' ? t.details : bad(id + '.details: cần chuỗi')),
            minutes: int(t.minutes, id + '.minutes'), ...(t.optional === true ? { optional: true as const } : {}),
          };
        });
        let milestone: string | undefined;
        if (d.milestone !== undefined) {
          const m = rec(d.milestone, at + ' ' + date + ' milestone');
          milestone = str(m.id, 'milestone.id');
          const own = milestonesRaw.find(x => x.id === milestone) ?? bad(at + ' ' + date + ': milestone ' + milestone + ' không có ở cấp tuần');
          // Day and week copies describe the same exam, so every shared field must agree.
          for (const key of ['name', 'level', 'scope', 'tentative']) {
            if (m[key] !== own[key]) bad(at + ' ' + date + ' milestone ' + milestone + ': ' + key + ' ở cấp ngày khác cấp tuần');
          }
        }
        return {
          date, type: str(d.dayType, at + ' dayType'), minutes: int(d.totalMinutes, at + ' ' + date + ' totalMinutes'),
          ...(d.checklist !== undefined ? { checklist: true as const } : {}), ...(milestone ? { milestone } : {}), tasks,
        };
      });
      return {
        week, phase: phase.id as never, type: w.weekType as never,
        lesson: lessonRaw ? { number: lessonRaw.number as number, level: lessonRaw.level as never, review: lessonRaw.reviewLesson as number } : null,
        start: w.startDate as string, end: w.endDate as string,
        milestones: milestonesRaw.map(m => ({ id: m.id as string, name: m.name as string, level: m.level as never, scope: m.scope as string, date: m.date as string })),
        days,
      };
    });

    const merged = rec(files.merged, 'all-weeks.json');
    const diffPlan = firstDiff(merged.plan, files.plan, 'plan');
    if (diffPlan) bad('all-weeks.json lệch plan.json tại ' + diffPlan);
    const mergedWeeks = list(merged.weeks, 'all-weeks.json weeks');
    if (mergedWeeks.length !== files.weeks.length) bad('all-weeks.json có ' + mergedWeeks.length + ' tuần, weeks/ có ' + files.weeks.length);
    for (let i = 0; i < mergedWeeks.length; i++) {
      const d = firstDiff(mergedWeeks[i], files.weeks[i].data, 'weeks[' + i + ']');
      if (d) bad('all-weeks.json lệch ' + files.weeks[i].file + ' tại ' + d);
    }
    if (files.listing) {
      const expected = files.weeks.map(w => w.file.replace('weeks/', '')).sort().join();
      if (files.listing.slice().sort().join() !== expected) bad('thư mục weeks có file ngoài manifest: ' + files.listing.join());
    }

    const bundle: Bundle = {
      schemaVersion: BUNDLE_SCHEMA, planId: PLAN_ID, title: str(plan.title, 'plan.json title'),
      zone: str(plan.timezone, 'plan.json timezone'), start: str(plan.startDate, 'plan.json startDate'),
      exam: { date: str(exam.date, 'exam.date'), tentative: exam.tentative === true },
      phases: list(plan.phases, 'plan.json phases').map(p => {
        const r = rec(p, 'phase');
        const wk = list(r.weeks, 'phase.weeks');
        return { id: r.id as never, name: str(r.name, 'phase.name'), weeks: [wk[0], wk[1]] as never, summary: str(r.summary, 'phase.summary') };
      }),
      checklist, texts, weeks,
    };
    const examMilestone = weeks.flatMap(w => w.milestones).find(m => m.id === 'exam');
    if (examMilestone && examMilestone.date !== exam.date) bad('milestone exam ' + examMilestone.date + ' khác plan.json exam.date ' + String(exam.date));
    if (plan.endDate !== weeks[weeks.length - 1]?.end) bad('plan.json endDate lệch tuần cuối');
    return checkBundle(bundle);
  } catch (error) {
    return toFailure(error);
  }
}
