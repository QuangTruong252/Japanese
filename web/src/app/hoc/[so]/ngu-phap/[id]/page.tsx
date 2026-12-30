import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { BookmarkButton } from '@/components/BookmarkButton';
import { Furigana } from '@/components/Furigana';
import { GrammarMeaning } from '@/components/grammar/GrammarMeaning';
import { GrammarDialogueLines, GrammarExamples, GrammarExplanation } from '@/components/grammar/GrammarPointBody';
import { BackLink, BookSpread, PaperCloud, Ribbon, SectionHeader, SoftScene } from '@/components/PaperKit';
import { buttonVariants } from '@/components/ui/button';
import { grammarDialogueLines, patternMarks } from '@/lib/grammar';
import { formatOptionalBrackets, stripFurigana } from '@/lib/japanese';
import { AVAILABLE_LESSONS, loadLesson, parseLessonNumber } from '@/lib/lessons';
import { cn } from '@/lib/utils';

type Params = { so: string; id: string };

export async function generateStaticParams() {
  const lessons = await Promise.all(AVAILABLE_LESSONS.map((n) => loadLesson(n)));
  return lessons.flatMap((lesson) => lesson.grammar.map((g) => ({ so: String(lesson.number), id: g.id })));
}

async function loadPoint({ so, id }: Params) {
  const lessonNum = parseLessonNumber(so);
  if (lessonNum === null) notFound();
  const lesson = await loadLesson(lessonNum);
  const index = lesson.grammar.findIndex((g) => g.id === id);
  if (index === -1) notFound();
  return { lesson, lessonNum, index, point: lesson.grammar[index]! };
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { lessonNum, point } = await loadPoint(await params);
  return { title: `${stripFurigana(formatOptionalBrackets(point.pattern.vi))} · Bài ${lessonNum} — MaiPace` };
}

