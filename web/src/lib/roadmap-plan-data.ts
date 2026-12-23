import type { Catalog, Plan, Result } from './roadmap-contract.ts';
import { AVAILABLE_LESSONS, loadLesson, loadVocab } from './lessons.ts';
import { getKanjiByChar, isKanjiTaughtIn } from './lookup.ts';
import { stripFurigana } from './japanese.ts';
import { checkBundle, normalizePlan } from './roadmap-plan.ts';
import { januaryPlan } from './roadmap-n5.ts';
import { buildCatalog } from './roadmap-plan-catalog.ts';
import type { LessonSource } from './roadmap-plan-catalog.ts';

const KANJI = /[一-鿿㐀-䶿々〆ヶ]/g;
/** Every lesson number the 48-week plan can reference (book lessons 1 to 50). */
const ALL_LESSONS = Array.from({ length: 50 }, (_, i) => i + 1);

/** Real catalog from the app's lesson data. Lessons without content are listed as unsupported without any load. */
export const lessonSource = async (n: number): Promise<LessonSource> => {
  const [lesson, vocab] = await Promise.all([loadLesson(n), loadVocab(n)]);
  return { vocab, grammar: lesson.grammar, dialogues: lesson.dialogues?.length ?? 0 };
};
export const knownKanji = (word: string, lesson: number): string[] =>
  (stripFurigana(word).match(KANJI) ?? []).filter(c => {
    const kanji = getKanjiByChar(c);
    return kanji !== undefined && isKanjiTaughtIn(kanji, lesson);
  });

export async function loadCatalog(
  numbers: readonly number[] = ALL_LESSONS, load: (lesson: number) => Promise<LessonSource> = lessonSource,
): Promise<Catalog> {
  const signatures = (await import('../data/roadmap/catalog-signature.json', { with: { type: 'json' } })).default;
  return buildCatalog({ numbers, supported: AVAILABLE_LESSONS, load, kanjiOf: knownKanji, signatures });
}

/** Generated bundle, loaded on demand so pages that never open the roadmap do not pay for it. */
export async function loadPlanBundle(): Promise<unknown> {
  return (await import('../data/roadmap/n4-2027-full.json', { with: { type: 'json' } })).default;
}

/** Plan and catalog for the root integration. */
export async function loadRoadmapSources(schedule: 'january' | 'original' = 'january'): Promise<Result<{ plan: Plan; catalog: Catalog }>> {
  try {
    const [bundle, catalog] = await Promise.all([loadPlanBundle(), loadCatalog()]);
    const base = checkBundle(bundle);
    if (!base.ok) return base;
    const plan = normalizePlan(schedule === 'january' ? januaryPlan(base.value) : base.value, catalog);
    return plan.ok ? { ok: true, value: { plan: plan.value, catalog } } : plan;
  } catch (error) {
    return { ok: false, code: 'unavailable', detail: error instanceof Error ? error.message : String(error) };
  }
}
