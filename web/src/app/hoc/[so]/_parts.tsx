'use client';

import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight } from 'lucide-react';
import { db } from '@/lib/db';
import { useActiveDrafts } from '@/lib/active-drafts';
import { CHECKPOINT_PART, partScore } from '@/lib/lesson-set-core';
import { resolveLessonNextStep } from '@/lib/lesson-progress';
import { useLessonSet } from '@/components/lesson-set/useLessonSet';
import { buttonVariants } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { TornCard } from '@/components/PaperKit';
import { cn } from '@/lib/utils';

/** Thẻ hành động chính của bài: tiến độ từ vựng + bài tập + nút bước tiếp theo. */
export function LessonHeroCard({
  lessonNum,
  totalVocab,
  freshKanjiCount,
  className,
}: {
  lessonNum: number;
  totalVocab: number;
  freshKanjiCount?: number;
  className?: string;
}) {
  const drafts = useActiveDrafts();
  const vocabDraft = drafts.vocabDraft?.lesson === lessonNum ? drafts.vocabDraft : null;
  const set = useLessonSet(lessonNum);

  // Đọc bài không tạo reviewItems, nên 0 là đúng khi chưa học từ nào.
  const prefix = `vocab-${String(lessonNum).padStart(2, '0')}-`;
  const learnedCount = useLiveQuery(
    () => db.reviewItems.where('targetId').startsWith(prefix).count(),
    [prefix],
    0,
  );

  const checkpointScore = set.records
    ? partScore(lessonNum, CHECKPOINT_PART, set.records)
    : undefined;

  const { kicker, ctaText, href } = resolveLessonNextStep({
    lessonNum,
    vocabDraft,
    learnedCount,
    totalVocab,
    practiceDone: set.done,
    practiceTotal: set.ready ? set.parts.length : 0,
    checkpointScore,
  });

  const summaryLine =
    `Từ vựng ${learnedCount}/${totalVocab}` +
    (set.ready ? ` · Bài tập ${set.done}/${set.parts.length}` : '') +
    (freshKanjiCount ? ` · ${freshKanjiCount} Kanji mới` : '');

  return (
    <section aria-labelledby="lesson-vocab-card" className={className}>
      <TornCard>
        <p id="lesson-vocab-card" className="font-serif text-sm font-bold tracking-wide text-primary">
          {kicker}
        </p>
        <Progress
          value={learnedCount}
          max={Math.max(totalVocab, 1)}
          getAriaValueText={() => `${learnedCount} trên ${totalVocab} từ đã vào lịch ôn`}
          className="mt-3 flex-col items-start gap-1.5"
        >
          <span className="order-last text-sm tabular-nums text-muted-foreground">
            {summaryLine}
          </span>
        </Progress>
        <Link
          href={href}
          className={cn(
            buttonVariants({ size: 'quiz' }),
            'mt-5 h-auto min-h-12 w-full py-3 font-semibold',
          )}
        >
          <span className="whitespace-normal text-center">{ctaText}</span>
          <ArrowRight aria-hidden="true" />
        </Link>
      </TornCard>
    </section>
  );
}
