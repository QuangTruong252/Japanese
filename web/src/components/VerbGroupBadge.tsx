import { cn } from '@/lib/utils';

const DOT: Record<number, string> = { 1: 'bg-verb-1', 2: 'bg-verb-2', 3: 'bg-verb-3' };

export function VerbGroupBadge({ group }: { group: number }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-foreground">
      <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', DOT[group])} />
      Nhóm {group}
    </span>
  );
}

export function AdjectiveNaBadge() {
  return (
    <span
      title="Tính từ đuôi な"
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-chart-4/30 bg-chart-4/15 px-2 py-0.5 text-xs font-semibold text-foreground"
    >
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-chart-4" />
      <span aria-hidden="true">A-な</span>
      <span className="sr-only">Tính từ đuôi な</span>
    </span>
  );
}
