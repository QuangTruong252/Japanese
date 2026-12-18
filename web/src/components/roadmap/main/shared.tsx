'use client';

import Link from 'next/link';
import { useSyncExternalStore, type ReactNode } from 'react';
import { Check, ChevronLeft, CircleDot, Circle, Lock, Minus, Pause } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { Failure, Status } from '@/lib/roadmap-contract';
import { STATUS_LABEL } from '@/lib/roadmap-main';

/** Thanh quay lại dính đầu vùng cuộn, thêm một thao tác phụ bên phải (BackLink chung không có chỗ này). */
export function TopBar({ href, label, action }: { href: string; label: string; action?: ReactNode }) {
  return (
    <div className="sticky top-0 z-20 -mx-4 mb-1 flex h-11 items-center justify-between gap-3 bg-background/95 px-4 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <Link
        href={href}
        className="-ml-2 inline-flex min-h-11 items-center gap-0.5 rounded-lg px-2 text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        {label}
      </Link>
      {action}
    </div>
  );
}

export const pillLink = cn(
  buttonVariants({ variant: 'secondary' }),
  'min-h-11 rounded-full px-4 text-sm [&_svg]:size-4',
);

const MARK: Record<Status, { icon: typeof Check; cls: string }> = {
  done: { icon: Check, cls: 'text-success' },
  active: { icon: CircleDot, cls: 'text-primary' },
  pending: { icon: Circle, cls: 'text-muted-foreground' },
  deferred: { icon: Pause, cls: 'text-muted-foreground' },
  skipped: { icon: Minus, cls: 'text-muted-foreground' },
  blocked: { icon: Lock, cls: 'text-warning' },
};

/** Trạng thái bằng icon kèm nhãn đọc màn hình, không chỉ dựa vào màu. */
export function StatusMark({ status }: { status: Status }) {
  const { icon: Icon, cls } = MARK[status];
  return (
    <span className={cn('flex size-6 shrink-0 items-center justify-center', cls)}>
      <Icon className="size-5" aria-hidden="true" />
      <span className="sr-only">{STATUS_LABEL[status]}</span>
    </span>
  );
}

const FAILURE_TEXT: Record<Failure['code'], { text: string; retry: string }> = {
  conflict: { text: 'Dữ liệu vừa đổi ở nơi khác. Đọc lại rồi xác nhận lần nữa.', retry: 'Đọc lại' },
  storage: { text: 'Chưa lưu được. Dữ liệu cũ vẫn còn nguyên.', retry: 'Thử lại' },
  unavailable: { text: 'Thiếu nguồn học liệu.', retry: 'Tải lại' },
  invalid: { text: 'Giá trị chưa hợp lệ. Kiểm tra rồi thử lại.', retry: 'Thử lại' },
};

export function ErrorNotice({ error, onRetry, className }: { error: Failure; onRetry?: () => void; className?: string }) {
  const { text, retry } = FAILURE_TEXT[error.code];
  return (
    <div
      role="alert"
      className={cn('flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-foreground', className)}
    >
      <span className="min-w-0 flex-1">{text}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}
        >
          {retry}
        </button>
      )}
    </div>
  );
}

export function BlockSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Đang tải" className="space-y-2">
      <Skeleton className="h-32 rounded-2xl" />
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}
    </div>
  );
}

const WIDE = '(min-width: 1024px)';
const subscribeWide = (cb: () => void) => {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};

/** Từ lg bản đồ dùng hai trang sách; trước hydrate luôn là bố cục một cột. */
export function useWide(): boolean {
  return useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => false);
}

/** Dòng giấy không phải link (việc xem trước chưa có ID). Cùng khung với ListRow. */
export const rowBox =
  'flex min-h-14 w-full items-start gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring';
