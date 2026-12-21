'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Day, DayTemplate, Failure, PlanWeek, Snapshot } from '@/lib/roadmap-contract';
import {
  ROUTES, WEEKDAY_LONG, WEEKDAY_SHORT, dayContent, dayRows, dayTense, dayTotals, formatDM, hasOpenWork, noBreak,
  weekRange, weekdayIndex, type DayRow, type DayTense,
} from '@/lib/roadmap-main';
import { BlockSkeleton, ErrorNotice, StatusMark, TopBar, rowBox } from './shared';

function WorkRow({ row, linked }: { row: DayRow; linked: boolean }) {
  const body = (
    <>
      {row.status && <StatusMark status={row.status} />}
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-foreground">{row.title}</span>
        {!row.required && <span className="block text-sm text-muted-foreground">Tùy chọn</span>}
        {row.reason && <span className="block text-sm text-muted-foreground">{row.reason}</span>}
      </span>
      <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
        {row.progress ?? noBreak(row.minutes + ' phút')}
      </span>
      {linked && <ChevronRight className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
    </>
  );
  return linked && row.workId ? (
    <Link href={ROUTES.work(row.workId)} className={cn(rowBox, 'hover:bg-muted/60')}>{body}</Link>
  ) : (
    <div className={rowBox}>{body}</div>
  );
}

/** Danh sách việc của một ngày. Mẫu chưa giao chỉ để xem, không mở được. */
export function DayList({
  template, snapshot, tense, waiting = 0, onRecover,
}: {
  template: DayTemplate; snapshot: Snapshot | null; tense: DayTense;
  /** Việc bắt buộc của ngày này đang chờ xếp (theo ngày gốc). */
  waiting?: number;
  onRecover?: (day: Day) => void;
}) {
  const rows = dayRows(template, snapshot);
  const totals = dayTotals(rows);
  const content = dayContent(template, rows, waiting);
  const recover = onRecover && waiting > 0 && tense !== 'preview' && (
    <button type="button" onClick={() => onRecover(template.day)} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>
      Xếp bù
    </button>
  );
  if (content === 'rest') return <p className="text-muted-foreground">Ngày nghỉ</p>;
  if (content === 'empty') return <p className="text-muted-foreground">Chưa có việc</p>;
  const undelivered = !snapshot && tense === 'past';
  return (
    <div className="space-y-2">
      <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
        {content === 'waiting' ? (
          <span>{noBreak(waiting + ' việc chờ xếp')}</span>
        ) : (
          <>
            <span>{noBreak(totals.required + ' việc bắt buộc')}</span>
            <span>{noBreak(totals.minutes + ' phút')}</span>
          </>
        )}
        {undelivered && <span>Chưa giao</span>}
        {!undelivered && (tense === 'future' || tense === 'preview') && <span>Xem trước</span>}
      </p>
      {content === 'list' && rows.map(r => <WorkRow key={r.key} row={r} linked={!!snapshot} />)}
      {recover}
      {content === 'list' && tense === 'past' && onRecover && waiting === 0 && hasOpenWork(rows) && (
        <button type="button" onClick={() => onRecover(template.day)} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>
          Xếp bù
        </button>
      )}
    </div>
  );
}

export type WeekScreenProps = {
  week: PlanWeek;
  weeks: number;
  day: Day;
  /** Hôm nay theo múi giờ của lần tham gia; null khi chưa đăng ký (chỉ xem trước). */
  today: Day | null;
  /** Ngày đã giao; ngày vắng chỉ hiện mẫu xem trước. Không tạo ngày khi duyệt. */
  snapshots: Readonly<Record<Day, Snapshot | null | undefined>>;
  /** Số việc bắt buộc đang chờ xếp theo ngày gốc, để không nhầm với ngày nghỉ. */
  waiting?: Readonly<Record<Day, number>>;
  loading?: boolean;
  error?: Failure | null;
  onRetry?: () => void;
  onSelectDay: (day: Day) => void;
  /** Có panel tiến độ thì mới hiện nút. */
  onAssess?: () => void;
  onRecover?: (day: Day) => void;
  backHref?: string;
};

export function WeekScreen({
  week, weeks, day, today, snapshots, waiting, loading, error, onRetry, onSelectDay, onAssess, onRecover, backHref = ROUTES.map,
}: WeekScreenProps) {
  const selected = week.days.find(d => d.day === day) ?? week.days[0];
  const tense = dayTense(selected.day, today);
  const nav = 'inline-flex min-h-11 items-center rounded-full border border-border bg-card px-4 text-sm font-medium';
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-8 sm:px-6 lg:px-8">
      <TopBar href={backHref} label="Lộ trình" />
      <header className="pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {week.week > 1 ? (
            <Link href={ROUTES.week(week.week - 1)} className={nav}>Tuần trước</Link>
          ) : <span aria-hidden="true" />}
          <h1 className="font-serif text-xl font-semibold text-foreground">{noBreak('Tuần ' + week.week + '/' + weeks)}</h1>
          {week.week < weeks ? (
            <Link href={ROUTES.week(week.week + 1)} className={nav}>Tuần sau</Link>
          ) : <span aria-hidden="true" />}
        </div>
        <p className="mt-3 flex items-baseline justify-between gap-3 text-muted-foreground">
          <span>{week.lesson !== null ? noBreak('Bài ' + week.lesson) : week.weekType === 'review' && week.phase === 'n5'
            ? noBreak(week.week === 1 ? 'Tổng ôn bài 1–14' : 'Tổng ôn N5') : ''}</span>
          <span className="tabular-nums">{weekRange(week.start, week.end)}</span>
        </p>
      </header>

      <div role="group" aria-label="Các ngày trong tuần" className="mt-4 grid grid-cols-7 gap-0.5 sm:gap-1">
        {week.days.map(d => {
          const on = d.day === selected.day;
          const idx = weekdayIndex(d.day);
          return (
            <button
              key={d.day}
              type="button"
              aria-pressed={on}
              aria-current={d.day === today ? 'date' : undefined}
              aria-controls="week-day"
              aria-label={WEEKDAY_LONG[idx] + ' ' + formatDM(d.day)}
              onClick={() => onSelectDay(d.day)}
              className={cn(
                'flex min-h-14 min-w-0 flex-col items-center justify-center rounded-xl border text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring',
                on ? 'border-primary/40 bg-accent text-primary' : 'border-border bg-card text-foreground',
                d.day === today && !on && 'border-primary/60',
              )}
            >
              <span className="font-medium">{WEEKDAY_SHORT[idx]}</span>
              <span className="tabular-nums text-muted-foreground">{d.day.slice(8, 10)}</span>
            </button>
          );
        })}
      </div>

      <section id="week-day" aria-labelledby="week-day-title" className="mt-6 space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="week-day-title" className="text-lg font-semibold text-foreground">{WEEKDAY_LONG[weekdayIndex(selected.day)]}</h2>
          <span className="text-muted-foreground tabular-nums">{formatDM(selected.day)}</span>
        </div>
        {error ? <ErrorNotice error={error} onRetry={onRetry} /> : loading ? <BlockSkeleton rows={3} /> : (
          <DayList template={selected} snapshot={snapshots[selected.day] ?? null} tense={tense} waiting={waiting?.[selected.day] ?? 0} onRecover={onRecover} />
        )}
      </section>

      <div className="mt-8 flex flex-wrap gap-2">
        {onAssess && (
          <button type="button" onClick={onAssess} className={cn(buttonVariants({ size: 'quiz' }), 'flex-1')}>Đánh giá tuần</button>
        )}
        {today && (
          <Link href={ROUTES.today} className={cn(buttonVariants({ variant: 'outline', size: 'quiz' }), 'flex-1')}>Về hôm nay</Link>
        )}
      </div>
    </div>
  );
}
