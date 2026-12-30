import { loadComprehension, loadDictation, loadTranslation, type ComprehensionData, type DictationData, type TranslationData } from './catalogs.ts';
import { db } from './db.ts';
import { isLessonNumber } from './lesson-range.ts';
import { mergeBookmarks, validateBookmarkItem } from './bookmarks.ts';
import { validateAnswerHistoryEntry, type AnswerHistoryEntry } from './weak-points.ts';
import { writeLastBackup } from './backup-status.ts';
import { loadSettings, type AppSettings } from './settings.ts';
import { localDayKey } from './stats.ts';
import { clearAccountLink, getOwnerUserId, signOut } from './sync.ts';
import { isUntrackedTarget } from './practice.ts';
import type { BookmarkItem, PracticeSession, ReviewItem, TargetType, WritingCard } from '../types/index.ts';
import { mergeTranslationSessions, TRANSLATION_CONFIG_KEY, validateTranslationSession, type TranslationSession } from './translation-session.ts';
import { mergeComprehensionSessions, validateComprehensionSession, type ComprehensionSession } from './comprehension-session.ts';
import type { ReadingSession } from '../types/reading.ts';
import { parseLessonSet } from './lesson-set-core.ts';
import { READING_SCOPE_KEY } from './reading.ts';
import { READING_DISPLAY_KEY } from './reading-display.ts';
import { mergeReadingSessions, validateReadingSession } from './reading-session.ts';
import { DICTATION_SCOPE_KEY, mergeDictationSessions, validateDictationSession, type DictationSession } from './dictation-session.ts';
import type { History } from './roadmap-contract.ts';
import {
  announceRoadmapReset, clearRoadmap, mergeRoadmap, readRoadmapHistories, replaceRoadmap, roadmapTables,
  validateRoadmapBackup, type RoadmapBackup,
} from './roadmap-store.ts';
import { clearWeek0, readWeek0, restoreWeek0, validateWeek0, type Week0State } from './week0-storage.ts';

export interface ExportFile {
  schemaVersion: 1;
  exportedAt: string;
  app: 'minna-n5';
  settings: AppSettings;
  reviewItems: ReviewItem[];
  practiceSessions: PracticeSession[];
  writingCards: WritingCard[];
  dictationSessions: DictationSession[];
  translationSessions: TranslationSession[];
  comprehensionSessions: ComprehensionSession[];
  readingSessions: ReadingSession[];
  answerHistory: AnswerHistoryEntry[];
  bookmarks?: BookmarkItem[];
  roadmap?: RoadmapBackup;
  week0?: Week0State;
}

export interface ParsedImportData {
  fileName: string;
  schemaVersion: 1;
  exportedAt: string;
  app: 'minna-n5';
  settings?: AppSettings;
  reviewItems: ReviewItem[];
  practiceSessions: PracticeSession[];
  writingCards?: WritingCard[];
  dictationSessions?: DictationSession[];
  skippedDictationSessionsCount?: number;
  translationSessions?: TranslationSession[];
  skippedTranslationSessionsCount?: number;
  comprehensionSessions?: ComprehensionSession[];
  skippedComprehensionSessionsCount?: number;
  readingSessions?: ReadingSession[];
  answerHistory?: AnswerHistoryEntry[];
  bookmarks?: BookmarkItem[];
  skippedBookmarksCount?: number;
  roadmap?: History[];
  roadmapIssue?: { kind: 'absent' | 'invalid'; detail?: string };
  week0?: Week0State;
  skippedWeek0Count?: number;
  skippedReadingSessionsCount?: number;
  skippedWritingCardsCount: number;
  skippedReviewItemsCount: number;
  skippedSessionsCount: number;
}

export type ParseImportResult =
  | { ok: true; data: ParsedImportData }
  | { ok: false; error: string; code: 'INVALID_JSON' | 'UNSUPPORTED_VERSION' | 'NOT_AN_APP_FILE' | 'NO_VALID_DATA' };

const VALID_TARGET_TYPES: Set<TargetType> = new Set([
  'vocab',
  'grammar',
  'kanji',
  'particle',
  'listening',
]);

