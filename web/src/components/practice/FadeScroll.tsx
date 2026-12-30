import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function FadeScroll({ className, label = 'Chi tiết phản hồi', children }: { className?: string; label?: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className={cn('scroll-fade min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring', className)}>
      <div>{children}</div>
    </div>
  );
}
