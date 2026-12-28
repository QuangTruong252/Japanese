import type { ComprehensionItem, ComprehensionOption } from '../types/drills.ts';
import { COMPREHENSION_ITEMS } from './comprehension-data.ts';

export type ComprehensionCatalog = readonly ComprehensionItem[];

export const comprehensionItem = (id: string, catalog: ComprehensionCatalog = COMPREHENSION_ITEMS): ComprehensionItem | undefined =>
  catalog.find((item) => item.id === id);

export const normalizeNumberAnswer = (value: string): string => value.normalize('NFKC').replace(/[,\s]/g, '');

export function isComprehensionChoice(item: ComprehensionItem, choice: string): boolean {
  return item.mode === 'number' ? /^\d+$/.test(normalizeNumberAnswer(choice)) : (item.options ?? []).some((o) => o.id === choice);
}

export function isComprehensionCorrect(item: ComprehensionItem, choice: string): boolean {
  if (!isComprehensionChoice(item, choice)) return false;
  return item.mode === 'number' ? normalizeNumberAnswer(choice) === String(item.answerNumber?.value) : choice === item.answerId;
}

export function orderedComprehensionOptions(item: ComprehensionItem, order?: readonly string[]): ComprehensionOption[] {
  const options = item.options ?? [];
  if (!order || order.length !== options.length) return options;
  const byId = new Map(options.map((o) => [o.id, o]));
  const ordered: ComprehensionOption[] = [];
  const seen = new Set<string>();
  for (const id of order) {
    const option = byId.get(id);
    if (!option || seen.has(id)) return options;
    seen.add(id);
    ordered.push(option);
  }
  return ordered;
}