const isValidIsoDate = (d: unknown): boolean => {
  if (typeof d !== 'string' && !(d instanceof Date)) return false;
  const t = new Date(d).getTime();
  return !Number.isNaN(t);
};

function validateFsrsCard(raw: unknown): ReviewItem['fsrsCard'] | null {
  const rawCard = raw as Record<string, unknown> | undefined;
  if (!rawCard || typeof rawCard !== 'object') return null;
  if (!isValidIsoDate(rawCard.due)) return null;

  return {
    ...rawCard,
    due: new Date(rawCard.due as string | Date),
    last_review: rawCard.last_review && isValidIsoDate(rawCard.last_review)
      ? new Date(rawCard.last_review as string | Date)
      : undefined,
  } as unknown as ReviewItem['fsrsCard'];
}

export function validateReviewItem(raw: unknown): ReviewItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;

  if (typeof item.targetId !== 'string' || item.targetId.trim().length === 0 || isUntrackedTarget(item.targetId)) return null;
  if (!VALID_TARGET_TYPES.has(item.targetType as TargetType)) return null;
  if (typeof item.lesson !== 'number' || item.lesson < 0) return null;
  if (typeof item.incorrectCount !== 'number' || item.incorrectCount < 0) return null;
  if (typeof item.correctCount !== 'number' || item.correctCount < 0) return null;
  if (!isValidIsoDate(item.dueAt)) return null;

  const dueAt = new Date(item.dueAt as string | Date);
  const updatedAt = typeof item.updatedAt === 'string' && isValidIsoDate(item.updatedAt)
    ? item.updatedAt
    : new Date().toISOString();

  const createdAt = typeof item.createdAt === 'string' && isValidIsoDate(item.createdAt)
    ? item.createdAt
    : updatedAt;

  const recentElapsedMs = Array.isArray(item.recentElapsedMs)
    ? (item.recentElapsedMs.filter((n) => typeof n === 'number' && n >= 0) as number[])
    : [];

  const lastFailedAt = typeof item.lastFailedAt === 'string' && isValidIsoDate(item.lastFailedAt)
    ? item.lastFailedAt
    : undefined;

  const fsrsCard = validateFsrsCard(item.fsrsCard);
  if (!fsrsCard) return null;

  return {
    targetId: item.targetId,
    targetType: item.targetType as TargetType,
    lesson: item.lesson,
    incorrectCount: item.incorrectCount,
    correctCount: item.correctCount,
    lastFailedAt,
    dueAt,
    fsrsCard,
    updatedAt,
    createdAt,
    recentElapsedMs,
  };
}

export function validateWritingCard(raw: unknown): WritingCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  if (typeof item.char !== 'string' || [...item.char].length !== 1) return null;
  if (typeof item.correctCount !== 'number' || !Number.isFinite(item.correctCount) || item.correctCount < 0) return null;
  if (typeof item.incorrectCount !== 'number' || !Number.isFinite(item.incorrectCount) || item.incorrectCount < 0) return null;
  if (!isValidIsoDate(item.dueAt)) return null;
  const fsrsCard = validateFsrsCard(item.fsrsCard);
  if (!fsrsCard) return null;
  const updatedAt = typeof item.updatedAt === 'string' && isValidIsoDate(item.updatedAt)
    ? item.updatedAt : new Date().toISOString();
  return {
    char: item.char,
    correctCount: item.correctCount,
    incorrectCount: item.incorrectCount,
    dueAt: new Date(item.dueAt as string | Date),
    fsrsCard,
    updatedAt,
    createdAt: typeof item.createdAt === 'string' && isValidIsoDate(item.createdAt)
      ? item.createdAt : updatedAt,
    lastFailedAt: typeof item.lastFailedAt === 'string' && isValidIsoDate(item.lastFailedAt)
      ? item.lastFailedAt : undefined,
  };
}

