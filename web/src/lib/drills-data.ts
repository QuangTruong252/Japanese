import n5 from '../data/n5/drills.json' with { type: 'json' };
import n4 from '../data/n4/drills.json' with { type: 'json' };
import type { Drill } from '../types/drills.ts';

export const DRILL_LEVELS = { n5: n5.items as Drill[], n4: n4.items as Drill[] };

export const DRILLS: Drill[] = [...DRILL_LEVELS.n5, ...DRILL_LEVELS.n4];
