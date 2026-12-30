import type {
  Catalog, DueInputs, Evidence, Failure, Launch, Mode, Result, SessionDraft, Work,
} from './roadmap-contract.ts';
import { sameContent } from './roadmap-contract.ts';

const SECONDS_PER_ITEM = 30;
const MODES: readonly Mode[] = ['due', 'vocab', 'manual', 'checklist', 'mock', 'linked'];

const fail = (code: Failure['code'], detail: string): Failure => ({ ok: false, code, detail });
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const unique = (ids: readonly string[]) => [...new Set(ids)];

export function selectDue(inputs: DueInputs): string[] {
  const now = Date.parse(inputs.now);
  const batch = Math.floor(inputs.reviewBatchSize);
  const slots = Math.floor((inputs.reviewMinutes * 60) / SECONDS_PER_ITEM);
  if (!Number.isFinite(now) || !(batch > 0) || !(inputs.reviewMinutes > 0)) return [];
  const capacity = Math.min(batch, Math.max(1, slots));

  const blocked = new Set<string>();
  const earliest = new Map<string, number>();
  for (const row of inputs.due) {
    if (!row.askable) { blocked.add(row.targetId); continue; }
    const at = Date.parse(row.dueAt);
    if (!Number.isFinite(at) || at > now) continue;
    const seen = earliest.get(row.targetId);
    if (seen === undefined || at < seen) earliest.set(row.targetId, at);
  }
  return [...earliest]
    .filter(([id]) => !blocked.has(id))
    .sort((a, b) => a[1] - b[1] || compare(a[0], b[0]))
    .slice(0, capacity)
    .map(([id]) => id);
}

const detailHref = (work: Work) => '/lo-trinh?work=' + encodeURIComponent(work.id);

const KIND_ROUTES: Record<string, { seg: string[]; hash: string[] }> = {
  vocab: { seg: ['tu-vung'], hash: [''] },
  exercise: { seg: ['bai-tap'], hash: [''] },
  grammar: { seg: ['', 'ngu-phap'], hash: ['', '#ngu-phap'] },
  kanji: { seg: [''], hash: ['#kanji'] },
  listening: { seg: ['', 'hoi-thoai'], hash: ['', '#hoi-thoai'] },
};
const LESSON_PATH = /^\/hoc\/(\d+)(?:\/(tu-vung|ngu-phap|hoi-thoai|bai-tap))?$/;

function withWork(link: string, work: Work, lesson: number): string | null {
  if (!link.startsWith('/') || link.startsWith('//') || link.includes('\\')) return null;
  const url = new URL(link, 'http://local.invalid');
  if (url.origin !== 'http://local.invalid') return null;
  const match = LESSON_PATH.exec(url.pathname);
  if (!match || Number(match[1]) !== lesson || url.pathname !== '/hoc/' + lesson + (match[2] ? '/' + match[2] : '')) return null;
  const rule = KIND_ROUTES[work.kind];
  if (rule && (!rule.seg.includes(match[2] ?? '') || !rule.hash.includes(url.hash))) return null;
  url.searchParams.set('work', work.id);
  return url.pathname + url.search + url.hash;
}