export function validatePracticeSession(raw: unknown): PracticeSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;

  if (typeof s.id !== 'string' || s.id.trim().length === 0) return null;
  if (!Array.isArray(s.selectedLessons)) return null;
  if (!Array.isArray(s.exerciseTypes)) return null;
  if (typeof s.totalQuestions !== 'number' || s.totalQuestions < 0) return null;
  if (typeof s.correctCount !== 'number' || s.correctCount < 0) return null;
  if (typeof s.accuracyRate !== 'number' || s.accuracyRate < 0) return null;
  if (typeof s.durationSeconds !== 'number' || s.durationSeconds < 0) return null;
  if (typeof s.createdAt !== 'string' || !isValidIsoDate(s.createdAt)) return null;
  const lessonSet = parseLessonSet(s.lessonSet);

  return {
    id: s.id,
    ...(lessonSet ? { lessonSet } : {}),
    selectedLessons: s.selectedLessons.filter((n) => typeof n === 'number'),
    exerciseTypes: s.exerciseTypes.filter((t) => typeof t === 'string') as PracticeSession['exerciseTypes'],
    totalQuestions: s.totalQuestions,
    correctCount: s.correctCount,
    accuracyRate: s.accuracyRate,
    durationSeconds: s.durationSeconds,
    createdAt: s.createdAt,
  };
}

export interface BackupCatalogs {
  dictation?: DictationData;
  translation?: TranslationData;
  comprehension?: ComprehensionData;
}

export interface BackupCatalogLoaders {
  dictation: (scope: number) => Promise<DictationData>;
  translation: (scope: number) => Promise<TranslationData>;
  comprehension: (scope: number) => Promise<ComprehensionData>;
}

const REAL_LOADERS: BackupCatalogLoaders = { dictation: loadDictation, translation: loadTranslation, comprehension: loadComprehension };

export async function loadBackupCatalogs(jsonText: string, loaders: BackupCatalogLoaders = REAL_LOADERS): Promise<BackupCatalogs> {
  let parsed: Record<string, unknown> | null = null;
  try {
    const value: unknown = JSON.parse(jsonText);
    parsed = value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    parsed = null;
  }
  const scopeOf = (key: string): number | null => {
    const sessions = Array.isArray(parsed?.[key]) ? (parsed[key] as { scope?: unknown; lessonSet?: { lesson?: unknown } }[]) : [];
    if (sessions.length === 0) return null;
    const scopes = sessions.flatMap((s) => [s?.lessonSet?.lesson, s?.scope]).filter(isLessonNumber);
    return Math.max(1, ...scopes);
  };
  const load = async <C>(key: string, loader: (scope: number) => Promise<C>): Promise<C | undefined> => {
    const scope = scopeOf(key);
    return scope === null ? undefined : loader(scope);
  };
  const [dictation, translation, comprehension] = await Promise.all([
    load('dictationSessions', loaders.dictation),
    load('translationSessions', loaders.translation),
    load('comprehensionSessions', loaders.comprehension),
  ]);
  return {
    ...(dictation ? { dictation } : {}),
    ...(translation ? { translation } : {}),
    ...(comprehension ? { comprehension } : {}),
  };
}

const loaded = <C>(catalog: C | undefined): C => {
  if (!catalog) throw new Error('Thiếu kho để kiểm tra phiên trong bản sao lưu.');
  return catalog;
};

