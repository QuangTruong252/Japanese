import n5 from '../data/n5/dictation.json' with { type: 'json' };
import n4 from '../data/n4/dictation.json' with { type: 'json' };
import { containsKanji, normalizeJapaneseInput, parseFurigana, toKanaSentence } from './japanese.ts';
import { isLessonNumber } from './lesson-range.ts';

export interface DictationSentence {
  id: string;
  lesson: number;
  minimumLesson: number;
  jp: string;
  kana: string;
  vi: string;
}

export const DICTATION_DATA_VERSION = n4.sentences.length ? `${n5.version}+${n4.version}` : n5.version;

const reviewed = (sentences: typeof n5.sentences) => sentences
  .map(({ id, lesson, minimumLesson, jp, vi }) => ({ id, lesson, minimumLesson, jp, vi, kana: toKanaSentence(jp) }))
  .filter((sentence) => !containsKanji(sentence.kana) && !/[\[\]0-9０-９A-Za-z]/u.test(sentence.kana));

export const DICTATION_LEVELS = { n5: reviewed(n5.sentences), n4: reviewed(n4.sentences as typeof n5.sentences) };

export const DICTATION_SENTENCES: DictationSentence[] = [...DICTATION_LEVELS.n5, ...DICTATION_LEVELS.n4];

export function localDay(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function hash(text: string): number {
  let value = 2166136261;
  for (const character of text) value = Math.imul(value ^ character.charCodeAt(0), 16777619);
  return value >>> 0;
}

export function selectDailyDictation(day: string, scope: number): DictationSentence[] {
  if (!isLessonNumber(scope) || !/^\d{4}-\d{2}-\d{2}$/u.test(day)) return [];
  const date = new Date(`${day}T12:00:00`);
  if (!Number.isFinite(date.getTime()) || localDay(date) !== day) return [];

  const seed = `${day}:${scope}:${DICTATION_DATA_VERSION}`;
  const groups = new Map<number, DictationSentence[]>();
  for (const sentence of DICTATION_SENTENCES) {
    if (sentence.minimumLesson > scope) continue;
    const group = groups.get(sentence.lesson) ?? [];
    group.push(sentence);
    groups.set(sentence.lesson, group);
  }
  const rank = (key: string) => hash(`${seed}:${key}`);
  const lessons = [...groups.keys()].sort((a, b) => rank(`lesson:${a}`) - rank(`lesson:${b}`) || a - b);
  for (const group of groups.values()) {
    group.sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
  }

  const selected: DictationSentence[] = [];
  for (let round = 0; selected.length < 5; round++) {
    let added = false;
    for (const lesson of lessons) {
      const sentence = groups.get(lesson)![round];
      if (!sentence) continue;
      selected.push(sentence);
      added = true;
      if (selected.length === 5) break;
    }
    if (!added) break;
  }
  return selected;
}

export function isDictationAnswer(value: string, sentence: DictationSentence): boolean {
  const answer = normalizeJapaneseInput(value);
  if (!answer) return false;
  let positions = new Set([0]);
  for (const { base, ruby } of parseFurigana(sentence.jp)) {
    const variants = new Set([base, ...(ruby ? [ruby] : [])].map(normalizeJapaneseInput));
    const next = new Set<number>();
    for (const position of positions) {
      for (const variant of variants) {
        if (answer.startsWith(variant, position)) next.add(position + variant.length);
      }
    }
    if (next.size === 0) return false;
    positions = next;
  }
  return positions.has(answer.length);
}
