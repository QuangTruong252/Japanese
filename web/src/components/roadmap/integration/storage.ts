import { PREVIEW_NAMESPACE } from '@/lib/roadmap-preview';

type Slot = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function draftStorage(preview: boolean): Slot | null {
  let base: Storage;
  try { base = window.sessionStorage; } catch { return null; }
  if (!preview) return base;
  const key = (k: string) => PREVIEW_NAMESPACE + ':' + k;
  return {
    getItem: k => base.getItem(key(k)),
    setItem: (k, v) => base.setItem(key(k), v),
    removeItem: k => base.removeItem(key(k)),
  };
}