export default async function GrammarPointPage({ params }: { params: Promise<Params> }) {
  const { lesson, lessonNum, index, point } = await loadPoint(await params);
  const total = lesson.grammar.length;
  const prev = lesson.grammar[index - 1];
  const next = lesson.grammar[index + 1];
  const scene = point.illustration ?? lesson.cover;
  const dialogueLines = grammarDialogueLines(lesson, point.id);
  const pointHref = (id: string) => `/hoc/${lessonNum}/ngu-phap/${id}`;

  const patternText = (p: (typeof lesson.grammar)[number]) => (
    <Furigana
      text={p.pattern.vi}
      marks={patternMarks(p.pattern.vi, p.slots)}
      markStyle="index"
      className="text-base font-medium"
    />
  );

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-3 sm:px-6 lg:max-w-[1200px] lg:px-8">
      <BackLink href={`/hoc/${lessonNum}#ngu-phap`} label={`Bài ${lessonNum}`} />

      <BookSpread
        leftWidth="narrow"
        sticky="left"
        stickyTop="4.25rem"
        className="max-md:space-y-0 md:max-lg:space-y-4"
        left={
          <div className="hidden md:block">
            <p className="font-serif text-lg font-semibold text-primary">/ Ngữ pháp /</p>

            <nav aria-label={`Mẫu câu bài ${lessonNum}`} className="-mx-4 mt-3 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:hidden">
              <ul className="flex w-max gap-2 pb-1">
                {lesson.grammar.map((g) => (
                  <li key={g.id}>
                    <Link
                      href={pointHref(g.id)}
                      aria-current={g.id === point.id ? 'page' : undefined}
                      className={cn(
                        'inline-flex min-h-11 items-center rounded-full border px-4 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring',
                        g.id === point.id
                          ? 'border-primary/40 bg-accent text-primary'
                          : 'border-border bg-card text-foreground hover:bg-muted/60',
                      )}
                    >
                      {patternText(g)}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="hidden lg:block">
              <p className="mt-1 font-serif text-4xl font-semibold tracking-tight text-foreground">{total} mẫu câu</p>
              <nav aria-label={`Mẫu câu bài ${lessonNum}`} className="mt-5">
                <ol className="border-t border-border">
                  {lesson.grammar.map((g, i) => {
                    const current = g.id === point.id;
                    return (
                      <li key={g.id} className="relative border-b border-border">
                        {current && <Ribbon className="top-3" />}
                        <Link
                          href={pointHref(g.id)}
                          aria-current={current ? 'page' : undefined}
                          className={cn(
                            'flex min-h-14 items-baseline gap-4 rounded-lg px-4 py-3 outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring',
                            current ? 'bg-accent text-primary' : 'text-foreground hover:bg-muted/60',
                          )}
                        >
                          <span className={cn('w-5 shrink-0 font-serif text-2xl', !current && 'text-muted-foreground')}>
                            {i + 1}
                          </span>
                          <span className="min-w-0">{patternText(g)}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              </nav>
            </div>
          </div>
        }
        right={
        <div className="min-w-0 md:@container/grammar">
        <header className={cn(
          'md:grid md:items-start md:gap-4',
          scene && 'md:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] lg:grid-cols-1 lg:@min-[560px]/grammar:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]',
        )}>
          {scene && (
            <SoftScene
              asset={scene}
              sizes="(min-width: 1024px) 300px, (min-width: 768px) 310px, 100vw"
              eager
              imageClassName="h-48 object-[center_30%] sm:h-64 md:aspect-[4/3] md:h-auto"
              className="-mx-4 w-[calc(100%+2rem)] sm:mx-0 sm:w-full md:col-start-2 md:row-start-1 lg:col-start-1 lg:row-start-2 lg:w-3/5 lg:@min-[560px]/grammar:col-start-2 lg:@min-[560px]/grammar:row-start-1 lg:@min-[560px]/grammar:w-full"
            />
          )}
          <PaperCloud className={cn('w-fit max-w-full md:col-start-1 md:row-start-1 md:min-w-0', scene && '-mt-1.5 md:mt-0')}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold tracking-wide text-primary">
                Ngữ pháp {index + 1}/{total}
              </p>
              <BookmarkButton kind="grammar" targetId={point.id} lesson={lessonNum} label={point.title.vi} />
            </div>
            <h1>
              <Furigana
                text={point.pattern.vi}
                marks={patternMarks(point.pattern.vi, point.slots)}
                markStyle="pill"
                className="jp-display text-2xl font-bold sm:text-3xl lg:text-3xl xl:text-4xl"
              />
            </h1>
            <p className="mt-1 font-serif text-lg text-foreground sm:text-xl">
              <GrammarMeaning title={point.title.vi} />
            </p>
          </PaperCloud>
          {point.illustration && point.illustrationCaption && (
            <p className="mt-3 text-xs text-muted-foreground md:col-span-full md:mt-0">
              <Furigana text={point.illustrationCaption.vi} />
            </p>
          )}
        </header>

        <details open className="group mt-6 rounded-xl border border-border bg-card">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 font-semibold text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <h2>Giải thích</h2>
            <ChevronRight
              className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </summary>
          <div className="px-4 pb-4">
            <GrammarExplanation point={point} />
          </div>
        </details>

        {point.examples.length > 0 && (
          <section aria-label="Ví dụ" className="mt-6">
            <GrammarExamples point={point} />
          </section>
        )}

        {dialogueLines.length > 0 && (
          <section aria-labelledby="gap-trong-hoi-thoai" className="mt-8">
            <SectionHeader id="gap-trong-hoi-thoai" title="Gặp trong hội thoại" />
            <GrammarDialogueLines
              lines={dialogueLines}
              renderLink={(anchor, className, children) => (
                <Link href={`/hoc/${lessonNum}#${anchor}`} className={className}>
                  {children}
                </Link>
              )}
            />
          </section>
        )}

        <div className="mt-8 flex flex-col gap-2 md:max-w-xl">
          <Link
            href={next ? pointHref(next.id) : `/luyen-tap/bai-tap?lessons=${lessonNum}`}
            className={cn(buttonVariants({ size: 'quiz' }), 'w-full')}
          >
            {next ? 'Mẫu tiếp theo' : `Luyện tập bài ${lessonNum}`}
            <ArrowRight aria-hidden="true" />
          </Link>
          {prev && (
            <Link href={pointHref(prev.id)} className={cn(buttonVariants({ variant: 'ghost', size: 'quiz' }), 'w-full')}>
              <ChevronLeft aria-hidden="true" />
              Mẫu trước
            </Link>
          )}
        </div>
        </div>
        }
      />
    </main>
  );
}
