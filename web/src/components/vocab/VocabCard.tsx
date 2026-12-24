'use client';

import { Fragment } from 'react';
import { Info } from 'lucide-react';
import { m, type MotionValue, type PanInfo } from 'framer-motion';
import { BookmarkButton } from '@/components/BookmarkButton';
import { Furigana } from '@/components/Furigana';
import { PitchAccent } from '@/components/PitchAccent';
import { AdjectiveNaBadge, VerbGroupBadge } from '@/components/VerbGroupBadge';
import { Kbd } from '@/components/PaperKit';
import { Illustration } from '@/components/Illustration';
import { SpeakButton } from '@/components/SpeakButton';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitleBar, DialogTrigger } from '@/components/ui/dialog';
import type { HanvietClue } from '@/lib/hanviet-guess';
import { formatOptionalBrackets, parseFurigana, stripFurigana, toKanaSentence } from '@/lib/japanese';
import { defaultMasuPitch } from '@/lib/pitch';
import { cn } from '@/lib/utils';
import type { VocabEntry } from './vocab-shared';

const FACE =
  'relative col-start-1 row-start-1 flex min-h-[26rem] min-w-0 flex-col rounded-xl border border-border bg-card [backface-visibility:hidden] [-webkit-backface-visibility:hidden]';
// Lớp phủ bắt chạm/Enter/Space để lật; nội dung bên dưới không bắt chuột, nút con nổi lên trên (z-20).
const FLIP_OVERLAY =
  'absolute inset-0 z-10 cursor-pointer rounded-xl border-0 bg-transparent p-0 outline-none focus-visible:ring-3 focus-visible:ring-ring';

// Cụm dài nhất (giữa hai dấu cách) không được ngắt, nên cỡ chữ phải co theo nó để vừa mặt thẻ ở 360 px
// (còn ~294 px mặt trước, ~286 px mặt sau; chữ Nhật toàn chiều rộng = 1em/ký tự).
function wordSizeClass(surface: string, tiers: readonly (readonly [number, string])[], fallback: string) {
  const longest = Math.max(...surface.split(/\s+/).map((part) => [...part].length));
  return tiers.find(([max]) => longest <= max)?.[1] ?? fallback;
}
const FRONT_TIERS = [
  [5, 'text-5xl sm:text-6xl'],
  [7, 'text-4xl sm:text-5xl'],
  [9, 'text-3xl sm:text-4xl'],
  [12, 'text-2xl sm:text-3xl'],
] as const;
const BACK_TIERS = [
  [9, 'text-3xl'],
  [11, 'text-2xl'],
] as const;

const VERB_FORM_LABELS = [
  ['masu', 'Masu', 'Lịch sự'],
  ['te', 'Te', 'Nối / Đang làm'],
  ['nai', 'Nai', 'Phủ định'],
  ['ta', 'Ta', 'Quá khứ'],
] as const;

function InlineRuby({ text }: { text: string }) {
  return (
    <>
      {parseFurigana(text).map((seg, i) =>
        seg.ruby ? (
          <ruby key={i} className="ruby-align-center">
            {seg.base}
            <rt className="select-none text-[0.65em] font-medium">{seg.ruby}</rt>
          </ruby>
        ) : (
          <span key={i}>{seg.base}</span>
        ),
      )}
    </>
  );
}

