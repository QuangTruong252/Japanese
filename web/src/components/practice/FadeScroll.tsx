'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Vùng cuộn ẩn thanh cuộn: khi còn nội dung bên dưới thì mép dưới mờ dần vào màu giấy của thẻ, hết thì mất.
 * Cha phải có chiều cao giới hạn (flex + min-h-0 hoặc max-h) thì vùng này mới là chỗ cuộn.
 */
export function FadeScroll({ className, label = 'Chi tiết phản hồi', children }: { className?: string; label?: string; children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const update = useCallback(() => {
    const el = scroller.current;
    if (el) setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    update();
    // Nội dung đổi cao (mở bảng, ảnh nạp) hay khung đổi cỡ đều tính lại.
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [update]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* Focus được để bàn phím cuộn phần bị che (mũi tên, PageDown); Enter vẫn do runner bắt để sang câu tiếp. */}
      <div
        ref={scroller}
        role="region"
        aria-label={label}
        tabIndex={0}
        onScroll={update}
        className={cn('min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain scrollbar-none rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring', className)}
      >
        <div>{children}</div>
      </div>
      {more && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-linear-to-t from-card to-transparent dark:from-[color-mix(in_oklch,var(--foreground)_7%,var(--card))]"
        />
      )}
    </div>
  );
}
