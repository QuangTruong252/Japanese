import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Furigana } from '@/components/Furigana';
import { GrammarExample } from '@/components/grammar/GrammarExample';
import { GrammarGuide } from '@/components/grammar/GrammarGuide';
import type { GrammarDialogueLine } from '@/lib/grammar';
import { dialogueAnchorId } from '@/lib/kaiwa';
import type { GrammarPoint } from '@/types';

const DIALOGUE_PREVIEW = 3;

export function GrammarExplanation({ point }: { point: GrammarPoint }) {
  return (
    <div className="space-y-3">
      {point.guide ? (
        <GrammarGuide point={point} guide={point.guide} />
      ) : (
        <p className="text-base leading-relaxed text-foreground">{point.explanation.vi}</p>
      )}
      {point.sourceRef && <p className="text-xs text-muted-foreground">Nguồn: {point.sourceRef}</p>}
    </div>
  );
}

export function GrammarExamples({ point }: { point: GrammarPoint }) {
  return (
    <ul className="divide-y divide-border">
      {point.examples.map((example, i) => (
        <li key={i}>
          <GrammarExample example={example} slots={point.slots} lead={i === 0} />
        </li>
      ))}
    </ul>
  );
}

export function GrammarDialogueLines({
  lines,
  renderLink,
}: {
  lines: GrammarDialogueLine[];
  renderLink: (anchor: string, className: string, children: ReactNode) => ReactNode;
}) {
  const item = ({ dialogue, lineIndex, line }: GrammarDialogueLine) => (
    <li key={`${dialogue.id}-${lineIndex}`}>
      {renderLink(
        dialogueAnchorId(dialogue.id, lineIndex),
        'flex min-h-14 items-center gap-3 rounded-xl border border-border bg-card p-3 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring',
        <>
          <span className="min-w-0 flex-1">
            <span className="mb-2 block text-xs font-medium text-muted-foreground">{dialogue.title.vi}</span>
            <Furigana text={line.jp} className="text-base" />
            <span className="translation block text-sm text-muted-foreground">{line.translation.vi}</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </>,
      )}
    </li>
  );
  return (
    <>
      <ul className="space-y-2">{lines.slice(0, DIALOGUE_PREVIEW).map(item)}</ul>
      {lines.length > DIALOGUE_PREVIEW && (
        <details className="group/more mt-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-1 rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring group-open/more:hidden [&::-webkit-details-marker]:hidden">
            Xem thêm {lines.length - DIALOGUE_PREVIEW} câu
          </summary>
          <ul className="space-y-2">{lines.slice(DIALOGUE_PREVIEW).map(item)}</ul>
        </details>
      )}
    </>
  );
}
