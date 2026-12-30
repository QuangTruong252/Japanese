'use client';

import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useCatalog } from '@/lib/use-catalog';

export function CatalogError({ retry }: { retry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 text-sm text-destructive">
      <p>✕ Không tải được dữ liệu câu hỏi. Hãy kiểm tra kết nối rồi thử lại.</p>
      <Button variant="outline" onClick={retry}>Thử lại</Button>
    </div>
  );
}

export function CatalogGate<C>({ load, scope, fallback, children }: {
  load: (scope: number) => Promise<C>;
  scope: number;
  fallback?: ReactNode;
  children: (data: C) => ReactNode;
}) {
  const { data, error, retry } = useCatalog(load, scope);
  if (error) return <div className="my-auto py-8"><CatalogError retry={retry} /></div>;
  if (!data) return fallback ?? <Skeleton aria-busy="true" className="mt-16 h-80 w-full rounded-xl" />;
  return <>{children(data)}</>;
}
