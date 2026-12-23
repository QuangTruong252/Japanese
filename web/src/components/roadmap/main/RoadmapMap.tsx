'use client';

import Link from 'next/link';
import { CalendarCheck, ChevronRight, ChevronUp, Flag, Settings, ArrowRight } from 'lucide-react';
import { Accent, BookSpread } from '@/components/PaperKit';
import { FeatureIcon } from '@/components/FeatureIcon';
import { Illustration } from '@/components/Illustration';
import { buttonVariants } from '@/components/ui/button';
import { SECTION_THUMB } from '@/lib/illustrations';
import { cn } from '@/lib/utils';
import type { IllustrationAsset } from '@/types';
import type { Day, PhaseId, Phase, Milestone } from '@/lib/roadmap-contract';
import {
  PHASE_COPY, ROUTES, formatDM, formatDay, initialPhase, milestoneLabel, noBreak, phaseMilestones, phaseWeeksLabel, totalWeeks,
} from '@/lib/roadmap-main';
import type { MapProps } from './types';
import { TopBar, pillLink, useWide } from './shared';

export type MapScreenProps = MapProps & {
  /** Có khi đã tham gia mà chưa tới ngày bắt đầu. */
  startsOn?: Day;
  /** Tranh nhỏ từng chặng. Thiếu thì dùng icon đúng chủ đề chặng. */
  art?: Partial<Record<PhaseId, IllustrationAsset>>;
  /** Cụm sách, trà, hoa cạnh tiêu đề. Thiếu thì chỉ còn tiêu đề (từ lg có cành hoa trang trí). */
  headerArt?: IllustrationAsset;
  backHref?: string;
  settingsHref?: string;
};

const PHASE_ART: Record<PhaseId, IllustrationAsset> = {
  n5: SECTION_THUMB.grammar,
  n4a: SECTION_THUMB.dialogue,
  n4b: SECTION_THUMB.listening,
  practice: SECTION_THUMB.vocab,
};

function PhaseArt({ id, asset }: { id: PhaseId; asset?: IllustrationAsset }) {
  return (
    <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
      {asset ? (
        <Illustration asset={asset} sizes="56px" className="size-full object-contain p-0.5 dark:brightness-[0.88]" />
      ) : (
        <FeatureIcon name={PHASE_COPY[id].art} className="size-8" />
      )}
    </span>
  );
}

function PhaseDetail({
  phase, milestones, week, onWeek,
}: { phase: Phase; milestones: readonly Milestone[]; week: number; onWeek: (phase: PhaseId, week: number) => void }) {
  const rowCls = 'flex min-h-11 items-center gap-3 rounded-xl bg-secondary/70 px-3 text-sm text-foreground';
  return (
    <div className="space-y-2">
      <p className={rowCls}>
        <CalendarCheck className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span>{noBreak(phaseWeeksLabel(phase))}</span>
      </p>
      {phaseMilestones(phase, milestones).map(m => (
        <p key={m.id} className={rowCls}>
          <Flag className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 flex-1">{milestoneLabel(m)}</span>
          <time dateTime={m.date} className="shrink-0 border-l border-border pl-3 tabular-nums">{formatDM(m.date)}</time>
        </p>
      ))}
      <button
        type="button"
        onClick={() => onWeek(phase.id, week)}
        className={cn(buttonVariants({ size: 'quiz' }), 'w-full')}
      >
        {noBreak('Xem tuần ' + week)}
        <ArrowRight aria-hidden="true" />
      </button>
    </div>
  );
}

