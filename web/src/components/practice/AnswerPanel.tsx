'use client';

import type { ReactNode, Ref } from 'react';
import { ArrowRight, Check, Info, X } from 'lucide-react';
import { Furigana } from '@/components/Furigana';
import { MixedText } from '@/components/MixedText';
import { Kbd, TornCard } from '@/components/PaperKit';
import { SpeakButton } from '@/components/SpeakButton';
import { FadeScroll } from '@/components/practice/FadeScroll';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type AnswerStatus = 'correct' | 'incorrect' | 'compare';

const STATUS = {
  correct: { icon: Check, title: 'Đúng rồi', badge: 'bg-success/15 text-success', text: 'text-success' },
  incorrect: { icon: X, title: 'Chưa đúng', badge: 'bg-destructive/15 text-destructive', text: 'text-destructive' },
  compare: { icon: Info, title: 'So với câu mẫu', badge: 'bg-info/15 text-info', text: 'text-foreground' },
} as const;

export function AnswerSection({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="space-y-1">
      <h3 className="text-sm font-semibold text-muted-foreground">{label}</h3>
      {children}
    </section>
  );
}

export function NextButton({ last, onNext, disabled, ref }: { last: boolean; onNext: () => void; disabled?: boolean; ref?: Ref<HTMLButtonElement> }) {
  return (
    <Button ref={ref} size="quiz" className="w-full shrink-0 font-semibold" disabled={disabled} onClick={onNext}>
      {last ? 'Xem kết quả' : 'Tiếp tục'}
      <ArrowRight aria-hidden="true" />
      <Kbd className="max-md:hidden bg-primary-foreground/15 text-primary-foreground border-transparent">Enter</Kbd>
    </Button>
  );
}

export function AnswerDetail({ status, title, speech, whyVi, wrongNote, sentenceJp, sentenceVi, example, children }: {
  status: AnswerStatus;
  title?: string;
  speech?: string;
  whyVi?: string;
  wrongNote?: string;
  sentenceJp?: string;
  sentenceVi?: string;
  example?: { jp: string; vi: string };
  children?: ReactNode;
  footer?: ReactNode;
}) {
  const { icon: Icon, title: defaultTitle, badge, text } = STATUS[status];
  const hasDetail = !!(whyVi || wrongNote || sentenceJp || sentenceVi || example || children);
  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-3">
        <p role="status" className="flex min-w-0 items-center gap-3">
          <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full', badge)}>
            <Icon className="size-6 stroke-[2.5]" aria-hidden="true" />
          </span>
          <span className={cn('text-lg font-semibold', text)}>{title ?? defaultTitle}</span>
        </p>
        {speech && (
          <SpeakButton
            text={speech}
            label="câu hoàn chỉnh"
            className="size-11 min-w-11 rounded-full border border-border bg-secondary text-primary hover:bg-muted"
          />
        )}
      </div>
      {hasDetail && (
        <FadeScroll>
          <div className="space-y-4">
            {(sentenceJp || sentenceVi) && (
              <div className="space-y-1">
                {sentenceJp?.split('\n').map((line, i) => (
                  <p key={i}><Furigana text={line} className="jp-example font-medium leading-loose text-foreground" /></p>
                ))}
                {sentenceVi && <p className="text-base text-muted-foreground">{sentenceVi}</p>}
              </div>
            )}
            {whyVi && (
              <AnswerSection label="Vì sao">
                {whyVi.split('\n').map((line, i) => (
                  <p key={i} className="text-base leading-relaxed text-foreground"><MixedText text={line} /></p>
                ))}
              </AnswerSection>
            )}
            {wrongNote && (
              <AnswerSection label="Lựa chọn của bạn">
                <p className="text-base leading-relaxed text-foreground"><MixedText text={wrongNote} /></p>
              </AnswerSection>
            )}
            {example && (
              <AnswerSection label="Ví dụ">
                <p><Furigana text={example.jp} className="jp-example font-medium leading-loose text-foreground" /></p>
                <p className="text-base text-muted-foreground">{example.vi}</p>
              </AnswerSection>
            )}
            {children}
          </div>
        </FadeScroll>
      )}
    </>
  );
}

export function AnswerPanel({ footer, ...detail }: Parameters<typeof AnswerDetail>[0]) {
  return (
    <div className="shrink-0 pt-2">
      <div
        role="region"
        aria-label="Phản hồi kết quả"
        className="px-1 pb-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-4 motion-safe:duration-250 motion-safe:ease-smooth-out"
      >
        <TornCard className="flex max-h-[min(60dvh,36rem)] flex-col gap-3 p-4 sm:p-5">
          <AnswerDetail {...detail} />
          {footer}
        </TornCard>
      </div>
    </div>
  );
}
