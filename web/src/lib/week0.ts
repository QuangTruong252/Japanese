import { addDays, daysBetween } from './roadmap-main.ts';
import { isCheckpointOnly } from './drill-kind.ts';
import { shuffle } from './practice.ts';
import type { Day, Evidence, EvidenceRequest, Work } from './roadmap-contract.ts';
import { WEEK1_TEST_ID } from './roadmap-n5.ts';
import type { QuestionItem } from '../types/index.ts';
import { WEEK0_LAST_LESSON, type CoreWord } from './week0-core.ts';

export const WEEK0_DAYS = 6;
export const WEEK0_DAILY_CAP = 45;
export const CLUSTERS: readonly (readonly [number, number])[] = [[1, 3], [4, 6], [7, 9], [10, 12], [13, WEEK0_LAST_LESSON]];
const clusterOf = (lesson: number) => CLUSTERS.findIndex(([a, b]) => lesson >= a && lesson <= b);

export type Rating = 'know' | 'unsure' | 'unknown';
export type Group = 'verify' | 'grammar' | 'listening' | 'reading';


export function verifyCount(known: number): number {
  if (known === 0) return 0;
  return Math.min(known, Math.max(10, Math.min(40, Math.round(known * 0.2))));
}

const isReadingDrill = (q: QuestionItem) => /^drill-d\d+-read-/.test(q.id) && !isCheckpointOnly(q);
const isGrammarDrill = (q: QuestionItem) => q.id.startsWith('drill-') && !isCheckpointOnly(q) && !isReadingDrill(q) && q.type !== 'matching';
const isListeningQuestion = (q: QuestionItem) => q.type === 'listening';

export type TestCounts = { grammar: number; listening: number; reading: number };

export function availableTestCounts(input: { pool: readonly QuestionItem[]; hasVoice: boolean }): TestCounts {
  const grammar = Array.from({ length: WEEK0_LAST_LESSON }, (_, i) =>
    Math.min(2, input.pool.filter(q => q.lesson === i + 1 && isGrammarDrill(q)).length),
  ).reduce((sum, n) => sum + n, 0);
  const perClusterCount = (match: (q: QuestionItem) => boolean) =>
    CLUSTERS.filter(([a, b]) => input.pool.some(q => q.lesson >= a && q.lesson <= b && match(q))).length;
  return {
    grammar,
    listening: input.hasVoice ? perClusterCount(isListeningQuestion) : 0,
    reading: perClusterCount(isReadingDrill),
  };
}

function pickSpread(questions: QuestionItem[], n: number, rng: () => number): QuestionItem[] {
  const out: QuestionItem[] = [];
  const seen = new Set<string>();
  for (const q of shuffle(questions, rng)) if (out.length < n && !seen.has(q.targetId)) { out.push(q); seen.add(q.targetId); }
  for (const q of questions) if (out.length < n && !out.includes(q)) out.push(q);
  return out;
}

export function buildTest(input: {
  pool: readonly QuestionItem[]; ratings: Readonly<Record<string, Rating>>; hasVoice: boolean; rng?: () => number;
}): { questions: QuestionItem[]; groups: Record<string, Group> } {
  const rng = input.rng ?? Math.random;
  const byId = new Map(input.pool.map(q => [q.id, q]));
  const known = Object.keys(input.ratings).filter(id => input.ratings[id] === 'know').sort();
  const verify = shuffle(known, rng).slice(0, verifyCount(known.length))
    .map(t => byId.get('mc-mean-' + t)).filter((q): q is QuestionItem => !!q);
  const grammar = Array.from({ length: WEEK0_LAST_LESSON }, (_, i) =>
    pickSpread(input.pool.filter(q => q.lesson === i + 1 && isGrammarDrill(q)), 2, rng)).flat();
  const perCluster = (match: (q: QuestionItem) => boolean) => CLUSTERS.flatMap(([a, b]) =>
    shuffle(input.pool.filter(q => q.lesson >= a && q.lesson <= b && match(q)), rng).slice(0, 1));
  const listening = input.hasVoice ? perCluster(isListeningQuestion) : [];
  const reading = perCluster(isReadingDrill);
  const groups: Record<string, Group> = {};
  const tag = (qs: QuestionItem[], g: Group) => qs.forEach(q => { groups[q.id] = g; });
  tag(verify, 'verify'); tag(grammar, 'grammar'); tag(listening, 'listening'); tag(reading, 'reading');
  return { questions: [...verify, ...grammar, ...listening, ...reading], groups };
}


export type Answer = { questionId: string; targetId: string; lesson: number; isCorrect: boolean };
export type Tally = { correct: number; total: number };
export type WeakGrammar = { targetId: string; lesson: number };

