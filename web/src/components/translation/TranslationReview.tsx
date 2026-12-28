'use client';

import type { ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { Furigana } from '@/components/Furigana';
import { AnswerDetail, AnswerPanel, AnswerSection } from '@/components/practice/AnswerPanel';
import { useStudyNote } from '@/lib/use-study-note';
import { keywordChecks, type TranslationDirection } from '@/lib/translation';
import type { TranslationSentence } from '@/lib/translation-data';
import type { TranslationAnswer } from '@/lib/translation-session';
import { cn } from '@/lib/utils';

export function TranslationReview({ sentence, direction, answer, footer }: {
  sentence: TranslationSentence;
  direction: TranslationDirection;
  answer: TranslationAnswer;
  footer?: ReactNode;
}) {
  const whyVi = useStudyNote(sentence.source);
  const automatic = answer.source === 'automatic';
  const checks = answer.value && !automatic ? keywordChecks(answer.value, sentence, direction) : [];
  const status = answer.status === 'reviewing' ? 'compare' : answer.correct ? 'correct' : 'incorrect';

  const Frame = footer ? AnswerPanel : AnswerDetail;

  return (
    <Frame
      footer={footer}
      status={status}
      sentenceJp={!automatic && direction === 'vi-jp' ? sentence.jp : undefined}
      sentenceVi={!automatic && direction === 'jp-vi' ? sentence.vi : undefined}
      whyVi={whyVi}
    >
      {answer.value && (
        <AnswerSection label="Bạn viết">
          <p className={cn('text-lg text-foreground', direction === 'vi-jp' && 'jp')}>{answer.value}</p>
        </AnswerSection>
      )}
      {checks.length > 0 && (
        <AnswerSection label="Ý chính">
          <ul className="flex flex-wrap gap-2 pt-1">
            {checks.map(({ text, hit }, i) => (
              <li key={`${i}:${text}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-3 text-base">
                {hit
                  ? <Check className="size-5 text-success" aria-hidden="true" />
                  : <X className="size-5 text-muted-foreground" aria-hidden="true" />}
                <span className="sr-only">{hit ? 'Có: ' : 'Thiếu: '}</span>
                {direction === 'jp-vi' ? text : <Furigana text={text} zoomable={false} className="jp" />}
              </li>
            ))}
          </ul>
        </AnswerSection>
      )}
    </Frame>
  );
}
