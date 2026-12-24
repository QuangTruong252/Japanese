'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { requestOfflineCopy } from '@/lib/offline';

/**
 * Lưu app để mở được khi mất mạng. Gọi lại ở mỗi lần chuyển trang vì hai lẽ: chuyển trang trong app chỉ tải RSC nên
 * service worker không tự có HTML của trang vừa mở, và lượt tải trước có thể đã bị trình duyệt dừng giữa chừng.
 */
export function OfflineDownload() {
  const pathname = usePathname();

  useEffect(() => {
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (!('serviceWorker' in navigator) || connection?.saveData) return;

    // Safari chưa có requestIdleCallback.
    const idle = typeof requestIdleCallback === 'function';
    let handle = 0;
    const cancel = () => (idle ? cancelIdleCallback(handle) : window.clearTimeout(handle));
    const schedule = () => {
      cancel();
      // Không tải sẵn được thì app vẫn chạy bình thường khi có mạng, nên không báo người học.
      const run = () => { requestOfflineCopy(window.location.pathname).catch(() => {}); };
      handle = idle ? requestIdleCallback(run) : window.setTimeout(run, 2000);
    };
    schedule();
    // Service worker bản cũ không hiểu yêu cầu này; bản mới lên thay thì gửi lại.
    navigator.serviceWorker.addEventListener('controllerchange', schedule);
    return () => {
      cancel();
      navigator.serviceWorker.removeEventListener('controllerchange', schedule);
    };
  }, [pathname]);

  return null;
}
