import { hasClip, type ClipSource } from './audio-clip.ts';

/** Nguồn mp3 cho một câu bài đọc: hội thoại luôn theo giọng vai; đoạn văn theo giọng đã chọn, thiếu thì giọng còn lại, thiếu cả hai trả giọng đã chọn (phát sẽ rơi về TTS). */
export function readingClipSource(
  kind: 'dialogue' | 'passage',
  voice: 'female' | 'male',
  id: string,
  has: (source: ClipSource, id: string) => boolean = hasClip,
): ClipSource {
  if (kind === 'dialogue') return 'dialogues';
  const [first, second]: ClipSource[] = voice === 'female' ? ['reading', 'reading-male'] : ['reading-male', 'reading'];
  return has(first, id) || !has(second, id) ? first : second;
}
