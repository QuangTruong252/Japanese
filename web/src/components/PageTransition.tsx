'use client';

import { useLayoutEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { navDirection } from '@/lib/nav-direction';

export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const prev = useRef(pathname);

  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--nav-dir', String(navDirection(prev.current, pathname)));
    if (prev.current !== pathname) {
      if (typeof window !== 'undefined' && !window.location.hash) {
        document.getElementById('app-scroll-container')?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      }
    }
    prev.current = pathname;

    const scrollToHash = () => {
      if (!window.location.hash) return true;
      let id = window.location.hash.slice(1);
      try { id = decodeURIComponent(id); } catch {  }
      const target = document.getElementById(id);
      if (!target) return false;
      target.scrollIntoView({ block: 'start', behavior: 'instant' });
      return true;
    };
    const container = document.getElementById('app-scroll-container');
    let observer: MutationObserver | undefined;
    if (window.location.hash && container && !scrollToHash()) {
      observer = new MutationObserver(() => {
        if (scrollToHash()) observer?.disconnect();
      });
      observer.observe(container, { childList: true, subtree: true });
    }
    window.addEventListener('hashchange', scrollToHash);
    return () => {
      observer?.disconnect();
      window.removeEventListener('hashchange', scrollToHash);
    };
  }, [pathname]);

  return (
    <div key={pathname} className="page-enter contents">
      {children}
    </div>
  );
}
