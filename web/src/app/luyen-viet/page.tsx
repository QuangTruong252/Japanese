import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getAllKanji, getKanjiLesson } from '@/lib/lookup';
import { hasStrokes } from '@/lib/strokes';
import { WritingPicker, type KanjiGroup } from './WritingPicker';

export const metadata: Metadata = {
  title: 'Luyện viết · MaiPace',
};

function buildKanjiGroups(): KanjiGroup[] {
  const byLesson = new Map<number | undefined, KanjiGroup['cells']>();
  for (const k of getAllKanji()) {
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
    <Suspense fallback={<div className="mx-auto mt-24 h-96 w-full max-w-5xl animate-pulse rounded-xl border border-border bg-card" />}>
      <WritingPicker kanjiGroups={buildKanjiGroups()} />
    </Suspense>
  );
}
