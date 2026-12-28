import type { AnswerResult, QuestionItem } from '@/types';

export interface QuestionProps {
  question: QuestionItem;
  answered: boolean;
  onAnswer: (results: AnswerResult[]) => void;
  paused?: boolean;
}
