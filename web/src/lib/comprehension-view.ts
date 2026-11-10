import type { Dialogue, DialogueLine } from '../types/index.ts';
import type { ComprehensionItem, ComprehensionOption } from '../types/drills.ts';
import type { Clip } from './audio-clip.ts';
import { getCharacter } from './characters.ts';
import { formatOptionalBrackets, stripFurigana, toKanaSentence } from './japanese.ts';

/** Một lượt thoại của mục: chữ hiển thị và clip để phát (thiếu clip thì đọc `clip.fallbackText`). */
export interface ComprehensionLine {
  speaker: string;
  /** Tên vai, cú pháp furigana. */
  name: string;
  jp: string;
  vi: string;
  clip: Clip;
}

const speakerName = (speaker: string): string => getCharacter(speaker)?.name ?? speaker;

const dialogueLineText = (line: DialogueLine): string => line.kana ?? stripFurigana(formatOptionalBrackets(line.jp));

/**
 * Lượt thoại của mục. `dialogue` là hội thoại có sẵn khi nguồn là `dialogue`; chưa nạp hoặc dòng không có thì trả null
 * để màn hình chờ thay vì phát một đoạn rỗng.
 */
export function comprehensionLines(item: ComprehensionItem, dialogue?: Dialogue): ComprehensionLine[] | null {
  const { source } = item;
  if (source.kind === 'lines') {
    return source.lines.map((line, i) => ({
      speaker: line.speaker,
      name: speakerName(line.speaker),
      jp: line.jp,
      vi: line.vi,
      clip: { source: 'listening', id: `${item.id}-${i + 1}`, fallbackText: toKanaSentence(line.jp) },
    }));
  }
  if (!dialogue || dialogue.id !== source.dialogueId) return null;
  const picked = dialogue.lines.slice(source.from - 1, source.to);
  if (picked.length !== source.to - source.from + 1) return null;
  return picked.map((line, i) => ({
    speaker: line.speaker,
    name: dialogue.roles.find((r) => r.id === line.speaker)?.name ?? speakerName(line.speaker),
    jp: line.jp,
    vi: line.translation.vi,
    clip: { source: 'dialogues', id: `${dialogue.id}-${source.from + i}`, fallbackText: dialogueLineText(line) },
  }));
}

export const comprehensionInstruction = (item: ComprehensionItem): string =>
  item.mode === 'picture' ? 'Nghe rồi chọn tranh đúng.' : item.mode === 'number' ? 'Nghe rồi điền số.' : 'Nghe rồi chọn đáp án đúng.';

export type ChoiceState = 'idle' | 'correct' | 'incorrect' | 'revealed-correct';

/** Trạng thái một lựa chọn: trước khi trả lời ai cũng idle; sau đó ô đã chọn đúng/sai và đáp án đúng được lộ khi chọn sai. */
export function choiceState(item: ComprehensionItem, optionId: string, chosen: string | undefined): ChoiceState {
  if (chosen === undefined) return 'idle';
  if (optionId === item.answerId) return optionId === chosen ? 'correct' : 'revealed-correct';
  return optionId === chosen ? 'incorrect' : 'idle';
}

/** Nhãn đọc cho ô tranh: nhãn ngắn nếu có, không thì mô tả ảnh. */
export function pictureLabel(option: ComprehensionOption): string {
  if (option.kind !== 'picture') return '';
  return option.label ?? option.image.alt.vi;
}

/** Số có dấu chấm ngăn nghìn như người Việt viết, kèm hậu tố: `12.000 円`. */
export function formatAnswerNumber(item: ComprehensionItem): string {
  const { value, unit } = item.answerNumber ?? { value: 0, unit: '' };
  return `${String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} ${unit}`;
}

/** Đáp án đúng ở dạng chữ để báo khi người học chọn sai. */
export function correctAnswerLabel(item: ComprehensionItem): string {
  if (item.mode === 'number') return formatAnswerNumber(item);
  const option = item.options?.find((o) => o.id === item.answerId);
  if (!option) return '';
  return option.kind === 'text' ? option.jp : pictureLabel(option);
}