export function parseAndValidateImport(
  jsonText: string,
  catalogs: BackupCatalogs,
  fileName = 'import.json',
): ParseImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return {
      ok: false,
      code: 'INVALID_JSON',
      error: 'File này không phải JSON hợp lệ. Vui lòng kiểm tra lại file đã chọn.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      code: 'NOT_AN_APP_FILE',
      error: 'File này không phải bản xuất của ứng dụng.',
    };
  }

  const obj = parsed as Record<string, unknown>;

  if (obj.app !== 'minna-n5') {
    return {
      ok: false,
      code: 'NOT_AN_APP_FILE',
      error: 'File này không phải bản xuất của ứng dụng MaiPace.',
    };
  }

  if (typeof obj.schemaVersion !== 'number' || obj.schemaVersion > 1) {
    return {
      ok: false,
      code: 'UNSUPPORTED_VERSION',
      error: 'File được tạo bởi phiên bản mới hơn. Vui lòng cập nhật ứng dụng trước khi nhập.',
    };
  }

  const rawHistory = obj.answerHistory;
  const answerHistory = Array.isArray(rawHistory) ? rawHistory.map(validateAnswerHistoryEntry) : [];
  if (rawHistory !== undefined && (!Array.isArray(rawHistory) || answerHistory.some((entry) => entry === null))) {
    return { ok: false, code: 'NO_VALID_DATA', error: 'Lịch sử trả lời trong bản sao lưu không hợp lệ. Chưa nhập dữ liệu.' };
  }

  const rawReviewItems = Array.isArray(obj.reviewItems) ? obj.reviewItems : [];
  const rawSessions = Array.isArray(obj.practiceSessions) ? obj.practiceSessions : [];

  let skippedReviewItemsCount = 0;
  const validReviewItems: ReviewItem[] = [];
  for (const item of rawReviewItems) {
    const validated = validateReviewItem(item);
    if (validated) {
      validReviewItems.push(validated);
    } else {
      skippedReviewItemsCount++;
    }
  }

  let skippedSessionsCount = 0;
  const validSessions: PracticeSession[] = [];
  for (const s of rawSessions) {
    const validated = validatePracticeSession(s);
    if (validated) {
      validSessions.push(validated);
    } else {
      skippedSessionsCount++;
    }
  }

  const hasWritingCards = Array.isArray(obj.writingCards);
  const rawWritingCards = Array.isArray(obj.writingCards) ? obj.writingCards : [];
  const validWritingCards: WritingCard[] = [];
  let skippedWritingCardsCount = 0;
  for (const item of rawWritingCards) {
    const validated = validateWritingCard(item);
    if (validated) validWritingCards.push(validated);
    else skippedWritingCardsCount++;
  }
  const keepWritingCards = hasWritingCards && (rawWritingCards.length === 0 || validWritingCards.length > 0);

  const rawDictation = Array.isArray(obj.dictationSessions) ? obj.dictationSessions : [];
  const dictation = rawDictation.map((s) => validateDictationSession(s, loaded(catalogs.dictation))).filter((s): s is DictationSession => s !== null);
  const keepDictation = Array.isArray(obj.dictationSessions) && (rawDictation.length === 0 || dictation.length > 0);

  const rawTranslation = Array.isArray(obj.translationSessions) ? obj.translationSessions : [];
  const translation = rawTranslation.map((s) => validateTranslationSession(s, loaded(catalogs.translation).items)).filter((s): s is TranslationSession => s !== null);
  const keepTranslation = Array.isArray(obj.translationSessions) && (rawTranslation.length === 0 || translation.length > 0);

  const rawComprehension = Array.isArray(obj.comprehensionSessions) ? obj.comprehensionSessions : [];
  const comprehension = rawComprehension.map((s) => validateComprehensionSession(s, loaded(catalogs.comprehension))).filter((s): s is ComprehensionSession => s !== null);
  const keepComprehension = Array.isArray(obj.comprehensionSessions) && (rawComprehension.length === 0 || comprehension.length > 0);

  const rawReading = Array.isArray(obj.readingSessions) ? obj.readingSessions : [];
  const reading = rawReading.map(validateReadingSession).filter((s): s is ReadingSession => s !== null);
  const keepReading = Array.isArray(obj.readingSessions) && (rawReading.length === 0 || reading.length > 0);

  const emptyReadingOnly = Array.isArray(obj.readingSessions) && rawReading.length === 0;
  const rawBookmarks = Array.isArray(obj.bookmarks) ? obj.bookmarks : [];
  const validBookmarks = rawBookmarks.map(validateBookmarkItem).filter((b): b is BookmarkItem => b !== null);
  const keepBookmarks = Array.isArray(obj.bookmarks) && (rawBookmarks.length === 0 || validBookmarks.length > 0);
  const emptyBookmarksOnly = Array.isArray(obj.bookmarks) && rawBookmarks.length === 0;

  let roadmap: History[] | undefined;
  let roadmapIssue: ParsedImportData['roadmapIssue'];
  if (obj.roadmap === undefined) roadmapIssue = { kind: 'absent' };
  else {
    const checked = validateRoadmapBackup(obj.roadmap);
    if (checked.ok) roadmap = checked.histories;
    else roadmapIssue = { kind: 'invalid', detail: checked.detail };
  }

  const week0 = validateWeek0(obj.week0);

  if (validReviewItems.length === 0 && !week0 && !roadmap?.length && validSessions.length === 0 && validWritingCards.length === 0 && dictation.length === 0 && translation.length === 0 && comprehension.length === 0 && reading.length === 0 && validBookmarks.length === 0 && !emptyReadingOnly && !emptyBookmarksOnly && answerHistory.length === 0 && !(Array.isArray(rawHistory) && rawHistory.length === 0)) {
    return {
      ok: false,
      code: 'NO_VALID_DATA',
      error: 'Không tìm thấy dữ liệu học tập hợp lệ trong file.',
    };
  }

  return {
    ok: true,
    data: {
      fileName,
      schemaVersion: 1,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      app: 'minna-n5',
      settings: obj.settings as AppSettings | undefined,
      reviewItems: validReviewItems,
      practiceSessions: validSessions,
      ...(keepWritingCards ? { writingCards: validWritingCards } : {}),
      ...(keepDictation ? { dictationSessions: dictation } : {}),
      skippedDictationSessionsCount: rawDictation.length - dictation.length,
      ...(keepTranslation ? { translationSessions: translation } : {}),
      skippedTranslationSessionsCount: rawTranslation.length - translation.length,
      ...(keepComprehension ? { comprehensionSessions: comprehension } : {}),
      skippedComprehensionSessionsCount: rawComprehension.length - comprehension.length,
      ...(keepReading ? { readingSessions: reading } : {}),
      ...(Array.isArray(rawHistory) ? { answerHistory: answerHistory as AnswerHistoryEntry[] } : {}),
      ...(keepBookmarks ? { bookmarks: validBookmarks } : {}),
      ...(roadmap ? { roadmap } : {}),
      ...(roadmapIssue ? { roadmapIssue } : {}),
      ...(week0 ? { week0 } : {}),
      skippedWeek0Count: obj.week0 !== undefined && !week0 ? 1 : 0,
      skippedBookmarksCount: rawBookmarks.length - validBookmarks.length,
      skippedReadingSessionsCount: rawReading.length - reading.length,
      skippedWritingCardsCount,
      skippedReviewItemsCount,
      skippedSessionsCount,
    },
  };
}

