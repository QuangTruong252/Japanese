'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { requestOfflineCopy } from '@/lib/offline';

export function OfflineDownload() {
  const pathname = usePathname();

  useEffect(() => {
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (!('serviceWorker' in navigator) || connection?.saveData) return;

    const idle = typeof requestIdleCallback === 'function';
    let handle = 0;
    const cancel = () => (idle ? cancelIdleCallback(handle) : window.clearTimeout(handle));
    const schedule = () => {
      cancel();
      const run = () => { requestOfflineCopy(window.location.pathname).catch(() => {}); };
      handle = idle ? requestIdleCallback(run) : window.setTimeout(run, 2000);
    };
    schedule();
    navigator.serviceWorker.addEventListener('controllerchange', schedule);
    return () => {
      cancel();
      navigator.serviceWorker.removeEventListener('controllerchange', schedule);
    };
  }, [pathname]);

  return null;
}
