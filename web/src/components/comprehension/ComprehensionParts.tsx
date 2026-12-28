'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, FileText, Gauge, Volume2, X } from 'lucide-react';
import { Furigana } from '@/components/Furigana';
import { Illustration } from '@/components/Illustration';
import { TornCard } from '@/components/PaperKit';
import { SpeakButton } from '@/components/SpeakButton';
import { ProfileAvatar } from '@/components/dialogue/CharacterSheet';
import { AnswerOption } from '@/components/practice/AnswerOption';
import { Button } from '@/components/ui/button';
import { clipEvents, listenAvailable, playClip, stopClip } from '@/lib/audio-clip';
import { normalizeNumberAnswer, orderedComprehensionOptions } from '@/lib/comprehension';
import { choiceState, comprehensionLines, correctAnswerLabel, pictureLabel, type ChoiceState, type ComprehensionLine } from '@/lib/comprehension-view';
import { playLines } from '@/lib/dialogue-player';
import { loadLesson } from '@/lib/lessons';
import { optionKeyIndex } from '@/lib/session-keys';
import { hasJapaneseVoice } from '@/lib/tts';
import { cn } from '@/lib/utils';
import type { Dialogue } from '@/types';
import type { ComprehensionItem } from '@/types/drills';

const SLOW_RATE = 0.8;

/** Lượt thoại của mục; null khi hội thoại nguồn còn đang nạp (hoặc nạp lỗi: `failed`). */
export function useComprehensionLines(item: ComprehensionItem, enabled = true): { lines: ComprehensionLine[] | null; failed: boolean } {
  const [loaded, setLoaded] = useState<{ lesson: number; dialogue?: Dialogue; failed: boolean } | null>(null);
  const needsDialogue = item.source.kind === 'dialogue';
  const { lesson } = item;
  const dialogueId = item.source.kind === 'dialogue' ? item.source.dialogueId : '';
  useEffect(() => {
    if (!enabled || !needsDialogue) return;
    let alive = true;
    loadLesson(lesson)
      .then((l) => { if (alive) setLoaded({ lesson, dialogue: l.dialogues?.find((d) => d.id === dialogueId), failed: false }); })
      .catch(() => { if (alive) setLoaded({ lesson, failed: true }); });
    return () => { alive = false; };
  }, [enabled, needsDialogue, lesson, dialogueId]);
  if (!needsDialogue) return { lines: comprehensionLines(item), failed: false };
  const mine = loaded?.lesson === lesson ? loaded : null;
  const lines = mine?.dialogue ? comprehensionLines(item, mine.dialogue) : null;
  return { lines, failed: !!mine && (mine.failed || !lines) };
}

/**
 * Nút Nghe lớn, Chậm 0,8× và số lượt thoại. Chỉ phát khi chạm (trình duyệt chặn tự phát), phát lần lượt từng lượt,
 * lượt mới dừng lượt cũ, rời màn thì dừng. Không có giọng ja-JP và thiếu mp3 thì báo thay vì để nút chết.
 */
export function ListenControls({ lines }: { lines: ComprehensionLine[] }) {
  const [voice, setVoice] = useState(false);
  const [playing, setPlaying] = useState<'normal' | 'slow' | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    let alive = true;
    void hasJapaneseVoice().then((ok) => { if (alive) setVoice(ok); });
    return () => { alive = false; stopRef.current?.(); stopClip(); };
  }, []);

  const play = (mode: 'normal' | 'slow') => {
    if (playing === mode) {
      stopRef.current?.();
      stopClip();
      return;
    }
    stopClip();
    stopRef.current = playLines(
      lines.length,
      (i) => clipEvents(playClip(lines[i]!.clip, mode === 'slow' ? SLOW_RATE : 1)),
      (i) => {
        setPlaying(i === null ? null : mode);
        if (i === null) stopRef.current = null;
      },
    );
  };

  if (!listenAvailable(voice, lines.map((l) => l.clip))) {
    return <p role="status" className="text-sm text-muted-foreground">Máy này chưa có giọng đọc tiếng Nhật nên chưa phát được bài nghe.</p>;
  }
  return (
    <div className="flex items-center justify-center gap-5">
      <button
        type="button"
        aria-pressed={playing === 'normal'}
        onClick={() => play('normal')}
        className="flex size-24 shrink-0 flex-col items-center justify-center gap-1 rounded-full bg-primary text-primary-foreground shadow-md outline-none ring-8 ring-primary/15 transition-transform focus-visible:ring-ring active:scale-95"
      >
        <Volume2 className="size-8" aria-hidden="true" />
        <span className="text-sm font-semibold">{playing === 'normal' ? 'Dừng' : 'Nghe'}</span>
      </button>
      <span className="h-16 w-px bg-border" aria-hidden="true" />
      <div className="flex flex-col items-center gap-2">
        <Button type="button" variant="outline" size="quiz" className="rounded-full px-5" aria-pressed={playing === 'slow'} onClick={() => play('slow')}>
          <Gauge aria-hidden="true" />
          {playing === 'slow' ? 'Dừng' : 'Chậm'}
        </Button>
        <p className="text-sm text-muted-foreground">{lines.length} lượt thoại</p>
      </div>
    </div>
  );
}

