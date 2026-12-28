import { db } from './db.ts';
import { formatDayShort, startOfLocalDay } from './stats.ts';

/** Lần sao lưu gần nhất và yêu cầu trình duyệt giữ dữ liệu. Tách khỏi backup.ts vì AppNav dùng ở mọi trang. */
export const LAST_BACKUP_KEY = 'jp:last-backup-at';

const listeners = new Set<() => void>();

/** Mốc ISO của lần sao lưu gần nhất; giá trị hỏng hoặc bộ nhớ bị chặn thì coi như chưa sao lưu. */
export function readLastBackup(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LAST_BACKUP_KEY);
    // `new Date` nhận cả chuỗi lạ như "abc 1", nên chỉ tin đúng dạng do app ghi. Ngày hỏng làm toISOString ném lỗi.
    return raw && new Date(raw).toISOString() === raw ? raw : null;
  } catch {
    return null;
  }
}

/** Truyền null để xóa. Không ghi được thì chỉ sai lời nhắc, file sao lưu vẫn dùng được. */
export function writeLastBackup(at: Date | null): void {
  try {
    if (at) window.localStorage.setItem(LAST_BACKUP_KEY, at.toISOString());
    else window.localStorage.removeItem(LAST_BACKUP_KEY);
  } catch { /* Bộ nhớ bị chặn. */ }
  listeners.forEach((fn) => fn());
}

export function subscribeLastBackup(fn: () => void): () => void {
  listeners.add(fn);
  window.addEventListener('storage', fn);
  return () => { listeners.delete(fn); window.removeEventListener('storage', fn); };
}

export const lastBackupText = (at: string | null): string =>
  at ? `Lần gần nhất: ${formatDayShort(new Date(at))}` : 'Chưa sao lưu lần nào';

/** Đã sao lưu hôm nay hoặc trong 6 ngày trước, tính theo ngày địa phương để nhịp nhắc khớp mỗi tuần một lần. */
export function backedUpRecently(at: string | null, now = new Date()): boolean {
  if (!at) return false;
  const days = Math.round((startOfLocalDay(now).getTime() - startOfLocalDay(new Date(at)).getTime()) / 86_400_000);
  return days >= 0 && days <= 6;
}

/** Xin trình duyệt không tự dọn IndexedDB khi máy thiếu chỗ. Chỉ xin khi đã có dữ liệu học cần giữ. */
export async function requestPersistentStorage(): Promise<void> {
  try {
    if (!navigator.storage?.persist || await navigator.storage.persisted()) return;
    const counts = await Promise.all([
      db.reviewItems, db.practiceSessions, db.writingCards, db.dictationSessions, db.translationSessions,
      db.comprehensionSessions, db.readingSessions, db.bookmarks, db.roadmapEnrollments,
    ].map((table) => table.count()));
    if (counts.some((count) => count > 0)) await navigator.storage.persist();
  } catch { /* Không hỗ trợ hoặc bị từ chối: app vẫn chạy như trước. */ }
}
