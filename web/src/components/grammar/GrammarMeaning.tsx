import { Furigana } from '@/components/Furigana';
import { grammarMeaning } from '@/lib/grammar';

export function GrammarMeaning({ title }: { title: string }) {
  const meaning = grammarMeaning(title);
  return meaning.includes('[') ? <Furigana text={meaning} /> : meaning;
}
