import type { ReactNode } from 'react';
import Link from 'next/link';
import { AudioLines, ChevronRight } from 'lucide-react';
import { FeatureIcon, type FeatureIconName } from '@/components/FeatureIcon';
import { cn } from '@/lib/utils';

export function PracticeMethods({ compact = false, lesson }: { compact?: boolean; lesson?: number }) {
  const methods: { href: string; title: string; detail: string; icon: FeatureIconName | ReactNode; hubOnly?: boolean }[] = [
    { href: '/luyen-tap/bai-tap', title: compact ? 'Bài tập' : 'Bài tập tổng hợp', detail: '5 dạng bài', icon: 'practice' },
    { href: '/nghe-moi-ngay', title: 'Nghe mỗi ngày', detail: 'Chép chính tả', icon: 'listening' },
    { href: '/luyen-tap/dich-cau', title: 'Dịch phản xạ', detail: 'Nhật ↔ Việt', icon: 'reading', hubOnly: true },
    { href: '/luyen-tap/doc-hieu', title: 'Luyện đọc', detail: 'Hội thoại · Đoạn văn', icon: 'reading-practice', hubOnly: true },
    { href: '/luyen-tap/nghe-hieu', title: 'Nghe hiểu', detail: 'Nghe hội thoại · Chọn tranh', icon: <AudioLines />, hubOnly: true },
    { href: '/luyen-viet', title: 'Luyện viết', detail: 'Kana · Kanji', icon: 'kana' },
    { href: lesson ? `/hoc/${lesson}#hoi-thoai` : '/luyen-tap/hoi-thoai', title: 'Hội thoại', detail: lesson ? `Bài ${lesson}` : 'Theo bài', icon: 'dialogue' },
  ];

  return (
    <div className={cn('grid', compact ? 'grid-cols-2 gap-3 lg:grid-cols-4' : 'grid-cols-1 md:grid-cols-2 md:gap-4 xl:grid-cols-3')}>
      {methods.filter((method) => !(compact && method.hubOnly)).map((method, i) => (
        <Link
          key={method.href}
          href={method.href}
          className={cn(
            'group relative flex min-w-0 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring',
            compact ? 'min-h-20 flex-row items-center gap-2 rounded-xl border border-border bg-card p-3 lg:p-4' : 'min-h-18 items-center gap-3 border-b border-border py-3 md:min-h-20 md:rounded-xl md:border md:bg-card md:px-4',
            // Ô đầu chiếm trọn hàng để sáu ô còn lại lấp kín lưới 2 và 3 cột.
            !compact && i === 0 && 'md:col-span-2 xl:col-span-3',
          )}
        >
          <span className={cn('flex shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground [&_svg]:size-6', compact ? 'size-8 lg:size-9' : 'size-9')} aria-hidden="true">
            {typeof method.icon === 'string' ? <FeatureIcon name={method.icon as FeatureIconName} /> : method.icon}
          </span>
          <span className={cn('min-w-0', !compact && 'flex-1')}>
            <span className={cn('block font-semibold text-foreground', compact ? 'text-sm lg:text-base' : 'text-base')}>{method.title}</span>
            <span className={cn('mt-0.5 block text-muted-foreground', compact ? 'text-xs lg:text-sm' : 'text-sm')}>{method.detail}</span>
          </span>
          <ChevronRight className={cn('size-5 shrink-0 text-muted-foreground', 'ml-auto', compact && 'hidden lg:block')} aria-hidden="true" />
        </Link>
      ))}
    </div>
  );
}
