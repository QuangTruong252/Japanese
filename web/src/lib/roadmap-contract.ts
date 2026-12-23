export const CONTRACT_VERSION = 2;
export const DEFAULT_SETTINGS = Object.freeze({
  dailyWordCap: 15, weekdayMinutes: 60, saturdayMinutes: 90,
});

export type Day = string;
export type Mode = 'due' | 'vocab' | 'manual' | 'checklist' | 'mock' | 'linked';
export type Status = 'pending' | 'active' | 'done' | 'deferred' | 'skipped' | 'blocked';
export type Failure = {
  ok: false;
  code: 'conflict' | 'invalid' | 'unavailable' | 'storage';
  detail?: string;
};
export type Result<T> = { ok: true; value: T } | Failure;
export type Settings = { dailyWordCap: number; weekdayMinutes: number; saturdayMinutes: number };
export type SettingsChanges = Partial<Settings & { state: 'active' | 'paused' }>;
export type Enrollment = Settings & {
  id: string; planId: string; revision: string; zone: string; start: Day;
  exam: Day; tentative: boolean; state: 'active' | 'paused' | 'ended';
  version: number; joinedOn?: Day; learnedThroughLesson?: number;
  pauses?: { start: Day; end?: Day }[];
};

export type Work = {
  id: string; originId: string; enrollmentId: string; templateId: string;
  day: Day; originalDay: Day; kind: string; title: string; mode: Mode;
  lesson: number | null; required: boolean; minutes: number; status: Status;
  targetIds: string[]; completedIds: string[]; exemptIds: string[]; dependsOn: string[];
  reason?: string; successorIds: string[]; version: number;
  catalogRevision?: string; resumeKey?: string; examId?: string;
};
export type Daily = {
  enrollmentId: string; day: Day; version: number; budget: number;
  originalMinutes: number; workIds: string[]; createdAt: string;
};
export type Evidence = {
  id: string; workId: string; at: string;
  source: 'recall' | 'session' | 'manual' | 'assessment' | 'exemption' | 'undo';
  targetIds: string[]; sessionId?: string; reverses?: string; activeMs?: number; reason?: string;
};
export type Snapshot = {
  daily: Daily; work: Work[]; outstandingDue: number;
  warnings?: string[]; unaskableIds?: string[];
};
// Only composition carries new backlog. History.unplaced owns persisted work.
export type ComposedDay = Snapshot & { unplaced?: Work[] };
export type Launch = {
  workId: string; mode: Mode; href: string; targetIds: string[]; resumeKey: string;
};
export type SessionDraft = {
  resumeKey: string; workId: string; targetIds: string[]; position: number;
  answers: { targetId: string; answer: string }[];
};

export type PhaseId = 'n5' | 'n4a' | 'n4b' | 'practice';
export type Phase = { id: PhaseId; name: string; weeks: readonly [number, number]; summary: string };
export type Milestone = {
  id: string; name: string; level: 'N5' | 'N4'; scope: string; date: Day; week: number;
};
export type Criterion = 'dialogue' | 'grammar' | 'recall' | 'kanji' | 'listening' | 'speaking';
export type TaskTemplate = {
  id: string; kind: string; title: string; details: string; mode: Mode;
  lesson: number | null; minutes: number; required: boolean; dependsOn: string[];
  reviewLesson?: number; examId?: string; external?: boolean;
};
export type DayTemplate = {
  day: Day; week: number; totalMinutes: number; rest: boolean; tasks: readonly TaskTemplate[];
};
export type PlanWeek = {
  week: number; phase: PhaseId; weekType: string; lesson: number | null;
  start: Day; end: Day; days: readonly DayTemplate[]; milestones: readonly Milestone[];
};
export type Plan = Readonly<{
  planId: string; schemaVersion: number; revision: string; title: string;
  zone: string; start: Day; exam: Day; tentative: boolean;
  phases: readonly [Phase, Phase, Phase, Phase]; weeks: readonly PlanWeek[];
  checklist: readonly { id: Criterion; title: string }[]; milestones: readonly Milestone[];
}>;
export type Catalog = {
  revision: string;
  /** Revisions of the same content before later lessons were appended; work issued under them is still valid. */
  priorRevisions?: string[];
  lessons: Partial<Record<number, {
    words: { targetId: string; index: number; kanjiIds: string[] }[];
    grammarIds: string[]; links: Record<string, string>;
  }>>;
  unavailableLessons: number[]; // Supported but temporarily failed to load.
  unsupportedLessons: number[]; // Intentional external study, never query N5.
};
export type DueInputs = {
  now: string; due: { targetId: string; dueAt: string; askable: boolean }[];
  reviewBatchSize: number; reviewMinutes: number;
};
export type Inputs = DueInputs & {
  enrollment: Enrollment; template: DayTemplate; today: Day; budget: number;
  learnedIds: string[]; reservedIds: string[]; remainingQuota: number;
  catalog: Catalog; incoming: Work[]; drafts: SessionDraft[];
  remainingVocabSessions: number;
};

export type Request = { enrollmentId: string; requestId: string };
export type VersionedRequest = Request & { expectedVersion: number };
export type EnrollConfig = Omit<Enrollment, 'id' | 'version' | 'state'> &
  Request & { expectedVersion: 0 };
