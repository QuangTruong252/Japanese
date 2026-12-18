import { DEFAULT_SETTINGS } from './roadmap-contract.ts';
import type {
  Assessment, ComposedDay, Criterion, DayTemplate, Enrollment, Evidence, History, Inputs, Mode,
  Snapshot, TaskTemplate, Work,
} from './roadmap-contract.ts';

const dates = {
  start: '01-04', normal: '01-04', resume: '01-04', empty: '01-04',
  busy: '01-04', late: '01-08', done: '01-07', rest: '01-10',
  week: '01-09', external: '04-05', mock: '11-20', error: '01-04',
};
export type FixtureId = keyof typeof dates;
export const fixtureIds = Object.freeze(Object.keys(dates));
export function isFixtureId(id: string): id is FixtureId {
  return Object.hasOwn(dates, id);
}

export type RoadmapFixture = {
  id: FixtureId; inputs: Inputs; history: History | null; preview: ComposedDay;
  missed: string[]; failNextWrite: boolean;
};

const pad = (n: number) => String(n).padStart(2, '0');
// Original zero-based indices, independent of selection or batch order.
const wordId = (lesson: number, index: number) => 'vocab-' + pad(lesson) + '-' + pad(index + 1);

function templateFor(day: string): DayTemplate {
  const tasks: TaskTemplate[] = [];
  const week = day.includes('-11-') ? 46 : day.includes('-04-') ? 14 : 1;
  const lesson = week === 46 ? null : week === 14 ? 26 : 13;
  function add(suffix: string, kind: string, title: string, minutes: number, mode: Mode = 'manual') {
    const id = 'w' + pad(week) + '-' + suffix;
    tasks.push({
      id, kind, title, minutes, mode, required: kind !== 'real-use',
      lesson: mode === 'due' ? null : lesson,
      details: lesson === 26 && mode !== 'due' ? 'Học ngoài app' : '',
      external: lesson === 26 && mode !== 'due',
      dependsOn: kind === 'kanji' ? [tasks[1].id] : [],
      examId: week === 46 ? (day.endsWith('20') ? 'w46-sat-1' : 'mock-4') : undefined,
    });
  }
  const review = (weekday: string) => add(weekday + '-anki', 'anki', 'Ôn đến hạn', 15, 'due');
  switch (day.slice(5)) {
    case '01-07':
      review('thu');
      add('thu-2', 'listening', 'Luyện nghe', 20, 'linked');
      add('thu-3', 'speaking', 'Luyện nói', 25);
      add('thu-4', 'real-use', 'Thực hành thêm', 0);
      break;
    case '01-08':
      review('fri');
      add('fri-2', 'review', 'Ôn bài', 25);
      add('fri-3', 'exercise', 'Bài tập', 20);
      break;
    case '01-09':
      add('sat-1', 'review', 'Ôn bài', 30);
      add('sat-2', 'selfcheck', 'Tự đánh giá', 40, 'checklist');
      add('sat-3', 'plan', 'Lên kế hoạch', 20, 'checklist');
      break;
    case '01-10': break;
    case '11-20':
      add('sat-1', 'mock', 'Đề tuần 46', 115, 'mock');
      add('sat-2', 'review', 'Chữa đề', 15);
      break;
    case '11-21':
      add('sun-1', 'mock', 'Từ vựng', 25, 'mock');
      add('sun-2', 'mock', 'Ngữ pháp và đọc', 55, 'mock');
      add('sun-3', 'mock', 'Nghe', 35, 'mock');
      add('sun-4', 'review', 'Chữa đề', 30);
      break;
    default:
      review('mon');
      add('mon-2', 'vocab', 'Học từ vựng', 35, lesson === 26 ? 'manual' : 'vocab');
      add('mon-3', 'kanji', 'Luyện kanji', 10);
  }
  return { day, week, tasks, rest: tasks.length === 0, totalMinutes: tasks.reduce((n, t) => n + t.minutes, 0) };
}