export function resolveLaunch(work: Work, catalog: Catalog): Result<Launch> {
  if (!MODES.includes(work.mode)) return fail('invalid', 'mode');
  if (work.status === 'blocked') return fail('unavailable', 'blocked');
  if (work.status !== 'pending' && work.status !== 'active') return fail('conflict', work.status);

  const targets = unique(work.targetIds);
  const known = new Set(targets);
  if (targets.some(id => !id) || [...work.completedIds, ...work.exemptIds].some(id => !known.has(id))) {
    return fail('invalid', 'target');
  }
  const covered = new Set([...work.completedIds, ...work.exemptIds]);
  const remaining = targets.filter(id => !covered.has(id));
  if (targets.length > 0 && remaining.length === 0) return fail('conflict', 'done');

  if (work.status === 'active' && !work.resumeKey) return fail('invalid', 'resumeKey');
  const resumeKey = work.resumeKey || work.id + ':session';
  const launch = (mode: Mode, href: string): Result<Launch> => ({
    ok: true, value: { workId: work.id, mode, href, targetIds: remaining, resumeKey },
  });

  if (work.mode === 'due') {
    if (work.catalogRevision !== undefined && !sameContent(catalog, work.catalogRevision)) return fail('conflict', 'revision');
    if (remaining.length === 0) return fail('invalid', 'empty');
    return launch('due', '/on-tap/phien?work=' + encodeURIComponent(work.id));
  }
  if (work.mode !== 'vocab' && work.mode !== 'linked') return launch(work.mode, detailHref(work));

  const lesson = work.lesson;
  if (lesson === null) {
    return work.mode === 'vocab' ? fail('invalid', 'lesson') : launch('manual', detailHref(work));
  }
  if (catalog.unsupportedLessons.includes(lesson)) return launch('manual', detailHref(work));
  if (catalog.unavailableLessons.includes(lesson)) return fail('unavailable', 'catalog');
  const data = catalog.lessons[lesson];
  if (!data) return fail('invalid', 'lesson');
  if (!sameContent(catalog, work.catalogRevision)) return fail('conflict', 'revision');

  if (work.mode === 'vocab') {
    if (remaining.length === 0) return fail('invalid', 'empty');
    const words = new Set(data.words.map(w => w.targetId));
    if (targets.some(id => !words.has(id))) return fail('invalid', 'target');
    return launch('vocab', '/hoc/' + lesson + '/tu-vung?work=' + encodeURIComponent(work.id));
  }
  const link = data.links[work.kind];
  if (link === undefined) return fail('unavailable', 'link');
  const href = withWork(link, work, lesson);
  return href ? launch('linked', href) : fail('invalid', 'link');
}

export type Reconciliation = {
  answered: string[];
  exempt: string[];
  missing: string[];
  unsupported: string[];
  complete: boolean;
  allExempt: boolean;
};

export function reconcileEvidence(
  work: Work, evidence: readonly Evidence[], options: { since?: string } = {},
): Reconciliation {
  const since = options.since === undefined ? null : Date.parse(options.since);
  const mine = evidence.filter(e => e.workId === work.id &&
    (since === null || Date.parse(e.at) >= since));
  const undone = new Set(mine.filter(e => e.source === 'undo' && e.reverses).map(e => e.reverses));
  const live = mine.filter(e => e.source !== 'undo' && !undone.has(e.id));

  const targets = unique(work.targetIds);
  const known = new Set(targets);
  const answered = new Set<string>();
  const excused = new Set<string>();
  let hasResult = false;
  for (const e of live) {
    if (e.source === 'exemption') {
      if (e.reason?.trim()) for (const id of e.targetIds) excused.add(id);
      continue;
    }
    hasResult = true;
    for (const id of e.targetIds) answered.add(id);
  }

  const done = targets.filter(id => answered.has(id));
  const exempt = targets.filter(id => !answered.has(id) && excused.has(id));
  const missing = targets.filter(id => !answered.has(id) && !excused.has(id));
  const unsupported = unique([
    ...work.completedIds.filter(id => !known.has(id) || !answered.has(id)),
    ...work.exemptIds.filter(id => !known.has(id) || !excused.has(id)),
  ]);
  const complete = targets.length === 0 ? hasResult : missing.length === 0;
  return {
    answered: done, exempt, missing, unsupported, complete,
    allExempt: targets.length > 0 && done.length === 0 && exempt.length === targets.length,
  };
}

export function exemptionCandidates(rec: Reconciliation, stillDue: readonly string[]): string[] {
  const due = new Set(stillDue);
  return rec.missing.filter(id => !due.has(id));
}

export function matchDraft(work: Work, drafts: readonly SessionDraft[]): Result<SessionDraft | null> {
  const mine = drafts.filter(d => d.workId === work.id);
  if (mine.length === 0) return { ok: true, value: null };
  if (mine.length > 1) return fail('invalid', 'draft');
  const [draft] = mine;
  if (!work.resumeKey || draft.resumeKey !== work.resumeKey) return fail('conflict', 'draft');
  const covered = new Set([...work.completedIds, ...work.exemptIds]);
  const owed = new Set(work.targetIds.filter(id => !covered.has(id)));
  if (draft.targetIds.some(id => !owed.has(id))) return fail('conflict', 'draft');
  return { ok: true, value: draft };
}
