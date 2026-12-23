'use client';

import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { BackLink, ListRow } from '@/components/PaperKit';
import { kanjiHref, originBack, writingHref } from '@/lib/origin';

type Render = (tu: string | null) => ReactNode;

function Read({ render }: { render: Render }) {
  const tu = useSearchParams().get('tu');
  return render(originBack(tu) ? tu : null);
}

/** Trang chữ dựng tĩnh: fallback là bản không có `tu` để HTML vẫn đủ link. */
function FromOrigin({ render }: { render: Render }) {
  return (
    <Suspense fallback={render(null)}>
      <Read render={render} />
    </Suspense>
  );
}

export function KanjiBack() {
  return (
    <FromOrigin
      render={(tu) => <BackLink {...(originBack(tu) ?? { href: '/hoc/tra-cuu/kanji', label: 'Tra cứu kanji' })} />}
    />
  );
}

export function WriteRow({ char, icon, detail }: { char: string; icon: ReactNode; detail: string }) {
  return (
    <FromOrigin
      render={(tu) => (
        <ListRow
          href={writingHref(char, tu ? `kanji.${tu}` : 'kanji')}
          icon={icon}
          title="Luyện viết chữ này"
          detail={detail}
        />
      )}
    />
  );
}

export function SimilarLink({ char, children }: { char: string; children: ReactNode }) {
  return (
    <FromOrigin
      render={(tu) => (
        <Link
          href={kanjiHref(char, tu)}
          className="flex min-h-14 items-center gap-3 rounded-xl border border-border bg-card p-3 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring"
        >
          {children}
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
      )}
    />
  );
}
