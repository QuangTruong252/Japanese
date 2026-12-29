export type VocabNoteLine =
  | { kind: 'example'; label: string; phrases: string[] }
  | { kind: 'text'; text: string };

const SENTENCE_BREAK = /(?<=[^.…]\.)\s+/;
const LATIN = /[A-Za-zÀ-ỹ]/;
const PHRASE_BREAK = /\s+\/\s+|,\s+/;

export function vocabNoteLines(note: string): VocabNoteLine[] {
  return note
    .split(SENTENCE_BREAK)
    .filter(Boolean)
    .map((sentence): VocabNoteLine => {
      const at = sentence.indexOf(': ');
      const phrases = at === -1 ? '' : sentence.slice(at + 2).replace(/\.$/, '');
      return phrases && !LATIN.test(phrases)
        ? { kind: 'example', label: sentence.slice(0, at), phrases: phrases.split(PHRASE_BREAK) }
        : { kind: 'text', text: sentence };
    });
}
