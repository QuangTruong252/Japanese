import n5 from '../data/n5/comprehension.json' with { type: 'json' };
import n4 from '../data/n4/comprehension.json' with { type: 'json' };
import type { ComprehensionItem } from '../types/drills.ts';

export const COMPREHENSION_LEVELS = { n5: n5.items as ComprehensionItem[], n4: n4.items as ComprehensionItem[] };

export const COMPREHENSION_DATA_VERSION = n4.items.length ? n5.version + n4.version : n5.version;

export const COMPREHENSION_ITEMS: ComprehensionItem[] = [...COMPREHENSION_LEVELS.n5, ...COMPREHENSION_LEVELS.n4];
