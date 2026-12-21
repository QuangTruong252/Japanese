'use client';

import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Chip } from '@/components/PaperKit';
import { cn } from '@/lib/utils';
import type { Day, Failure, Plan } from '@/lib/roadmap-contract';
import {
  ROUTES, canEnroll, dayTense, draftErrors, enrollCheck, formatDay, noBreak, shiftTemplate, totalWeeks,
  type EnrollJoin,
} from '@/lib/roadmap-main';
import type { SettingsDraft } from './types';
import { DayList } from './WeekView';
import { ErrorNotice, TopBar } from './shared';

export type EnrollProps = {
  plan: Plan;
  /** Hôm nay theo múi giờ của lịch; quyết định có lựa chọn vào giữa kỳ hay không. */
  today: Day;
  draft: SettingsDraft;
  busy: boolean;
  error: Failure | null;
  /** Mở trang cấu hình ở chế độ nháp (chưa đăng ký). */
  onEditSettings: () => void;
  /**
   * Cha tạo enrollmentId và requestId một lần, giữ nguyên khi thử lại. Chỉ ghi DB ở đây, không trước đó.
   * `join.mode === 'current'`: draft.start là ngày bắt đầu gốc của lịch; cha lưu joinedOn và learnedThroughLesson.
   */
  onConfirm: (draft: SettingsDraft, join: EnrollJoin) => void;
  backHref?: string;
  /** Dòng thêm dưới bảng cấu hình (kiểm tra bài 1–14). */
  extra?: ReactNode;
};

