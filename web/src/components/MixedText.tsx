import { Furigana } from '@/components/Furigana';
import { emphasisSegments, splitMixedText } from '@/lib/grammar';

export function MixedText({ text, className }: { text: string; className?: string }) {
  return splitMixedText(text).map((part, i) =>
    part.japanese ? <Furigana key={i} text={part.text} marks={emphasisSegments(part.text)} className={className} /> : part.text,
  );
}
