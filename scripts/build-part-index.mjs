import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lessonSet = await import(pathToFileURL(path.join(root, 'web/src/lib/lesson-set.ts')).href);
const { ALL } = await import(pathToFileURL(path.join(root, 'web/src/lib/catalogs-all.ts')).href);
const { LAST_LESSON } = await import(pathToFileURL(path.join(root, 'web/src/lib/lesson-range.ts')).href);

const index = {};
for (let lesson = 1; lesson <= LAST_LESSON; lesson++) {
  index[lesson] = {
    dictation: lessonSet.dictationForLesson(lesson, ALL.dictation.items).length,
    comprehension: lessonSet.comprehensionIdsForLesson(lesson, ALL.comprehension.items).length,
    translation: lessonSet.translationIdsForLesson(lesson, ALL.translation.items).length,
    reading: lessonSet.readingsForLesson(lesson, ALL.reading.items).length,
  };
}
fs.writeFileSync(path.join(root, 'web/src/data/part-index.json'), `{\n${Object.entries(index).map(([lesson, counts]) => `  "${lesson}": ${JSON.stringify(counts)}`).join(',\n')}\n}\n`);
