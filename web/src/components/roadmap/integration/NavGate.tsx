'use client';

import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { clearPreviewNamespace } from '@/lib/roadmap-preview';
import { parsePreviewQuery, previewAllowed, previewRoutable, PREVIEW_INDEX_PATH, scopeHref } from '@/lib/roadmap-preview-catalog';
import { cn } from '@/lib/utils';

const ITEMS = [{ href: '/', label: 'Hôm nay' }, { href: '/lo-trinh', label: 'Lộ trình' }];
const link = 'flex min-h-11 flex-1 items-center justify-center rounded-lg px-3 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring md:flex-none md:justify-start';

function PreviewNav({ scenario }: { scenario: Parameters<typeof scopeHref>[1] | null }) {
  return (
    <nav
      aria-label="Điều hướng bản thử"
      className={cn(
        'fixed inset-x-0 bottom-0 z-50 flex items-center gap-1 border-t border-border bg-background px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]',
        'md:inset-y-0 md:right-auto md:w-20 md:flex-col md:items-stretch md:justify-start md:border-r md:border-t-0 md:px-2 md:py-4 lg:w-60',
      )}
    >
      {scenario && ITEMS.map(item => {
        const href = scopeHref(item.href, scenario);
        return href && <Link key={item.href} href={href} className={link}>{item.label}</Link>;
      })}
      <Link href={PREVIEW_INDEX_PATH} onClick={() => clearPreviewNamespace()} className={cn(link, 'font-semibold text-primary md:mt-auto')}>
        Thoát bản thử
      </Link>
    </nav>
  );
}

function Gate({ nav, search }: { nav: ReactNode; search: ReactNode }) {
  const params = useSearchParams();
  if (previewAllowed() && params.has('scenario')) {
    const parsed = parsePreviewQuery(params);
    return <PreviewNav scenario={parsed.ok ? parsed.value.scenario : null} />;
  }
  return <>{nav}{search}</>;
}

export function NavGate({ nav, search }: { nav: ReactNode; search: ReactNode }) {
  return <Suspense fallback={<>{nav}{search}</>}><Gate nav={nav} search={search} /></Suspense>;
}

function Blocked() {
  return (
    <div role="alert" className="mx-auto max-w-md space-y-3 px-4 py-10 text-center">
      <p className="font-semibold">Không mở được link thử</p>
      <p className="text-sm text-muted-foreground">Trang này chưa có trong bản thử hoặc link có tham số không hợp lệ, nên không được mở.</p>
      <Link href={PREVIEW_INDEX_PATH} onClick={() => clearPreviewNamespace()} className="inline-flex min-h-11 items-center rounded-full bg-secondary px-4 text-sm font-medium">
        Về danh sách tình huống
      </Link>
    </div>
  );
}

function ContentGuard({ children }: { children: ReactNode }) {
  const params = useSearchParams();
  const pathname = usePathname();
  if (previewAllowed() && params.has('scenario') && !(previewRoutable(pathname) && parsePreviewQuery(params).ok)) {
    return <Blocked />;
  }
  return <>{children}</>;
}

export function ContentGate({ children }: { children: ReactNode }) {
  return <Suspense fallback={previewAllowed() ? null : children}><ContentGuard>{children}</ContentGuard></Suspense>;
}
