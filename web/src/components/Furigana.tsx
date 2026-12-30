'use client';

import React from 'react';
import { groupFuriganaWords, splitAfterPunctuation } from '@/lib/japanese';
import { groupMarkedWords, slotColor, type MarkedPiece, type MarkSegment } from '@/lib/grammar';

interface FuriganaProps {
  text: string;
  className?: string;
  zoomable?: boolean;
  marks?: MarkSegment[];
  markStyle?: 'underline' | 'pill' | 'index';
}

export function Furigana({ text, className = '', zoomable = true, marks, markStyle = 'underline' }: FuriganaProps) {
  const words: MarkedPiece[][] = marks
    ? groupMarkedWords(marks)
    : groupFuriganaWords(text).map((word) => word.map((piece) => ({ ...piece, kind: 'plain' as const, segment: 0 })));

  const renderPiece = (segment: MarkedPiece, index: number) => {
    const base = markedBase(segment, markStyle);
    if (!segment.ruby) {
      return <span key={index}>{base}</span>;
    }

    const rubyContent = (
      <ruby className="ruby-align-center">
        {base}
        <rt className="select-none font-medium">{segment.ruby}</rt>
      </ruby>
    );

    if (zoomable) {
      return (
        <span key={index} className="ruby-word">
          {rubyContent}
        </span>
      );
    }

    return <React.Fragment key={index}>{rubyContent}</React.Fragment>;
  };

  return (
    <span className={`jp inline-flex max-w-full flex-wrap items-baseline [line-break:strict] ${className}`}>
      {words.map((word, w) =>
        splitAfterPunctuation(word).map((chunk, c, chunks) => (
          <span key={`${w}-${c}`} className={`inline-block max-w-full break-words [overflow-wrap:anywhere]${c === chunks.length - 1 && w < words.length - 1 ? ' mr-[0.3em]' : ''}`}>
            {marks
              ?
                splitBySegment(chunk).map((group) => (
                  <span key={group[0]!.segment} className="inline-block max-w-full">
                    {group.map(renderPiece)}
                  </span>
                ))
              : chunk.map(renderPiece)}
          </span>
        )),
      )}
    </span>
  );
}

const LEADING_PUNCTUATION = /^[。、，．！？!?」』）)…ー〜]+/;

function splitBySegment(word: MarkedPiece[]): MarkedPiece[][] {
  const groups: MarkedPiece[][] = [];
  for (const piece of word) {
    const last = groups[groups.length - 1];
    if (last && last[0]!.segment === piece.segment) {
      last.push(piece);
      continue;
    }
    const punct = last && !piece.ruby ? LEADING_PUNCTUATION.exec(piece.base)?.[0] : undefined;
    if (punct) {
      last!.push({ ...piece, base: punct });
      const rest = piece.base.slice(punct.length);
      if (rest) groups.push([{ ...piece, base: rest }]);
    } else {
      groups.push([piece]);
    }
  }
  return groups;
}

function markedBase(
  { base, kind, slotIndex }: MarkedPiece,
  style: 'underline' | 'pill' | 'index',
) {
  if (kind === 'fixed') return <span className="font-bold text-primary">{base}</span>;
  if (kind !== 'slot' || slotIndex === undefined) return base;
  const color = slotColor(slotIndex);
  if (style === 'index') {
    return (
      <span className="underline decoration-2 [text-underline-offset:0.12em]" style={{ textDecorationColor: color }}>
        {base}
      </span>
    );
  }
  if (style === 'pill') {
    return (
      <span
        className="rounded-lg px-2 py-0.5"
        style={{ background: `color-mix(in srgb, ${color} 22%, var(--background))` }}
      >
        {base}
      </span>
    );
  }
  return (
    <span className="underline decoration-[3px] [text-underline-offset:0.22em]" style={{ textDecorationColor: color }}>
      {base}
    </span>
  );
}
