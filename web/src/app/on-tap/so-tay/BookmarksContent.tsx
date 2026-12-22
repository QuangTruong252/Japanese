'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { Play, X } from 'lucide-react';
import { Furigana } from '@/components/Furigana';
import { Chip, PageTitle } from '@/components/PaperKit';
import { ReplaceDraftDialog, type PendingReplace } from '@/components/practice/ReplaceDraftDialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { listBookmarks, removeBookmark } from '@/lib/bookmarks';
import { containsJapanese } from '@/lib/japanese';
import { clearNewSessionRequest, loadPracticeDraft, PRACTICE_DRAFT_VERSION, savePracticeDraft } from '@/lib/practice-draft';
import { useQuestionPool } from '@/lib/use-question-pool';
import type { BookmarkKind, QuestionItem } from '@/types';

export interface BookmarkCatalogEntry {
  jp: string;
  vi: string;
  href: string;
  sub?: string;
}

const FILTERS: { id: 'all' | BookmarkKind; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'vocab', label: 'Từ vựng' },
  { id: 'grammar', label: 'Ngữ pháp' },
  { id: 'kanji', label: 'Kanji' },
  { id: 'sentence', label: 'Câu hay' },
];

const KIND_LABEL: Record<BookmarkKind, string> = {
  vocab: 'Từ vựng',
  grammar: 'Ngữ pháp',
  kanji: 'Kanji',
  sentence: 'Câu hay',
};

const MAX_VOCAB_PRACTICE = 15;

function typePriority(type: QuestionItem['type']): number {
  if (type === 'mc') return 0;
  if (type === 'cloze') return 1;
  return 2;
}