export type Week0Result = {
  sessionId: string;
  completedAt: string;
  vocab: {
    core: number; know: number; unsure: number; unknown: number;
    checked: number; checkedCorrect: number;
    estimated: number;
  };
  weakWords: string[];
  grammar: Tally & { weak: WeakGrammar[] };
  listening: Tally | null;
  reading: (Tally & { weakLessons: number[] }) | null;
  verdict: 'ok' | 'review';
};

export const OK_VOCAB_RATIO = 0.85;
export const OK_GRAMMAR_MISSES = 3;

export function scoreTest(input: {
  core: readonly Pick<CoreWord, 'targetId'>[]; ratings: Readonly<Record<string, Rating>>; groups: Readonly<Record<string, Group>>;
  answers: readonly Answer[]; sessionId: string; completedAt: string;
}): Week0Result {
  const { core, ratings, groups, answers } = input;
  const byQuestion = new Map<string, Answer[]>();
  for (const a of answers) byQuestion.set(a.questionId, [...(byQuestion.get(a.questionId) ?? []), a]);
  const tally = (g: Group): Tally & { wrong: Answer[] } => {
    let correct = 0, total = 0;
    const wrong: Answer[] = [];
    for (const [id, rows] of byQuestion) {
      if (groups[id] !== g) continue;
      total++;
      if (rows.every(r => r.isCorrect)) correct++;
      wrong.push(...rows.filter(r => !r.isCorrect));
    }
    return { correct, total, wrong };
  };

  const verify = tally('verify');
  const failed = new Set(verify.wrong.map(a => a.targetId));
  const count = (r: Rating) => core.filter(w => ratings[w.targetId] === r).length;
  const know = count('know');
  const unsure = count('unsure');
  const unknown = count('unknown');
  const estimated = verify.total ? Math.round(know * verify.correct / verify.total) : know;
  const weakWords = core
    .filter(w => ratings[w.targetId] !== 'know' || failed.has(w.targetId))
    .map(w => w.targetId);

  const grammar = tally('grammar');
  const weak: WeakGrammar[] = [];
  for (const a of grammar.wrong) {
    if (!weak.some(w => w.targetId === a.targetId && w.lesson === a.lesson)) weak.push({ targetId: a.targetId, lesson: a.lesson });
  }
  weak.sort((a, b) => a.lesson - b.lesson || a.targetId.localeCompare(b.targetId));

  const listening = tally('listening');
  const reading = tally('reading');
  const ok = core.length > 0 && estimated / core.length >= OK_VOCAB_RATIO && weak.length <= OK_GRAMMAR_MISSES;
  return {
    sessionId: input.sessionId,
    completedAt: input.completedAt,
    vocab: { core: core.length, know, unsure, unknown, checked: verify.total, checkedCorrect: verify.correct, estimated },
    weakWords,
    grammar: { correct: grammar.correct, total: grammar.total, weak },
    listening: listening.total ? { correct: listening.correct, total: listening.total } : null,
    reading: reading.total
      ? { correct: reading.correct, total: reading.total, weakLessons: [...new Set(reading.wrong.map(a => a.lesson))].sort((a, b) => a - b) }
      : null,
    verdict: ok ? 'ok' : 'review',
  };
}


export type TaskKind = 'vocab' | 'grammar' | 'reading' | 'listening' | 'recheck';
export type Week0Task = { id: string; kind: TaskKind; lesson: number; targetIds: string[]; minutes: number };

const VOCAB_CHUNK = 10;
const RECHECK_MAX = 40;

export function buildTasks(result: Week0Result, answers: readonly Answer[], groups: Readonly<Record<string, Group>>): Week0Task[] {
  const lessonOf = (t: string) => Number(t.slice(6, 8));
  const tasks: Week0Task[] = [];
  const listenMiss = new Set(answers.filter(a => groups[a.questionId] === 'listening' && !a.isCorrect).map(a => clusterOf(a.lesson)));
  for (let lesson = 1; lesson <= WEEK0_LAST_LESSON; lesson++) {
    const words = result.weakWords.filter(t => lessonOf(t) === lesson);
    const size = Math.ceil(words.length / Math.ceil(words.length / VOCAB_CHUNK));
    for (let i = 0; i < words.length; i += size) {
      const ids = words.slice(i, i + size);
      tasks.push({ id: `v-${lesson}-${i / size + 1}`, kind: 'vocab', lesson, targetIds: ids, minutes: ids.length });
    }
    const grammar = result.grammar.weak.filter(g => g.lesson === lesson).map(g => g.targetId);
    if (grammar.length) tasks.push({ id: `g-${lesson}`, kind: 'grammar', lesson, targetIds: grammar, minutes: 10 });
    if (result.reading?.weakLessons.includes(lesson)) tasks.push({ id: `r-${lesson}`, kind: 'reading', lesson, targetIds: [], minutes: 5 });
    const cluster = clusterOf(lesson);
    if (CLUSTERS[cluster]![1] === lesson && listenMiss.has(cluster)) {
      tasks.push({ id: `l-${lesson}`, kind: 'listening', lesson, targetIds: [], minutes: 10 });
    }
  }
  if (result.weakWords.length) {
    const ids = result.weakWords.slice(0, RECHECK_MAX);
    tasks.push({ id: 'x', kind: 'recheck', lesson: 0, targetIds: ids, minutes: Math.ceil(ids.length / 3) });
  }
  return tasks;
}

