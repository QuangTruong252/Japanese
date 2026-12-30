import { AUDIO_IMPORT_ENABLED } from './features.ts';

export type LessonTab = 'tu-vung' | 'ngu-phap' | 'hoi-thoai' | 'kanji' | 'nghe';

export type HashTarget = { tab: LessonTab; targetId: string | null } | { redirect: string };

export function parseLessonHash(
  hash: string,
  hasDialogues: boolean,
  lessonNum: number,
  grammarIds: string[],
): HashTarget | null {
  let id: string;
  try {
    id = decodeURIComponent(hash.replace(/^#/, ''));
  } catch {
    return null;
  }
  if (id === 'tu-vung' || id === 'ngu-phap' || id === 'kanji') return { tab: id, targetId: null };
  if (id === 'hoi-thoai' || id.startsWith('dialogue-')) {
    if (!hasDialogues) return { tab: 'tu-vung', targetId: null };
    return { tab: 'hoi-thoai', targetId: id === 'hoi-thoai' ? null : id };
  }
  if (id === 'nghe') return { tab: AUDIO_IMPORT_ENABLED ? 'nghe' : 'tu-vung', targetId: null };
  if (id.startsWith('vocab-')) return { tab: 'tu-vung', targetId: id };
  if (id.startsWith('grammar-')) {
    const pointId = id.slice('grammar-'.length);
    return grammarIds.includes(pointId)
      ? { redirect: `/hoc/${lessonNum}/ngu-phap/${pointId}` }
      : { tab: 'ngu-phap', targetId: null };
  }
  return null;
}

export function studyHref(targetId: string, lessonNum: number, map: Map<string, string>): string {
  if (lessonNum <= 0) return '/hoc';
  const mapped = map.get(targetId);
  if (mapped) return mapped;
  const directVocab = /^vocab-([a-zA-Z_-]+)$/.exec(targetId);
  if (directVocab) return `/hoc/${lessonNum}#vocab-${directVocab[1]}`;
  const directGrammar = /^grammar-([a-zA-Z_-]+)$/.exec(targetId);
  if (directGrammar) return `/hoc/${lessonNum}/ngu-phap/${directGrammar[1]}`;
  return `/hoc/${lessonNum}`;
}
