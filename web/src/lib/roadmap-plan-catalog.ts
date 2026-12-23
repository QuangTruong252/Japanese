import type { Catalog } from './roadmap-contract.ts';
import { contentHash } from './roadmap-plan.ts';

export type LessonSource = {
  vocab: { id: string; word: string }[];
  grammar: { id: string }[];
  dialogues: number;
};
export type CatalogSources = {
  /** Lesson numbers the plan needs, supported or not. */
  numbers: readonly number[];
  /** Lessons the app really ships. Others are never loaded. */
  supported: readonly number[];
  load: (lesson: number) => Promise<LessonSource>;
  /** Known kanji characters in a vocabulary headword. */
  kanjiOf: (word: string, lesson: number) => string[];
  /**
   * Released per-lesson signatures. They stand in for lessons that failed to load, so a
   * temporary read error does not change the revision and orphan work already issued.
   */
  signatures?: Readonly<Record<number, string>>;
};

const pad = (n: number) => String(n).padStart(2, '0');

function entryOf(n: number, data: LessonSource, kanjiOf: CatalogSources['kanjiOf']) {
  const words = data.vocab.map((w, index) => ({
    targetId: 'vocab-' + pad(n) + '-' + pad(index + 1), index,
    kanjiIds: [...new Set(kanjiOf(w.word, n))].map(c => 'kanji-' + c),
  }));
  const links: Record<string, string> = {};
  if (words.length) links.vocab = '/hoc/' + n + '/tu-vung';
  if (data.grammar.length) links.grammar = '/hoc/' + n + '#ngu-phap';
  if (words.some(w => w.kanjiIds.length)) links.kanji = '/hoc/' + n + '#kanji';
  if (data.dialogues > 0) links.listening = '/hoc/' + n + '#hoi-thoai';
  links.exercise = '/hoc/' + n + '/bai-tap';
  return { words, grammarIds: data.grammar.map((_, i) => 'grammar-' + pad(n) + '-' + pad(i + 1)), links };
}

/**
 * Fingerprint of everything the roadmap derives from one lesson. Source IDs are included, so
 * reordering words changes it even when the generated indexes look the same.
 */
export function lessonSignature(n: number, data: LessonSource, kanjiOf: CatalogSources['kanjiOf']): string {
  return contentHash({ n, entry: entryOf(n, data, kanjiOf), vocab: data.vocab.map(w => w.id), grammar: data.grammar.map(g => g.id) });
}

/** Builds the catalog the planner and launcher share. Original word indexes are kept as-is. */
export async function buildCatalog(src: CatalogSources): Promise<Catalog> {
  const lessons: Catalog['lessons'] = {};
  const unavailableLessons: number[] = [];
  const unsupportedLessons: number[] = [];
  const identity: Record<number, string> = {};
  const revisions: string[] = [];
  const revise = () => revisions.push('c2-' + contentHash(identity));
  for (const n of [...new Set(src.numbers)].sort((a, b) => a - b)) {
    if (!src.supported.includes(n)) { unsupportedLessons.push(n); continue; }
    let data: LessonSource;
    try { data = await src.load(n); } catch {
      unavailableLessons.push(n);
      identity[n] = src.signatures?.[n] ?? '?';
      revise();
      continue;
    }
    lessons[n] = entryOf(n, data, src.kanjiOf);
    // A loaded lesson always reports its own content, so a real data change is never hidden by a stale release file.
    identity[n] = lessonSignature(n, data, src.kanjiOf);
    revise();
  }
  const revision = revisions.pop() ?? 'c2-' + contentHash(identity);
  return { revision, priorRevisions: revisions, lessons, unavailableLessons, unsupportedLessons };
}
