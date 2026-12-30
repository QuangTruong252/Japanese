'use client';

import type { ReactNode } from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Sheet = DialogPrimitive.Root;

export function SheetContent({ className, ...props }: Omit<DialogPrimitive.Popup.Props, 'className'> & { className?: string }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Popup
        data-slot="sheet-content"
        className={cn(
          'fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] w-full max-w-[760px] flex-col rounded-t-3xl border-t border-border bg-background pb-[env(safe-area-inset-bottom)] has-data-[slot=sheet-footer]:pb-0 text-foreground shadow-sheet outline-none motion-safe:duration-250 motion-safe:data-open:animate-in motion-safe:data-open:slide-in-from-bottom motion-safe:data-closed:animate-out motion-safe:data-closed:slide-out-to-bottom',
          className,
        )}
        {...props}
      />
    </DialogPrimitive.Portal>
  );
}

export function SheetHeader({ title }: { title: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-3 pb-2 sm:px-6">
      <DialogPrimitive.Title className="type-title min-w-0">{title}</DialogPrimitive.Title>
      <DialogPrimitive.Close
        aria-label="Đóng"
        className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
      >
        <X aria-hidden="true" className="size-5" />
      </DialogPrimitive.Close>
    </div>
  );
}

export function SheetBody({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('scroll-fade flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-4 sm:px-6', className)}>
      {children}
    </div>
  );
}

export function SheetFooter({ children }: { children: ReactNode }) {
  return (
    <div data-slot="sheet-footer" className="shrink-0 border-t border-border px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
      {children}
    </div>
  );
}
