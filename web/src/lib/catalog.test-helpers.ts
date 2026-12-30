import type { Catalog } from './catalogs.ts';

export const fakeCatalog = <T, V>(items: readonly T[], version: V): Catalog<T, V> => ({ items, versionFor: () => version });
