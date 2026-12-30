import { formatOptionalBrackets, stripFurigana } from '@/lib/japanese';

export function glossaryLabel(entry: { labelJp: string }): string {
  return formatOptionalBrackets(stripFurigana(entry.labelJp));
}
