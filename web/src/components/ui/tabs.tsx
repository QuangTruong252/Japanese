'use client';

import { Tabs as TabsPrimitive } from '@base-ui/react/tabs';
import { cn } from '@/lib/utils';

/**
 * Tab dạng ô liền nhau: chia một trang thành vài phần ngang hàng. Nhãn chỉ chữ, các ô bằng nhau.
 * Phím mũi tên, Home, End do Base UI lo. Tab là trang riêng (đổi URL) thì dùng link trong `nav`, không dùng cái này.
 */
export const Tabs = TabsPrimitive.Root;
export const TabsPanel = TabsPrimitive.Panel;

export function TabsList({ className, ...props }: Omit<TabsPrimitive.List.Props, 'className'> & { className?: string }) {
  return (
    <TabsPrimitive.List
      className={cn('grid auto-cols-fr grid-flow-col rounded-xl border border-border bg-secondary p-1', className)}
      {...props}
    />
  );
}

export function TabsTab({ className, ...props }: Omit<TabsPrimitive.Tab.Props, 'className'> & { className?: string }) {
  return (
    <TabsPrimitive.Tab
      className={cn(
        'min-h-11 rounded-lg border border-transparent text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring data-[active]:border-border data-[active]:bg-card data-[active]:font-semibold data-[active]:text-primary data-[active]:shadow-xs',
        className,
      )}
      {...props}
    />
  );
}
