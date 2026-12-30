'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight } from 'lucide-react';
import { CatalogError } from '@/components/CatalogGate';
import { Chip, PageTitle, TornCard } from '@/components/PaperKit';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { loadComprehension } from '@/lib/catalogs';
import {
  availableComprehensionIds, comprehensionSessionScope, COMPREHENSION_CONFIG_KEY, COMPREHENSION_COUNTS, createFreeComprehensionSession, findResumableComprehension, parseComprehensionConfig, type ComprehensionConfig,
} from '@/lib/comprehension-session';
import { startComprehension } from '@/lib/comprehension-store';
import { db } from '@/lib/db';
import { loadSettings } from '@/lib/settings';
import { useCatalog } from '@/lib/use-catalog';
import { cn } from '@/lib/utils';
import { AVAILABLE_LESSONS, isLessonNumber } from '@/lib/lesson-range';

const chipClass = 'w-full justify-center rounded-xl';

export default function ComprehensionConfigPage() {
  const router = useRouter();
  const [config, setConfig] = useState<ComprehensionConfig | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      let saved: ComprehensionConfig | null = null;
      try { saved = parseComprehensionConfig(window.localStorage.getItem(COMPREHENSION_CONFIG_KEY)); } catch {  }
      setConfig(saved ?? { scope: loadSettings().learnedThroughLesson || 1, count: 10 });
    });
    return () => { active = false; };
  }, []);

  const saved = useLiveQuery(async () => {
    try {
      const sessions = await db.comprehensionSessions.orderBy('updatedAt').reverse().toArray();
      return { sessions: sessions.filter((s) => !s.lessonSet && !s.completedAt), error: '' };
    } catch { return { sessions: [], error: 'Không đọc được phiên đã lưu. Hãy tải lại trang.' }; }
  }, []);
  const catalog = useCatalog(loadComprehension, Math.max(config?.scope ?? 1, ...(saved?.sessions.map(comprehensionSessionScope).filter(isLessonNumber) ?? [])));
  const unfinished = saved && (catalog.data || saved.error)
    ? { session: catalog.data ? findResumableComprehension(saved.sessions, catalog.data) : undefined, error: saved.error }
    : undefined;

  function update(patch: Partial<ComprehensionConfig>) {
    if (!config) return;
    const next = { ...config, ...patch };
    setConfig(next);
    try { window.localStorage.setItem(COMPREHENSION_CONFIG_KEY, JSON.stringify(next)); setError(''); }
    catch { setError('Chưa lưu được lựa chọn. Hãy thử lại.'); }
  }

  const available = config && catalog.data ? availableComprehensionIds(config.scope, catalog.data.items).length : 0;
  const count = config ? (config.count === 'all' || config.count > available ? available : config.count) : 0;
  const chosenCount = config && (config.count === 'all' || config.count > available) ? 'all' : config?.count;

  async function begin() {
    if (!config || !count || busy || !catalog.data) return;
    setBusy(true);
    setError('');
    try {
      const session = await startComprehension(createFreeComprehensionSession(config.scope, config.count, catalog.data));
      router.push(`/luyen-tap/nghe-hieu/phien?id=${encodeURIComponent(session.id)}`);
    } catch { setError('Không lưu được phiên nghe hiểu. Hãy kiểm tra dung lượng và thử lại.'); setBusy(false); }
  }

  const start = (
    <Button size="quiz" className="w-full" disabled={!count || busy || !unfinished} onClick={() => void begin()}>
      {busy ? 'Đang mở…' : `Bắt đầu ${count} câu`}<ArrowRight aria-hidden="true" />
    </Button>
  );

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 pb-12 pt-3 sm:px-6 lg:px-8">
      <PageTitle title="Nghe hiểu" back={{ href: '/luyen-tap', label: 'Luyện tập' }} />
      {!config ? <Skeleton className="h-96 w-full rounded-xl" /> : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <div className="flex flex-col gap-8">
            {unfinished?.session && (
              <TornCard className="flex flex-col gap-3">
                <p className="text-sm text-muted-foreground">Phiên dở · Câu {Math.min(unfinished.session.index + 1, unfinished.session.items.length)}/{unfinished.session.items.length}</p>
                <Button size="quiz" variant="outline" onClick={() => router.push(`/luyen-tap/nghe-hieu/phien?id=${encodeURIComponent(unfinished.session!.id)}`)}>Tiếp tục<ArrowRight aria-hidden="true" /></Button>
              </TornCard>
            )}
            <section className="flex flex-col gap-3">
              <label htmlFor="comprehension-scope" className="text-lg font-semibold">Đã học đến</label>
              <select id="comprehension-scope" value={config.scope} className="h-12 w-full rounded-xl border border-border bg-card px-3 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring" onChange={(e) => update({ scope: Number(e.target.value) })}>
                {AVAILABLE_LESSONS.map((n) => <option key={n} value={n}>Bài {n}</option>)}
              </select>
              {catalog.error ? <CatalogError retry={catalog.retry} /> : <p className="text-sm text-muted-foreground">{catalog.data ? `${available} câu khả dụng` : 'Đang tải câu…'}</p>}
            </section>
            <section aria-labelledby="comprehension-count" className="flex flex-col gap-3">
              <h2 id="comprehension-count" className="text-lg font-semibold">Số câu</h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {COMPREHENSION_COUNTS.map((n) => (
                  <Chip key={n} pressed={chosenCount === n} disabled={n > available} className={chipClass} onClick={() => update({ count: n })}>{n}</Chip>
                ))}
                <Chip pressed={chosenCount === 'all'} className={chipClass} onClick={() => update({ count: 'all' })}>Tất cả ({available})</Chip>
              </div>
            </section>
            {(error || unfinished?.error) && <p role="alert" className="text-sm text-destructive">✕ {error || unfinished?.error}</p>}
            <div className={cn('lg:hidden')}>{start}</div>
          </div>
          <TornCard className="hidden flex-col gap-3 lg:flex">
            <p className="font-serif text-xl font-semibold">Nghe hội thoại</p>
            <p className="font-serif text-3xl font-semibold">Bài 1 – {config.scope}</p>
            <p className="text-muted-foreground">{count} câu</p>
            <div className="max-w-[640px]">{start}</div>
          </TornCard>
        </div>
      )}
    </main>
  );
}
