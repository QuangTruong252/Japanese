'use client';

import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const action = cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4');

/** Luôn hiện trên đầu trang thử. Đặt lại chỉ xóa phiên thử của tình huống này. */
export function PreviewBanner({
  label, persisted, recovered, busy, onReset, onExit, exitHref,
}: {
  label: string; persisted: boolean; recovered: boolean; busy?: boolean;
  onReset: () => void; onExit: () => void; exitHref: string;
}) {
  return (
    <div
      role="region"
      aria-label="Dữ liệu thử"
      className="sticky top-0 z-40 border-b border-warning/40 bg-warning/15 px-4 py-2 backdrop-blur"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold text-foreground">Dữ liệu thử · {label}</p>
          <p className="text-muted-foreground">
            Không ghi vào dữ liệu học thật.
            {!persisted && ' Tải lại sẽ về từ đầu.'}
            {recovered && ' Phiên cũ bị hỏng nên đã bắt đầu lại.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={action} disabled={busy} onClick={onReset}>
            Đặt lại
          </button>
          <Link href={exitHref} className={action} onClick={onExit}>
            Thoát
          </Link>
        </div>
      </div>
    </div>
  );
}
