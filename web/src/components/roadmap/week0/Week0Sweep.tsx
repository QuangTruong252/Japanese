'use client';

import { useEffect } from 'react';
import { Furigana } from '@/components/Furigana';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Rating } from '@/lib/week0';
import type { VocabWord } from '@/types';

const CHOICES: { rating: Rating; label: string; key: string }[] = [
  { rating: 'know', label: 'Biết', key: '1' },
  { rating: 'unsure', label: 'Không chắc', key: '2' },
  { rating: 'unknown', label: 'Không biết', key: '3' },
];

/** Một từ mỗi lần, tự đánh giá có biết nghĩa không. Phím 1–3 chọn, Backspace quay lại từ trước. */
export function Week0Sweep({ word, lesson, index, total, onRate, onBack }: {
  word: VocabWord; lesson: number; index: number; total: number; onRate: (r: Rating) => void; onBack: (() => void) | null;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement | null)?.closest('input, textarea, select')) return;
      const choice = CHOICES.find(c => c.key === e.key);
      if (choice) { e.preventDefault(); onRate(choice.rating); }
      else if (e.key === 'Backspace' && onBack) { e.preventDefault(); onBack(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onRate, onBack]);

  return (
    <div className="mx-auto max-w-xl space-y-6 pt-2">
      <p className="text-sm text-muted-foreground tabular-nums">
        Từ {index + 1}/{total} · Bài {lesson}
      </p>
      <div
        className="flex min-h-48 items-center justify-center rounded-2xl border border-border bg-card px-4 py-8 text-center"
        aria-live="polite"
      >
        <Furigana text={word.word} className="jp-display text-3xl font-bold sm:text-4xl" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        {CHOICES.map(c => (
          <button
            key={c.rating}
            type="button"
            onClick={() => onRate(c.rating)}
            className={cn(buttonVariants({ variant: 'outline', size: 'quiz' }), 'w-full px-2')}
          >
            {c.label}
          </button>
        ))}
      </div>
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring"
        >
          Quay lại từ trước
        </button>
      )}
    </div>
  );
}