export function mergeReviewItems(existing: ReviewItem[], incoming: ReviewItem[]): ReviewItem[] {
  const map = new Map<string, ReviewItem>();
  for (const item of existing) {
    map.set(item.targetId, item);
  }

  for (const item of incoming) {
    const prev = map.get(item.targetId);
    if (!prev) {
      map.set(item.targetId, item);
    } else {
      const prevTime = new Date(prev.updatedAt).getTime();
      const nextTime = new Date(item.updatedAt).getTime();
      if (nextTime >= prevTime) {
        map.set(item.targetId, item);
      }
    }
  }

  return Array.from(map.values());
}

export function mergeWritingCards(existing: WritingCard[], incoming: WritingCard[]): WritingCard[] {
  const map = new Map(existing.map((card) => [card.char, card]));
  for (const card of incoming) {
    const prev = map.get(card.char);
    if (!prev || new Date(card.updatedAt).getTime() >= new Date(prev.updatedAt).getTime()) {
      map.set(card.char, card);
    }
  }
  return [...map.values()];
}

export function mergePracticeSessions(
  existing: PracticeSession[],
  incoming: PracticeSession[],
): PracticeSession[] {
  const map = new Map<string, PracticeSession>();
  for (const s of existing) {
    map.set(s.id, s);
  }
  for (const s of incoming) {
    map.set(s.id, s);
  }
  return Array.from(map.values()).sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));
}

