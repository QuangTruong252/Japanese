import type { ReactNode } from 'react';
import { BookmarkButton } from '@/components/BookmarkButton';
import { Furigana } from '@/components/Furigana';
import { Illustration } from '@/components/Illustration';
import { SPEAK_CLASS } from '@/components/dialogue/reader-styles';
import { GrammarDisclosure } from '@/components/grammar/GrammarDisclosure';
import { GrammarMeaning } from '@/components/grammar/GrammarMeaning';
import { GrammarDialogueLines, GrammarExamples, GrammarExplanation } from '@/components/grammar/GrammarPointBody';
import { grammarDialogueLines, patternMarks } from '@/lib/grammar';
import { SECTION_THUMB } from '@/lib/illustrations';
import { cn } from '@/lib/utils';
import type { Lesson } from '@/types';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

export function GrammarAccordion({ lesson }: { lesson: Lesson }) {
  return (
    <ul className="space-y-2">
      {lesson.grammar.map((point, i) => {
        const dialogueLines = grammarDialogueLines(lesson, point.id);
        return (
          <li key={point.id}>
            <GrammarDisclosure
              defaultOpen={i === 0}
              heading={
                <>
                  <Illustration
                    asset={point.illustration ?? SECTION_THUMB.grammar}
                    sizes="48px"
                    className="size-12 shrink-0 rounded-lg bg-secondary object-cover group-open/point:hidden"
                  />
                  <span className="min-w-0 flex-1">
                    <Furigana
                      text={point.pattern.vi}
                      marks={patternMarks(point.pattern.vi, point.slots)}
                      markStyle="index"
                      zoomable={false}
                      className="text-base font-medium text-foreground group-open/point:text-xl"
                    />
                    <span className="block text-sm text-muted-foreground">
                      <GrammarMeaning title={point.title.vi} />
                    </span>
                  </span>
                </>
              }
            >
              <div className="space-y-6 p-4">
                <figure>
                  <div className="relative">
                    <Illustration
                      asset={point.illustration ?? SECTION_THUMB.grammar}
                      sizes="(min-width: 1024px) 700px, 90vw"
                      className="h-48 w-full rounded-lg bg-secondary object-cover object-[center_30%] sm:h-64"
                    />
                    <BookmarkButton
                      kind="grammar"
                      targetId={point.id}
                      lesson={lesson.number}
                      label={point.title.vi}
                      className={cn(SPEAK_CLASS, 'absolute bottom-2 right-2')}
                    />
                  </div>
                  {point.illustrationCaption && (
                    <figcaption className="mt-2 text-sm text-muted-foreground">
                      <Furigana text={point.illustrationCaption.vi} />
                    </figcaption>
                  )}
                </figure>
                <GrammarExplanation point={point} />
                {point.examples.length > 0 && (
                  <Section title="Ví dụ">
                    <GrammarExamples point={point} />
                  </Section>
                )}
                {dialogueLines.length > 0 && (
                  <Section title="Gặp trong hội thoại">
                    <GrammarDialogueLines
                      lines={dialogueLines}
                      renderLink={(anchor, className, children) => (
                        <a href={`#${anchor}`} className={className}>
                          {children}
                        </a>
                      )}
                    />
                  </Section>
                )}
              </div>
            </GrammarDisclosure>
          </li>
        );
      })}
    </ul>
  );
}
