import { stripFurigana } from './japanese.ts';

export function normalizeSearchText(text: string): string {
  if (!text) return '';
  const stripped = stripFurigana(text);
  return stripped
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .replace(/[đĐ]/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}
