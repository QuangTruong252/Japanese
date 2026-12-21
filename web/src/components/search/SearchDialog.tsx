'use client';

import { useState, useEffect, useRef, useMemo, useId, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Search, X, CornerDownLeft, ArrowDown, ArrowUp, AlertCircle, RotateCw } from 'lucide-react';
import { useUIStore } from '@/lib/store';
import type { SearchEntry, SearchKind } from '@/lib/search';
import { Furigana } from '@/components/Furigana';
import { formatOptionalBrackets, stripFurigana } from '@/lib/japanese';
import { cn } from '@/lib/utils';

const KIND_LABELS: Record<SearchKind, string> = {
  feature: 'TÍNH NĂNG',
  vocab: 'TỪ VỰNG',
  grammar: 'NGỮ PHÁP',
  kanji: 'KANJI',
  verb: 'ĐỘNG TỪ',
  table: 'BẢNG THAM CHIẾU',
  lesson: 'BÀI HỌC',
};

/**
 * Link cùng trang chỉ khác hash: pushState không bắn hashchange nên trang bài không biết để đổi tab.
 * Gọi history.pushState (Next bọc hàm này nên router vẫn đồng bộ URL) rồi tự bắn hashchange như trình duyệt làm
 * với link neo thường. Không gán location.hash: Next không thấy URL mới và ghi đè lại ở lượt render sau.
 */
function navigate(router: ReturnType<typeof useRouter>, href: string) {
  const url = new URL(href, window.location.href);
  if (url.hash && url.pathname === window.location.pathname && url.search === window.location.search) {
    const oldURL = window.location.href;
    window.history.pushState(null, '', url.href);
    window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: url.href }));
  } else {
    router.push(href);
  }
}

// lib/search kéo cả kho từ vựng/kanji; nạp động ở lần mở hộp tìm đầu tiên để layout không phải gánh.
type SearchApi = typeof import('@/lib/search');
// Giữ module đã nạp ở cấp module để mở lại hộp tìm không qua khung "đang tải".
let loadedApi: SearchApi | null = null;
const loadSearch = () => import('@/lib/search').then((m) => (loadedApi = m));

const SUGGESTIONS = ['学生', 'がくせい', 'gakusei', 'hoc sinh', 'tra cứu'];

interface SearchModalInnerProps {
  onClose: () => void;
}

