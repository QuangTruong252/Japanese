import { dialogueAnchorId } from '@/lib/kaiwa';
import { AVAILABLE_N5_LESSONS, loadLessonData } from '@/lib/lessons';
import { getAllKanji } from '@/lib/lookup';
import { kanjiHref } from '@/lib/origin';
import { vocabTargetId } from '@/lib/vocab-filter';
import { BookmarksContent, type BookmarkCatalogEntry } from './BookmarksContent';

export const metadata = {
  title: 'Sổ tay · MaiPace',
};

export default async function BookmarksPage() {
  const lessonsData = await Promise.all(AVAILABLE_N5_LESSONS.map((n) => loadLessonData(n)));
  const catalog: Record<string, BookmarkCatalogEntry> = {};

  for (const { lesson, vocab } of lessonsData) {
    const lessonNum = lesson.number;

    vocab.forEach((w, i) => {
      const entry: BookmarkCatalogEntry = {
        jp: w.word,
        vi: w.meaning.vi,
        href: `/hoc/${lessonNum}#vocab-${w.id}`,
        ...(w.hanviet ? { sub: w.hanviet } : {}),
      };
      catalog[`vocab:${vocabTargetId(lessonNum, i)}`] = entry;
      catalog[`vocab:${w.id}`] = entry;
    });

    for (const g of lesson.grammar) {
      catalog[`grammar:${g.id}`] = {
        jp: g.pattern.vi,
        vi: g.title.vi,
        href: `/hoc/${lessonNum}/ngu-phap/${g.id}`,
      };
    }

    for (const dialogue of lesson.dialogues ?? []) {
      dialogue.lines.forEach((line, lineIdx) => {
        const anchor = dialogueAnchorId(dialogue.id, lineIdx);
        catalog[`sentence:${dialogue.id}-${lineIdx}`] = {
          jp: line.jp,
          vi: line.translation.vi,
          href: `/hoc/${lessonNum}#${anchor}`,
        };
      });
    }
  }

  for (const k of getAllKanji()) {
    catalog[`kanji:${k.character}`] = {
      jp: k.character,
      vi: k.meanings.vi.join(', '),
      href: kanjiHref(k.character, 'so-tay'),
      ...(k.hanviet ? { sub: k.hanviet } : {}),
    };
  }

  return <BookmarksContent catalog={catalog} />;
}
