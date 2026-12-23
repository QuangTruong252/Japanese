import { isLessonNumber } from './lesson-range.ts';

/**
 * Nơi đã mở trang hiện tại, mang theo qua tham số `tu`. Chỉ nhận giá trị trong danh sách: URL do ai
 * cũng sửa được, nhận đường dẫn tự do là mở cửa chuyển hướng ra ngoài.
 */
export function originBack(tu: string | null, chars?: string | null): { href: string; label: string } | null {
  if (!tu) return null;
  const lesson = /^bai-([1-9]\d*)$/.exec(tu)?.[1];
  if (isLessonNumber(Number(lesson))) return { href: `/hoc/${lesson}#kanji`, label: `Bài ${lesson}` };
  if (tu === 'so-tay') return { href: '/on-tap/so-tay', label: 'Sổ tay' };
  if (tu === 'kana') return { href: '/hoc/tra-cuu/kana', label: 'Bảng kana' };
  // Xét trước khi tách theo dấu chấm: từ khóa tìm có thể chứa dấu chấm.
  if (tu.startsWith('loc.')) {
    const from = new URLSearchParams(tu.slice(4));
    const keep = new URLSearchParams();
    for (const key of ['q', 'bai', 'net', 'da_hoc', 'chu']) {
      const value = from.get(key);
      if (value) keep.set(key, value);
    }
    return keep.size ? { href: `/hoc/tra-cuu/kanji?${keep}`, label: 'Tra cứu kanji' } : null;
  }
  const [head, ...rest] = tu.split('.');
  if (head !== 'kanji' || !chars || [...chars].length !== 1) return null;
  const root = rest.join('.');
  // Loại gốc `kanji…` trước khi đệ quy: trang chữ không lồng trang chữ.
  const valid = root.split('.')[0] !== 'kanji' && originBack(root) !== null;
  return { href: kanjiHref(chars, valid ? root : null), label: `chữ ${chars}` };
}

export function kanjiHref(char: string, tu?: string | null): string {
  return `/hoc/tra-cuu/kanji/${encodeURIComponent(char)}${tu ? `?tu=${encodeURIComponent(tu)}` : ''}`;
}

export function writingHref(chars: string, tu?: string | null): string {
  return `/luyen-viet/phien?c=${encodeURIComponent(chars)}${tu ? `&tu=${encodeURIComponent(tu)}` : ''}`;
}