const STATE_BOX: Record<ChoiceState, string> = {
  idle: 'border-border bg-card hover:bg-accent',
  correct: 'border-success bg-success/10 ring-1 ring-success',
  incorrect: 'border-destructive bg-destructive/10 ring-1 ring-destructive motion-safe:animate-jp-shake',
  'revealed-correct': 'border-success bg-success/10 ring-1 ring-success',
};

function StateBadge({ state }: { state: ChoiceState }) {
  if (state === 'idle') return null;
  const ok = state !== 'incorrect';
  const text = state === 'correct' ? 'Đúng' : state === 'incorrect' ? 'Chưa đúng' : 'Đáp án đúng';
  return (
    <span className={cn('absolute right-2 top-2 flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold', ok ? 'bg-success text-white' : 'bg-destructive text-white')}>
      {ok ? <Check className="size-4 stroke-[3]" aria-hidden="true" /> : <X className="size-4 stroke-[3]" aria-hidden="true" />}
      {text}
    </span>
  );
}

/** Phím 1–n chọn lựa chọn thứ n khi chưa trả lời. */
function useOptionKeys(count: number, enabled: boolean, pick: (index: number) => void) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const i = optionKeyIndex(e, count);
      if (i !== null) pick(i);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count, enabled, pick]);
}