function VerbFormsDialog({
  forms,
  showPitchAccent,
  masuPitchOverride,
}: {
  forms: NonNullable<VocabEntry['word']['verbForms']>;
  showPitchAccent?: boolean;
  masuPitchOverride?: number;
}) {
  const masuAccent = masuPitchOverride ?? defaultMasuPitch(forms.masuKana) ?? undefined;
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="outline"
            aria-label="Các thể chia cơ bản"
            className="pointer-events-auto absolute left-3 top-3 z-20 size-11 rounded-full bg-secondary text-primary"
          />
        }
      >
        <Info aria-hidden="true" className="size-5" />
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogTitleBar>Các thể chia cơ bản</DialogTitleBar>
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border">
          {VERB_FORM_LABELS.map(([key, name, hint]) => {
            const value = forms[key];
            if (!value) return null;
            return (
              <div key={key} className="flex flex-col gap-1 bg-card p-3">
                <span className="text-xs font-medium text-muted-foreground">
                  {name} ({hint})
                </span>
                <span className="jp jp-vocab text-base font-semibold text-foreground">
                  <Furigana text={value} />
                </span>
                {showPitchAccent && key === 'masu' && masuAccent !== undefined && (
                  <PitchAccent kana={forms.masuKana} accent={masuAccent} className="text-xs text-muted-foreground" />
                )}
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ClueRows({ clues }: { clues: HanvietClue[] }) {
  return (
    <dl className="mt-4 grid max-w-full grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 text-left">
      {clues.map(({ part, hanviet, word, meaning }) => (
        <Fragment key={part}>
          <dt className="jp text-lg font-semibold">{part}</dt>
          <dd className="text-sm text-muted-foreground">
            <span className="block text-xs font-semibold uppercase tracking-wider">{hanviet}</span>
            <Furigana text={word} zoomable={false} className="text-base text-foreground" /> · {meaning}
          </dd>
        </Fragment>
      ))}
    </dl>
  );
}

export function VocabCard({
  entry,
  clues,
  trap,
  revealed,
  canSwipe,
  dragX,
  dragRotate,
  showPitchAccent = false,
  lessonNumber,
  onFlip,
  onSwipeEnd,
}: {
  entry: VocabEntry;
  /** Chỉ truyền khi chắc chắn từ chưa học: gợi ý làm lần ôn dễ giả tạo. */
  clues?: HanvietClue[];
  trap?: string;
  revealed: boolean;
  canSwipe: boolean;
  dragX: MotionValue<number>;
  dragRotate: MotionValue<number>;
  showPitchAccent?: boolean;
  lessonNumber?: number;
  onFlip: () => void;
  onSwipeEnd: (event: unknown, info: PanInfo) => void;
}) {
  const { word, example } = entry;
  const surface = formatOptionalBrackets(stripFurigana(word.word));
  const primaryPitch = word.pitch?.[0];

  return (
    <m.article
      drag={canSwipe ? 'x' : false}
      dragSnapToOrigin
      dragElastic={0.6}
      onDragEnd={onSwipeEnd}
      style={{ x: dragX, rotate: dragRotate }}
      className="w-full max-w-xl text-left md:max-w-[760px] [perspective:1200px] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-right-2 motion-safe:duration-250 motion-safe:ease-in-out"
    >
      <div
        className={cn(
          'grid w-full grid-cols-[minmax(0,1fr)] [transform-style:preserve-3d] motion-safe:transition-transform motion-safe:duration-[350ms] motion-safe:ease-smooth-out',
          revealed && '[transform:rotateY(180deg)]',
        )}
      >
        <div aria-hidden={revealed} inert={revealed} className={FACE}>
          <button type="button" aria-label={`Lật thẻ xem đáp án của ${surface}`} onClick={onFlip} className={FLIP_OVERLAY} />
          <div className="absolute right-3 top-3 z-20">
            <SpeakButton text={word.kana} label={surface} className="bg-secondary text-primary" />
          </div>
          <div className={cn('pointer-events-none flex flex-1 flex-col items-center justify-center gap-1 px-4 pt-16 text-center sm:px-8', clues ? 'pb-6' : 'pb-16')}>
            {word.verbGroup && <VerbGroupBadge group={Number(word.verbGroup)} />}
            {word.type === 'adjective-na' && <AdjectiveNaBadge />}
            <div className={cn('max-w-full font-bold', wordSizeClass(surface, FRONT_TIERS, 'text-xl'))}>
              <Furigana text={surface} zoomable={false} className="jp-display justify-center leading-tight!" />
            </div>
            <Furigana text={word.kana} zoomable={false} className="jp-example justify-center text-sm text-muted-foreground" />
            {clues && <ClueRows clues={clues} />}
          </div>
          <p className="pointer-events-none flex items-center justify-center gap-2 pb-5 text-center text-sm text-muted-foreground">{clues ? 'Đoán nghĩa rồi chạm thẻ.' : 'Chạm thẻ để xem đáp án.'} <Kbd className="max-md:hidden">Space</Kbd></p>
        </div>

        <div
          aria-hidden={!revealed}
          inert={!revealed}
          className={cn(FACE, '[transform:rotateY(180deg)]')}
        >
          <button
            type="button"
            aria-label={`Lật thẻ về mặt trước của ${surface}`}
            onClick={onFlip}
            className={FLIP_OVERLAY}
          />
          <div className="pointer-events-auto absolute right-3 top-3 z-20 flex items-center gap-1">
            <BookmarkButton
              kind="vocab"
              targetId={entry.targetId}
              lesson={lessonNumber ?? word.lesson}
              label={surface}
              className="bg-secondary"
            />
            <SpeakButton text={word.kana} label={surface} className="rounded-full bg-secondary text-primary" />
          </div>
          {word.verbForms && (
            <VerbFormsDialog
              forms={word.verbForms}
              showPitchAccent={showPitchAccent}
              masuPitchOverride={word.masuPitch?.[0]}
            />
          )}
          <div className="pointer-events-none flex flex-1 flex-col px-5 py-5 sm:px-7 sm:py-7 lg:grid lg:grid-cols-[2fr_3fr] lg:items-center lg:gap-x-8 lg:px-8 lg:pt-12">
            {word.illustration && (
              <div className="mb-1 flex justify-center lg:row-span-2 lg:mb-0 lg:aspect-square lg:items-center">
                <Illustration
                  asset={word.illustration}
                  sizes="(min-width: 1024px) 280px, 192px"
                  className="h-[clamp(8.5rem,22dvh,11rem)] w-48 max-w-full object-contain lg:aspect-square lg:size-auto lg:w-full lg:max-w-[17.5rem]"
                />
              </div>
            )}
            <div className={cn('flex flex-col items-center gap-1 pb-3.5 text-center lg:items-start lg:text-left', !word.illustration && 'pt-10 lg:pt-0')}>
              <div className={cn('max-w-full font-bold', wordSizeClass(surface, BACK_TIERS, 'text-xl'), 'lg:text-5xl')}>
                <Furigana text={surface} zoomable={false} className="jp-display justify-center leading-tight! lg:justify-start" />
              </div>
              {showPitchAccent && primaryPitch !== undefined ? (
                <PitchAccent kana={word.kana} accent={primaryPitch} className="text-base text-muted-foreground" />
              ) : (
                <Furigana text={word.kana} zoomable={false} className="justify-center text-base text-muted-foreground lg:justify-start" />
              )}
              {word.hanviet && (
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {word.hanviet}
                </p>
              )}
              {(word.verbGroup || word.type === 'adjective-na') && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 lg:justify-start">
                  {word.verbGroup && <VerbGroupBadge group={Number(word.verbGroup)} />}
                  {word.type === 'adjective-na' && <AdjectiveNaBadge />}
                </div>
              )}
              <p className="mt-1 text-2xl font-semibold leading-relaxed text-foreground">
                {word.meaning.vi}
              </p>
              {trap && <p className="text-sm font-medium leading-relaxed text-foreground">{`Bẫy: không phải "${trap}".`}</p>}
              {word.notes?.vi && (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  <InlineRuby text={word.notes.vi} />
                </p>
              )}
              <span aria-hidden="true" className="h-0.5 w-12 rounded-full bg-primary" />
            </div>

            <section className="flex min-w-0 flex-col gap-3 border-t border-border pt-3" aria-labelledby="example-title">
              <div className="flex items-center justify-between gap-3">
                <h2 id="example-title" className="text-sm font-semibold">Câu ví dụ</h2>
                {example && (
                  <span className="pointer-events-auto relative z-20">
                    <SpeakButton
                      text={example.kana ?? toKanaSentence(example.jp)}
                      label="câu ví dụ"
                      iconClassName="size-4"
                      className="bg-secondary text-primary"
                    />
                  </span>
                )}
              </div>
              {example ? (
                <div className="flex min-w-0 flex-col gap-2">
                  <Furigana
                    text={example.jp}
                    className="jp-display w-full text-lg font-medium"
                    zoomable={false}
                  />
                  {example.kana && example.kana !== stripFurigana(example.jp) && (
                    <Furigana text={example.kana} zoomable={false} className="w-full text-base text-muted-foreground" />
                  )}
                  {example.translation.vi.trim() && (
                    <p className="mt-1 rounded-lg border-l-2 border-primary bg-accent/60 px-3 py-2.5 text-base leading-relaxed text-foreground">{example.translation.vi}</p>
                  )}
                  {example.note?.vi && (
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      <InlineRuby text={example.note.vi} />
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Bài này chưa có câu ví dụ khớp với từ vựng này.
                </p>
              )}
            </section>
          </div>
        </div>
      </div>
    </m.article>
  );
}