export function testDoneEvidence(input: {
  works: readonly Work[]; evidence: readonly Evidence[]; result: Pick<Week0Result, 'completedAt'> | null; enrollmentId: string;
}): EvidenceRequest | null {
  const { result } = input;
  const work = input.works.find(w => w.templateId === WEEK1_TEST_ID && ['pending', 'active'].includes(w.status));
  if (!work || !result) return null;
  if (input.evidence.some(e => e.workId === work.id)) return null;
  const id = 'week0-test:' + work.id;
  return { id, requestId: id, enrollmentId: input.enrollmentId, workId: work.id, at: result.completedAt, source: 'manual', targetIds: [...work.targetIds] };
}

export const week0Window = (start: Day): { from: Day; to: Day } => ({ from: start, to: addDays(start, WEEK0_DAYS - 1) });

export type TodayPlan =
  | { status: 'upcoming'; from: Day }
  | { status: 'over' }
  | { status: 'active'; day: number; days: number; tasks: Week0Task[]; left: number };

export function todayPlan(input: {
  tasks: readonly Week0Task[]; doneOn: ReadonlyMap<string, Day>; today: Day; start: Day; testedOn: Day;
}): TodayPlan {
  const win = week0Window(input.start);
  const from = input.testedOn > win.from ? input.testedOn : win.from;
  if (input.today < from) return { status: 'upcoming', from };
  if (input.today > win.to) return { status: 'over' };
  const open = (t: Week0Task) => { const d = input.doneOn.get(t.id); return !d || d >= input.today; };
  const last = input.today === win.to;
  const pending = input.tasks.filter(t => open(t) && (t.kind !== 'recheck' || last));
  const daysLeft = daysBetween(input.today, win.to) + 1;
  const total = pending.reduce((s, t) => s + t.minutes, 0);
  const target = Math.min(Math.ceil(total / daysLeft), WEEK0_DAILY_CAP);
  const chosen = new Set<Week0Task>();
  let acc = 0;
  for (const t of [...pending.filter(t => t.kind === 'recheck'), ...pending.filter(t => t.kind !== 'recheck')]) {
    if (t.kind !== 'recheck' && chosen.size && (acc >= target || acc + t.minutes > WEEK0_DAILY_CAP)) continue;
    chosen.add(t);
    acc += t.minutes;
  }
  const tasks = pending.filter(t => chosen.has(t));
  const left = input.tasks.filter(t => !input.doneOn.get(t.id)).length;
  return { status: 'active', day: daysBetween(from, input.today) + 1, days: daysBetween(from, win.to) + 1, tasks, left };
}

export function doneDays(input: {
  tasks: readonly Week0Task[]; completedAt: string;
  reviewedAt: ReadonlyMap<string, string>;
  sessionAt: ReadonlyMap<string, string>;
  manual: Readonly<Record<string, Day>>;
  vocabDone?: Readonly<Record<string, Day>>;
  dayOf: (iso: string) => Day;
}): Map<string, Day> {
  const out = new Map<string, Day>();
  for (const t of input.tasks) {
    if (t.kind === 'vocab') {
      const stamps = t.targetIds.map(id => input.reviewedAt.get(id));
      if (stamps.every((s): s is string => !!s && s > input.completedAt)) {
        const latest = input.dayOf(stamps.sort().at(-1)!);
        const saved = input.vocabDone?.[t.id];
        out.set(t.id, saved && saved < latest ? saved : latest);
      }
    } else if (t.kind === 'listening') {
      if (input.manual[t.id]) out.set(t.id, input.manual[t.id]!);
    } else {
      const at = input.sessionAt.get(t.id);
      if (at) out.set(t.id, input.dayOf(at));
    }
  }
  return out;
}

export function recordVocabDone(
  tasks: readonly Week0Task[],
  done: ReadonlyMap<string, Day>,
  prev: Readonly<Record<string, Day>>,
): Record<string, Day> | null {
  let next: Record<string, Day> | null = null;
  for (const t of tasks) {
    if (t.kind !== 'vocab') continue;
    const day = done.get(t.id);
    if (!day) continue;
    const saved = prev[t.id];
    if (!saved || day < saved) {
      next ??= { ...prev };
      next[t.id] = day;
    }
  }
  return next;
}
