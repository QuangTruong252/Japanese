'use client';

import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function ChartSection({
  id,
  title,
  tableLabel,
  table,
  className,
  children,
}: {
  id: string;
  title: string;
  tableLabel: string;
  table: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <section aria-labelledby={id} className={className}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id={id} className="text-lg font-semibold text-foreground">
          {title}
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={open}
          aria-label={tableLabel}
          onClick={() => setOpen((v) => !v)}
          className="min-h-11 gap-1 px-3 text-muted-foreground"
        >
          Bảng số liệu
          <ChevronDown className={cn('transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </Button>
      </div>
      {children}
      {open && (
        <div className="mt-3 max-h-48 overflow-y-auto rounded-xl border border-border bg-card">{table}</div>
      )}
    </section>
  );
}
