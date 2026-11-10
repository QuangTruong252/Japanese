'use client';

import type { ReactNode } from 'react';
import { Furigana } from '@/components/Furigana';
import { ProfileAvatar } from '@/components/dialogue/CharacterSheet';
import { SpeakButton } from '@/components/SpeakButton';
import { SPEAK_CLASS } from '@/components/dialogue/reader-styles';
import { formatOptionalBrackets, stripFurigana } from '@/lib/japanese';
import type { ReadingDisplay } from '@/lib/reading-display';
import { cn } from '@/lib/utils';
import type { ReadingPassage, ReadingSentence } from '@/types/reading';
import { jpTextClass } from './display';
import { groupSentences } from './reading-text';
import { ReadingText } from './ReadingText';

export const sentenceDomId = (id: string) => `reading-sentence-${id}`;
export const readingSpeakText = (jp: string) => stripFurigana(formatOptionalBrackets(jp));

export interface ReadingBodyProps {
  passage: ReadingPassage;
  display: ReadingDisplay;
  showVi: boolean;
  lookup?: boolean;
  /** Câu bằng chứng (màn kết quả): viền, nền và nhãn chữ, không chỉ màu. */
  evidenceIds?: readonly string[];
  activeEntryId?: string | null;
  /** Bỏ trống thì chỉ hiển thị, không bấm tra từ. */
  onPick?: (entryIds: string[], element: HTMLElement) => void;
}

function Sentence({ sentence, passage, display, lookup, activeEntryId, onPick }: Pick<ReadingBodyProps, 'passage' | 'display' | 'lookup' | 'activeEntryId' | 'onPick'> & { sentence: ReadingSentence }) {
  return (
    <ReadingText
      sentenceId={sentence.id}
      jp={sentence.jp}
      glossary={passage.glossary}
      className={jpTextClass(display)}
      lookup={lookup}
      activeEntryId={activeEntryId}
      onPick={onPick}
    />
  );
}

/** Dòng dịch thu/giãn chiều cao (0fr↔1fr) thay vì giữ chỗ; inert khi ẩn để không focus/đọc nhầm. */
function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      inert={!open}
      className={cn('grid motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-200 ease-smooth-out', open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

const EvidenceLabel = () => (
  <span className="mb-1 inline-block rounded-full bg-primary px-3 py-0.5 text-xs font-semibold text-primary-foreground">Bằng chứng</span>
);

/** Hội thoại: avatar + tên vai, bong bóng kiểu chat. Vai đầu tô sakura, vai khác nền thẻ. */
export function DialogueView(props: ReadingBodyProps) {
  const { passage, showVi, evidenceIds = [] } = props;
  const roles = passage.roles ?? [];
  return (
    <ol className="flex flex-col gap-4">
      {passage.sentences.map((sentence) => {
        const index = Math.max(0, roles.findIndex((r) => r.id === sentence.speaker));
        const role = roles[index] ?? { id: sentence.speaker ?? '', name: '' };
        const evidence = evidenceIds.includes(sentence.id);
        return (
          <li key={sentence.id} id={sentenceDomId(sentence.id)} className="grid grid-cols-[3rem_minmax(0,1fr)] items-start gap-x-3 md:grid-cols-[3.5rem_minmax(0,1fr)]">
            <ProfileAvatar role={role} size={48} className="mt-5" />
            <div className="min-w-0">
              <Furigana text={role.name} zoomable={false} className="text-sm font-medium text-muted-foreground" />
              <div
                className={cn(
                  'rounded-2xl rounded-tl-md border px-4 py-2 md:px-6 md:py-3',
                  index === 0 ? 'border-transparent bg-accent' : 'border-border bg-card',
                  evidence && 'border-2 border-primary',
                )}
              >
                {evidence && <EvidenceLabel />}
                <div className="flex min-w-0 items-start gap-2">
                  <div className="min-w-0 flex-1"><Sentence sentence={sentence} {...props} /></div>
                  {/* Câu bài đọc hội thoại trùng id câu thoại bài học nên dùng được mp3 giọng của từng vai. */}
                  <SpeakButton text={readingSpeakText(sentence.jp)} label={readingSpeakText(sentence.jp)} clip={{ source: 'dialogues', id: sentence.id }} rate={props.display.speed} className={SPEAK_CLASS} />
                </div>
                <Collapse open={showVi}>
                  <p className="translation pb-1 text-sm leading-relaxed text-muted-foreground md:text-base">{sentence.vi}</p>
                </Collapse>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Đoạn văn: một trang liền, mỗi nhóm câu là một đoạn, câu nối tiếp trong đoạn. Không đánh số, không vạch ngăn,
 * vì hàng đánh số trông như lượt thoại và người học tưởng là hội thoại.
 */
export function PassageView(props: ReadingBodyProps) {
  const { passage, showVi, evidenceIds = [] } = props;
  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-border px-4 py-5 sm:px-6">
      {groupSentences(passage.sentences).map((row) => {
        const evidence = row.some((s) => evidenceIds.includes(s.id));
        return (
          <div key={row[0]!.id} id={sentenceDomId(row[0]!.id)} className={cn('min-w-0', evidence && '-mx-2 rounded-xl border-2 border-primary bg-accent px-2 py-2')}>
            {evidence && <EvidenceLabel />}
            <p>
              {row.map((sentence, j) => (
                <span key={sentence.id} id={j === 0 ? undefined : sentenceDomId(sentence.id)} className="mr-[0.5em] inline">
                  <Sentence sentence={sentence} {...props} />
                </span>
              ))}
            </p>
            <Collapse open={showVi}><p className="translation pt-1 text-sm leading-relaxed text-muted-foreground md:text-base">{row.map((s) => s.vi).join(' ')}</p></Collapse>
          </div>
        );
      })}
    </div>
  );
}

export function ReadingBody(props: ReadingBodyProps) {
  return props.passage.kind === 'dialogue' ? <DialogueView {...props} /> : <PassageView {...props} />;
}
