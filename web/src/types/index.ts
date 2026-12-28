import type { Card } from 'ts-fsrs';
import type { ParticleRoleId } from '../lib/particle-roles.ts';

export type TargetType = 'vocab' | 'grammar' | 'kanji' | 'particle' | 'listening';

export type ExerciseType = 'mc' | 'matching' | 'cloze' | 'reorder' | 'listening';

export interface LocalizedText {
  vi: string;
  en?: string;
}

export interface IllustrationAsset {
  src: string;
  width: number;
  height: number;
  alt: LocalizedText;
}

export interface GrammarMark {
  text: string;
  slot?: string;
}

export interface ParticleUse {
  role: ParticleRoleId;
  noun: string;
  predicate?: string;
}

export interface ExampleSentence {
  jp: string;
  kana?: string;
  translation: LocalizedText;
  note?: LocalizedText;
  audioKey?: string;
  marks?: GrammarMark[];
  particles?: ParticleUse[];
}

export interface GrammarTable {
  headers: string[];
  groups: { label?: string; rows: string[][] }[];
}

export interface GrammarGuideData {
  formulas: string[];
  table?: GrammarTable;
  usage: {
    text: string;
    compare?: { right: string; wrong: string };
    example?: { jp: string; vi: string };
  }[];
}

export interface GrammarPoint {
  id: string;
  title: LocalizedText;
  pattern: LocalizedText;
  slots?: string[];
  explanation: LocalizedText;
  guide?: GrammarGuideData;
  sourceRef?: string;
  examples: ExampleSentence[];
  illustration?: IllustrationAsset;
  illustrationCaption?: LocalizedText;
}

export interface DialogueRole {
  id: string;
  name: string;
}

export interface DialogueLine extends ExampleSentence {
  speaker: string;
  vocabIds?: string[];
  grammarIds?: string[];
}

export interface Dialogue {
  id: string;
  title: LocalizedText;
  roles: DialogueRole[];
  lines: DialogueLine[];
  illustration?: IllustrationAsset;
}

export interface VerbForms {
  dictionary: string;
  dictionaryKana: string;
  masu: string;
  masuKana: string;
  te?: string;
  teKana?: string;
  nai?: string;
  naiKana?: string;
  ta?: string;
  taKana?: string;
}

export interface VocabWord {
  id: string;
  lesson: number;
  word: string;
  kana: string;
  romaji?: string;
  meaning: LocalizedText;
  example?: ExampleSentence;
  type:
    | 'noun' | 'pronoun' | 'verb-godan' | 'verb-ichidan' | 'verb-irregular'
    | 'adjective-i' | 'adjective-na' | 'adverb' | 'particle' | 'expression'
    | 'interrogative' | 'counter' | 'number' | 'conjunction';
  verbGroup?: 1 | 2 | 3;
  verbForms?: VerbForms;
  kanjiIds?: string[];
  audioKey?: string;
  hanviet?: string;
  pitch?: number[];
  masuPitch?: number[];
  notes?: LocalizedText;
  illustration?: IllustrationAsset;
}

export interface Lesson {
  level: 'n5' | 'n4';
  number: number;
  title: LocalizedText;
  jpTitle?: string;
  description: LocalizedText;
  sourceRef?: { book: string; pages: string };
  verification?: 'verified' | 'unverified';
  grammar: GrammarPoint[];
  dialogues?: Dialogue[];
  references?: string[];
  cover?: IllustrationAsset;
}

export interface MatchingPair {
  targetId: string;
  jp: string;
  vi: string;
}

export interface FillBlankSlot {
  index: number;
  targetId: string;
  choices: string[];
  answer: string;
  accept?: string[];
}

export interface ConjugationMeta {
  formLabel: string;
  baseReading?: string;
  groupLabel?: string;
}

export interface QuestionItem {
  id: string;
  type: ExerciseType;
  lesson: number;
  auxiliaryLessons: number[];
  audioKey?: string;
  targetId: string;
  prompt: string;
  promptLines?: { speaker: string; jp: string }[];
  situationVi?: string;
  context?: string;
  options?: string[];
  answer: string | string[];
  acceptedVariants?: string[];
  explanationVi?: string;
  explanationJp?: string;
  whyVi?: string;
  optionNotes?: Record<string, string>;
  example?: { jp: string; vi: string };
  pairs?: MatchingPair[];
  blanks?: FillBlankSlot[];
  particleBank?: string[];
  conjugationMeta?: ConjugationMeta;
  use?: 'checkpoint';
}

export interface AnswerResult {
  targetId: string;
  targetType: TargetType;
  isCorrect: boolean;
  elapsedMs: number;
  usedHint: boolean;
  userAnswer?: string;
  questionId?: string;
  mistakes?: MatchingMistake[];
}

export interface MatchingMistake {
  pairIndex: number;
  wrongWith: number[];
}

export type PracticeLessonSetPart =
  | 'vocab'
  | 'particles'
  | 'conjugation'
  | 'grammar'
  | 'dictation'
  | 'comprehension'
  | 'translation'
  | 'reading';

export type LessonSetPart = PracticeLessonSetPart | 'checkpoint';

export type BookmarkKind = 'vocab' | 'grammar' | 'kanji' | 'sentence';

export interface BookmarkItem {
  id: string;
  kind: BookmarkKind;
  targetId: string;
  lesson: number;
  createdAt: string;
}

export interface LessonSetRef {
  lesson: number;
  part: LessonSetPart;
}

export interface LessonSetResult extends LessonSetRef {
  sessionId: string;
  correct: number;
  total: number;
  completedAt: string;
}

export interface PracticeConfig {
  source?: 'weak-points' | 'tuan-0' | 'tuan-0-test';
  lessonSet?: LessonSetRef;
  mode: 'lesson' | 'due';
  lessons: number[];
  maxLearnedLesson: number;
  selectedTypes: ExerciseType[];
  questionCount: number;
  kanjiReading?: boolean;
}

export interface ReviewItem {
  targetId: string;
  targetType: TargetType;
  lesson: number;
  incorrectCount: number;
  correctCount: number;
  lastFailedAt?: string;
  dueAt: Date;
  fsrsCard: Card;
  updatedAt: string;
  createdAt: string;
  recentElapsedMs: number[];
}

export interface WritingCard {
  char: string;
  fsrsCard: Card;
  dueAt: Date;
  correctCount: number;
  incorrectCount: number;
  lastFailedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PracticeSession {
  id: string;
  lessonSet?: LessonSetRef;
  selectedLessons: number[];
  exerciseTypes: ExerciseType[];
  totalQuestions: number;
  correctCount: number;
  accuracyRate: number;
  durationSeconds: number;
  createdAt: string;
}

export interface AudioFileRecord {
  id: string;
  lesson: number;
  type: string;
  blob: Blob;
  size: number;
  sha256: string;
}

export interface PendingSyncRecord {
  id: string;
  payload: unknown;
  createdAt: number;
}
