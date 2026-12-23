import Link from 'next/link';
import { PenLine } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { kanjiHref, writingHref } from '@/lib/origin';
import { hasStrokes } from '@/lib/strokes';
import { cn } from '@/lib/utils';
import type { KanjiData } from '@/types/lookup';

function KanjiCard({ kanji, lessonNum }: { kanji: KanjiData; lessonNum: number }) {
  const meaning = kanji.meanings.vi[0] ?? '';

  return (
    <Link
      href={kanjiHref(kanji.character, `bai-${lessonNum}`)}
      aria-label={`${kanji.character}${kanji.hanviet ? ` (${kanji.hanviet})` : ''}${meaning ? ` — ${meaning}` : ''}`}
      className={cn(
        'flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-card px-2 py-3 text-center outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring',
      )}
    >
      <span lang="ja" className="jp-display text-3xl font-bold leading-tight text-foreground">
        {kanji.character}
      </span>
      {kanji.hanviet && (
        <span className="text-xs font-semibold uppercase tracking-wide text-primary">
          {kanji.hanviet}
        </span>
      )}
      {meaning && (
        <span className="w-full truncate text-xs text-muted-foreground">{meaning}</span>
      )}
    </Link>
  );
}

/** Danh sách Kanji xuất hiện trong bài học, tách chữ mới và chữ gặp lại. */
export function LessonKanjiPanel({
  lessonNum,
  fresh,
  review,
}: {
  lessonNum: number;
  fresh: KanjiData[];
  review: KanjiData[];
}) {
  // Chữ chưa có dữ liệu nét không viết được: bỏ ra để nút không mở phiên rỗng.
  const charsOf = (kanji: KanjiData[]) => kanji.map((k) => k.character).filter(hasStrokes).join('');
  const freshChars = charsOf(fresh);
  const writeChars = freshChars || charsOf(review);
  const writeLink = writeChars ? (
    <Link
      href={writingHref(writeChars, `bai-${lessonNum}`)}
      className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 gap-2')}
    >
      <PenLine className="size-4" aria-hidden="true" />
      <span>Luyện viết Kanji bài này</span>
    </Link>
  ) : null;

  if (fresh.length === 0 && review.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Bài {lessonNum} chưa có Kanji.
      </p>
    );
  }

  return (
    <div className="space-y-8">
      {fresh.length > 0 && (
        <section aria-labelledby="lesson-kanji-fresh" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="lesson-kanji-fresh" className="text-lg font-semibold text-foreground">
              Chữ mới bài này
            </h2>
            {freshChars && writeLink}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {fresh.map((k) => (
              <KanjiCard key={k.character} kanji={k} lessonNum={lessonNum} />
            ))}
          </div>
        </section>
      )}

      {review.length > 0 && (
        <section aria-labelledby="lesson-kanji-review" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="lesson-kanji-review" className="text-lg font-semibold text-foreground">
              Gặp lại trong bài
            </h2>
            {!freshChars && writeLink}
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {review.map((k) => (
              <KanjiCard key={k.character} kanji={k} lessonNum={lessonNum} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