/** Lựa chọn chữ (một cột) hoặc tranh (lưới 2 cột, chạm cả ô). `chosen` có giá trị nghĩa là đã chấm. */
export function OptionChoices({ item, optionOrder, chosen, onChoose }: { item: ComprehensionItem; optionOrder?: readonly string[]; chosen?: string; onChoose: (id: string) => void }) {
  const options = orderedComprehensionOptions(item, optionOrder);
  useOptionKeys(options.length, chosen === undefined, (i) => onChoose(options[i]!.id));

  if (item.mode === 'picture') {
    return (
      <div role="radiogroup" aria-label="Chọn tranh đúng" className="grid grid-cols-2 gap-3">
        {options.map((option) => {
          if (option.kind !== 'picture') return null;
          const state = choiceState(item, option.id, chosen);
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={chosen === option.id}
              aria-disabled={chosen !== undefined}
              aria-label={`${pictureLabel(option)}${state === 'correct' ? ', đúng' : state === 'incorrect' ? ', chưa đúng' : state === 'revealed-correct' ? ', đáp án đúng' : ''}`}
              onClick={() => { if (chosen === undefined) onChoose(option.id); }}
              className={cn(
                'relative flex min-h-36 flex-col items-center gap-2 overflow-hidden rounded-xl border p-2 text-center outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring',
                chosen !== undefined && 'pointer-events-none',
                chosen !== undefined && state === 'idle' && 'opacity-60',
                STATE_BOX[state],
              )}
            >
              <Illustration asset={{ ...option.image, alt: { ...option.image.alt, vi: '' } }} sizes="(min-width: 768px) 360px, 45vw" className="aspect-square h-auto w-full object-contain" />
              {option.labelJp && <Furigana text={option.labelJp} zoomable={false} className="jp-vocab justify-center font-bold text-foreground" />}
              {option.label && <span className="text-sm text-muted-foreground">{option.label}</span>}
              <StateBadge state={state} />
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div role="group" aria-label="Chọn đáp án đúng" className="flex flex-col gap-2">
      {options.map((option, i) => {
        if (option.kind !== 'text') return null;
        const state = choiceState(item, option.id, chosen);
        return (
          <AnswerOption key={option.id} index={i + 1} state={state === 'idle' ? 'idle' : state} disabled={chosen !== undefined} onClick={() => onChoose(option.id)}>
            <Furigana text={option.jp} zoomable={false} />
          </AnswerOption>
        );
      })}
    </div>
  );
}

/** Ô nhập số với hậu tố 歳/円. Gửi bằng nút hoặc Enter; sau khi chấm thì khóa và báo đúng/sai bằng icon kèm chữ. */
export function NumberAnswer({ item, chosen, onChoose }: { item: ComprehensionItem; chosen?: string; onChoose: (value: string) => void }) {
  const [value, setValue] = useState('');
  const unit = item.answerNumber?.unit ?? '';
  const answered = chosen !== undefined;
  const correct = answered && normalizeNumberAnswer(chosen) === String(item.answerNumber?.value);
  const valid = /^\d+$/.test(normalizeNumberAnswer(value));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid && !answered) onChoose(normalizeNumberAnswer(value));
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label htmlFor="comprehension-number" className="text-sm font-semibold text-foreground">Số bạn nghe được</label>
      <div className="flex items-center gap-3">
        <input
          id="comprehension-number"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          disabled={answered}
          value={answered ? chosen : value}
          onChange={(e) => setValue(e.target.value)}
          className={cn(
            'min-h-14 min-w-0 flex-1 rounded-xl border bg-card px-4 text-right text-2xl tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring',
            answered ? (correct ? 'border-success bg-success/10' : 'border-destructive bg-destructive/10') : 'border-border',
          )}
        />
        <span className="jp text-2xl font-semibold text-foreground">{unit}</span>
      </div>
      {answered && (
        <p role="status" className={cn('flex items-center gap-2 text-base font-semibold', correct ? 'text-success' : 'text-destructive')}>
          {correct ? <Check className="size-5 stroke-[3]" aria-hidden="true" /> : <X className="size-5 stroke-[3]" aria-hidden="true" />}
          {correct ? 'Đúng' : 'Chưa đúng'}
        </p>
      )}
      {!answered && <Button type="submit" size="quiz" disabled={!valid}>Kiểm tra</Button>}
    </form>
  );
}

/** Đáp án đúng báo khi chọn sai: lựa chọn chữ vẽ qua Furigana (không in thô ngoặc), còn lại là chữ thường. */
export function CorrectAnswerText({ item }: { item: ComprehensionItem }) {
  const option = item.mode === 'text' ? item.options?.find((o) => o.id === item.answerId) : undefined;
  return option?.kind === 'text' ? <Furigana text={option.jp} zoomable={false} /> : <>{correctAnswerLabel(item)}</>;
}

/** Thẻ Lời thoại: avatar vai, chữ Nhật có furigana, nghĩa Việt, nút nghe từng lượt. */
export function TranscriptCard({ lines }: { lines: ComprehensionLine[] }) {
  useEffect(() => stopClip, []);
  return (
    <TornCard className="flex flex-col gap-1 p-4 sm:p-5">
      <h2 className="flex items-center gap-2 font-serif text-xl font-semibold text-foreground">
        <FileText className="size-6" aria-hidden="true" />
        Lời thoại
      </h2>
      <ul className="divide-y divide-border">
        {lines.map((line, i) => (
          <li key={i} className="flex items-start gap-3 py-3">
            <div className="flex w-14 shrink-0 flex-col items-center gap-1">
              <ProfileAvatar role={{ id: line.speaker, name: line.name }} size={48} />
              <Furigana text={line.name} zoomable={false} className="text-sm font-medium text-foreground" />
            </div>
            <div className="min-w-0 flex-1 border-l border-border pl-3">
              <Furigana text={line.jp} className="jp-example font-normal leading-loose text-foreground" />
              <p className="translation text-sm italic text-muted-foreground">{line.vi}</p>
            </div>
            <SpeakButton
              text={line.clip.fallbackText}
              label={`lượt thoại ${i + 1}`}
              clip={{ source: line.clip.source, id: line.clip.id }}
              className="size-11 min-w-11 shrink-0 rounded-full border border-border bg-secondary text-primary hover:bg-muted"
            />
          </li>
        ))}
      </ul>
    </TornCard>
  );
}
