'use client';

import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import { Check, ChevronRight, X } from 'lucide-react';
import { loadDrills } from '@/lib/catalogs';
import { loadLessons } from '@/lib/lessons';
import { emphasisSegments, splitMixedText } from '@/lib/grammar';
import { localDayKey } from '@/lib/stats';
import { Furigana } from '@/components/Furigana';
import { SectionHeader } from '@/components/PaperKit';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { MixUp, PairNote } from '@/lib/mix-ups';
import type { AnswerHistoryEntry } from '@/lib/weak-points';
import type { Lesson, QuestionItem } from '@/types';

type MixUpModule = typeof import('@/lib/mix-ups');
type MixUpLib = Omit<MixUpModule, 'summarizeMixUps' | 'selectMixUpQuestions' | 'mistakeSource'> & {
  summarizeMixUps: (history: AnswerHistoryEntry[]) => MixUp[];
  selectMixUpQuestions: (pool: QuestionItem[], pairId: string, history: AnswerHistoryEntry[], maxLesson: number) => QuestionItem[];
  mistakeSource: (lessons: Lesson[], entry: AnswerHistoryEntry) => { lesson: number; grammarId?: string };
};

const VISIBLE_PAIRS = 3;
const VISIBLE_SENTENCES = 3;
const KIND_LABEL: Record<MixUp['kind'], string> = { particle: 'Trợ từ', verb: 'Nhóm động từ', adjective: 'Loại tính từ' };

export function dayLabel(date: Date, now: Date): string {
  if (localDayKey(date) === localDayKey(now)) return 'hôm nay';
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return localDayKey(date) === localDayKey(yesterday) ? 'hôm qua' : date.toLocaleDateString('vi-VN');
}

export function useMixUpLib(enabled: boolean, attempt: number, maxLesson: number): MixUpLib | 'failed' | null {
  const [lib, setLib] = useState<MixUpLib | 'failed' | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    Promise.all([import('@/lib/mix-ups'), loadDrills(maxLesson)]).then(
      ([loaded, drills]) => {
        if (!active) return;
        setLib({
          ...loaded,
          summarizeMixUps: (history) => loaded.summarizeMixUps(history, drills.items),
          selectMixUpQuestions: (pool, pairId, history, max) => loaded.selectMixUpQuestions(pool, pairId, history, max, drills.items),
          mistakeSource: (lessons, entry) => loaded.mistakeSource(lessons, entry, drills.items),
        });
      },
      () => { if (active) setLib('failed'); },
    );
    return () => { active = false; };
  }, [enabled, attempt, maxLesson]);
  return lib;
}

const pairText = (pair: MixUp): string => pair.labels.join(' ↔ ');

function MixedText({ text }: { text: string }) {
  return splitMixedText(text).map((part, i) => part.japanese ? <Furigana key={i} text={part.text} marks={emphasisSegments(part.text)} /> : part.text);
}

function Answer({ ok, label, text }: { ok: boolean; label: string; text: string }) {
  const Icon = ok ? Check : X;
  return (
    <span className="flex min-w-0 items-start gap-2">
      <Icon className={ok ? 'mt-1.5 size-5 shrink-0 text-success' : 'mt-1.5 size-5 shrink-0 text-destructive'} aria-hidden="true" />
      <span className="sr-only">{label}: </span>
      <Furigana text={text} zoomable={false} className={ok ? 'text-lg font-semibold' : 'text-lg'} />
    </span>
  );
}

