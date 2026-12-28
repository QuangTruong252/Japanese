export type TranslationSource =
  | { kind: 'grammar'; lesson: number; grammarId: string; exampleIndex: number }
  | { kind: 'vocab'; lesson: number; wordId: string };

export interface TranslationKeyword {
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