export async function createExportData(): Promise<ExportFile> {
  const [reviewItems, practiceSessions, writingCards, dictationSessions, translationSessions, comprehensionSessions, readingSessions, answerHistory, bookmarks, roadmapHistories] = await db.transaction(
    'r',
    [db.reviewItems, db.practiceSessions, db.writingCards, db.dictationSessions, db.translationSessions, db.comprehensionSessions, db.readingSessions, db.answerHistory, db.bookmarks, ...roadmapTables(db)],
    () => Promise.all([
      db.reviewItems.toArray(),
      db.practiceSessions.toArray(),
      db.writingCards.toArray(),
      db.dictationSessions.toArray(),
      db.translationSessions.toArray(),
      db.comprehensionSessions.toArray(),
      db.readingSessions.toArray(),
      db.answerHistory.toArray(),
      db.bookmarks.toArray(),
      readRoadmapHistories(db),
    ]),
  );

  const settings = loadSettings();

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    app: 'minna-n5',
    settings,
    reviewItems,
    practiceSessions,
    writingCards,
    dictationSessions,
    translationSessions,
    comprehensionSessions,
    readingSessions,
    answerHistory,
    bookmarks,
    roadmap: { version: 1, histories: roadmapHistories },
    week0: readWeek0(),
  };
}

export async function saveBackup(): Promise<'saved' | 'cancelled'> {
  const data = await createExportData();
  const file = new File([JSON.stringify(data, null, 2)], `minna-tien-do-${localDayKey(new Date())}.json`, {
    type: 'application/json',
  });
  if (!window.matchMedia('(pointer: coarse)').matches || !navigator.canShare?.({ files: [file] })) {
    downloadFile(file);
  } else {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'cancelled';
      downloadFile(file);
    }
  }
  writeLastBackup(new Date());
  return 'saved';
}

function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function isReplacePayload(mode: 'merge' | 'replace', ownerUserId: string | null): boolean {
  return mode === 'replace' && ownerUserId !== null;
}

