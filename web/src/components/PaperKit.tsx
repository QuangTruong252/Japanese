import type { CSSProperties, ElementType, MouseEventHandler, ReactNode } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Illustration } from '@/components/Illustration';
import type { IllustrationAsset } from '@/types';
import { cn } from '@/lib/utils';
import { SpotlightSurface } from '@/components/PaperMotion';
import { DECOR } from '@/lib/illustrations';


export function Accent({ kind, className }: { kind: keyof typeof DECOR; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute z-10 hidden w-28 select-none opacity-80 lg:block dark:opacity-70 dark:brightness-[0.8]',
        className,
      )}
    >
      <Illustration asset={DECOR[kind]} sizes="160px" className="h-auto w-full" />
    </span>
  );
}

export function SoftScene({
  asset,
  sizes,
  eager,
  imageClassName,
  className,
  children,
}: {
  asset: IllustrationAsset;
  sizes: string;
  eager?: boolean;
  imageClassName?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn('paper-tear', className)}>
      <Illustration
        asset={asset}
        sizes={sizes}
        eager={eager}
        className={cn('block w-full object-cover dark:brightness-[0.88]', imageClassName ?? 'h-48 sm:h-64')}
      />
      {children}
    </div>
  );
}

export function PaperCloud({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('paper-cloud', className)}>{children}</div>;
}

export function TornCard({
  className,
  fill,
  children,
}: {
  className?: string;
  fill?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn('torn-card-shadow', fill && 'h-full')}>
      <div className={cn('torn-card p-5 sm:p-6', fill && 'h-full', className)}>{children}</div>
    </div>
  );
}

type BackTarget = { href: string; label: string; onClick?: MouseEventHandler<HTMLAnchorElement> };

export function BackLink({ href, label, onClick }: BackTarget) {
  return (
    <div className="sticky top-0 z-20 -mx-4 mb-1 flex h-11 items-center bg-paper px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <Link
        href={href}
        onClick={onClick}
        className="-ml-2 inline-flex min-h-11 items-center gap-0.5 rounded-lg px-2 text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        {label}
      </Link>
    </div>
  );
}

export function PageTitle({ title, meta, back }: { title: ReactNode; meta?: ReactNode; back?: BackTarget }) {
  return (
    <>
      {back && <BackLink {...back} />}
      <header className={back ? undefined : 'pt-2'}>
        <h1 className="type-page text-foreground">{title}</h1>
        {meta && <p className="mt-1 text-sm text-muted-foreground">{meta}</p>}
      </header>
    </>
  );
}

export function Chip({
  pressed,
  onClick,
  icon,
  disabled,
  title,
  className,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  icon?: ReactNode;
  disabled?: boolean;
  title?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
        pressed
          ? 'border-primary/40 bg-accent text-primary'
          : 'border-border bg-card text-foreground hover:bg-muted/60',
        className,
      )}
    >
      {icon}
      {children}
    </button>
  );
}

