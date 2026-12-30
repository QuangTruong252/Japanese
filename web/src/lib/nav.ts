export function legacyPracticeConfigHref(params: Record<string, string | string[] | undefined>): string | null {
  if (params.lessons === undefined && params.type === undefined) return null;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) value.forEach((item) => query.append(key, item));
    else if (value !== undefined) query.append(key, value);
  }
  return `/luyen-tap/bai-tap?${query}`;
}

export function isNavActive(itemHref: string, pathname: string): boolean {
  if (itemHref === '/') {
    return pathname === '/';
  }
  if (itemHref === '/hoc/tra-cuu') {
    return pathname === '/hoc/tra-cuu' || pathname.startsWith('/hoc/tra-cuu/');
  }
  if (itemHref === '/hoc') {
    const isTraCuu = pathname === '/hoc/tra-cuu' || pathname.startsWith('/hoc/tra-cuu/');
    return !isTraCuu && (pathname === '/hoc' || pathname.startsWith('/hoc/'));
  }
  const matches = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  if (itemHref === '/luyen-tap' && (matches('/luyen-viet') || matches('/nghe-moi-ngay'))) return true;
  return matches(itemHref);
}

export function shouldHideAppChrome(pathname: string): boolean {
  if (/\/phien(\/|$)/.test(pathname)) return true;
  if (/^\/hoc\/[^/]+\/tu-vung(\/.*)?$/.test(pathname)) {
    return true;
  }
  if (/^\/hoc\/[^/]+\/hoi-thoai\/[^/]+\/?$/.test(pathname)) {
    return true;
  }
  return false;
}

export function formatNavBadgeCount(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) {
    return null;
  }
  if (count > 99) {
    return '99+';
  }
  return String(Math.floor(count));
}

let currentPath: string | null = null;
let writingOrigin: string | null = null;

const isWriting = (path: string) => path === '/luyen-viet' || path.startsWith('/luyen-viet/');

export function trackPath(path: string): void {
  if (path === currentPath) return;
  if (isWriting(path) && currentPath && !isWriting(currentPath)) writingOrigin = currentPath;
  currentPath = path;
}

export const writingBackHref = (): string => writingOrigin ?? '/';
