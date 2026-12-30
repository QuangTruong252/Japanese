import Dexie, { type Table } from 'dexie';
import type { AudioFileRecord, BookmarkItem, LessonSetResult, PracticeSession, ReviewItem, PendingSyncRecord, WritingCard } from '@/types';
import type { DictationSession } from './dictation-session.ts';
import type { ComprehensionSession } from './comprehension-session.ts';
import type { TranslationSession } from './translation-session.ts';
import type { ReadingSession } from '../types/reading.ts';
import type { AnswerHistoryEntry } from './weak-points.ts';
import type { Assessment, Enrollment, Evidence, Snapshot, Work } from './roadmap-contract.ts';

export type RoadmapEnrollmentRow = Enrollment & { seq: number };
export type RoadmapDayRow = Omit<Snapshot, 'work'> & { enrollmentId: string; day: string };
export type RoadmapUnplacedRow = Work & { seq: number };
export type RoadmapEvidenceRow = Evidence & { enrollmentId: string; seq: number };
export type RoadmapAssessmentRow = Assessment & { seq: number };
export type RoadmapRequestRow = {
  id: string; signature: string; result: unknown;
  meta?: { applied: { enrollmentId: string; created: Record<string, number> } };
};

export class AppDatabase extends Dexie {
  answerHistory!: Table<AnswerHistoryEntry, string>;
  dictationSessions!: Table<DictationSession, string>;
  comprehensionSessions!: Table<ComprehensionSession, string>;
  translationSessions!: Table<TranslationSession, string>;
  readingSessions!: Table<ReadingSession, string>;
  writingCards!: Table<WritingCard, string>;
  audioFiles!: Table<AudioFileRecord, string>;
  reviewItems!: Table<ReviewItem, string>;
  practiceSessions!: Table<PracticeSession, string>;
  pendingSync!: Table<PendingSyncRecord, string>;
  lessonSetResults!: Table<LessonSetResult, [number, string]>;
  bookmarks!: Table<BookmarkItem, string>;
  roadmapEnrollments!: Table<RoadmapEnrollmentRow, string>;
  roadmapDays!: Table<RoadmapDayRow, [string, string]>;
  roadmapWork!: Table<Work, string>;
  roadmapUnplaced!: Table<RoadmapUnplacedRow, string>;
  roadmapEvidence!: Table<RoadmapEvidenceRow, string>;
  roadmapAssessments!: Table<RoadmapAssessmentRow, string>;
  roadmapRequests!: Table<RoadmapRequestRow, string>;

  constructor() {
    super('JapaneseLearningDB');
    this.version(1).stores({
      audioFiles: 'id, lesson, type',
      reviewItems: 'targetId, dueAt, [targetType+incorrectCount]',
      practiceSessions: 'id, createdAt',
      pendingSync: 'id, createdAt',
    });

    this.version(2).upgrade(async (tx) => {
      await tx
        .table('reviewItems')
        .toCollection()
        .modify((item: Partial<ReviewItem>) => {
          item.recentElapsedMs ??= [];
          item.createdAt ??= item.updatedAt ?? new Date().toISOString();
        });
    });

    this.version(3).stores({ writingCards: 'char, dueAt' });
    this.version(4).stores({ dictationSessions: 'id, scope, updatedAt' }).upgrade(() => {});
    this.version(5).stores({ translationSessions: 'id, updatedAt' });
    this.version(6).stores({ readingSessions: 'id, updatedAt' });
    this.version(7).stores({ answerHistory: 'id, targetId, sessionId, occurredAt' }).upgrade(() => {});
    this.version(8).stores({ comprehensionSessions: 'id, updatedAt' });
    this.version(9).stores({ lessonSetResults: '[lesson+part]' });
    this.version(10).stores({ bookmarks: 'id, kind, lesson, createdAt' });
    this.version(11).stores({
      roadmapEnrollments: 'id, state',
      roadmapDays: '[enrollmentId+day]',
      roadmapWork: 'id, [enrollmentId+day], originId',
      roadmapUnplaced: 'id, enrollmentId',
      roadmapEvidence: 'id, workId, enrollmentId',
      roadmapAssessments: 'id, [enrollmentId+week]',
      roadmapRequests: 'id',
    });
  }
}

export const db = new AppDatabase();
