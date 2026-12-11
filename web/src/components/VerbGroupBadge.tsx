import { cn } from '@/lib/utils';

const DOT: Record<number, string> = { 1: 'bg-verb-1', 2: 'bg-verb-2', 3: 'bg-verb-3' };

/** Nhóm động từ: màu nằm ở chấm tròn, chữ giữ màu chữ chính vì màu verb-N không đủ tương phản làm chữ ở cả hai theme. */
export function VerbGroupBadge({
  group,
  prefix,
  compact = false,
}: {
  group: number;
  prefix?: string;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <span
        title={`Động từ nhóm ${group}`}
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold tabular-nums text-foreground"
      >
        <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', DOT[group])} />
        <span aria-hidden="true">V{group}</span>
        <span className="sr-only">Động từ nhóm {group}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-foreground">
      <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', DOT[group])} />
      {prefix}Nhóm {group}
    </span>
  );
}

/** Nhãn gọn cho tính từ đuôi な (A-な) dùng token chart-4 (mận tím) để tách biệt với 3 nhóm động từ. */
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
