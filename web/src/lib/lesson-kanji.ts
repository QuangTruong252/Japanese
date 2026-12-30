import type { KanjiData } from '../types/lookup.ts';
import { stripFurigana } from './japanese.ts';
import { getKanjiByChar, getLessonVocabWords, isKanjiTaughtIn } from './lookup.ts';
import { isLessonNumber, LAST_LESSON } from './lesson-range.ts';

export interface LessonKanjiGroup {
  fresh: KanjiData[];
  review: KanjiData[];
}

const KANJI_CHAR_REGEX = /[\u4e00-\u9faf]/g;

let cachedByLesson: Map<number, LessonKanjiGroup> | null = null;

function buildLessonKanjiMap(): Map<number, LessonKanjiGroup> {
  const map = new Map<number, LessonKanjiGroup>();
  const seenGlobal = new Set<string>();

  for (let lesson = 1; lesson <= LAST_LESSON; lesson++) {
    const fresh: KanjiData[] = [];
    const review: KanjiData[] = [];
    const seenHere = new Set<string>();

    for (const item of getLessonVocabWords(lesson)) {
      const surface = stripFurigana(item.word).replace(/\[[^\]]*\]/g, '');
      const matches = surface.match(KANJI_CHAR_REGEX);
      if (!matches) continue;

      for (const ch of matches) {
        if (seenHere.has(ch)) continue;
        const kanji = getKanjiByChar(ch);
        if (!kanji || !isKanjiTaughtIn(kanji, lesson)) continue;
        seenHere.add(ch);

        if (seenGlobal.has(ch)) {
          review.push(kanji);
        } else {
          seenGlobal.add(ch);
          fresh.push(kanji);
        }
      }
    }

    map.set(lesson, { fresh, review });
  }

  return map;
}

export function getKanjiForLesson(lesson: number): LessonKanjiGroup {
  if (!isLessonNumber(lesson)) {
    return { fresh: [], review: [] };
  }
  cachedByLesson ??= buildLessonKanjiMap();
  const group = cachedByLesson.get(lesson);
  return group ? { fresh: [...group.fresh], review: [...group.review] } : { fresh: [], review: [] };
}
