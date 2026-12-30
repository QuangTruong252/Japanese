'use client';

import { Furigana } from '@/components/Furigana';
import { cn } from '@/lib/utils';
import type { ReadingGlossaryEntry } from '@/types/reading';
import { readingWords } from './reading-text';

const CLOSING = /^[、。，．！？!?」』）)…]+$/;

function gluePunctuation<T extends { text: string; entryIds: string[] }>(runs: readonly T[]): T[][] {
  const chunks: T[][] = [];
  for (const run of runs) {
    if (chunks.length > 0 && run.entryIds.length === 0 && CLOSING.test(run.text)) chunks[chunks.length - 1].push(run);
    else chunks.push([run]);
  }
  return chunks;
}

export function ReadingText({
  sentenceId,
  jp,
  glossary,
  className,
  lookup = false,
  activeEntryId,
  onPick,
}: {
  sentenceId: string;
  jp: string;
  glossary: readonly ReadingGlossaryEntry[];
  className: string;
  lookup?: boolean;
  activeEntryId?: string | null;
  onPick?: (entryIds: string[], element: HTMLElement) => void;
}) {
  const words = readingWords(sentenceId, jp, glossary);
  const active = (ids: string[]) => !!activeEntryId && ids.includes(activeEntryId);
  const runNode = (run: (typeof words)[number][number], key: number) =>
    run.entryIds.length > 0 && onPick ? (
      <button
        key={key}
        type="button"
        data-reading-word=""
        aria-haspopup="dialog"
        aria-expanded={active(run.entryIds)}
        onClick={(e) => onPick(run.entryIds, e.currentTarget)}
        className={cn(
          'shrink-0 rounded-sm border-b-2 border-dotted border-primary/60 outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring',
          active(run.entryIds) ? 'bg-primary/25 text-primary' : lookup && 'bg-primary/12',
        )}
      >
        <Furigana text={run.text} className={className} />
      </button>
    ) : (
      <Furigana key={key} text={run.text} className={cn('shrink-0', className)} />
    );
  return (
    <span>
      {words.map((word, w) => (
        <span key={w} className="mr-[0.3em] inline-flex max-w-full flex-wrap items-baseline last:mr-0">
          {gluePunctuation(word).map((chunk, c) =>
            chunk.length === 1 ? (
              runNode(chunk[0], c)
            ) : (
              <span key={c} className="inline-flex shrink-0 items-baseline">
                {chunk.map((run, r) => runNode(run, r))}
              </span>
            ),
          )}
        </span>
      ))}
    </span>
  );
}
