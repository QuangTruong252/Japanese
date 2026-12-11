'use client';

import { Check, X } from 'lucide-react';
import { Furigana } from '@/components/Furigana';
import { RoleAvatar } from '@/components/dialogue/RoleAvatar';
import { getCharacter } from '@/lib/characters';
import { stripFurigana } from '@/lib/japanese';
import { splitBlanks } from '@/lib/prompt-lines';
import { cn } from '@/lib/utils';

export type DialogueBlankState = {
  text?: string;
  status: 'empty' | 'active' | 'filled' | 'correct' | 'incorrect';
};

const SLOT_CLASS: Record<DialogueBlankState['status'], string> = {
  empty: 'border-foreground/50 bg-secondary/50 text-muted-foreground hover:bg-accent/60',
  active: 'border-primary bg-accent font-bold text-primary ring-1 ring-primary',
  filled: 'border-primary bg-secondary font-bold text-foreground hover:bg-accent',
  correct: 'border-success bg-success/10 font-bold text-success',
  incorrect: 'border-destructive bg-destructive/10 font-bold text-destructive',
};

/**
 * Đề dạng hội thoại: mỗi dòng một hàng, avatar tròn nhỏ + tên vai nhỏ phía trên + câu Nhật. Chỗ trống là ô gạch chân;
 * sau khi trả lời `filled` được điền vào ô đó, hoặc `slotStates` hiển thị từng ô trong câu nhiều chỗ trống.
 */
export function PromptDialogue({
  lines,
  filled,
  slotStates,
  onSelectSlot,
}: {
  lines: { speaker: string; jp: string }[];
  filled?: string;
  slotStates?: Record<number, DialogueBlankState>;
  onSelectSlot?: (index: number) => void;
}) {
  return (
    <ul className="flex w-full flex-col gap-3 text-left">
      {lines.map((line, i) => {
        const name = getCharacter(line.speaker)?.name ?? line.speaker;
        const segments = splitBlanks(line.jp);
        return (
          <li key={i} className="flex items-center gap-3">
            <RoleAvatar role={{ id: line.speaker, name }} size={48} />
            <div className="min-w-0 flex-1">
              <Furigana text={name} zoomable={false} className="text-xs font-medium text-muted-foreground" />
              <p className="jp-example font-semibold leading-loose text-foreground">
                {segments.map((seg, segIdx) => {
                  if (seg.kind === 'text') {
                    return <Furigana key={segIdx} text={seg.text} className="inline-flex" />;
                  }

                  if (!slotStates) {
                    return (
                      <span
                        key={segIdx}
                        className={cn(
                          'jp mx-1 inline-block min-w-[3ch] border-b-2 px-1 text-center align-baseline',
                          filled ? 'border-primary font-bold text-primary' : 'border-foreground/60 text-transparent',
                        )}
                      >
                        {filled ?? '＿'}
                      </span>
                    );
                  }

                  const slot = slotStates[seg.index] ?? { status: 'empty' };
                  const interactive =
                    Boolean(onSelectSlot) && slot.status !== 'correct' && slot.status !== 'incorrect';
                  const slotContent = (
                    <>
                      {slot.text ? (
                        slot.text.includes('[') ? (
                          <Furigana text={slot.text} zoomable={false} className="inline-flex" />
                        ) : (
                          slot.text
                        )
                      ) : (
                        <span className="text-sm font-medium">{`(${seg.index + 1})`}</span>
                      )}
                      {slot.status === 'correct' && (
                        <>
                          <Check className="ml-1 size-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
                          <span className="sr-only">Đúng</span>
                        </>
                      )}
                      {slot.status === 'incorrect' && (
                        <>
                          <X className="ml-1 size-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
                          <span className="sr-only">Chưa đúng</span>
                        </>
                      )}
                    </>
                  );

                  const slotClassName = cn(
                    'jp mx-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border-b-2 px-2 text-center align-baseline transition-colors duration-150',
                    SLOT_CLASS[slot.status],
                  );

                  if (interactive) {
                    return (
                      <button
                        key={segIdx}
                        type="button"
                        onClick={() => onSelectSlot?.(seg.index)}
                        aria-pressed={slot.status === 'active'}
                        aria-label={`Ô ${seg.index + 1}${slot.text ? `: ${stripFurigana(slot.text)}` : ' (trống)'}`}
                        className={cn(slotClassName, 'cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-ring')}
                      >
                        {slotContent}
                      </button>
                    );
                  }

                  return (
                    <span key={segIdx} className={slotClassName}>
                      {slotContent}
                    </span>
                  );
                })}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