export async function executeImport(
  importData: ParsedImportData,
  mode: 'merge' | 'replace',
): Promise<{ reviewCount: number; sessionCount: number; writingCount: number; dictationCount: number; translationCount: number; readingCount: number; readingDuplicates: number; roadmapCount: number; roadmapSkipped: number; week0Saved: boolean }> {
  let finalReviews: ReviewItem[] = [];
  let finalSessions: PracticeSession[] = [];
  let writingCount = 0;
  let dictationCount = 0;
  let translationCount = 0;
  let readingCount = 0;
  let readingDuplicates = 0;
  let roadmapCount = 0;
  let roadmapSkipped = 0;

  await db.transaction('rw', [db.reviewItems, db.practiceSessions, db.pendingSync, db.writingCards, db.dictationSessions, db.translationSessions, db.comprehensionSessions, db.readingSessions, db.answerHistory, db.lessonSetResults, db.bookmarks, ...roadmapTables(db)], async () => {
    if (mode === 'replace') {
      await db.reviewItems.clear();
      await db.practiceSessions.clear();
      await db.lessonSetResults.clear();
      finalReviews = importData.reviewItems;
      finalSessions = importData.practiceSessions;
    } else {
      const existingReviews = await db.reviewItems.toArray();
      const existingSessions = await db.practiceSessions.toArray();
      finalReviews = mergeReviewItems(existingReviews, importData.reviewItems);
      finalSessions = mergePracticeSessions(existingSessions, importData.practiceSessions);
    }

    if (importData.writingCards !== undefined) {
      let finalWritingCards: WritingCard[];
      if (mode === 'replace') {
        await db.writingCards.clear();
        finalWritingCards = importData.writingCards;
      } else {
        finalWritingCards = mergeWritingCards(await db.writingCards.toArray(), importData.writingCards);
      }
      await db.writingCards.bulkPut(finalWritingCards);
      writingCount = finalWritingCards.length;
    }

    await db.reviewItems.bulkPut(finalReviews);
    await db.practiceSessions.bulkPut(finalSessions);

    if (importData.dictationSessions !== undefined) {
      const sessions = mode === 'replace' ? importData.dictationSessions
        : mergeDictationSessions(await db.dictationSessions.toArray(), importData.dictationSessions);
      if (mode === 'replace') await db.dictationSessions.clear();
      await db.dictationSessions.bulkPut(sessions);
      dictationCount = sessions.length;
    }

    if (importData.translationSessions !== undefined) {
      const sessions = mode === 'replace' ? importData.translationSessions
        : mergeTranslationSessions(await db.translationSessions.toArray(), importData.translationSessions);
      if (mode === 'replace') await db.translationSessions.clear();
      await db.translationSessions.bulkPut(sessions);
      translationCount = sessions.length;
    }

    if (importData.comprehensionSessions !== undefined) {
      const sessions = mode === 'replace' ? importData.comprehensionSessions
        : mergeComprehensionSessions(await db.comprehensionSessions.toArray(), importData.comprehensionSessions);
      if (mode === 'replace') await db.comprehensionSessions.clear();
      await db.comprehensionSessions.bulkPut(sessions);
    }

    if (importData.readingSessions !== undefined) {
      if (mode === 'replace') {
        await db.readingSessions.clear();
        await db.readingSessions.bulkPut(importData.readingSessions);
        readingCount = importData.readingSessions.length;
      } else {
        const { added, duplicates } = mergeReadingSessions(await db.readingSessions.toArray(), importData.readingSessions);
        await db.readingSessions.bulkPut(added);
        readingCount = added.length;
        readingDuplicates = duplicates;
      }
    }

    if (importData.answerHistory !== undefined) {
      if (mode === 'replace') await db.answerHistory.clear();
      const existingIds = new Set(await db.answerHistory.toCollection().primaryKeys());
      const unique = new Map(importData.answerHistory.map((entry) => [entry.id, entry]));
      await db.answerHistory.bulkAdd([...unique.values()].filter((entry) => !existingIds.has(entry.id)));
    }

    if (importData.bookmarks !== undefined) {
      const nextBookmarks = mode === 'replace'
        ? importData.bookmarks
        : mergeBookmarks(await db.bookmarks.toArray(), importData.bookmarks);
      if (mode === 'replace') await db.bookmarks.clear();
      await db.bookmarks.bulkPut(nextBookmarks);
    }

    if (importData.roadmap !== undefined) {
      if (mode === 'replace') {
        await replaceRoadmap(importData.roadmap, db);
        roadmapCount = importData.roadmap.length;
      } else {
        const merged = await mergeRoadmap(importData.roadmap, db);
        roadmapCount = merged.added;
        roadmapSkipped = merged.skipped;
      }
    }

    const pendingId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `import-${Date.now()}`;

    await db.pendingSync.add({
      id: pendingId,
      payload: {
        v: 1,
        kind: 'import',
        reviewItems: finalReviews,
        sessions: finalSessions,
        replaced: isReplacePayload(mode, getOwnerUserId()),
      },
      createdAt: Date.now(),
    });
  });

  const week0Saved = importData.week0 === undefined || restoreWeek0(importData.week0, mode);

  if (importData.roadmap !== undefined && (mode === 'replace' || roadmapCount > 0)) announceRoadmapReset();

  return {
    reviewCount: finalReviews.length,
    sessionCount: finalSessions.length,
    writingCount,
    dictationCount,
    translationCount,
    readingCount,
    readingDuplicates,
    roadmapCount,
    roadmapSkipped,
    week0Saved,
  };
}

export async function wipeAllLocalData(): Promise<void> {
  clearAccountLink();
  const { error } = await signOut({ local: true });
  if (error) throw error;
  await executeWipeAllData();
}

export async function executeWipeAllData(): Promise<void> {
  await db.transaction('rw', [db.reviewItems, db.practiceSessions, db.pendingSync, db.writingCards, db.dictationSessions, db.translationSessions, db.comprehensionSessions, db.readingSessions, db.answerHistory, db.lessonSetResults, db.bookmarks, ...roadmapTables(db)], async () => {
    await db.reviewItems.clear();
    await db.practiceSessions.clear();
    await db.pendingSync.clear();
    await db.writingCards.clear();
    await db.dictationSessions.clear();
    await db.translationSessions.clear();
    await db.comprehensionSessions.clear();
    await db.readingSessions.clear();
    await db.answerHistory.clear();
    await db.lessonSetResults.clear();
    await db.bookmarks.clear();
    await clearRoadmap(db);
  });
  announceRoadmapReset();

  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(DICTATION_SCOPE_KEY);
    window.localStorage.removeItem(TRANSLATION_CONFIG_KEY);
    window.localStorage.removeItem(READING_SCOPE_KEY);
    window.localStorage.removeItem(READING_DISPLAY_KEY);
    clearWeek0();
    writeLastBackup(null);
  }
  clearAccountLink();
}
