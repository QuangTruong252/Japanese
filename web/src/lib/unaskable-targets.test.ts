import { test } from 'node:test';
import { ALL } from './catalogs-all.ts';
import assert from 'node:assert/strict';
import { filterExercises } from './filter.ts';
import { AVAILABLE_LESSONS, loadLessons, loadVocabMap } from './lessons.ts';
import { generateQuestions } from './questions.ts';
import { NEVER_ASKABLE_TARGETS } from './unaskable-targets.ts';

test('danh sách mục không bao giờ hỏi được khớp bể câu hỏi thật của 50 bài, kể cả khi có giọng', async () => {
  const lessons = await loadLessons([...AVAILABLE_LESSONS]);
  assert.equal(lessons.length, 50);
  const pool = generateQuestions(lessons, await loadVocabMap([...AVAILABLE_LESSONS]), ALL.drills.items);
  const grammarIds = lessons.flatMap((l) => l.grammar.map((_, i) => `grammar-${String(l.number).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`));
  const { eligibleQuestions } = filterExercises(
    pool,
    { mode: 'due', lessons: [], maxLearnedLesson: 50, selectedTypes: ['mc', 'matching', 'cloze', 'reorder', 'listening'], questionCount: 5, kanjiReading: true },
    new Set(['tts']),
    new Set(grammarIds),
  );
  const askable = new Set(eligibleQuestions.map((q) => q.targetId));
  const never = grammarIds.filter((id) => !askable.has(id)).sort();
  assert.deepEqual([...NEVER_ASKABLE_TARGETS].sort(), never);
});
