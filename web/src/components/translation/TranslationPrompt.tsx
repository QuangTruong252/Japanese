import { Furigana } from '@/components/Furigana';
import { lessonSetHref } from '@/lib/lesson-set-core';
import type { TranslationDirection } from '@/lib/translation';
import type { TranslationSession } from '@/lib/translation-session';
import type { TranslationSentence } from '@/lib/translation-data';

export const CONFIG_HREF = '/luyen-tap/dich-cau';

/** Phiên của Bài tập bài N quay về màn đó thay vì màn cấu hình Dịch phản xạ. */
export const backHref = (session: TranslationSession): string => session.lessonSet ? lessonSetHref(session.lessonSet.lesson) : CONFIG_HREF;

export function TranslationPrompt({ sentence, direction }: { sentence: TranslationSentence; direction: TranslationDirection }) {
  return direction === 'jp-vi'
    ? <Furigana text={sentence.jp} className="jp-display text-3xl font-bold text-foreground sm:text-4xl" />
    : <p className="break-words font-serif text-2xl font-semibold text-foreground sm:text-3xl">{sentence.vi}</p>;
}
