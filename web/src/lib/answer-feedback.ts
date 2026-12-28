import type { AnswerResult, QuestionItem } from '../types/index.ts';
import { checkConjugationGroup } from './conjugation.ts';
import { stripFurigana } from './japanese.ts';
import { BLANK, filledAnswer } from './prompt-lines.ts';
import { PARTICLE_USE } from './particle-roles.ts';

export interface AnswerFeedback {
  whyVi?: string;
  wrongNote?: string;
  sentenceJp?: string;
  sentenceVi?: string;
  example?: { jp: string; vi: string };
}

const MIXED_UP: Record<'verb' | 'adjective', [string, string]> = {
  verb: ['Bạn đã chia động từ nhóm 1 này theo cách của nhóm 2.', 'Bạn đã chia động từ nhóm 2 này theo cách của nhóm 1.'],
  adjective: ['Bạn đã chia tính từ đuôi い này theo cách của đuôi な.', 'Bạn đã chia tính từ đuôi な này theo cách của đuôi い.'],
};

function wrongNote(question: QuestionItem, userAnswer: string): string | undefined {
  if (question.particleBank) return PARTICLE_USE[userAnswer];
  const note = question.optionNotes?.[userAnswer];
  if (note || !question.conjugationMeta || Array.isArray(question.answer)) return note;
  const group = checkConjugationGroup(question.id, question.answer, userAnswer);
  return group?.mixedUp ? MIXED_UP[group.kind][group.side] : undefined;
}

function whyFor(question: QuestionItem, acceptedAnswer: string): string | undefined {
  if (!question.particleBank) return question.whyVi;
  const why = question.whyVi ?? PARTICLE_USE[filledAnswer(question.answer)];
  const usesOther = acceptedAnswer && acceptedAnswer !== question.answer && PARTICLE_USE[acceptedAnswer];
  return usesOther ? `Ở câu này ${acceptedAnswer} cũng đúng. ${usesOther}\n${why}` : why;
}

export function answerFeedback(question: QuestionItem, result: Pick<AnswerResult, 'isCorrect' | 'userAnswer'>): AnswerFeedback {
  const { isCorrect } = result;
  const userAnswer = result.userAnswer?.trim() ?? '';
  const isVocab = !!question.example;
  const isReorder = question.type === 'reorder';
  const blankIsFilled = question.prompt.includes(BLANK) && (isCorrect || (question.blanks?.length ?? 1) <= 1);
  const showJp = !isVocab && !blankIsFilled && !(isReorder && isCorrect) && !(question.conjugationMeta && question.type === 'mc');
  const showVi = !isVocab && !isReorder && !question.particleBank;
  return {
    whyVi: whyFor(question, isCorrect ? userAnswer : ''),
    wrongNote: !isCorrect && userAnswer ? wrongNote(question, userAnswer) : undefined,
    sentenceJp: showJp ? question.explanationJp : undefined,
    sentenceVi: showVi ? (question.conjugationMeta ? question.explanationVi?.split(' · ')[0] : question.explanationVi) : undefined,
    example: question.example,
  };
}

export function promptWithAnswer(question: QuestionItem, result?: Pick<AnswerResult, 'isCorrect' | 'userAnswer'>): string | undefined {
  if (!result) return undefined;
  const chosen = result.userAnswer?.trim();
  return result.isCorrect && chosen && question.particleBank ? chosen : filledAnswer(question.answer);
}

export function feedbackSpeech(question: QuestionItem): string {
  if (question.type === 'matching') return '';
  if (question.conjugationMeta) return filledAnswer(question.answer);
  return stripFurigana(question.explanationJp ?? question.prompt).replace(/[[\]]/g, '');
}
