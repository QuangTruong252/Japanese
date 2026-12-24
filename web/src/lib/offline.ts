import Dexie from 'dexie';
import { db } from './db.ts';
import { loadSettings } from './settings.ts';
import { countLearnedByLesson, pickActiveLesson } from './stats.ts';

/** File `offline-manifest.json` ghi ra sau mỗi lần build. */
interface OfflineManifest {
  build: string;
  files: string[];
  pages: string[];
  vocabCounts: Record<string, number>;
}

/**
 * Trang cần có sẵn khi mất mạng: mọi trang chung, và các trang bài từ một bài trước đến hai bài sau mỗi bài đang học.
 * Trang riêng từng chữ kanji quá nhiều nên chỉ lưu khi người học đã mở.
 */
export function pagesToKeep(pages: string[], lessons: number[]): string[] {
  const near = new Set(lessons.flatMap((n) => [n - 1, n, n + 1, n + 2]));
  return pages.filter((path) => {
    const lesson = /^\/hoc\/(\d+)(?:\/|$)/.exec(path);
    return lesson ? near.has(Number(lesson[1])) : !path.startsWith('/hoc/tra-cuu/kanji/');
  });
}

/** Bài đang học theo Hôm nay, và bài của việc Lộ trình mới nhất vì lịch có thể đi trước số từ đã học. */
export async function currentLessons(vocabCounts: OfflineManifest['vocabCounts']): Promise<number[]> {
  const learned = await db.reviewItems.where('targetId').startsWith('vocab-').primaryKeys();
  const lessons = [pickActiveLesson(
    Object.entries(vocabCounts).map(([number, vocabCount]) => ({ number: Number(number), vocabCount })),
    countLearnedByLesson(learned),
    loadSettings().learnedThroughLesson,
  )];
  const enrollment = await db.roadmapEnrollments.where('state').notEqual('ended').first();
  if (enrollment) {
    const work = await db.roadmapWork.where('[enrollmentId+day]')
      .between([enrollment.id, Dexie.minKey], [enrollment.id, Dexie.maxKey])
      .reverse().filter((item) => item.lesson !== null).first();
    if (work?.lesson) lessons.push(work.lesson);
  }
  return lessons;
}

let manifest: Promise<OfflineManifest> | undefined;

function loadManifest(): Promise<OfflineManifest> {
  manifest ??= fetch('/offline-manifest.json', { cache: 'no-store' }).then((res) => {
    if (!res.ok) throw new Error(`offline-manifest: ${res.status}`);
    return res.json();
  });
  // Lỗi mạng thì bỏ kết quả để lần chuyển trang sau thử lại.
  manifest.catch(() => { manifest = undefined; });
  return manifest;
}

// Hết chỗ trên máy: thôi tải sẵn đến lần mở app sau, vì thử lại ở mỗi trang chỉ tốn mạng.
let full = false;

/** Nhờ service worker tải nốt phần còn thiếu và lưu trang đang mở. Đủ rồi thì service worker không tải gì. */
export async function requestOfflineCopy(visited: string): Promise<void> {
  if (full) return;
  const { build, files, pages, vocabCounts } = await loadManifest();
  const lessons = await currentLessons(vocabCounts);
  // Dùng `ready` thay cho `controller`: lần cài đầu, service worker đã chạy nhưng chưa điều khiển trang này.
  const { active } = await navigator.serviceWorker.ready;
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { full = true; };
  active?.postMessage({ type: 'precache', build, files, pages: pagesToKeep(pages, lessons), visited }, [port2]);
}
