import type { ComprehensionItem, Drill } from '../types/drills.ts';
import type { ReadingPassage } from '../types/reading.ts';
import { reviewDictation, type DictationSentence } from './dictation.ts';
import { LAST_N5_LESSON } from './lesson-range.ts';
import { memoizeUntilFailure } from './lessons.ts';
import type { TranslationSentence } from './translation-data.ts';

export type Level = 'n5' | 'n4';

export interface CatalogSource<T, V> {
  items: readonly T[];
  version: V;
}

export interface Catalog<T, V> {
  items: readonly T[];
  versionFor(scope: number): V;
}

export const levelsFor = (scope: number): Level[] => (scope > LAST_N5_LESSON ? ['n5', 'n4'] : ['n5']);

export function assembleCatalog<T, V>(n5: CatalogSource<T, V>, n4: CatalogSource<T, V> | undefined, join: (n5: V, n4: V) => V): Catalog<T, V> {
  return {
    items: n4 ? [...n5.items, ...n4.items] : n5.items,
    versionFor(scope) {
      if (scope <= LAST_N5_LESSON) return n5.version;
      if (!n4) throw new Error('Kho N4 chưa được nạp cho phạm vi này.');
      return n4.items.length ? join(n5.version, n4.version) : n5.version;
    },
  };
}

export function defineCatalog<T, V>(sources: Record<Level, () => Promise<CatalogSource<T, V>>>, join: (n5: V, n4: V) => V) {
  const cache = new Map<Level, Promise<CatalogSource<T, V>>>();
  return async (scope: number): Promise<Catalog<T, V>> => {
    const [n5, n4] = await Promise.all(levelsFor(scope).map((level) => memoizeUntilFailure(cache, level, sources[level])));
    return assembleCatalog(n5!, n4, join);
  };
}

export const fromDrills = (raw: { version: number; items: readonly unknown[] }): CatalogSource<Drill, number> =>
  ({ items: raw.items as Drill[], version: raw.version });

export const fromComprehension = (raw: { version: number; items: readonly unknown[] }): CatalogSource<ComprehensionItem, number> =>
  ({ items: raw.items as ComprehensionItem[], version: raw.version });

export const fromDictation = (raw: { version: string; sentences: readonly unknown[] }): CatalogSource<DictationSentence, string> =>
  ({ items: reviewDictation(raw.sentences as Parameters<typeof reviewDictation>[0]), version: raw.version });

export const fromTranslation = (raw: { version: string; sentences: readonly unknown[] }): CatalogSource<TranslationSentence, string> =>
  ({ items: raw.sentences as TranslationSentence[], version: raw.version });

export const fromReading = (raw: { version: number; passages: readonly unknown[] }): CatalogSource<ReadingPassage, number> =>
  ({ items: raw.passages as ReadingPassage[], version: raw.version });

export const joinNumbers = (n5: number, n4: number) => n5 + n4;
export const joinStrings = (n5: string, n4: string) => `${n5}+${n4}`;

export const loadDrills = defineCatalog({
  n5: () => import('../data/n5/drills.json', { with: { type: 'json' } }).then((m) => fromDrills(m.default)),
  n4: () => import('../data/n4/drills.json', { with: { type: 'json' } }).then((m) => fromDrills(m.default)),
}, joinNumbers);

export const loadComprehension = defineCatalog({
  n5: () => import('../data/n5/comprehension.json', { with: { type: 'json' } }).then((m) => fromComprehension(m.default)),
  n4: () => import('../data/n4/comprehension.json', { with: { type: 'json' } }).then((m) => fromComprehension(m.default)),
}, joinNumbers);

export const loadDictation = defineCatalog({
  n5: () => import('../data/n5/dictation.json', { with: { type: 'json' } }).then((m) => fromDictation(m.default)),
  n4: () => import('../data/n4/dictation.json', { with: { type: 'json' } }).then((m) => fromDictation(m.default)),
}, joinStrings);

export const loadTranslation = defineCatalog({
  n5: () => import('../data/n5/translation.json', { with: { type: 'json' } }).then((m) => fromTranslation(m.default)),
  n4: () => import('../data/n4/translation.json', { with: { type: 'json' } }).then((m) => fromTranslation(m.default)),
}, joinStrings);

export const loadReading = defineCatalog({
  n5: () => import('../data/n5/reading.json', { with: { type: 'json' } }).then((m) => fromReading(m.default)),
  n4: () => import('../data/n4/reading.json', { with: { type: 'json' } }).then((m) => fromReading(m.default)),
}, joinNumbers);

export type DrillCatalog = Catalog<Drill, number>;
export type ComprehensionData = Catalog<ComprehensionItem, number>;
export type DictationData = Catalog<DictationSentence, string>;
export type TranslationData = Catalog<TranslationSentence, string>;
export type ReadingData = Catalog<ReadingPassage, number>;

const indexes = new WeakMap<readonly { id: string }[], Map<string, unknown>>();

export function itemById<T extends { id: string }>(items: readonly T[], id: string): T | undefined {
  let index = indexes.get(items);
  if (!index) {
    index = new Map(items.map((item) => [item.id, item]));
    indexes.set(items, index);
  }
  return index.get(id) as T | undefined;
}
