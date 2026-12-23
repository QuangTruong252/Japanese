import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getAllKanji, getKanjiLesson } from '@/lib/lookup';
import { hasStrokes } from '@/lib/strokes';
import { WritingPicker, type KanjiGroup } from './WritingPicker';

export const metadata: Metadata = {
  title: 'Luyện viết · MaiPace',
};

// Tính ở server: getKanjiLesson cần chỉ mục từ vựng mọi bài, không được đi theo vào bundle client.
function buildKanjiGroups(): KanjiGroup[] {
  const byLesson = new Map<number | undefined, KanjiGroup['cells']>();
  for (const k of getAllKanji()) {
    // Chữ chưa có dữ liệu nét thì không viết được, mời chọn sẽ ra phiên rỗng.
    if (!hasStrokes(k.character)) continue;
    const lesson = getKanjiLesson(k);
    byLesson.set(lesson, [...(byLesson.get(lesson) ?? []), { char: k.character, hanviet: k.hanviet ?? '' }]);
  }
  const lessons = [...byLesson.keys()].filter((l): l is number => l !== undefined).sort((a, b) => a - b);
  const groups = lessons.map((l) => ({ id: `bai-${l}`, title: `Bài ${l}`, cells: byLesson.get(l)! }));
  const rest = byLesson.get(undefined);
  return rest ? [...groups, { id: 'khac', title: 'Kanji khác', cells: rest }] : groups;
}

export default function WritingPage() {
  return (
    // Suspense vì WritingPicker đọc useSearchParams (tab mở sẵn).
    <Suspense fallback={<div className="mx-auto mt-24 h-96 w-full max-w-5xl animate-pulse rounded-xl border border-border bg-card" />}>
      <WritingPicker kanjiGroups={buildKanjiGroups()} />
    </Suspense>
  );
}
