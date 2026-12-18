import { PREVIEW_NAMESPACE } from '@/lib/roadmap-preview';

type Slot = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * Nơi giữ nháp giữa hai trang. Bản thử dùng khóa trong namespace thử để Đặt lại và Thoát xóa luôn nháp,
 * không để lại gì ngoài phạm vi của tình huống.
 */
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
