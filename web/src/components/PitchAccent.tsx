import { pitchPattern } from '@/lib/pitch';
import { cn } from '@/lib/utils';

/** Hiển thị chuỗi kana kèm đường ngữ điệu (mora cao gạch trên, điểm hạ giọng gạch đứng). */
export function PitchAccent({
  kana,
  accent,
  className,
}: {
  kana: string;
  accent?: number;
  className?: string;
}) {
  if (accent === undefined) {
    return <span className={cn('jp', className)}>{kana}</span>;
  }

  const pattern = pitchPattern(kana, accent);

  return (
    <span className={cn('jp inline-flex items-baseline', className)} aria-label={kana}>
      {pattern.map((item, idx) => (
        <span
          key={`${item.mora}-${idx}`}
          aria-hidden="true"
          className={cn(
            'relative inline-block leading-none',
            item.high && 'border-t-[1.5px] border-foreground/75 pt-[2px]',
            item.drop &&
              'after:pointer-events-none after:absolute after:right-0 after:top-[-1.5px] after:h-[0.45em] after:w-[1.5px] after:bg-primary',
          )}
        >
          {item.mora}
        </span>
      ))}
    </span>
  );
}
