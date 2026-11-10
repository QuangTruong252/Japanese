'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, X } from 'lucide-react';
import { Furigana } from '@/components/Furigana';
import { containsJapanese } from '@/lib/japanese';
import { reviewMatchingPairs, type PairReview } from '@/lib/matching-feedback';
import { cn } from '@/lib/utils';
import type { MatchingMistake, MatchingPair } from '@/types';

/** Vế phải của cặp là nghĩa tiếng Việt hoặc câu đáp tiếng Nhật (có furigana). */
function PairText({ text, className }: { text: string; className?: string }) {
  return containsJapanese(text) ? <Furigana text={text} zoomable={false} className={className} /> : <span className={className}>{text}</span>;
}

function WrongList({ label, texts }: { label: string; texts: string[] }) {
  return (
    <div>
      <p className="text-xs italic text-muted-foreground">{label}</p>
      {texts.map((text) => (
        <p key={text} className="flex items-start gap-1.5 text-destructive">
          <X className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <PairText text={text} className="min-w-0 font-medium line-through" />
        </p>
      ))}
    </div>
  );
}

/** Một cặp sai: từ bên trái, bên phải "Bạn ghép" (gạch ngang) và "Đúng". Icon luôn kèm chữ. */
export function WrongPairBlock({ review }: { review: PairReview }) {
  return (
    <li className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] items-center gap-3 rounded-xl border border-border bg-background/40 p-3">
      <PairText text={review.pair.jp} className="jp-vocab justify-center text-center text-xl font-bold text-foreground" />
      <div className="flex flex-col gap-2 border-l border-border pl-3 text-sm">
        {review.wrongVi.length > 0 && <WrongList label="Bạn ghép" texts={review.wrongVi} />}
        {review.pair.vi && (
          <div>
            <p className="text-xs italic text-muted-foreground">Đúng</p>
            <p className="flex items-start gap-1.5 text-success">
              <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <PairText text={review.pair.vi} className="min-w-0 font-semibold text-foreground" />
            </p>
          </div>
        )}
      </div>
    </li>
  );
}

/** Bảng mọi cặp: ba cột thẳng hàng; hàng sai có viền và ✕, hàng đúng có ✓ và mờ hơn. */
function AllPairsTable({ rows }: { rows: PairReview[] }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {rows.map(({ pair, wrongVi, correct }, i) => (
        <li
          key={`${pair.jp}-${i}`}
          className={cn(
            'grid grid-cols-[2rem_minmax(0,0.8fr)_minmax(0,1.2fr)] items-center gap-3 rounded-xl border px-3 py-2',
            correct ? 'border-border opacity-70' : 'border-destructive bg-destructive/10',
          )}
        >
          <span className={cn('flex size-8 items-center justify-center rounded-full', correct ? 'bg-success/15 text-success' : 'bg-destructive/15 text-destructive')}>
            {correct ? <Check className="size-5 stroke-[2.5]" aria-hidden="true" /> : <X className="size-5 stroke-[2.5]" aria-hidden="true" />}
            <span className="sr-only">{correct ? 'Đúng' : 'Sai'}</span>
          </span>
          <PairText text={pair.jp} className="jp-vocab justify-center text-center text-lg font-bold text-foreground" />
          <div className="min-w-0 border-l border-border pl-3 text-sm">
            <PairText text={pair.vi} className="font-medium text-foreground" />
            {wrongVi.map((vi) => (
              <p key={vi} className="text-xs text-destructive line-through">
                Bạn ghép: {vi}
              </p>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Các cặp ghép sai của một câu (và, khi `expandable`, nút mở bảng mọi cặp). Dùng chung cho phản hồi, màn kết quả và Điểm yếu.
 * Mở bảng thì tự cuộn tới bảng vừa mở, vì vùng cha thường là vùng cuộn có chiều cao giới hạn.
 */
export function MatchingMistakes({
  pairs,
  userAnswer,
  mistakes,
  expandable = false,
}: {
  pairs: readonly MatchingPair[];
  userAnswer: string | undefined;
  /** Cặp sai có cấu trúc của lượt vừa làm; bỏ trống thì suy từ chuỗi (lịch sử cũ). */
  mistakes?: readonly MatchingMistake[];
  expandable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const table = useRef<HTMLDivElement>(null);
  const { rows, wrong } = reviewMatchingPairs(pairs, userAnswer, mistakes);

  useEffect(() => {
    if (!open) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    table.current?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }, [open]);

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {wrong.map((review, i) => (
          <WrongPairBlock key={`${review.pair.jp}-${i}`} review={review} />
        ))}
      </ul>
      {expandable && rows.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
            className="mx-auto inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm font-medium text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring"
          >
            {open ? 'Thu gọn' : `Xem cả ${rows.length} cặp`}
            {open ? <ChevronUp className="size-4" aria-hidden="true" /> : <ChevronDown className="size-4" aria-hidden="true" />}
          </button>
          {open && (
            <div ref={table}>
              <AllPairsTable rows={rows} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
