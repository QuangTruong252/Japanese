'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, X } from 'lucide-react';
import { CorrectAnswerText, TranscriptCard, useComprehensionLines } from '@/components/comprehension/ComprehensionParts';
import { Skeleton } from '@/components/ui/skeleton';
import { buttonVariants } from '@/components/ui/button';
import { comprehensionItem } from '@/lib/comprehension';
import { comprehensionBackHref, comprehensionTally, type ComprehensionSession } from '@/lib/comprehension-session';
import { stopClip } from '@/lib/audio-clip';
import { cn } from '@/lib/utils';
import type { ComprehensionItem } from '@/types/drills';

/** Lời thoại của câu sai; chỉ nạp khi người học mở ra. */
function WrongTranscript({ item }: { item: ComprehensionItem }) {
  const { lines, failed } = useComprehensionLines(item);
  if (lines) return <TranscriptCard lines={lines} />;
  return failed ? <p role="alert" className="text-sm text-destructive">Không nạp được lời thoại.</p> : <Skeleton className="h-32 w-full rounded-xl" />;
}

export function ComprehensionResults({ session }: { session: ComprehensionSession }) {
  const [opened, setOpened] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Vào màn kết quả: focus tiêu đề; rời màn (về hub, đóng) thì dừng âm đang phát từ thẻ lời thoại.
  useEffect(() => { heading.current?.focus(); return stopClip; }, []);
  const { correct, total } = comprehensionTally(session);
  const backHref = comprehensionBackHref(session);
  const wrong = session.items
    .map((id, index) => ({ item: comprehensionItem(id), correct: session.answers[index]?.correct }))
    .filter((row): row is { item: ComprehensionItem; correct: false } => !!row.item && row.correct === false);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto py-4 scroll-fade">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 pb-8 md:max-w-[760px]">
        <Link href={backHref} aria-label="Đóng kết quả" className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'size-11 rounded-xl')}><X aria-hidden="true" /></Link>
        <div role="status" className="sr-only">Xong bài nghe hiểu. Đúng {correct} trên {total} câu.</div>
        <h1 ref={heading} tabIndex={-1} className="font-serif text-3xl font-semibold outline-none sm:text-4xl">Xong bài nghe hiểu</h1>
        <div>
          <p className="text-muted-foreground">Đúng</p>
          <p className="font-serif text-muted-foreground"><span className="text-7xl font-semibold text-primary">{correct}</span><span className="ml-2 text-2xl font-semibold">/ {total} câu</span></p>
        </div>

        {wrong.length > 0 && (
          <section aria-labelledby="comprehension-weak" className="flex flex-col gap-3 border-t border-border pt-6">
            <h2 id="comprehension-weak" className="font-serif text-2xl font-semibold">Câu cần nghe lại</h2>
            <ul className="flex flex-col gap-3">
              {wrong.map(({ item }) => {
                const open = opened === item.id;
                return (
                  <li key={item.id} className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">{item.questionVi}</p>
                        <p className="text-sm text-muted-foreground">Đáp án: <span className="jp font-medium text-foreground"><CorrectAnswerText item={item} /></span></p>
                      </div>
                      <button type="button" aria-expanded={open} onClick={() => { stopClip(); setOpened(open ? null : item.id); }} className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-primary">
                        {open ? 'Ẩn lời thoại' : 'Xem lời thoại'}<ChevronRight className={cn('size-4', open && 'rotate-90')} aria-hidden="true" />
                      </button>
                    </div>
                    {open && <div className="mt-4"><WrongTranscript item={item} /></div>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <Link href={backHref} className={buttonVariants({ size: 'quiz' })}>{session.lessonSet ? `Về Bài tập bài ${session.lessonSet.lesson}` : 'Về Nghe hiểu'}</Link>
      </div>
    </div>
  );
}
