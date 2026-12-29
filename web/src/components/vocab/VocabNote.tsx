import { Furigana } from '@/components/Furigana';
import { MixedText } from '@/components/MixedText';
import { cn } from '@/lib/utils';
import { vocabNoteLines } from '@/lib/vocab-note';

export function VocabNote({ note, className }: { note: string; className?: string }) {
  return (
    <div className={cn('space-y-2 border-l-2 border-border pl-3 text-left text-sm leading-relaxed text-muted-foreground', className)}>
      {vocabNoteLines(note).map((line, i) =>
        line.kind === 'text' ? (
          <p key={i}>
            <MixedText text={line.text} className="font-medium text-foreground" />
          </p>
        ) : (
          <div key={i}>
            <p>
              <MixedText text={line.label} className="font-medium text-foreground" />
            </p>
            <ul className="flex flex-wrap gap-x-5">
              {line.phrases.map((phrase) => (
                <li key={phrase} className="max-w-full">
                  <Furigana text={phrase} zoomable={false} className="text-base font-medium text-foreground" />
                </li>
              ))}
            </ul>
          </div>
        ),
      )}
    </div>
  );
}
