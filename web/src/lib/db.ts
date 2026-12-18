import Dexie, { type Table } from 'dexie';
import type { AudioFileRecord, BookmarkItem, LessonSetResult, PracticeSession, ReviewItem, PendingSyncRecord, WritingCard } from '@/types';
import type { DictationSession } from './dictation-session.ts';
import type { ComprehensionSession } from './comprehension-session.ts';
import type { TranslationSession } from './translation-session.ts';
import type { ReadingSession } from '../types/reading.ts';
import type { AnswerHistoryEntry } from './weak-points.ts';
import type { Assessment, Enrollment, Evidence, Snapshot, Work } from './roadmap-contract.ts';

// Hàng lưu Lộ trình. seq giữ thứ tự ghi (Dexie sắp theo khóa chính nên không tự có), chỉ dùng nội bộ.
export type RoadmapEnrollmentRow = Enrollment & { seq: number };
export type RoadmapDayRow = Omit<Snapshot, 'work'> & { enrollmentId: string; day: string };
export type RoadmapUnplacedRow = Work & { seq: number };
export type RoadmapEvidenceRow = Evidence & { enrollmentId: string; seq: number };
export type RoadmapAssessmentRow = Assessment & { seq: number };
// meta.applied lists the work an apply created (id -> version right after it), so an undo can be checked against it.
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

    // v2: ReviewItem thêm createdAt (đếm mục mới trong ngày) và recentElapsedMs (suy median).
    // Index không đổi, chỉ điền dữ liệu cho bản ghi cũ.
    this.version(2).upgrade(async (tx) => {
      await tx
        .table('reviewItems')
        .toCollection()
        .modify((item: Partial<ReviewItem>) => {
          item.recentElapsedMs ??= [];
          item.createdAt ??= item.updatedAt ?? new Date().toISOString();
        });
    });

    // Lịch viết tách riêng để không trộn vào ôn tập và đồng bộ tài khoản.
    this.version(3).stores({ writingCards: 'char, dueAt' });
    // Một khóa cho mỗi ngày/phạm vi giữ chung nháp và kết quả, tránh ghi lịch sử hai lần.
    this.version(4).stores({ dictationSessions: 'id, scope, updatedAt' }).upgrade(() => {});
    // Lượt dịch tự chọn phạm vi: mỗi phiên một khóa ngẫu nhiên, lưu cả bộ câu và chiều để reload không chọn lại.
    this.version(5).stores({ translationSessions: 'id, updatedAt' });
    // Phiên luyện đọc: mỗi phiên một khóa ngẫu nhiên, giữ cả bản chụp bài để catalog đổi vẫn xem được kết quả cũ.
    this.version(6).stores({ readingSessions: 'id, updatedAt' });
    this.version(7).stores({ answerHistory: 'id, targetId, sessionId, occurredAt' }).upgrade(() => {});
    // Phiên Nghe hiểu của Bài tập bài N: giữ thứ tự mục và câu đã trả lời để thoát giữa chừng vẫn làm tiếp.
    this.version(8).stores({ comprehensionSessions: 'id, updatedAt' });
    // Bản chụp điểm Bài tập bài N lấy từ máy chủ (mỗi bài × phần một hàng); không xuất sao lưu vì kéo lại được.
    this.version(9).stores({ lessonSetResults: '[lesson+part]' });
    // Sổ tay cục bộ: lưu các mục người học tự ghim, không trộn vào reviewItems hay đồng bộ tài khoản.
    this.version(10).stores({ bookmarks: 'id, kind, lesson, createdAt' });
    // Lộ trình: chỉ ở máy này, không đồng bộ. Việc chưa xếp tách bảng riêng vì chưa thuộc ngày nào.
    // roadmapRequests lưu kết quả theo requestId để lặp lại yêu cầu trả đúng kết quả cũ.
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