export function MixUpList({ pairs, now, hrefFor, showAll, onShowAll }: {
  pairs: MixUp[];
  now: Date;
  hrefFor: (id: string) => string;
  showAll: boolean;
  onShowAll: () => void;
}) {
  const expand = () => {
    flushSync(onShowAll);
    document.getElementById(`weak-${pairs[VISIBLE_PAIRS]!.id}`)?.focus();
  };
  return (
    <section aria-labelledby="mix-ups-heading" className="mt-6">
      <SectionHeader id="mix-ups-heading" title="Hay nhầm" />
      <ul className="surface divide-y divide-border overflow-hidden">
        {(showAll ? pairs : pairs.slice(0, VISIBLE_PAIRS)).map((pair) => (
          <li key={pair.id}>
            <Link
              id={`weak-${pair.id}`}
              href={hrefFor(pair.id)}
              scroll={false}
              className="flex min-h-16 items-center gap-3 px-4 py-3 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-medium">
                  {pair.kind === 'adjective' && 'Tính từ '}
                  {pair.kind === 'verb' ? pairText(pair) : <Furigana text={pairText(pair)} zoomable={false} className="text-lg" />}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {pair.improved ? 'Đúng trên 2 ngày' : `${pair.mistakes.length} lần · ${dayLabel(new Date(pair.mistakes[0]!.entry.occurredAt), now)}`}
                </span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      {!showAll && pairs.length > VISIBLE_PAIRS && (
        <Button variant="ghost" className="mt-1 min-h-11 w-full" onClick={expand}>Xem tất cả {pairs.length} cặp</Button>
      )}
    </section>
  );
}

function DirectionLabel({ pair, side }: { pair: MixUp; side: 0 | 1 }) {
  const answer = pair.labels[side];
  const chosen = pair.labels[side === 0 ? 1 : 0];
  if (pair.kind === 'verb') return <>{answer}, bạn chia như {chosen.toLowerCase()}</>;
  if (pair.kind === 'adjective') return <>Tính từ <span className="jp">{answer}</span>, bạn chia như <span className="jp">{chosen}</span></>;
  return <>Đáp án <span className="jp">{answer}</span>, bạn chọn <span className="jp">{chosen}</span></>;
}

export function MixUpDetail({ pair, lib, maxLesson, headingRef }: {
  pair: MixUp;
  lib: MixUpLib;
  maxLesson: number;
  headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const [loaded, setLoaded] = useState<{ note: PairNote | null; source: { lesson: number; grammarId?: string } } | null>(null);
  useEffect(() => {
    let active = true;
    loadLessons(Array.from({ length: maxLesson }, (_, i) => i + 1))
      .catch(() => [])
      .then((lessons) => {
        if (!active) return;
        const note = lib.findPairNote(lessons, pair.id);
        setLoaded({ note, source: note ?? lib.mistakeSource(lessons, pair.mistakes[0]!.entry) });
      });
    return () => { active = false; };
  }, [pair, lib, maxLesson]);

  const sentences = pair.mistakes
    .filter((m, i, all) => all.findIndex((other) => lib.sentenceKey(other.entry) === lib.sentenceKey(m.entry)) === i)
    .slice(0, VISIBLE_SENTENCES);

  return (
    <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-16">
      <header className="min-w-0 lg:sticky lg:top-16 lg:self-start">
        <p className="mb-5 text-sm text-muted-foreground">{KIND_LABEL[pair.kind]}</p>
        <h1 ref={headingRef} tabIndex={-1} className="outline-none">
          {pair.kind === 'verb'
            ? <span className="font-serif text-3xl font-semibold">{pairText(pair)}</span>
            : <Furigana text={pairText(pair)} zoomable={false} className="jp-display text-[2.75rem] font-bold leading-relaxed" />}
        </h1>
        <ul className="mt-4 space-y-1">
          {([0, 1] as const).map((side) => {
            const count = pair.mistakes.filter((m) => m.side === side).length;
            return count > 0 && <li key={side}><DirectionLabel pair={pair} side={side} /> · {count} lần</li>;
          })}
        </ul>
        {pair.improved && <p className="mt-4 flex items-center gap-2 text-sm text-success"><Check className="size-4" aria-hidden="true" />Đã cải thiện · 2 ngày trả lời đúng</p>}
      </header>
      <div className="min-w-0 space-y-7">
        {!loaded ? <Skeleton className="h-36 w-full" aria-busy="true" /> : (
          <div>
            {loaded.note && (
              <section aria-labelledby="mix-up-note-heading" className="space-y-3">
                <h2 id="mix-up-note-heading" className="text-sm font-medium text-muted-foreground">Khác nhau</h2>
                <p className="leading-7"><MixedText text={loaded.note.text} /></p>
                {loaded.note.compare && (
                  <div className="space-y-1">
                    <Answer ok label="Đúng" text={loaded.note.compare.right} />
                    <Answer ok={false} label="Sai" text={loaded.note.compare.wrong} />
                  </div>
                )}
              </section>
            )}
            <Link
              href={loaded.source.grammarId ? `/hoc/${loaded.source.lesson}/ngu-phap/${loaded.source.grammarId}` : `/hoc/${loaded.source.lesson}`}
              className="mt-2 inline-flex min-h-11 items-center gap-1 rounded-lg text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring"
            >
              Xem bài {loaded.source.lesson} <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        )}
        <section aria-labelledby="mix-up-sentences-heading" className="border-t border-border pt-6">
          <h2 id="mix-up-sentences-heading" className="text-sm font-medium text-muted-foreground">Câu đã nhầm</h2>
          <ul className="divide-y divide-border">
            {sentences.map(({ entry, side }) => (
              <li key={entry.id} className="space-y-2 py-4">
                {entry.prompt.split('\n').map((line, i) => <p key={i}><Furigana text={line} zoomable={false} className="text-lg" /></p>)}
                {entry.explanationVi && <p className="text-sm text-muted-foreground">{entry.explanationVi}</p>}
                <div className="flex flex-wrap gap-x-6 gap-y-1">
                  <Answer ok={false} label="Bạn trả lời" text={pair.kind === 'particle' ? pair.labels[side === 0 ? 1 : 0] : entry.userAnswer ?? ''} />
                  <Answer ok label="Đáp án" text={pair.kind === 'particle' ? pair.labels[side] : entry.answer} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