export function SectionHeader({
  id,
  title,
  href,
  linkLabel = 'Xem tất cả',
}: {
  id: string;
  title: ReactNode;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <h2 id={id} className="type-section text-foreground">
        {title}
      </h2>
      {href && (
        <Link
          href={href}
          className="inline-flex min-h-9 items-center gap-0.5 rounded-full bg-secondary px-3 text-sm font-medium text-secondary-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
        >
          {linkLabel}
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

export function ListRow({
  href,
  onClick,
  icon,
  title,
  detail,
  className,
}: {
  href?: string;
  onClick?: () => void;
  icon?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  className?: string;
}) {
  const rowClass = cn(
    'surface flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring',
    className,
  );
  const body = (
    <>
      {icon && (
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground [&_svg]:size-6"
          aria-hidden="true"
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-foreground">{title}</span>
        {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </>
  );
  return href ? (
    <Link href={href} onClick={onClick} className={rowClass}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={rowClass}>
      {body}
    </button>
  );
}

export function BentoGrid({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('max-md:space-y-8 md:grid md:grid-cols-2 md:gap-4 lg:grid-cols-12 lg:gap-5', className)}>
      {children}
    </div>
  );
}

const TILE_SPAN = {
  4: 'lg:col-span-4',
  5: 'lg:col-span-5',
  6: 'lg:col-span-6',
  7: 'lg:col-span-7',
  8: 'lg:col-span-8',
  12: 'lg:col-span-12',
} as const;

export function Tile({
  span,
  full,
  interactive,
  bleed,
  as = 'div',
  className,
  children,
}: {
  span?: keyof typeof TILE_SPAN;
  full?: boolean;
  interactive?: boolean;
  bleed?: boolean;
  as?: 'div' | 'section' | 'article' | 'aside' | 'li';
  className?: string;
  children: ReactNode;
}) {
  const cls = cn(
    'relative rounded-2xl border border-border bg-card shadow-tile',
    !bleed && 'p-5 lg:p-6',
    full && 'md:col-span-2',
    span && TILE_SPAN[span],
    interactive && 'spotlight',
    className,
  );
  if (interactive) {
    return (
      <SpotlightSurface as={as} className={cls}>
        {children}
      </SpotlightSurface>
    );
  }
  const Tag: ElementType = as;
  return <Tag className={cls}>{children}</Tag>;
}

export function BookSpread({
  left,
  right,
  leftWidth = 'narrow',
  sticky,
  stickyTop,
  className,
}: {
  left: ReactNode;
  right: ReactNode;
  leftWidth?: 'narrow' | 'wide';
  sticky?: 'left' | 'right';
  stickyTop?: string;
  className?: string;
}) {
  const stickyCls =
    'lg:sticky lg:top-[var(--sticky-top,1.5rem)] lg:max-h-[calc(100dvh-var(--sticky-top,1.5rem)-1.5rem)] lg:self-start lg:overflow-y-auto';
  const narrow = leftWidth === 'narrow';
  return (
    <div
      className={cn(
        'max-lg:space-y-8 lg:grid',
        narrow
          ? 'lg:grid-cols-[minmax(16.5rem,1fr)_2.5rem_minmax(0,2fr)]'
          : 'lg:grid-cols-[minmax(0,3fr)_2.5rem_minmax(18rem,2fr)]',
        className,
      )}
      style={stickyTop ? ({ '--sticky-top': stickyTop } as CSSProperties) : undefined}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none relative hidden lg:col-start-2 lg:row-start-1 lg:block',
          'bg-[linear-gradient(to_right,transparent,color-mix(in_oklch,var(--foreground)_5%,transparent)_50%,transparent)]',
          'after:absolute after:inset-y-0 after:left-1/2 after:border-l after:border-border/70',
        )}
      />
      <div className={cn('min-w-0 lg:col-start-1 lg:row-start-1', sticky === 'left' && stickyCls)}>{left}</div>
      <div className={cn('min-w-0 lg:col-start-3 lg:row-start-1', sticky === 'right' && stickyCls)}>{right}</div>
    </div>
  );
}

export function Ribbon({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'absolute top-2 left-0 h-6 w-[5px] bg-primary [clip-path:polygon(0_0,100%_0,100%_100%,50%_78%,0_100%)]',
        className,
      )}
    />
  );
}

export function Ticket({ label, className, children }: { label?: string; className?: string; children: ReactNode }) {
  return (
    <div className="torn-card-shadow">
      <div className="torn-card">
        <p className={cn('px-5 pb-3 font-serif text-sm font-semibold text-primary sm:px-6', label ? 'pt-4' : 'pt-7')}>
          {label && `/ ${label} /`}
        </p>
        <div aria-hidden="true" className="relative border-t-2 border-dashed border-border">
          <span className="absolute -top-2.5 -left-2.5 size-5 rounded-full border border-border bg-background" />
          <span className="absolute -top-2.5 -right-2.5 size-5 rounded-full border border-border bg-background" />
        </div>
        <div className={cn('p-5 sm:p-6', className)}>{children}</div>
      </div>
    </div>
  );
}

export function Kbd({ always, className, children }: { always?: boolean; className?: string; children: ReactNode }) {
  return (
    <kbd
      className={cn(
        'h-5 items-center rounded border border-border bg-secondary px-1.5 font-sans text-xs font-medium text-secondary-foreground',
        always ? 'inline-flex' : 'hidden [@media(hover:hover)_and_(pointer:fine)]:inline-flex',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function PartRow({
  href,
  onClick,
  icon,
  title,
  detail,
  image,
  trailing,
}: {
  href?: string;
  onClick?: () => void;
  icon: ReactNode;
  title: string;
  detail?: string;
  image?: IllustrationAsset;
  trailing?: ReactNode;
}) {
  const rowClass =
    'surface flex min-h-16 w-full items-center gap-3 p-3 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring';
  const body = (
    <>
      <span
        className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground [&_svg]:size-6"
        aria-hidden="true"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
        <span className="font-medium text-foreground">{title}</span>
        {detail && <span className="text-sm text-muted-foreground">{detail}</span>}
      </span>
      {trailing}
      {image && (
        <Illustration asset={image} sizes="48px" className="size-12 shrink-0 rounded-lg bg-secondary object-cover" />
      )}
    </>
  );
  return href ? (
    <Link href={href} className={rowClass}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={rowClass}>
      {body}
    </button>
  );
}
