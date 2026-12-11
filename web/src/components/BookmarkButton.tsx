'use client';

import { Bookmark } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button } from '@/components/ui/button';
import { bookmarkId, toggleBookmark } from '@/lib/bookmarks';
import { db } from '@/lib/db';
import { cn } from '@/lib/utils';
import type { BookmarkKind } from '@/types';

interface BookmarkButtonProps {
  kind: BookmarkKind;
  targetId: string;
  lesson: number;
  label: string;
  bookmarked?: boolean;
  className?: string;
}

export function BookmarkButton({
  kind,
  targetId,
  lesson,
  label,
  bookmarked,
  className,
}: BookmarkButtonProps) {
  const queried = useLiveQuery(
    () => (bookmarked === undefined ? db.bookmarks.get(bookmarkId(kind, targetId)).then(Boolean) : bookmarked),
    [bookmarked, kind, targetId],
    false,
  );
  const active = bookmarked ?? queried;

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-pressed={active}
      aria-label={active ? `Bỏ lưu ${label}` : `Lưu ${label} vào sổ tay`}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        void toggleBookmark({ kind, targetId, lesson });
      }}
      className={cn(
        'size-11 rounded-full focus-visible:ring-3 focus-visible:ring-ring',
        active ? 'text-primary' : 'text-muted-foreground',
        className,
      )}
    >
      <Bookmark className={cn('size-5', active && 'fill-current')} aria-hidden="true" />
    </Button>
  );
}