export type EnsureInputs = Inputs & VersionedRequest;
export type EvidenceRequest = Evidence & Request;
export type Calendar = VersionedRequest & {
  today: Day; exam: Day; drafts: SessionDraft[]; unplaced: Work[];
  days: { template: DayTemplate; snapshot: Snapshot | null; capacity: number }[];
};
export type ChangeSet = VersionedRequest & {
  before: Snapshot[]; after: Snapshot[];
  // Complete backlog after applying this change, including unrelated work.
  unplaced: Work[]; warnings: string[];
  moves: { workId: string; from: Day; to: Day | null; minutes: number; reason: string }[];
  undoOf?: string;
};

export type CriterionResult = {
  id: Criterion; status: 'unchecked' | 'passed' | 'review'; note: string; targetIds: string[];
  recall?: { correct: number; total: number };
};
export type ExamSection = {
  name: string; score: number | null; maximum: number | null; minutes: number | null; note: string;
};
export type ExamMistake = {
  question: string; group: 'vocab' | 'kanji' | 'grammar' | 'reading' | 'listening';
  cause: string; note: string; targetId?: string;
};
export type ExamAttempt = {
  examId: string; originalDay: Day; attempt: number; name: string; level: 'N5' | 'N4';
  scope: string; takenOn: Day | null; scoring: 'correct' | 'points';
  sections: ExamSection[]; mistakes: ExamMistake[]; reviewed: boolean;
  status: 'draft' | 'partial' | 'complete' | 'absent';
};
export type Assessment = {
  id: string; enrollmentId: string; week: number; version: number; updatedAt: string;
} & (
  | { type: 'checklist'; payload: { items: CriterionResult[]; complete: boolean; confirmed: boolean } }
  | { type: 'mock'; payload: ExamAttempt }
  | { type: 'exam'; payload: { attendance: 'pending' | 'attended' | 'absent' } }
);
export type AssessmentRequest = Assessment & VersionedRequest;
export type History = {
  enrollment: Enrollment; snapshots: Snapshot[]; evidence: Evidence[];
  assessments: Assessment[]; unplaced: Work[];
};
export type Progress = {
  day: Day; week: number | null; activeMs: number | null;
  daily: { done: number; required: number; deferred: number; skipped: number; full: boolean };
  weekly: { done: number; required: number; onTime: number; late: number; planned: number };
  unplaced: Work[]; reinforce: CriterionResult[];
  skills: { skill: string; correct: number; total: number; direction: string; from: Day; to: Day }[];
};

export interface RoadmapEngines {
  normalizePlan(raw: unknown, catalog: Catalog): Result<Plan>;
  composeDay(inputs: Inputs): Result<ComposedDay>;
  selectDue(inputs: DueInputs): string[];
  resolveLaunch(work: Work, catalog: Catalog): Result<Launch>;
  previewMove(snapshot: Snapshot, calendar: Calendar, budget: number): Result<ChangeSet>;
  validateMove(history: History, change: ChangeSet): Result<ChangeSet>;
  summarize(history: History, asOf: Day): Progress;
}
export type CreateComposeDay = (selectDue: RoadmapEngines['selectDue']) => RoadmapEngines['composeDay'];
export type StoreResult<T> = Promise<Result<T>>;
export type ChangeSignal = { enrollmentId: string; requestId: string } | { reset: true };
/**
 * Store owns the read-write transaction over roadmap enrollments, work, days,
 * evidence, requests, reviewItems, pendingSync and session/history tables.
 * Replay before version checks. Validate IDs, undo and coverage before calling
 * writeStudy once on that transaction, then insert evidence and cache the result.
 * Throw/abort on failure inside the transaction. Map errors only outside it
 * (storage for unexpected failures). Publish only after commit.
 */
export type RecordEvidenceInTransaction<Tx> = (
  evidence: EvidenceRequest, expectedVersion: number,
  writeStudy: (tx: Tx) => Promise<void>,
) => StoreResult<Work>;

export interface RoadmapStore {
  subscribe(listener: (signal: ChangeSignal) => void): () => void;
  getEnrollment(): StoreResult<Enrollment | null>;
  history(enrollmentId: string): StoreResult<History>;
  load(day: Day): StoreResult<Snapshot | null>;
  enroll(config: EnrollConfig): StoreResult<Enrollment>;
  ensureDay(inputs: EnsureInputs): StoreResult<Snapshot>;
  startWork(request: VersionedRequest & { workId: string; resumeKey: string }): StoreResult<Work>;
  // Reject recall, session and their undo here. They require the atomic study helper.
  record(evidence: EvidenceRequest, expectedVersion: number): StoreResult<Work>;
  apply(changeSet: ChangeSet): StoreResult<Snapshot[]>;
  saveAssessment(assessment: AssessmentRequest): StoreResult<Assessment>;
  setState(state: Enrollment['state'], request: VersionedRequest): StoreResult<Enrollment>;
  updateSettings(enrollmentId: string, changes: SettingsChanges, expectedVersion: number, requestId: string): StoreResult<Enrollment>;
}

/** Releasing a new lesson must not orphan issued work; any change to earlier lessons still does. */
export const sameContent = (catalog: Catalog, revision: string | undefined) =>
  revision === catalog.revision || (revision !== undefined && !!catalog.priorRevisions?.includes(revision));
