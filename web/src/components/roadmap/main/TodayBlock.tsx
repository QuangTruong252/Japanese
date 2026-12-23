'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { ListRow, TornCard } from '@/components/PaperKit';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Day, DayTemplate, Failure, PlanWeek, Work } from '@/lib/roadmap-contract';
import {
  ROUTES, WEEKDAY_SHORT, cardsLeft, dayProgress, extraReview, formatDM, formatDay, launchable, noBreak, progressText, todayView,
  visibleWork, waitingFor, weekdayIndex, type TodayView,
} from '@/lib/roadmap-main';
import type { RoadmapState } from './types';
import type { BeforeAction } from '@/lib/roadmap-december';
import { BlockSkeleton, ErrorNotice, StatusMark, rowBox } from './shared';

export type TodayBlockProps = {
  state: RoadmapState;
  today: Day;
  /** Mẫu của hôm nay, để nhận ra ngày nghỉ. */
  template: DayTemplate | null;
  /** Tuần chứa hôm nay, cho dải 7 ngày. */
  week: PlanWeek | null;
  onRetry: () => void;
  /** Cha tự gọi resolveLaunch và launch, kèm nháp theo resumeKey. Khối này không biết route học. */
  onStart: (work: Work) => void;
  startingId?: string | null;
  startError?: Failure | null;
  /** Việc đã dời: số lượng và ngày nhận (nếu biết). */
  moved?: { day: Day | null };
  /** Tổng tồn chờ xếp (mọi ngày). */
  unplaced?: number;
  /** Phần tồn là việc bắt buộc của chính hôm nay; chặn báo "xong" và ưu tiên lối học bù. */
  unplacedToday?: number;
  onRecover?: () => void;
  onBudget?: () => void;
  /** Link ôn thêm khi còn thẻ đến hạn sau khi xong phần ôn của ngày. */
  extraReviewHref?: string;
  /** Lối học tự do (Cách luyện, nháp khác, phần bài, ôn tự do) do trang chủ cung cấp. */
  freeStudy?: ReactNode;
  /** Thêm dưới thẻ "Bắt đầu sau N ngày" (ôn theo kết quả). */
  beforeStart?: ReactNode;
  /** Dưới "Việc hôm nay": hàng đợi ôn theo kết quả của tuần 1, không tính vào tiến độ. */
  afterWork?: ReactNode;
  /** Việc tự xác nhận mà trang riêng làm được ngay: nút chính đi thẳng tới đó thay vì trang chi tiết việc. */
  directLink?: (work: Work) => { href: string; label: string } | null;
  /** Khung thẻ chính do trang chủ cung cấp; không có thì dùng thẻ giấy thường. */
  frame?: (body: FrameBody) => ReactNode;
  /** Việc chính trước ngày bắt đầu; chỉ hiện khi có khung. */
  beforeAction?: (lesson: FrameLesson) => BeforeAction;
  /** Ngay dưới thẻ chính: phiên dở và việc khác của hôm nay. */
  afterMain?: ReactNode;
};

export type FrameLesson = { number: number; title: string };
/** Dạng hàm khi nội dung cần biết bài đang học, thứ chỉ khung mới đọc. */
export type FrameBody = ReactNode | ((lesson: FrameLesson) => ReactNode);

const ctaCls = cn(buttonVariants({ size: 'quiz' }), 'w-full max-w-160');

const plainFrame = (body: FrameBody) => <TornCard>{body as ReactNode}</TornCard>;

function cardBody(title: string, line?: string | null, children?: ReactNode) {
  return (
    <>
      <h2 className="font-serif text-xl font-semibold text-foreground">{title}</h2>
      {line && <p className="mt-1 text-muted-foreground">{line}</p>}
      {children && <div className="mt-4">{children}</div>}
    </>
  );
}

function link(href: string, label: string, primary = true) {
  return (
    <Link href={href} className={primary ? ctaCls : cn(buttonVariants({ variant: 'outline', size: 'quiz' }), 'w-full max-w-160')}>
      {label}
      {primary && <ArrowRight aria-hidden="true" />}
    </Link>
  );
}