/** Màn xác nhận đăng ký: xem thử theo đúng ngày sẽ lưu, chưa ghi gì cho đến khi bấm xác nhận. */
export function RoadmapEnroll({ plan, today, draft, busy, error, onEditSettings, onConfirm, backHref = ROUTES.map, extra }: EnrollProps) {
  const [preview, setPreview] = useState(false);
  const [midMode, setMidMode] = useState<'fresh' | 'current'>('fresh');
  const [learned, setLearned] = useState<number | null>(null);
  const learnedId = useId();
  const weeks = totalWeeks(plan.phases);
  const check = enrollCheck({
    planStart: plan.start, exam: plan.exam, weeks, draftStart: draft.start, today,
    weekRanges: plan.weeks,
  });
  const current = check.midTerm && midMode === 'current' && check.currentWeek !== null;
  const curWeek = check.currentWeek !== null ? plan.weeks[check.currentWeek - 1] : null;
  const nextLesson = plan.weeks.find(w => w.week >= (curWeek?.week ?? 1) && w.lesson !== null)?.lesson;
  const defaultLearned = Math.max(12, (nextLesson ?? 13) - 1);
  const learnedValue = learned ?? defaultLearned;
  const join: EnrollJoin = current
    ? { mode: 'current', joinedOn: today, learnedThroughLesson: learnedValue }
    : { mode: 'fresh' };
  const previewWeek = current && curWeek ? curWeek : plan.weeks[0];
  const shift = current ? 0 : check.shift;
  const first = plan.weeks[0];
  const startShown = current ? plan.start : draft.start;
  const valid = Object.keys(draftErrors({ ...draft, start: startShown }, false)).length === 0;
  const blocked = !current && (!check.fits || check.past);
  const rows: [string, string][] = [
    ['Ngày bắt đầu', formatDay(startShown)],
    [plan.tentative ? 'Ngày thi dự kiến' : 'Ngày thi', formatDay(plan.exam)],
    ['Số tuần', String(weeks)],
    ['Từ mới mỗi ngày', noBreak(draft.dailyWordCap + ' từ')],
    ['Ngày thường', noBreak(draft.weekdayMinutes + ' phút')],
    ['Thứ Bảy', noBreak(draft.saturdayMinutes + ' phút')],
  ];
  const lessons = Array.from({ length: Math.max(1, defaultLearned - 11) }, (_, i) => 12 + i);
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-8 sm:px-6 lg:px-8">
      <TopBar href={backHref} label="Lộ trình" />
      <h1 className="pt-2 font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Bắt đầu lộ trình</h1>
      <div className="mt-6 max-w-xl space-y-6">
        {check.midTerm && (
          <div role="group" aria-label="Cách vào lộ trình" className="flex flex-wrap gap-2">
            <Chip pressed={midMode === 'fresh'} onClick={() => setMidMode('fresh')}>Học từ đầu</Chip>
            <Chip pressed={midMode === 'current'} disabled={check.currentWeek === null} onClick={() => setMidMode('current')}>
              {check.currentWeek !== null ? noBreak('Theo tuần ' + check.currentWeek) : 'Theo tuần hiện tại'}
            </Chip>
          </div>
        )}
        <dl className="divide-y divide-border rounded-2xl border border-border bg-card">
          {!current && (
            <div className="flex min-h-11 items-center justify-between gap-3 px-4 py-2">
              <dt className="text-muted-foreground">Học từ</dt>
              <dd className="font-medium">{noBreak(first.lesson === null ? 'Tổng ôn bài 1–14' : 'Bài ' + first.lesson)}</dd>
            </div>
          )}
          {rows.map(([k, v]) => (
            <div key={k} className="flex min-h-11 items-center justify-between gap-3 px-4 py-2">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-medium tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        {current && (
          <div>
            <label htmlFor={learnedId} className="mb-2 block text-base font-semibold text-foreground">Đã học đến bài</label>
            <select
              id={learnedId}
              value={learnedValue}
              onChange={e => setLearned(Number(e.target.value))}
              className="min-h-11 w-full rounded-xl border border-border bg-card px-4 text-base text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring"
            >
              {lessons.map(n => <option key={n} value={n}>{'Bài ' + n}</option>)}
            </select>
          </div>
        )}
        {extra}
        {blocked && (
          <p role="alert" className="rounded-xl bg-secondary/70 px-4 py-3 text-foreground">
            {check.past
              ? noBreak('Ngày bắt đầu đã qua. Đổi ngày bắt đầu hoặc chọn theo tuần hiện tại.')
              : noBreak(
                (check.slack > 0 ? 'Lịch kết thúc sớm ' : 'Lịch kết thúc muộn ') + Math.abs(check.slack) + ' ngày so với ngày thi. Đổi ngày bắt đầu.',
              )}
          </p>
        )}
        <button type="button" onClick={onEditSettings} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>
          Đổi cấu hình
        </button>

        <section>
          <button
            type="button"
            aria-expanded={preview}
            aria-controls="enroll-preview"
            onClick={() => setPreview(v => !v)}
            className={cn(buttonVariants({ variant: 'secondary' }), 'min-h-11 px-4')}
          >
            {preview ? 'Ẩn xem thử' : noBreak('Xem thử tuần ' + previewWeek.week)}
          </button>
          <div id="enroll-preview" hidden={!preview} className="mt-3 space-y-6">
            {preview && previewWeek.days.map(src => {
              const d = shiftTemplate(src, shift);
              return (
                <div key={d.day}>
                  <h2 className="mb-2 text-base font-semibold text-foreground">{formatDay(d.day)}</h2>
                  <DayList template={d} snapshot={null} tense={dayTense(d.day, null)} />
                </div>
              );
            })}
          </div>
        </section>

        {error && <ErrorNotice error={error} />}
        {/* Sticky sát trên AppNav (cùng bù padding đáy của vùng cuộn như thanh của Luyện viết), để nút không nằm dưới nav. */}
        <div className="sticky bottom-[calc(env(safe-area-inset-bottom,0px)-37px)] z-10 -mx-4 flex flex-wrap gap-2 bg-background/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:bottom-[calc(env(safe-area-inset-bottom,0px)-53px)] sm:px-6 md:bottom-0">
          <Link href={backHref} className={cn(buttonVariants({ variant: 'outline', size: 'quiz' }), 'flex-1')}>Hủy</Link>
          <button
            type="button"
            disabled={busy || !valid || !canEnroll(check, join)}
            onClick={() => onConfirm(current ? { ...draft, start: plan.start } : draft, join)}
            className={cn(buttonVariants({ size: 'quiz' }), 'flex-1')}
          >
            {busy ? 'Đang lưu' : error?.code === 'storage' ? 'Thử lại' : 'Bắt đầu'}
          </button>
        </div>
      </div>
    </div>
  );
}
