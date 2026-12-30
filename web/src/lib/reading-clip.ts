import { hasClip, type ClipSource } from './audio-clip.ts';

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