function Main({ view, props, weekNo }: { view: TodayView; props: TodayBlockProps; weekNo: number | null }) {
  const frame = props.frame ?? plainFrame;
  const card = (title: string, line?: string | null, children?: ReactNode) => frame(cardBody(title, line, children));
  switch (view.kind) {
    case 'resume':
    case 'next': {
      const { work } = view;
      const label = view.kind === 'resume' ? 'Tiếp tục học' : 'Bắt đầu';
      return card(
        work.title,
        view.minutes > 0 ? noBreak(
          (work.mode === 'due' && cardsLeft(work) > 0 ? cardsLeft(work) + ' thẻ · ' : '') + 'Còn khoảng ' + view.minutes + ' phút',
        ) : null,
        launchable(work) ? (
          <button type="button" disabled={props.startingId === work.id} onClick={() => props.onStart(work)} className={ctaCls}>
            {props.startingId === work.id ? 'Đang mở' : label}
            <ArrowRight aria-hidden="true" />
          </button>
        ) : (() => {
          const direct = props.directLink?.(work);
          return direct ? link(direct.href, direct.label) : link(ROUTES.work(work.id), 'Xem việc');
        })(),
      );
    }
    case 'attention':
      return card(
        'Cần xử lý',
        view.unplaced ? noBreak(view.unplaced + ' việc chờ xếp') : null,
        view.blocked.length > 0
          ? link(ROUTES.work(view.blocked[0].id), 'Xem việc')
          : props.onRecover && (
            <button type="button" onClick={props.onRecover} className={ctaCls}>
              Xếp bù
              <ArrowRight aria-hidden="true" />
            </button>
          ),
      );
    case 'moved': {
      const day = props.moved?.day;
      return card('Đã xong phần đã chọn', noBreak('Còn ' + view.count + ' việc chuyển' + (day ? ' sang ' + formatDM(day) : '')));
    }
    case 'done':
      return card('Đã xong kế hoạch hôm nay');
    case 'rest':
      return card('Ngày nghỉ', null, weekNo !== null && link(ROUTES.week(weekNo, props.today), 'Xem lịch', false));
    case 'paused':
      return card('Lộ trình đang tạm dừng', null, link(ROUTES.settings, 'Tiếp tục'));
    case 'before': {
      const { frame: wrap, beforeAction } = props;
      return wrap && beforeAction ? wrap((lesson) => {
        const action = beforeAction(lesson);
        return cardBody(action.title, action.detail, link(action.href, action.label));
      }) : null;
    }
    case 'ended':
      return card('Lộ trình đã kết thúc', null, link(ROUTES.map, 'Xem lộ trình', false));
    case 'unplanned':
      return card(
        'Chưa có việc hôm nay',
        null,
        <button type="button" onClick={props.onRetry} className={cn(buttonVariants({ variant: 'outline', size: 'quiz' }), 'w-full max-w-160')}>Tải lại</button>,
      );
    case 'none':
      return null;
  }
}

