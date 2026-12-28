import type { IllustrationAsset } from './index.ts';

export interface Provenance {
  pattern?: string;
  origin: 'reuse' | 'adapted' | 'new';
  from?: string;
  author?: string;
  review?: { by: string; at: string; verdict: 'pass' };
}

export interface DataBase extends Provenance {
  id: string;
  lesson: number;
  grammarIds: string[];
  vocabIds: string[];
}

export interface DrillBase extends DataBase {
  use?: 'checkpoint';
}

export interface Line {
  speaker: string;
  jp: string;
  vi: string;
}

export interface FillDrill extends DrillBase {
  kind: 'fill';
  lines: Line[];
  situationVi?: string;
  blanks: { choices: string[]; answer: string; accept?: string[]; cueVi?: string }[];
}

export interface MatchDrill extends DrillBase {
  kind: 'match';
  pairs: { q: Line; a: Line }[];
}

export interface OrderDrill extends DrillBase {
  kind: 'order';
  jp: string;
  vi: string;
  speaker?: string;
  blocks: string[];
}

export interface ReadingDrill extends DrillBase {
  kind: 'reading';
  speaker?: string;
  jp: string;
  target: string;
  answer: string;
  distractors: string[];
  vi: string;
  noteVi?: string;
}

export type Drill = FillDrill | MatchDrill | OrderDrill | ReadingDrill;

export type ComprehensionOption =
  | { id: string; kind: 'text'; jp: string }
  | { id: string; kind: 'picture'; image: IllustrationAsset; label?: string; labelJp?: string };

export type ComprehensionSource =
  | { kind: 'dialogue'; dialogueId: string; from: number; to: number }
  | { kind: 'lines'; lines: Line[] };

export interface ComprehensionItem extends DataBase {
  mode: 'text' | 'picture' | 'number';
  source: ComprehensionSource;
  questionVi: string;
  explanationVi?: string;
  options?: ComprehensionOption[];
  answerId?: string;
  answerNumber?: { value: number; unit: '歳' | '円' };
}
