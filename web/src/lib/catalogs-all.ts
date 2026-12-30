import drills5 from '../data/n5/drills.json' with { type: 'json' };
import drills4 from '../data/n4/drills.json' with { type: 'json' };
import comprehension5 from '../data/n5/comprehension.json' with { type: 'json' };
import comprehension4 from '../data/n4/comprehension.json' with { type: 'json' };
import dictation5 from '../data/n5/dictation.json' with { type: 'json' };
import dictation4 from '../data/n4/dictation.json' with { type: 'json' };
import translation5 from '../data/n5/translation.json' with { type: 'json' };
import translation4 from '../data/n4/translation.json' with { type: 'json' };
import reading5 from '../data/n5/reading.json' with { type: 'json' };
import reading4 from '../data/n4/reading.json' with { type: 'json' };
import {
  assembleCatalog, fromComprehension, fromDictation, fromDrills, fromReading, fromTranslation, joinNumbers, joinStrings,
} from './catalogs.ts';

export const LEVELS = {
  drills: { n5: fromDrills(drills5), n4: fromDrills(drills4) },
  comprehension: { n5: fromComprehension(comprehension5), n4: fromComprehension(comprehension4) },
  dictation: { n5: fromDictation(dictation5), n4: fromDictation(dictation4) },
  translation: { n5: fromTranslation(translation5), n4: fromTranslation(translation4) },
  reading: { n5: fromReading(reading5), n4: fromReading(reading4) },
};

export const ALL = {
  drills: assembleCatalog(LEVELS.drills.n5, LEVELS.drills.n4, joinNumbers),
  comprehension: assembleCatalog(LEVELS.comprehension.n5, LEVELS.comprehension.n4, joinNumbers),
  dictation: assembleCatalog(LEVELS.dictation.n5, LEVELS.dictation.n4, joinStrings),
  translation: assembleCatalog(LEVELS.translation.n5, LEVELS.translation.n4, joinStrings),
  reading: assembleCatalog(LEVELS.reading.n5, LEVELS.reading.n4, joinNumbers),
};

export const BACKUP_CATALOGS = { dictation: ALL.dictation, translation: ALL.translation, comprehension: ALL.comprehension };