export function RoadmapMap({
  phases, paused, current, expanded, currentWeek, targetWeek, milestones, exam, tentative, onExpand, onWeek,
  startsOn, art = PHASE_ART, headerArt, backHref = ROUTES.today, settingsHref = ROUTES.settings,
}: MapScreenProps) {
  const wide = useWide();
  const weeks = totalWeeks(phases);
  // Thu gọn chỉ có nghĩa trên mobile: trang phải của bản rộng luôn cần một chặng.
  const openId = wide ? expanded ?? initialPhase(null, current, phases) : expanded;
  const shown = phases.find(p => p.id === openId) ?? phases[0];
  const detailId = 'phase-detail';

  const header = (
    <header className="relative pt-2">
      {headerArt ? (
        <span aria-hidden="true" className="pointer-events-none absolute -top-1 right-0 w-32 sm:w-44">
          <Illustration asset={headerArt} sizes="176px" eager className="h-auto w-full dark:brightness-[0.88]" />
        </span>
      ) : (
        <Accent kind="sprig-right" className="-top-3 right-0 w-24" />
      )}
      <h1 className="relative font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
        Lộ trình JLPT N4
      </h1>
      <div className="relative mt-3 flex flex-wrap items-center gap-2">
        {paused ? (
          <>
            <span className="inline-flex min-h-9 items-center rounded-full bg-accent px-4 text-sm font-medium text-accent-foreground">
              Đang tạm dừng
            </span>
            <Link href={settingsHref} className={pillLink}>Tiếp tục</Link>
          </>
        ) : startsOn ? (
          <span className="inline-flex min-h-9 items-center rounded-full bg-accent px-4 text-sm font-medium text-accent-foreground">
            {noBreak('Bắt đầu ' + formatDM(startsOn))}
          </span>
        ) : currentWeek !== null ? (
          <span className="inline-flex min-h-9 items-center rounded-full bg-accent px-4 text-sm font-medium text-accent-foreground">
            {noBreak('Tuần ' + currentWeek + '/' + weeks)}
          </span>
        ) : null}
      </div>
    </header>
  );

  const cards = (
    <ol className="relative mt-6 space-y-2">
      {/* Đường nối mốc: bắt đầu ở tâm mốc 1, dừng ở cờ đích. */}
      <span aria-hidden="true" className="absolute top-11 bottom-10 left-5 w-px bg-border" />
      {phases.map((phase, i) => {
        const copy = PHASE_COPY[phase.id];
        const isCurrent = current === phase.id;
        const open = openId === phase.id;
        const panelId = wide ? detailId : 'phase-panel-' + phase.id;
        return (
          <li key={phase.id} className="relative grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-2">
            <div className="flex h-[5.5rem] items-center justify-center">
              <span
                className={cn(
                  'relative z-10 flex size-9 items-center justify-center rounded-full border text-base font-semibold',
                  isCurrent ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-secondary text-muted-foreground',
                )}
              >
                {i + 1}
                <span className="sr-only">{isCurrent ? ', chặng hiện tại' : ''}</span>
              </span>
            </div>
            <div
              className={cn(
                'min-w-0 rounded-2xl border bg-card shadow-[0_6px_16px_-8px_color-mix(in_oklch,var(--foreground)_14%,transparent)]',
                isCurrent ? 'border-primary/70' : 'border-border',
              )}
            >
              <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => onExpand(open && !wide ? null : phase.id)}
                className={cn(
                  'flex min-h-[5.5rem] w-full items-center gap-3 rounded-2xl p-3 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring lg:gap-2',
                  // Bản rộng: tô chặng đang hiện ở trang phải, vì mũi tên không đổi chiều như trên mobile.
                  open && wide ? 'bg-accent' : 'hover:bg-muted/40',
                )}
              >
                <PhaseArt id={phase.id} asset={art?.[phase.id]} />
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-lg leading-snug font-semibold text-foreground">{copy.title}</span>
                  <span className="block text-base text-muted-foreground">{noBreak(phase.id === 'n5' ? phase.summary : copy.scope)}</span>
                </span>
                {open && !wide ? (
                  <ChevronUp className="size-5 shrink-0 self-start text-muted-foreground" aria-hidden="true" />
                ) : (
                  <ChevronRight className="size-5 shrink-0 self-start text-muted-foreground" aria-hidden="true" />
                )}
              </button>
              {!wide && (
                <div
                  id={panelId}
                  role="region"
                  aria-label={copy.title}
                  hidden={!open}
                  className="px-3 pb-3"
                >
                  {open && (
                    <PhaseDetail phase={phase} milestones={milestones} week={targetWeek[phase.id]} onWeek={onWeek} />
                  )}
                </div>
              )}
            </div>
          </li>
        );
      })}
      <li className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-2 pt-3">
        <Flag className="relative z-10 mx-auto size-6 rounded-sm bg-background text-primary" aria-hidden="true" />
        <p className="pl-3">
          <span className="block font-serif text-lg font-semibold text-foreground">
            {tentative ? 'Ngày thi dự kiến' : 'Ngày thi'}
          </span>
          <time dateTime={exam} className="block font-serif text-xl font-semibold text-primary tabular-nums">
            {formatDay(exam)}
          </time>
        </p>
      </li>
    </ol>
  );

  const detail = (
    <section id={detailId} aria-label={PHASE_COPY[shown.id].title} className="rounded-2xl border border-border bg-card p-5 lg:p-6">
      <h2 className="font-serif text-xl font-semibold text-foreground">{PHASE_COPY[shown.id].title}</h2>
      <p className="mb-4 text-muted-foreground">{noBreak(shown.id === 'n5' ? shown.summary : PHASE_COPY[shown.id].scope)}</p>
      <PhaseDetail phase={shown} milestones={milestones} week={targetWeek[shown.id]} onWeek={onWeek} />
    </section>
  );

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-8 sm:px-6 lg:px-8">
      <TopBar
        href={backHref}
        label="Hôm nay"
        action={
          <Link href={settingsHref} className={pillLink}>
            <Settings aria-hidden="true" />
            Cấu hình
          </Link>
        }
      />
      {header}
      {wide ? <BookSpread className="mt-2" left={cards} right={<div className="mt-6 lg:sticky lg:top-6">{detail}</div>} /> : cards}
    </div>
  );
}
