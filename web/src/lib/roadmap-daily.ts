import type {
  ComposedDay, CreateComposeDay, Failure, Inputs, Mode, Result, RoadmapEngines, SessionDraft,
  TaskTemplate, Work,
} from './roadmap-contract.ts';
import { sameContent } from './roadmap-contract.ts';

// R1 estimate: 15 new words take 35 minutes.
const WORDS_PER_BLOCK = 15;
const MINUTES_PER_BLOCK = 35;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const fail = (code: Failure['code'], detail: string): Failure => ({ ok: false, code, detail });
const unique = <T>(items: readonly T[]) => [...new Set(items)];
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const wordMinutes = (count: number) => Math.ceil((count * MINUTES_PER_BLOCK) / WORDS_PER_BLOCK);
const isFixed = (t: TaskTemplate) =>
  t.mode === 'mock' || t.kind === 'mock' || t.kind === 'exam' || t.kind === 'prepare';

type Outcome = 'placed' | 'unplaced' | 'dropped';
type Entry =
  | { id: string; rank: number; pos: number; deps: string[]; task: TaskTemplate }
  | { id: string; rank: number; pos: number; deps: string[]; carried: Work };

function validate(inputs: Inputs): Failure | null {
  const { enrollment: e, template, today, catalog } = inputs;
  if (!DAY.test(today) || template.day !== today) return fail('invalid', 'day');
  if (today < e.start || today > e.exam) return fail('invalid', 'day-range');
  if (e.state !== 'active') return fail('unavailable', 'state');
  // A pause ends on the day the learner resumed, so that day is active.
  if (e.pauses?.some(p => today >= p.start && (!p.end || today < p.end))) return fail('unavailable', 'paused');
  if (!Number.isFinite(inputs.budget) || inputs.budget < 0) return fail('invalid', 'budget');
  if (!Number.isInteger(e.dailyWordCap) || e.dailyWordCap < 1) return fail('invalid', 'dailyWordCap');
  if (!Number.isFinite(inputs.remainingQuota) || inputs.remainingQuota < 0) return fail('invalid', 'remainingQuota');
  if (!Number.isFinite(inputs.remainingVocabSessions)) return fail('invalid', 'remainingVocabSessions');
  if (catalog.unsupportedLessons.some(n => catalog.unavailableLessons.includes(n))) return fail('invalid', 'catalog');

  const ids = new Set<string>();
  for (const t of template.tasks) {
    if (!t.id || ids.has(t.id) || !Number.isFinite(t.minutes) || t.minutes < 0) return fail('invalid', 'templateId:' + t.id);
    if (t.mode === 'vocab' && t.lesson === null) return fail('invalid', 'templateId:' + t.id);
    ids.add(t.id);
  }
  for (const t of template.tasks) {
    if (t.dependsOn.some(d => !ids.has(d))) return fail('invalid', 'templateId:' + t.id);
  }
  // Kahn: whatever cannot be removed sits on or behind a cycle.
  const left = new Map(template.tasks.map(t => [t.id, new Set(t.dependsOn)]));
  for (let moved = true; moved && left.size;) {
    moved = false;
    for (const [id, deps] of left) {
      if ([...deps].every(d => !left.has(d))) { left.delete(id); moved = true; }
    }
  }
  if (left.size) return fail('invalid', 'templateId:' + [...left.keys()].sort(compare)[0]);

  const carried = new Set<string>();
  for (const w of inputs.incoming) {
    if (!w.id || carried.has(w.id) || w.enrollmentId !== e.id || w.day !== today ||
      !['pending', 'active', 'blocked'].includes(w.status)) return fail('invalid', 'incoming:' + w.id);
    carried.add(w.id);
  }
  const drafted = new Set<string>();
  for (const d of inputs.drafts) {
    if (!d.workId || !d.resumeKey || drafted.has(d.workId)) return fail('invalid', 'draft:' + d.workId);
    drafted.add(d.workId);
  }
  return null;
}