export function BookmarksContent({ catalog }: { catalog: Record<string, BookmarkCatalogEntry> }) {
  const router = useRouter();
  const [filter, setFilter] = useState<'all' | BookmarkKind>('all');
  const [starting, setStarting] = useState(false);
  const [pendingReplace, setPendingReplace] = useState<PendingReplace | null>(null);

  const items = useLiveQuery(() => listBookmarks(), [], undefined);

  const allItems = useMemo(() => items ?? [], [items]);

  const counts = useMemo(() => {
    const map: Record<BookmarkKind, number> = { vocab: 0, grammar: 0, kanji: 0, sentence: 0 };
    for (const item of allItems) {
      map[item.kind] += 1;
    }
    return map;
  }, [allItems]);

  const vocabItems = useMemo(() => allItems.filter((item) => item.kind === 'vocab'), [allItems]);

  const vocabLessons = useMemo(
    () => [...new Set(vocabItems.map((item) => item.lesson).filter((n) => n > 0))],
    [vocabItems],
  );

  const pool = useQuestionPool(vocabLessons);

  const vocabPracticeQuestions = useMemo(() => {
    if (vocabItems.length === 0 || pool.questions.length === 0) return [];
    const targetIds = new Set(vocabItems.map((item) => item.targetId));
    const bestByTarget = new Map<string, QuestionItem>();

    for (const q of pool.questions) {
      if (q.type === 'matching' || !targetIds.has(q.targetId)) continue;
      const existing = bestByTarget.get(q.targetId);
      if (!existing || typePriority(q.type) < typePriority(existing.type)) {
        bestByTarget.set(q.targetId, q);
      }
    }

    const picked: QuestionItem[] = [];
    for (const item of vocabItems) {
      const q = bestByTarget.get(item.targetId);
      if (q) {
        picked.push(q);
        if (picked.length >= MAX_VOCAB_PRACTICE) break;
      }
    }
    return picked;
  }, [vocabItems, pool.questions]);

  const visibleItems = useMemo(
    () => (filter === 'all' ? allItems : allItems.filter((item) => item.kind === filter)),
    [allItems, filter],
  );

  const startSavedVocab = () => {
    setStarting(true);
    const now = Date.now();
    const saved = savePracticeDraft({
      version: PRACTICE_DRAFT_VERSION,
      sessionId: crypto.randomUUID(),
      questions: vocabPracticeQuestions,
      currentIndex: 0,
      results: [],
      elapsedSec: 0,
      savedAt: now,
      config: {
        mode: 'lesson',
        lessons: [...new Set(vocabPracticeQuestions.map((q) => q.lesson))],
        maxLearnedLesson: Math.max(...vocabPracticeQuestions.map((q) => q.lesson), 1),
        selectedTypes: [...new Set(vocabPracticeQuestions.map((q) => q.type))],
        questionCount: vocabPracticeQuestions.length,
      },
    });
    if (!saved) {
      setStarting(false);
      return;
    }
    clearNewSessionRequest();
    router.push(`/luyen-tap/phien?resume=${now}`);
  };

  const handlePracticeSavedVocab = () => {
    if (starting || vocabPracticeQuestions.length === 0) return;
    if (loadPracticeDraft()) setPendingReplace({ action: 'Ôn các từ đã lưu', confirm: startSavedVocab });
    else startSavedVocab();
  };

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-24 pt-3 sm:px-6 lg:px-8">
      <PageTitle
        title="Sổ tay"
        meta={items === undefined ? 'Đang tải…' : `${allItems.length} mục đã lưu`}
        back={{ href: '/on-tap', label: 'Ôn tập' }}
      />

      {items === undefined ? (
        <div aria-busy="true" className="mt-6 space-y-3">
          <Skeleton className="h-11 w-full rounded-full" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
      ) : allItems.length === 0 ? (
        <section className="mt-10 rounded-xl border border-border bg-card p-6 text-center">
          <h2 className="font-serif text-xl font-semibold text-foreground">Chưa có mục nào được lưu</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Nhấn biểu tượng lưu ở từ vựng, ngữ pháp, kanji hoặc câu thoại để xem lại nhanh tại đây.
          </p>
          <Link
            href="/hoc"
            className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground outline-none transition-colors hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring"
          >
            Đi tới bài học
          </Link>
        </section>
      ) : (
        <div className="mt-5 space-y-5">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc mục đã lưu">
            {FILTERS.map((f) => {
              const count = f.id === 'all' ? allItems.length : counts[f.id];
              return (
                <Chip key={f.id} pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                  <span>{f.label}</span>
                  {count > 0 && <span className="tabular-nums opacity-75">{count}</span>}
                </Chip>
              );
            })}
          </div>

          {counts.vocab > 0 && (
            <div>
              <Button
                type="button"
                size="quiz"
                disabled={pool.loading || vocabPracticeQuestions.length === 0 || starting}
                onClick={handlePracticeSavedVocab}
                className="w-full font-semibold sm:w-auto"
              >
                <Play className="size-4 fill-current" aria-hidden="true" />
                {starting ? 'Đang mở phiên…' : 'Ôn các từ đã lưu'}
              </Button>
            </div>
          )}

          {visibleItems.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Không có mục nào trong nhóm này.</p>
          ) : (
            <ul className="space-y-2.5">
              {visibleItems.map((item) => {
                const entry = catalog[item.id];
                const jp = entry?.jp ?? item.targetId;
                const vi = entry?.vi ?? '';
                const href = entry?.href ?? (item.lesson > 0 ? `/hoc/${item.lesson}` : '/hoc');

                return (
                  <li
                    key={item.id}
                    className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:bg-muted/40"
                  >
                    <Link
                      href={href}
                      className="min-w-0 flex-1 rounded-lg py-0.5 outline-none focus-visible:ring-3 focus-visible:ring-ring"
                    >
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                        {containsJapanese(jp) ? (
                          <Furigana text={jp} className="jp-vocab text-lg font-semibold text-foreground" />
                        ) : (
                          <span className="text-base font-semibold text-foreground">{jp}</span>
                        )}
                        {entry?.sub && (
                          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {entry.sub}
                          </span>
                        )}
                      </div>
                      {vi && <p className="mt-1 text-sm text-foreground/90">{vi}</p>}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {KIND_LABEL[item.kind]}
                        {item.lesson > 0 ? ` · Bài ${item.lesson}` : ''}
                      </p>
                    </Link>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Bỏ khỏi sổ tay"
                      onClick={() => void removeBookmark(item.id)}
                      className="size-11 shrink-0 rounded-full text-muted-foreground hover:text-destructive focus-visible:ring-3 focus-visible:ring-ring"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      <ReplaceDraftDialog pending={pendingReplace} onClose={() => setPendingReplace(null)} />
    </main>
  );
}
