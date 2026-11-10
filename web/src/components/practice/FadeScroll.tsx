import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Vùng cuộn có thể focus để bàn phím cuộn phần bị che; khi còn nội dung thì mép mờ dần (`scroll-fade`).
 * Cha phải có chiều cao giới hạn (flex + min-h-0 hoặc max-h) thì vùng này mới là chỗ cuộn.
 */
export function FadeScroll({ className, label = 'Chi tiết phản hồi', children }: { className?: string; label?: string; children: ReactNode }) {
  return (
    // Enter vẫn do runner bắt để sang câu tiếp. Vòng focus nằm trong khung vì mặt nạ mờ cắt phần vẽ ra ngoài.
    <div role="region" aria-label={label} tabIndex={0} className={cn('scroll-fade min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring', className)}>
      <div>{children}</div>
    </div>
  );
}
