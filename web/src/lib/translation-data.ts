import n5 from '../data/n5/translation.json' with { type: 'json' };
import n4 from '../data/n4/translation.json' with { type: 'json' };

export type TranslationSource =
  | { kind: 'grammar'; lesson: number; grammarId: string; exampleIndex: number }
  | { kind: 'vocab'; lesson: number; wordId: string };

export interface TranslationKeyword {
  /** `bài:id` của từ trong vocab; vi chỉ có khi tìm được cụm Việt tương ứng nguyên văn trong `vi` của câu. */
  ref: string;
  jp: string;
  vi?: string;
}

export interface TranslationSentence {
  id: string;
  source: TranslationSource;
  jp: string;
  vi: string;
  minimumLesson: number;
  keywords: TranslationKeyword[];
  snapshot: string;
}

export const TRANSLATION_LEVELS = { n5: n5.sentences as TranslationSentence[], n4: n4.sentences as TranslationSentence[] };

export const TRANSLATION_DATA_VERSION = n4.sentences.length ? `${n5.version}+${n4.version}` : n5.version;

export const TRANSLATION_SENTENCES: TranslationSentence[] = [...TRANSLATION_LEVELS.n5, ...TRANSLATION_LEVELS.n4];