function SearchModalInner({ onClose }: SearchModalInnerProps) {
  const router = useRouter();
  const listboxId = useId();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [api, setApi] = useState<SearchApi | null>(loadedApi);
  const [entries, setEntries] = useState<SearchEntry[]>(() => loadedApi?.getCachedSearchIndex() ?? loadedApi?.getFeatureEntries() ?? []);
  const [isLoadingIndex, setIsLoadingIndex] = useState(() => !loadedApi?.getCachedSearchIndex());
  const [hasIndexError, setHasIndexError] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxRef = useRef<HTMLUListElement | null>(null);

  // 1. Khi mount: lưu active element trước đó, focus input, khi unmount trả lại focus
  useEffect(() => {
    const prevEl = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => {
      prevEl?.focus?.();
    };
  }, []);

  // 2. Nạp module tìm kiếm và chỉ mục lazy khi modal mở (chỉ mục có cache thì dùng luôn)
  const loadIndex = useCallback((isActive: () => boolean) => {
    loadSearch()
      .then(async (m) => {
        if (!isActive()) return;
        setApi(m);
        try {
          const data = m.getCachedSearchIndex() ?? (await m.buildSearchIndex());
          if (isActive()) setEntries(data);
        } catch {
          if (isActive()) {
            setHasIndexError(true);
            setEntries(m.getFeatureEntries());
          }
        }
        if (isActive()) setIsLoadingIndex(false);
      })
      .catch(() => {
        if (isActive()) {
          setHasIndexError(true);
          setIsLoadingIndex(false);
        }
      });
  }, []);

  useEffect(() => {
    let active = true;
    loadIndex(() => active);
    return () => {
      active = false;
    };
  }, [loadIndex]);

  const handleRetry = () => {
    setIsLoadingIndex(true);
    setHasIndexError(false);
    loadIndex(() => true);
  };

  // 3. Thực thi tìm kiếm
  const { results, totalMatches } = useMemo(() => {
    return api ? api.executeSearch(entries, query) : { results: [], totalMatches: 0 };
  }, [api, entries, query]);

  // Cuộn mục active vào tầm nhìn
  useEffect(() => {
    if (results.length > 0) {
      const activeEl = listboxRef.current?.querySelector('[aria-selected="true"]');
      activeEl?.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex, results.length]);

  // 4. Xử lý thay đổi từ khóa
  const handleQueryChange = (val: string) => {
    setQuery(val);
    setSelectedIndex(0);
  };

  const handleChipClick = (chip: string) => {
    setQuery(chip);
    setSelectedIndex(0);
    inputRef.current?.focus();
  };

  const handleClear = () => {
    setQuery('');
    setSelectedIndex(0);
    inputRef.current?.focus();
  };

  // 5. Điều khiển bàn phím trong hộp thoại
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }

    if (results.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[selectedIndex];
      if (target) {
        onClose();
        navigate(router, target.href);
      }
    } else if (e.key === 'Tab') {
      // Bẫy focus trong dialog, Tab không đóng hộp
      e.preventDefault();
    }
  };

  const handleSelect = (item: SearchEntry) => {
    onClose();
    navigate(router, item.href);
  };

  // Gom nhóm kết quả để hiển thị header nhóm
  let globalItemIndex = 0;
  const groupedResults: Array<{ kind: SearchKind; items: Array<{ entry: SearchEntry; index: number }> }> = [];

  for (const item of results) {
    let group = groupedResults.find((g) => g.kind === item.kind);
    if (!group) {
      group = { kind: item.kind, items: [] };
      groupedResults.push(group);
    }
    group.items.push({ entry: item, index: globalItemIndex++ });
  }

  const activeDescendantId = results[selectedIndex]
    ? `search-item-${results[selectedIndex].id}`
    : undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hộp tìm kiếm toàn cục"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 sm:backdrop-blur-xs p-0 sm:p-4 sm:pt-[12vh]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          'w-full bg-card shadow-2xl flex flex-col overflow-hidden',
          // Mobile: chiếm toàn màn hình
          'h-full sm:h-auto sm:max-h-[80vh] sm:max-w-xl sm:rounded-2xl sm:border sm:border-border/80',
          // Mở 250ms smooth-out: mobile trồi 8px, desktop phóng từ 0.96. Đóng tức thì (gỡ khỏi DOM).
          'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-250 motion-safe:ease-smooth-out',
          'sm:motion-safe:slide-in-from-bottom-0 sm:motion-safe:zoom-in-96'
        )}
      >
        {/* 1. Header & Ô nhập Combobox */}
        <div className="flex items-center gap-3 p-3.5 sm:p-4 border-b border-border/80 bg-background shrink-0">
          <Search className="size-5 text-muted-foreground shrink-0 ml-1" />
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeDescendantId}
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Tìm từ vựng, ngữ pháp, kanji…"
            className="flex-1 bg-transparent text-base sm:text-lg font-medium text-foreground placeholder:text-muted-foreground outline-hidden [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
          />

          {query && (
            <button
              type="button"
              onClick={handleClear}
              className="size-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              aria-label="Xóa nội dung tìm kiếm"
            >
              <X className="size-4" />
            </button>
          )}

          {/* Nút Hủy trên mobile */}
          <button
            type="button"
            onClick={onClose}
            className="sm:hidden text-sm font-semibold text-primary px-1 hover:opacity-80 cursor-pointer"
          >
            Hủy
          </button>
        </div>

        {/* Thông báo số lượng cho screen reader */}
        <div className="sr-only" aria-live="polite">
          {query.trim() ? `${totalMatches} kết quả cho ${query}` : ''}
        </div>

        {/* 2. Thân danh sách kết quả / Trạng thái */}
        <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-border/40">
          {/* Trạng thái lỗi nạp chỉ mục: thông báo và lối duyệt danh mục */}
          {!isLoadingIndex && hasIndexError && (
            <div className="p-4 sm:p-5 space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 text-xs sm:text-sm">
                <AlertCircle className="size-5 text-destructive shrink-0 mt-0.5" />
                <div className="flex-1 space-y-1">
                  <p className="font-semibold text-foreground">Không thể tải toàn bộ chỉ mục học liệu</p>
                  <p className="text-muted-foreground">
                    Đã xảy ra lỗi khi nạp dữ liệu. Bạn vẫn có thể tìm nhanh các tính năng hoặc duyệt danh mục bên dưới.
                  </p>
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="inline-flex items-center gap-1.5 mt-2 px-3 py-1 rounded-lg border border-border bg-card text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                  >
                    <RotateCw className="size-3.5" />
                    <span>Thử lại</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider px-1">
                  Duyệt nhanh danh mục
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: 'Hub Tra cứu', href: '/hoc/tra-cuu' },
                    { label: 'Bảng chữ Kana', href: '/hoc/tra-cuu/kana' },
                    { label: 'Tra cứu Kanji', href: '/hoc/tra-cuu/kanji' },
                    { label: 'Tra cứu Động từ', href: '/hoc/tra-cuu/dong-tu' },
                    { label: 'Bảng tham chiếu', href: '/hoc/tra-cuu/bang' },
                    { label: 'Học bài', href: '/hoc' },
                  ].map((item) => (
                    <button
                      key={item.href}
                      type="button"
                      onClick={() => {
                        onClose();
                        router.push(item.href);
                      }}
                      className="flex items-center p-2.5 rounded-xl border border-border/70 bg-card text-left text-xs font-semibold text-foreground hover:border-primary/40 hover:bg-muted/40 transition cursor-pointer"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Trạng thái đang nạp chỉ mục lần đầu */}
          {isLoadingIndex && (
            <div className="p-4 space-y-3">
              <div className="h-12 rounded-xl bg-muted/60 animate-pulse" />
              <div className="h-12 rounded-xl bg-muted/40 animate-pulse" />
              <div className="h-12 rounded-xl bg-muted/20 animate-pulse" />
            </div>
          )}

          {/* Trạng thái chưa gõ gì: Gợi ý cách dùng */}
          {!isLoadingIndex && !query.trim() && !hasIndexError && (
            <div className="p-5 sm:p-6 space-y-3 text-center sm:text-left">
              <p className="text-xs sm:text-sm text-muted-foreground">
                Gõ từ tiếng Nhật, cách đọc (kana, romaji), tiếng Việt hoặc tên tính năng (tra cứu, kanji, thống kê…).
              </p>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                {SUGGESTIONS.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => handleChipClick(sug)}
                    className="px-2.5 py-1 rounded-lg border border-border bg-muted/40 text-xs font-medium text-foreground hover:bg-muted hover:border-primary/40 transition-colors cursor-pointer"
                  >
                    {sug}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Trạng thái không có kết quả */}
          {!isLoadingIndex && query.trim() && results.length === 0 && (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-foreground">
                Không tìm thấy &ldquo;{query}&rdquo;
              </p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Thử gõ romaji (ví dụ: <span className="font-mono">gakusei</span>), tiếng Việt không dấu, hoặc kiểm tra lại chính tả.
              </p>
            </div>
          )}

          {/* Danh sách kết quả có nhóm */}
          {!isLoadingIndex && query.trim() && results.length > 0 && (
            <ul
              id={listboxId}
              ref={listboxRef}
              role="listbox"
              aria-label="Kết quả tìm kiếm"
              className="py-2 focus:outline-hidden"
            >
              {groupedResults.map((group) => (
                <li key={group.kind} role="presentation" className="list-none">
                  {/* Tiêu đề nhóm */}
                  <div
                    role="presentation"
                    className="px-4 pt-3 pb-1.5 text-xs font-bold tracking-wider text-muted-foreground uppercase select-none"
                  >
                    {KIND_LABELS[group.kind]}
                  </div>

                  {/* Danh sách mục trong nhóm */}
                  <div role="presentation" className="space-y-0.5">
                    {group.items.map(({ entry, index }) => {
                      const isActive = index === selectedIndex;

                      return (
                        <div
                          key={entry.id}
                          id={`search-item-${entry.id}`}
                          role="option"
                          aria-selected={isActive}
                          onClick={() => handleSelect(entry)}
                          onMouseEnter={() => setSelectedIndex(index)}
                          className={cn(
                            'group flex items-center justify-between min-h-[48px] px-4 py-2.5 cursor-pointer transition-colors border-l-2',
                            isActive
                              ? 'bg-muted border-l-primary'
                              : 'border-l-transparent hover:bg-muted/40'
                          )}
                        >
                          <div className="flex flex-col min-w-0 pr-3">
                            <div className="flex items-center gap-2">
                              {entry.label.includes('[') && entry.label.includes(']') ? (
                                <Furigana text={entry.label} className="font-bold text-sm sm:text-base text-foreground" />
                              ) : entry.kind === 'vocab' || entry.kind === 'kanji' || entry.kind === 'verb' ? (
                                <span lang="ja" className="font-jp font-bold text-sm sm:text-base text-foreground">
                                  {entry.label}
                                </span>
                              ) : (
                                <span className="font-bold text-sm sm:text-base text-foreground">
                                  {entry.label}
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
                              {formatOptionalBrackets(stripFurigana(entry.sublabel))}
                            </span>
                          </div>

                          {entry.badge && (
                            <span
                              className={cn(
                                'shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full border',
                                entry.kind === 'feature'
                                  ? 'bg-primary/10 border-primary/30 text-primary'
                                  : 'bg-muted border-border text-muted-foreground'
                              )}
                            >
                              {entry.badge}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </li>
              ))}

              {/* Thông báo nếu còn kết quả ngoài top 20 */}
              {totalMatches > 20 && (
                <li role="presentation" className="p-3 text-center text-xs text-muted-foreground list-none">
                  Còn {totalMatches - 20} kết quả khác — gõ thêm từ khóa để thu hẹp
                </li>
              )}
            </ul>
          )}
        </div>

        {/* 3. Chân hộp thoại hướng dẫn phím tắt (chỉ hiện desktop) */}
        <div className="hidden sm:flex items-center justify-between px-4 py-2.5 border-t border-border/80 bg-muted/30 text-xs text-muted-foreground shrink-0 select-none">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-border bg-card">
                <ArrowUp className="size-3" />
                <ArrowDown className="size-3" />
              </span>
              <span>di chuyển</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded border border-border bg-card font-mono text-xs">
                <CornerDownLeft className="size-3 inline" />
              </kbd>
              <span>mở</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded border border-border bg-card font-mono text-xs">
                esc
              </kbd>
              <span>đóng</span>
            </span>
          </div>

          <span className="text-xs text-muted-foreground">
            {totalMatches > 0 && `${totalMatches} kết quả`}
          </span>
        </div>
      </div>
    </div>
  );
}

export function SearchDialog() {
  const isSearchOpen = useUIStore((s) => s.isSearchOpen);
  const openSearch = useUIStore((s) => s.openSearch);
  const closeSearch = useUIStore((s) => s.closeSearch);

  // Đăng ký phím tắt toàn cục Ctrl+K / Cmd+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isSearchOpen) {
          closeSearch();
        } else {
          openSearch();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSearchOpen, openSearch, closeSearch]);

  if (!isSearchOpen) return null;

  return <SearchModalInner onClose={closeSearch} />;
}