export function TodayBlock(props: TodayBlockProps) {
  const { state, today, template, week } = props;
  const [more, setMore] = useState(false);
  if (state.status === 'loading' || state.status === 'error') {
    return (
      <div className="space-y-2">
        {state.status === 'loading' ? <BlockSkeleton /> : <ErrorNotice error={state.error} onRetry={props.onRetry} />}
        {props.afterMain}
      </div>
    );
  }

  const enrollment = state.enrollment;
  const snapshot = state.snapshot;
  const view = todayView({ enrollment, snapshot, today, template, unplacedToday: props.unplacedToday });
  if (view.kind === 'none') {
    return (
      <div className="space-y-4">
        <Link
          href={ROUTES.enroll}
          className="inline-flex min-h-11 items-center rounded-full px-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Khám phá lộ trình N4
        </Link>
        {props.afterMain}
        {props.freeStudy}
      </div>
    );
  }

  const works = snapshot?.work ?? [];
  const main = view.kind === 'resume' || view.kind === 'next' ? view.work : null;
  const rows = visibleWork(works, main?.id ?? null, 3, more);
  const { done, total } = dayProgress(works);
  const hidden = works.length - rows.length;
  // Tồn của hôm nay đã nằm trong thẻ chính; hàng phụ chỉ đếm tồn các ngày khác.
  const otherUnplaced = Math.max(0, (props.unplaced ?? 0) - (props.unplacedToday ?? 0));
  // Số thẻ đến hạn vượt lô đã giao luôn hiện riêng, không cộng vào mẫu số. Chỉ thành lối vào ôn tự do khi lô
  // đã giao xong, vì mở sớm sẽ chọn lại chính các thẻ còn dở trong lô.
  const { count: extra, href: extraHref } = extraReview(works, snapshot?.outstandingDue ?? 0, props.extraReviewHref);

  return (
    <div className="space-y-8">
      <div className="space-y-2 empty:hidden">
        <Main view={view} props={props} weekNo={week?.week ?? null} />
        {props.startError && <ErrorNotice error={props.startError} />}
        {props.afterMain}
      </div>

      {view.kind === 'before' && (
        <div>
          {/* Chỉ một dòng phụ: việc của hôm nay đứng trước, không bị thẻ lớn chen giữa. */}
          <p className="text-sm text-muted-foreground">
            {noBreak('Lộ trình bắt đầu sau ' + view.days + ' ngày')}
            {' · '}
            <Link href={ROUTES.map} className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline">Xem lộ trình</Link>
          </p>
          {props.beforeStart && <div className="mt-6">{props.beforeStart}</div>}
        </div>
      )}

      {works.length > 0 && (
        <section aria-labelledby="today-work">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h2 id="today-work" className="text-lg font-semibold text-foreground">
              Việc hôm nay <span className="tabular-nums text-muted-foreground">{done}/{total}</span>
            </h2>
            {props.onBudget && (
              <button
                type="button"
                onClick={props.onBudget}
                className="inline-flex min-h-11 items-center rounded-full bg-secondary px-4 text-sm font-medium text-secondary-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
              >
                Đổi thời gian
              </button>
            )}
          </div>
          <ul className="space-y-2">
            {rows.map(w => {
              const wait = waitingFor(w, works);
              const detail = progressText(w) ?? (w.status === 'blocked' ? w.reason ?? null : wait ? 'Sau: ' + wait.title : null);
              return (
                <li key={w.id}>
                  <Link href={ROUTES.work(w.id)} className={cn(rowBox, 'hover:bg-muted/60')}>
                    <StatusMark status={w.status} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-foreground">{w.title}</span>
                      {!w.required && <span className="block text-sm text-muted-foreground">Tùy chọn</span>}
                    </span>
                    {detail && <span className="max-w-[45%] text-right text-sm text-muted-foreground tabular-nums">{detail}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
          {(hidden > 0 || more) && works.length > 3 && (
            <button
              type="button"
              aria-expanded={more}
              onClick={() => setMore(v => !v)}
              className="mt-2 inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring"
            >
              {more ? 'Thu gọn' : noBreak('Xem thêm ' + hidden + ' việc')}
            </button>
          )}
          {extra > 0 && (
            <div className="mt-2">
              {extraHref
                ? <ListRow href={extraHref} title="Ôn thêm" detail={noBreak('Còn ' + extra + ' mục đến hạn')} />
                : (
                  <p className={rowBox}>
                    <span className="min-w-0 flex-1 font-medium text-foreground">Ôn thêm</span>
                    <span className="text-sm text-muted-foreground tabular-nums">{noBreak('Còn ' + extra + ' mục đến hạn')}</span>
                  </p>
                )}
            </div>
          )}
        </section>
      )}
      {props.afterWork}

      {week && (
        <section aria-labelledby="today-week">
          <h2 id="today-week" className="mb-3 text-lg font-semibold text-foreground">Tuần này</h2>
          <ul className="grid grid-cols-7 gap-0.5 sm:gap-1">
            {week.days.map(d => (
              <li key={d.day}>
                <Link
                  href={ROUTES.week(week.week, d.day)}
                  aria-current={d.day === today ? 'date' : undefined}
                  aria-label={formatDay(d.day)}
                  className={cn(
                    'flex min-h-14 flex-col items-center justify-center rounded-xl border text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring',
                    d.day === today ? 'border-primary/50 bg-accent text-primary' : 'border-border bg-card text-foreground',
                  )}
                >
                  <span className="font-medium">{WEEKDAY_SHORT[weekdayIndex(d.day)]}</span>
                  <span className="tabular-nums text-muted-foreground">{d.day.slice(8, 10)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {otherUnplaced > 0 && props.onRecover && (
        <ListRow onClick={props.onRecover} title="Học bù" detail={noBreak(otherUnplaced + ' việc cần xếp lịch')} />
      )}
      {props.freeStudy}
    </div>
  );
}