export function createFixture(id: FixtureId): RoadmapFixture {
  if (!isFixtureId(id)) throw new RangeError('Unknown roadmap fixture');
  const today = '2027-' + dates[id];
  const now = today + 'T05:00:00Z';
  const enrollment: Enrollment = {
    ...DEFAULT_SETTINGS, id: 'fixture-' + id, planId: 'jlpt-n4-2027-full',
    revision: 'fixture-v1', zone: 'Asia/Bangkok', start: '2027-01-04', exam: '2027-12-05',
    tentative: true, state: 'active', version: 1, learnedThroughLesson: 12,
  };
  const template = templateFor(today);
  const count = id === 'late' ? 150 : id === 'busy' ? 20 :
    ['empty', 'external', 'week', 'rest', 'mock'].includes(id) ? 0 : 24;
  const due = Array.from({ length: count }, (_, i) => ({
    targetId: wordId(1 + Math.floor(i / 30), i % 30),
    dueAt: (id === 'late' ? '2027-01-0' + (5 + i % 4) : today) + 'T00:00:00Z',
    askable: id !== 'late' || i !== 0,
  }));
  // Every fourth row is from Jan 5. Row zero is unaskable.
  const batch = id === 'late'
    ? Array.from({ length: 20 }, (_, i) => due[4 * (i + 1)].targetId)
    : due.slice(0, 20).map(x => x.targetId);
  const words = (lesson: number, size: number) => ({
    words: Array.from({ length: size }, (_, index) => ({
      targetId: wordId(lesson, index), index, kanjiIds: [],
    })),
    grammarIds: [], links: {},
  });
  const inputs: Inputs = {
    enrollment, template, today, now, budget: id === 'busy' ? 15 : template.totalMinutes, due,
    reviewBatchSize: 20, reviewMinutes: 15, remainingQuota: 20, remainingVocabSessions: 2,
    catalog: {
      revision: 'fixture-n5-v1', unavailableLessons: [], unsupportedLessons: id === 'external' ? [26] : [],
      lessons: { 1: words(1, 30), 2: words(2, 30), 3: words(3, 30),
        4: words(4, 30), 5: words(5, 30), 13: words(13, 31) },
    },
    learnedIds: [], reservedIds: [], incoming: [], drafts: [],
  };
  const evidence: Evidence[] = [];
  const assessments: Assessment[] = [];
  const continuing = id === 'resume' || id === 'error';
  const key = (task: string) => enrollment.id + ':' + task;
  function seedDay(source: DayTemplate): Snapshot {
    const work: Work[] = [];
    for (const task of source.tasks) {
      if (task.mode === 'due' && !count) continue;
      const workId = key(task.id);
      const targetIds = task.mode === 'due' ? batch :
        task.mode === 'vocab' ? Array.from({ length: 15 }, (_, i) => wordId(13, i)) : [];
      const finished = (id === 'done' && task.required) || (continuing && task.mode === 'due') ||
        (id === 'week' && task.kind !== 'plan');
      const active = continuing && task.mode === 'vocab';
      const blocked = task.dependsOn.length > 0;
      const item: Work = {
        ...task, templateId: task.id, id: workId, originId: workId, enrollmentId: enrollment.id,
        day: source.day, originalDay: source.day, targetIds, completedIds: targetIds.slice(0, finished ? targetIds.length : active ? 7 : 0),
        dependsOn: task.dependsOn.map(key), exemptIds: [], successorIds: [],
        status: finished ? 'done' : active ? 'active' : blocked ? 'blocked' : 'pending',
        reason: blocked ? 'Sau khi học từ' : task.external ? 'Học ngoài app' : undefined,
        version: active ? 9 : finished ? 2 : 1, catalogRevision: inputs.catalog.revision,
      };
      if (finished) evidence.push({
        id: workId + ':result', workId, at: now, targetIds: [...targetIds],
        source: task.mode === 'due' ? 'session' : task.mode === 'checklist' ? 'assessment' : 'manual',
      });
      if (active) {
        item.resumeKey = workId + ':session';
        for (const targetId of item.completedIds) evidence.push({
          id: workId + ':' + targetId, workId, at: now, source: 'recall',
          targetIds: [targetId], sessionId: item.resumeKey,
        });
        inputs.drafts.push({
          resumeKey: item.resumeKey, workId, targetIds: targetIds.slice(7), position: 0, answers: [],
        });
      }
      work.push(item);
    }
    return {
      daily: {
        enrollmentId: enrollment.id, day: source.day, version: 1, budget: source.totalMinutes,
        originalMinutes: source.totalMinutes, workIds: work.map(w => w.id), createdAt: source.day + 'T01:00:00Z',
      },
      unaskableIds: due.filter(d => !d.askable).map(d => d.targetId),
      work, outstandingDue: Math.max(0, due.filter(d => d.askable).length - 20),
    };
  }
  const preview: ComposedDay = seedDay(template);
  const snapshots = [structuredClone(preview)];
  if (id === 'busy') {
    preview.daily.budget = 15;
    preview.unplaced = preview.work.splice(1).map(w => ({ ...w, reason: 'Không đủ thời gian hôm nay' }));
    preview.daily.workIds = preview.work.map(w => w.id);
  }
  if (id === 'mock') snapshots.push(seedDay(templateFor('2027-11-21')));
  if (id === 'week') {
    const criteria: Criterion[] = ['dialogue', 'grammar', 'recall', 'kanji', 'listening', 'speaking'];
    assessments.push({
      id: key('week-1'), enrollmentId: enrollment.id, week: 1, version: 1, updatedAt: now,
      type: 'checklist', payload: {
        complete: true, confirmed: false,
        items: criteria.map((id, i) => ({ id, status: i < 4 ? 'passed' : 'review', note: '', targetIds: [] })),
      },
    });
  }
  return {
    id, inputs, preview, failNextWrite: id === 'error',
    history: id === 'start' ? null : { enrollment: { ...enrollment }, snapshots, evidence, assessments, unplaced: [] },
    missed: id === 'late' ? ['2027-01-05', '2027-01-06', '2027-01-07'] : [],
  };
}
