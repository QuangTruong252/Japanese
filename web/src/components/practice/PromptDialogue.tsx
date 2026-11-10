'use client';

import { Furigana } from '@/components/Furigana';
import { RoleAvatar } from '@/components/dialogue/RoleAvatar';
import { getCharacter } from '@/lib/characters';
import { splitBlank } from '@/lib/prompt-lines';
import { cn } from '@/lib/utils';

/**
 * Đề dạng hội thoại: mỗi dòng một hàng, avatar tròn nhỏ + tên vai nhỏ phía trên + câu Nhật. Chỗ trống là ô gạch chân;
 * sau khi trả lời `filled` được điền vào ô đó.
 */
export function PromptDialogue({ lines, filled }: { lines: { speaker: string; jp: string }[]; filled?: string }) {
  return (
    <ul className="flex w-full flex-col gap-3 text-left">
      {lines.map((line, i) => {
        const name = getCharacter(line.speaker)?.name ?? line.speaker;
        const [before, after] = splitBlank(line.jp);
        return (
          <li key={i} className="flex items-center gap-3">
            <RoleAvatar role={{ id: line.speaker, name }} size={48} />
            <div className="min-w-0 flex-1">
              <Furigana text={name} zoomable={false} className="text-xs font-medium text-muted-foreground" />
              <p className="jp-example font-semibold leading-loose text-foreground">
                {before && <Furigana text={before} className="inline-flex" />}
                {after !== null && (
                  <span
                    className={cn(
                      'jp mx-1 inline-block min-w-[3ch] border-b-2 px-1 text-center align-baseline',
                      filled ? 'border-primary font-bold text-primary' : 'border-foreground/60 text-transparent',
                    )}
                  >
                    {filled ?? '＿'}
                  </span>
                )}
                {after && <Furigana text={after} className="inline-flex" />}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