function compose(selectDue: RoadmapEngines['selectDue'], raw: Inputs): Result<ComposedDay> {
  const bad = validate(raw);
  if (bad) return bad;
  // Never alias caller data: everything below reads this private copy.
  const inputs = structuredClone(raw);
  const { enrollment, template, today, catalog, now } = inputs;
  const workId = (templateId: string) => enrollment.id + ':' + templateId;
  const cap = enrollment.dailyWordCap;

  const dueRows = inputs.due;
  const nowAt = Date.parse(now);
  const rowIds = new Set(dueRows.map(r => r.targetId));
  const unaskableIds = unique(dueRows
    .filter(r => !r.askable && Date.parse(r.dueAt) <= nowAt).map(r => r.targetId));
  const blockedForAsk = new Set(dueRows.filter(r => !r.askable).map(r => r.targetId));

  let failure: Failure | null = null;
  const warnings: string[] = [];
  const checkPicked = (ids: string[]): string[] | null =>
    Array.isArray(ids) && new Set(ids).size === ids.length &&
    ids.every(id => rowIds.has(id) && !blockedForAsk.has(id)) ? ids : null;
  const pick = (minutes: number, taken: ReadonlySet<string>): string[] | null =>
    checkPicked(selectDue({
      now, due: dueRows.filter(r => !taken.has(r.targetId)).map(r => ({ ...r })),
      reviewBatchSize: inputs.reviewBatchSize, reviewMinutes: minutes,
    }));
  const everything = dueRows.length
    ? checkPicked(selectDue({
      now, due: dueRows.map(r => ({ ...r })),
      reviewBatchSize: dueRows.length, reviewMinutes: dueRows.length,
    })) : [];
  if (!everything) return fail('invalid', 'selectDue');

  const drafts = new Map<string, SessionDraft>(inputs.drafts.map(d => [d.workId, d]));
  // A draft only counts for work already delivered with the same resumeKey. Anything
  // else (no stored work, other key, a task about to be created) cannot reshape targets.
  const delivered = new Map(inputs.incoming.map(w => [w.id, w]));
  const matched = new Set([...drafts.values()]
    .filter(d => delivered.get(d.workId)?.resumeKey === d.resumeKey).map(d => d.workId));
  for (const d of drafts.values()) {
    if (!matched.has(d.workId)) warnings.push('Có bản nháp không khớp việc đã giao, bỏ qua bản nháp.');
  }
  const remainingOf = (w: Work) => w.targetIds.filter(t => !w.completedIds.includes(t) && !w.exemptIds.includes(t));

  // Review cards already promised to carried work or reserved elsewhere are off limits
  // to the new batch, so one card never lands in two sessions.
  const used = new Set<string>(inputs.reservedIds);
  for (const w of inputs.incoming) if (w.mode === 'due') remainingOf(w).forEach(t => used.add(t));

  const lessonOf = (t: TaskTemplate) => t.reviewLesson ?? t.lesson;
  const isExternal = (t: TaskTemplate) => t.mode !== 'due' && (t.external === true ||
    (lessonOf(t) !== null && catalog.unsupportedLessons.includes(lessonOf(t)!)));

  // Entries: carried work wins over a template task with the same ID.
  const entries: Entry[] = [];
  if (!template.rest) {
    template.tasks.forEach((task, pos) => {
      const id = workId(task.id);
      if (delivered.has(id)) return;
      const rank = isFixed(task) ? 1 : task.mode === 'due' ? 2 : task.required ? 4 : 5;
      entries.push({ id, rank, pos, deps: task.dependsOn.map(workId), task });
      const lesson = lessonOf(task);
      // A load failure is retryable, so no day is saved until the lesson data is back.
      if ((task.mode === 'vocab' || task.mode === 'linked') && lesson !== null && !isExternal(task) &&
        (!catalog.lessons[lesson] || catalog.unavailableLessons.includes(lesson))) {
        failure ??= fail('unavailable', 'lesson:' + lesson);
      }
    });
  }
  if (failure) return failure;
  inputs.incoming.forEach((carried, i) => {
    entries.push({ id: carried.id, rank: matched.has(carried.id) ? 0 : 3, pos: 1000 + i, deps: [], carried });
  });

  const taken = new Set<string>([...inputs.learnedIds, ...inputs.reservedIds,
    ...inputs.incoming.flatMap(w => w.targetIds)]);
  const outcome = new Map<string, Outcome>();
  const titles = new Map<string, string>();
  const words = new Map<string, string[]>();
  const placed: Work[] = [];
  const unplaced: Work[] = [];
  let remaining = inputs.budget;
  let quota = Math.floor(inputs.remainingQuota);
  let optionalMinutes = 0;

  const spend = (minutes: number) => { remaining = Math.max(0, remaining - minutes); };
  const forced = (work: Work, what: string) => {
    if (work.minutes > remaining) warnings.push(what + ' “' + work.title + '” vượt ngân sách ngày, giữ nguyên thời lượng.');
    placed.push(work);
    spend(work.minutes);
  };
  const park = (work: Work, reason: string) => unplaced.push({ ...work, reason });
  const outstanding = () => {
    const given = new Set(placed.filter(w => w.mode === 'due').flatMap(remainingOf));
    return everything.filter(t => !given.has(t)).length;
  };

  while (outcome.size < entries.length) {
    const ready = entries.filter(e => !outcome.has(e.id) && e.deps.every(d => outcome.has(d)))
      .sort((a, b) => a.rank - b.rank || a.pos - b.pos || compare(a.id, b.id));
    const entry = ready[0];
    if (!entry) return fail('invalid', 'dependency');

    if ('carried' in entry) {
      const work = structuredClone(entry.carried);
      if (work.catalogRevision && !sameContent(catalog, work.catalogRevision)) {
        warnings.push('Việc “' + work.title + '” dùng bản học liệu cũ.');
      }
      forced(work, 'Việc đã nhận');
      // Delivered words still define the kanji set of dependants on a same-ID merge.
      if (work.mode === 'vocab') words.set(work.id, work.targetIds);
      titles.set(work.id, work.title);
      outcome.set(work.id, 'placed');
      continue;
    }

    const { task, id } = entry;
    titles.set(id, task.title);
    const lesson = lessonOf(task);
    let mode: Mode = task.mode;
    let reason: string | undefined;
    if (isExternal(task)) {
      if (mode === 'vocab' || mode === 'linked') mode = 'manual';
      reason = 'Học ngoài app';
    } else if (mode === 'linked' && (lesson === null || !catalog.lessons[lesson]?.links[task.kind])) {
      mode = 'manual';
      reason = 'Chưa có liên kết, tự xác nhận sau khi làm.';
    }

    const work: Work = {
      id, originId: id, enrollmentId: enrollment.id, templateId: task.id, day: today, originalDay: today,
      kind: task.kind, title: task.title, mode, lesson, required: task.required, minutes: task.minutes,
      status: 'pending', targetIds: [], completedIds: [], exemptIds: [], dependsOn: [...entry.deps],
      successorIds: [], version: 1, catalogRevision: catalog.revision,
      ...(task.examId ? { examId: task.examId } : {}), ...(reason ? { reason } : {}),
    };
    const done = (o: Outcome) => outcome.set(id, o);

    if (entry.deps.some(d => outcome.get(d) === 'dropped')) {
      warnings.push('Bỏ “' + task.title + '” vì việc phải làm trước đã hết nội dung.');
      done('dropped');
      continue;
    }

    // Kanji follow the words they depend on, and are fixed here so that moving the
    // task later (parked or carried) keeps the exact set.
    if (task.kind === 'kanji' && entry.deps.length) {
      const known = new Map<string, string[]>();
      let anyKanji = false;
      for (const dep of entry.deps) {
        const depTask = template.tasks.find(t => workId(t.id) === dep);
        const depLesson = depTask ? lessonOf(depTask) : null;
        for (const w of depLesson === null ? [] : catalog.lessons[depLesson]?.words ?? []) {
          known.set(w.targetId, w.kanjiIds);
          if (w.kanjiIds.length) anyKanji = true;
        }
      }
      const given = entry.deps.flatMap(d => words.get(d) ?? []);
      work.targetIds = unique(given.flatMap(t => known.get(t) ?? []));
      if (given.length && !work.targetIds.length && anyKanji) {
        warnings.push('Bỏ “' + task.title + '” vì các từ hôm nay không có chữ Hán cần luyện.');
        done('dropped');
        continue;
      }
    }

    const waiting = entry.deps.find(d => outcome.get(d) === 'unplaced');
    if (waiting) {
      work.status = 'blocked';
      park(work, 'Chờ “' + titles.get(waiting) + '” được xếp.');
      done('unplaced');
      continue;
    }
    const placedDep = entry.deps.find(d => outcome.get(d) === 'placed');
    if (placedDep) {
      work.status = 'blocked';
      work.reason = 'Sau khi hoàn thành “' + titles.get(placedDep) + '”.';
    }

    if (isFixed(task)) {
      forced(work, 'Việc cố định');
      done('placed');
      continue;
    }

    if (mode === 'due') {
      const room = Math.min(task.minutes, remaining);
      const chosen = pick(Math.min(inputs.reviewMinutes, room > 0 ? room : task.minutes), used);
      if (!chosen) return fail('invalid', 'selectDue');
      if (!chosen.length) {
        warnings.push('Không có thẻ đến hạn có thể hỏi, bỏ phần ôn hôm nay.');
        done('dropped');
        continue;
      }
      chosen.forEach(t => used.add(t));
      work.targetIds = chosen;
      if (room > 0) {
        work.minutes = room;
        placed.push(work);
        spend(room);
        done('placed');
      } else {
        park(work, 'Không đủ thời gian hôm nay.');
        done('unplaced');
      }
      continue;
    }

    if (mode === 'vocab' && lesson !== null) {
      const pool = catalog.lessons[lesson]!.words.map(w => w.targetId).filter(t => !taken.has(t));
      if (!pool.length) {
        warnings.push('Bài ' + lesson + ' đã hết từ cần xếp.');
        done('dropped');
        continue;
      }
      const sessions = Math.max(1, Math.floor(inputs.remainingVocabSessions));
      const share = Math.min(cap, Math.ceil(pool.length / sessions));
      const backlog = outstanding();
      const batch = inputs.reviewBatchSize;
      const aim = backlog > 2 * batch ? 0 : backlog > batch ? Math.floor(share / 2) : share;
      const minutesRoom = Math.min(remaining, Math.max(task.minutes, wordMinutes(cap)));
      const byTime = Math.floor((minutesRoom * WORDS_PER_BLOCK) / MINUTES_PER_BLOCK);
      const quotaBefore = quota;
      const allowed = Math.max(0, Math.min(aim, quotaBefore, byTime));
      // Name the binding limit now: quota shrinks once words are handed out.
      const cause = allowed >= share ? '' :
        aim < share && aim <= Math.min(quotaBefore, byTime) ? 'Tồn ôn quá lớn, tạm giảm từ mới' :
          quotaBefore <= byTime ? 'Hết quota từ mới hôm nay' : 'Không đủ thời gian hôm nay';
      const reach = sessions <= 1 ? pool.length : share;
      const rest = pool.slice(allowed, reach);
      const give = pool.slice(0, allowed);
      give.forEach(t => taken.add(t));
      rest.forEach(t => taken.add(t));

      if (give.length) {
        work.targetIds = give;
        work.minutes = wordMinutes(give.length);
        placed.push(work);
        spend(work.minutes);
        quota -= give.length;
        words.set(id, give);
      }
      if (rest.length) {
        const why = cause ? cause + ': ' : '';
        const text = (why ? 'c' : 'C') + 'òn ' + rest.length + ' từ cần xếp · khoảng ' + wordMinutes(rest.length) + ' phút';
        const leftover: Work = give.length
          ? { ...structuredClone(work), id: id + ':' + today + ':1', originId: id, targetIds: rest,
            minutes: wordMinutes(rest.length), status: 'pending' }
          : { ...work, targetIds: rest, minutes: wordMinutes(rest.length) };
        delete leftover.reason;
        park(leftover, why + text);
        if (!give.length) words.set(id, rest);
        warnings.push(why + text + '.');
      }
      done(give.length ? 'placed' : 'unplaced');
      continue;
    }

    if (!task.required) {
      // Optional work rides along outside the day budget; the learner opts in.
      placed.push(work);
      optionalMinutes += work.minutes;
      done('placed');
    } else if (work.minutes <= remaining) {
      placed.push(work);
      spend(work.minutes);
      done('placed');
    } else {
      park(work, 'Không đủ thời gian hôm nay.');
      done('unplaced');
    }
  }

  if (optionalMinutes > 0) warnings.push('Việc tùy chọn thêm ' + optionalMinutes + ' phút nếu làm hết.');
  if (!template.rest && !unplaced.length && !placed.some(w => w.required)) {
    warnings.push('Không có việc bắt buộc hôm nay.');
  }
  const day: ComposedDay = {
    daily: {
      enrollmentId: enrollment.id, day: today, version: 1, budget: inputs.budget,
      originalMinutes: template.totalMinutes, workIds: placed.map(w => w.id), createdAt: now,
    },
    work: placed, outstandingDue: outstanding(), unaskableIds,
    ...(warnings.length ? { warnings: unique(warnings) } : {}),
    ...(unplaced.length ? { unplaced } : {}),
  };
  return { ok: true, value: day };
}

/**
 * Builds one day from already-loaded inputs. Pure: no clock, storage or React.
 * New backlog (work that did not fit) comes back as `unplaced`; carried work and
 * fixed exam work are kept even when they exceed the budget. Optional work is listed
 * outside the budget. A lesson that failed to load makes the whole call `unavailable`
 * so the day is not saved with empty targets. Review targets come only from the injected selectDue.
 */
export const createComposeDay: CreateComposeDay = selectDue => inputs => compose(selectDue, inputs);
