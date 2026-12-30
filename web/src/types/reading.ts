import type { IllustrationAsset, LessonSetRef } from './index.ts';

export type ReadingKind = 'dialogue' | 'passage';

export interface ReadingRole {
  id: string;
  name: string;
}

export interface ReadingSentence {
  id: string;
  jp: string;
  vi: string;
  speaker?: string;
  group?: number;
}

export interface ReadingAnchor {
  sentenceId: string;
  start: number;
  end: number;
  text: string;
}

export interface ReadingGlossaryEntry {
  id: string;
  kind: 'word' | 'grammar' | 'name';
  ref?: string;
  labelJp: string;
  reading?: string;
  meaningsVi: string[];
  exampleJp?: string;
  exampleVi?: string;
  vocabRef?: { lesson: number; wordId: string };
  illustration?: IllustrationAsset;
  anchors: ReadingAnchor[];
}

export interface ReadingVocabUse {
  id: string;
  ref?: string;
  lesson: number | null;
  glossaryId: string;
}

export interface ReadingGrammarUse {
  id: string;
  glossaryId: string;
}

export interface ReadingCoverageBucket {
  totalTypes: number;
  byLesson: Record<string, number>;
  unknownTypes: number;
}

export interface ReadingCoverage {
  version: 2;
  vocab: ReadingCoverageBucket;
  grammar: ReadingCoverageBucket;
}

export interface ReadingOption {
  id: string;
  textVi: string;
}

export interface ReadingQuestion {
  id: string;
  promptVi: string;
  options: ReadingOption[];
  correctOptionId: string;
  explanationVi: string;
  evidenceSentenceIds: string[];
}

export type ReadingSource =
  | { kind: 'external'; author: string; title: string; url: string; license: string; licenseUrl?: string; checkedAt: string; notes: string }
  | { kind: 'original'; materialIds: string[] }
  | { kind: 'minna-dialogue'; lesson: number; dialogueId: string };

export interface ReadingReviewLayer {
  layer: 1 | 2 | 3 | 4 | 5;
  status: 'passed' | 'not-applicable';
  note?: string;
}

export interface ReadingReview {
  method: 'ai-multilayer';
  layers: ReadingReviewLayer[];
  models: string[];
  date: string;
  nativeReviewed: boolean;
}

export interface ReadingPassage {
  id: string;
  kind: ReadingKind;
  titleVi: string;
  roles?: ReadingRole[];
  illustration?: IllustrationAsset;
  vocabUsed: ReadingVocabUse[];
  grammarUsed: ReadingGrammarUse[];
  coverage: ReadingCoverage;
  glossary: ReadingGlossaryEntry[];
  sentences: ReadingSentence[];
  questions: ReadingQuestion[];
  source: ReadingSource;
  review: ReadingReview;
}

export interface ReadingFilter {
  minCoverage: number;
  maxNewGrammar: number;
}

export interface ReadingAnswer {
  questionId: string;
  selectedOptionId: string;
}

export interface ReadingSession {
  id: string;
  lessonSet?: LessonSetRef;
  scope: number;
  filter: ReadingFilter;
  dataVersion: number;
  passage: ReadingPassage;
  questionIndex: number;
  selectedOptionId: string | null;
  answers: ReadingAnswer[];
  startedAt: string;
  updatedAt: string;
  completedAt?: string;
  revision: number;
}
