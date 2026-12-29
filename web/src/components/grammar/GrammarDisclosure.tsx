'use client';

import { useRef, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export function GrammarDisclosure({
  defaultOpen,
  heading,
  children,
}: {
  defaultOpen: boolean;
  heading: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const keepHeadingInView = () => {
    const details = ref.current;
    if (!details?.open) return;
    const summary = details.firstElementChild!;
    const top = summary.getBoundingClientRect().top;
    const stuck = top - details.getBoundingClientRect().top > 2;
    const scroller = details.closest('#app-scroll-container');
    if (!stuck || !scroller) return;
    requestAnimationFrame(() => {
      scroller.scrollTop += details.getBoundingClientRect().top - top;
    });
  };
  return (
    <details ref={ref} open={defaultOpen} className="group/point surface">
      <summary
        onClick={keepHeadingInView}
        className="sticky top-[7.125rem] z-[5] flex min-h-16 cursor-pointer list-none items-center gap-3 rounded-xl bg-card p-3 outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring group-open/point:rounded-b-none group-open/point:border-b group-open/point:border-border [&::-webkit-details-marker]:hidden"
      >
        {heading}
        <ChevronDown
          className="size-5 shrink-0 text-muted-foreground transition-transform duration-150 group-open/point:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </summary>
      {children}
    </details>
  );
}
