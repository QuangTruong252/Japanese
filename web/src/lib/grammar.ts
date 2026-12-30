import type { Dialogue, DialogueLine, GrammarMark, Lesson } from '../types/index.ts';
import { parseFurigana, type FuriganaSegment } from './japanese.ts';

export interface PatternSegment {
  text: string;
  slotIndex?: number;
}

export interface MarkSegment {
  text: string;
  kind: 'plain' | 'fixed' | 'slot';
  slotIndex?: number;
}

export interface MarkedPiece extends FuriganaSegment {
  kind: MarkSegment['kind'];
  slotIndex?: number;
  segment: number;
}

export function patternSegments(pattern: string, slots: string[] = []): PatternSegment[] {
  const segments: PatternSegment[] = [];
  let fixed = '';
  const flush = () => {
    if (fixed) segments.push({ text: fixed });
    fixed = '';
  };
  for (let i = 0; i < pattern.length; ) {
    let best = -1;
    slots.forEach((slot, index) => {
      if (slot && pattern.startsWith(slot, i) && (best === -1 || slot.length > slots[best]!.length)) best = index;
    });
    if (best === -1) {
      fixed += pattern[i];
      i += 1;
    } else {
      flush();
      segments.push({ text: slots[best]!, slotIndex: best });
      i += slots[best]!.length;
    }
  }
  flush();
  return segments;
}

export function markSegments(jp: string, marks: GrammarMark[] = [], slots: string[] = []): MarkSegment[] {
  const segments: MarkSegment[] = [];
  let cursor = 0;
  for (const mark of marks) {
    const start = jp.indexOf(mark.text, cursor);
    if (!mark.text || start === -1) continue;
    if (start > cursor) segments.push({ text: jp.slice(cursor, start), kind: 'plain' });
    const slotIndex = mark.slot === undefined ? -1 : slots.indexOf(mark.slot);
    segments.push(
      slotIndex === -1
        ? { text: mark.text, kind: 'fixed' }
        : { text: mark.text, kind: 'slot', slotIndex },
    );
    cursor = start + mark.text.length;
  }
  if (cursor < jp.length) segments.push({ text: jp.slice(cursor), kind: 'plain' });
  return segments.length ? segments : [{ text: jp, kind: 'plain' }];
}

export function groupMarkedWords(segments: MarkSegment[]): MarkedPiece[][] {
  const words: MarkedPiece[][] = [[]];
  for (const [segment, { text, kind, slotIndex }] of segments.entries()) {
    for (const piece of parseFurigana(text)) {
      if (piece.ruby) {
        words[words.length - 1]!.push({ ...piece, kind, slotIndex, segment });
        continue;
      }
      piece.base.split(/[ 　]+/).forEach((part, i) => {
        if (i > 0) words.push([]);
        if (part) words[words.length - 1]!.push({ base: part, kind, slotIndex, segment });
      });
    }
  }
  return words.filter((word) => word.length > 0);
}

export function grammarMeaning(title: string): string {
  const at = title.indexOf(' — ');
  const meaning = (at === -1 ? title : title.slice(at + 3)).trim();
  return meaning.startsWith('«') && meaning.endsWith('»') ? meaning.slice(1, -1).trim() : meaning;
}

export interface GrammarDialogueLine {
  dialogue: Dialogue;
  lineIndex: number;
  line: DialogueLine;
}

export function grammarDialogueLines(lesson: Lesson, pointId: string): GrammarDialogueLine[] {
  const found: GrammarDialogueLine[] = [];
  for (const dialogue of lesson.dialogues ?? []) {
    dialogue.lines.forEach((line, lineIndex) => {
      if (line.grammarIds?.includes(pointId)) found.push({ dialogue, lineIndex, line });
    });
  }
  return found;
}

const SLOT_CHART = [1, 3, 4, 5] as const;

export function slotColor(slotIndex: number): string {
  return `var(--chart-${SLOT_CHART[slotIndex % SLOT_CHART.length]})`;
}

export function patternMarks(pattern: string, slots?: string[]): MarkSegment[] {
  return patternSegments(pattern, slots).map((s) =>
    s.slotIndex === undefined ? { text: s.text, kind: 'fixed' } : { text: s.text, kind: 'slot', slotIndex: s.slotIndex },
  );
}

export function splitMixedText(text: string): { text: string; japanese: boolean }[] {
  return text
    .split(/(\S*[\u3041-\u30ff\u4e00-\u9fff]\S*)/)
    .map((part, i) => ({ text: part, japanese: i % 2 === 1 }))
    .filter((part) => part.text);
}

export function emphasisSegments(text: string): MarkSegment[] {
  return text
    .split('*')
    .map((part, i): MarkSegment => ({ text: part, kind: i % 2 ? 'fixed' : 'plain' }))
    .filter((segment) => segment.text);
}
