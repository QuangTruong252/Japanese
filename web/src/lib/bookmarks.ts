import type { BookmarkItem, BookmarkKind } from '../types/index.ts';
import { db } from './db.ts';

export const VALID_BOOKMARK_KINDS: readonly BookmarkKind[] = ['vocab', 'grammar', 'kanji', 'sentence'];

const VALID_KINDS_SET = new Set<string>(VALID_BOOKMARK_KINDS);

export function bookmarkId(kind: BookmarkKind, targetId: string): string {
  return `${kind}:${targetId}`;
}

const isValidIsoDate = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value));

export function validateBookmarkItem(raw: unknown): BookmarkItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.kind !== 'string' || !VALID_KINDS_SET.has(obj.kind)) return null;
  if (typeof obj.targetId !== 'string' || obj.targetId.trim().length === 0) return null;
  if (typeof obj.lesson !== 'number' || !Number.isInteger(obj.lesson) || obj.lesson < 0 || obj.lesson > 25) return null;
  if (!isValidIsoDate(obj.createdAt)) return null;

  const kind = obj.kind as BookmarkKind;
  const targetId = obj.targetId.trim();
  return {
    id: bookmarkId(kind, targetId),
    kind,
    targetId,
    lesson: obj.lesson,
    createdAt: obj.createdAt,
  };
}

export function mergeBookmarks(existing: BookmarkItem[], incoming: BookmarkItem[]): BookmarkItem[] {
  const map = new Map<string, BookmarkItem>();
  for (const item of existing) {
    map.set(item.id, item);
  }
  for (const item of incoming) {
    const prev = map.get(item.id);
    if (!prev || Date.parse(item.createdAt) > Date.parse(prev.createdAt)) {
      map.set(item.id, item);
    }
  }
  return [...map.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

export async function toggleBookmark(input: {
  kind: BookmarkKind;
  targetId: string;
  lesson: number;
}): Promise<boolean> {
  const id = bookmarkId(input.kind, input.targetId);
  const existing = await db.bookmarks.get(id);
  if (existing) {
    await db.bookmarks.delete(id);
    return false;
  }
  await db.bookmarks.put({
    id,
    kind: input.kind,
    targetId: input.targetId,
    lesson: input.lesson,
    createdAt: new Date().toISOString(),
  });
  return true;
}

export async function removeBookmark(id: string): Promise<void> {
  await db.bookmarks.delete(id);
}

export async function listBookmarks(kind?: BookmarkKind): Promise<BookmarkItem[]> {
  const rows = kind
    ? await db.bookmarks.where('kind').equals(kind).toArray()
    : await db.bookmarks.toArray();
  return rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}
