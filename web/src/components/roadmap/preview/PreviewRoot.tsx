'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { RoadmapProvider, type RoadmapPanels } from '@/components/roadmap/Provider';
import type { Day, Failure, Inputs } from '@/lib/roadmap-contract';
import { openPreviewSession, type PreviewEngines, type PreviewSession } from '@/lib/roadmap-preview';
import {
  findScenario, parsePreviewQuery, previewAllowed, PREVIEW_INDEX_PATH, scopeAnchor, type PreviewParams, type QueryInput,
} from '@/lib/roadmap-preview-catalog';
import { PreviewBanner } from './PreviewBanner';

export type PreviewContext = PreviewParams & {
  /** Ngày hiển thị: `ngay` trong query nếu có, không thì ngày cố định của fixture. */
  day: Day;
  today: Day;
  now: string;
  inputs: Inputs;
  session: PreviewSession;
};

type Phase = { scenario: string } & ({ status: 'error'; error: Failure } | { status: 'ready'; session: PreviewSession });

const REASON: Record<string, string> = {
  production: 'Bản thử không hoạt động ở môi trường chạy thật.',
  'unknown-query': 'Link có tham số không được hỗ trợ.',
  'duplicate-query': 'Link có tham số lặp.',
  'missing-scenario': 'Link thiếu tình huống.',
  'unknown-scenario': 'Tình huống này không có trong danh sách.',
  'unknown-panel': 'Bảng này không dùng được với tình huống đã chọn.',
  'bad-week': 'Tuần trong link không hợp lệ.',
  'bad-day': 'Ngày trong link không hợp lệ.',
  'bad-work': 'Mã việc trong link không hợp lệ.',
};

function Problem({ detail, exitHref }: { detail?: string; exitHref: string }) {
  return (
    <div role="alert" className="mx-auto max-w-md space-y-3 px-4 py-10 text-center">
      <p className="font-semibold">Không mở được link thử</p>
      <p className="text-sm text-muted-foreground">{REASON[detail ?? ''] ?? 'Link không hợp lệ.'}</p>
      <Link href={exitHref} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>
        Về danh sách tình huống
      </Link>
    </div>
  );
}

/**
 * Bọc một route Lộ trình bằng store giả, banner và chặn điều hướng chưa cách ly.
 * Nạp bằng dynamic import chỉ khi `previewAllowed()` để production không chứa fixture.
 * `engines` và `panels` nên ổn định giữa các lần render; engines chỉ đọc lúc mở phiên.
 */
export default function PreviewRoot({
  params, engines, panels, exitHref = PREVIEW_INDEX_PATH, children,
}: {
  params: QueryInput;
  engines?: PreviewEngines;
  panels?: RoadmapPanels;
  exitHref?: string;
  children: (context: PreviewContext) => ReactNode;
}) {
  const router = useRouter();
  const parsed = previewAllowed()
    ? parsePreviewQuery(params)
    : { ok: false as const, code: 'unavailable' as const, detail: 'production' };
  const scenario = parsed.ok ? parsed.value.scenario : null;
  const enginesRef = useRef(engines);
  const [phase, setPhase] = useState<Phase | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  // Đặt lại gỡ cây con (hủy nháp và timer) rồi dựng lại từ seed bằng khóa mới.
  const [epoch, setEpoch] = useState(0);
  const [resetting, setResetting] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!scenario) return;
    let live = true;
    openPreviewSession(scenario, { engines: enginesRef.current }).then(r => {
      if (live) setPhase(r.ok ? { scenario, status: 'ready', session: r.value } : { scenario, status: 'error', error: r });
    });
    return () => { live = false; };
  }, [scenario]);

  const ready = phase?.scenario === scenario && phase.status === 'ready';
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !scenario || !ready) return;
    const apply = () => root.querySelectorAll('a[href]').forEach(a => {
      if (!a.closest('[data-preview-banner]')) scopeAnchor(a, scenario);
    });
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['href'] });
    return () => observer.disconnect();
  }, [scenario, ready]);

  if (!parsed.ok) return <Problem detail={parsed.detail} exitHref={exitHref} />;
  const current = phase?.scenario === scenario ? phase : null;
  if (current?.status === 'error') return <Problem detail={current.error.detail} exitHref={exitHref} />;
  if (current?.status !== 'ready') return <p role="status" className="px-4 py-10 text-center text-sm text-muted-foreground">Đang mở dữ liệu thử…</p>;

  const { session } = current;
  const query = parsed.value;

  // Link chưa cách ly được (bài học, runner, URL ngoài) bị chặn; link Lộ trình giữ scenario của tab.
  function guard(event: MouseEvent<HTMLDivElement>) {
    const anchor = (event.target as Element).closest('a[href], a[data-preview-blocked]');
    if (!anchor || anchor.closest('[data-preview-banner]')) return;
    const raw = anchor.getAttribute('href') ?? anchor.getAttribute('data-preview-blocked') ?? '';
    const scoped = session.href(raw);
    // Ctrl/Cmd/Shift/giữa chuột hoặc target=_blank: để trình duyệt mở tab khi href đã là đích cách ly.
    const newTab = event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || anchor.getAttribute('target') === '_blank';
    if (newTab && scoped !== null && scoped === anchor.getAttribute('href')) return;
    event.preventDefault();
    if (scoped === null) setNotice('Đích này chưa có trong bản thử nên đã bị chặn.');
    else { setNotice(''); router.push(scoped); }
  }

  async function reset() {
    setBusy(true);
    flushSync(() => setResetting(true));
    await session.reset();
    setEpoch(n => n + 1);
    setResetting(false);
    setBusy(false);
    setNotice('');
  }

  return (
    <RoadmapProvider store={session.store} launch={session.launch} panels={panels}>
      <div ref={rootRef} onClickCapture={guard}>
        <div data-preview-banner="">
          <PreviewBanner
            label={findScenario(session.scenario)?.label ?? session.scenario}
            persisted={session.status.persisted}
            recovered={session.status.recovered}
            busy={busy}
            onReset={reset}
            onExit={() => session.exit()}
            exitHref={exitHref}
          />
        </div>
        {notice && <p role="status" className="bg-muted px-4 py-2 text-center text-sm">{notice}</p>}
        {!resetting && (
          <Fragment key={epoch}>
            {children({ ...query, day: query.ngay ?? session.today, today: session.today, now: session.now, inputs: session.inputs, session })}
          </Fragment>
        )}
      </div>
    </RoadmapProvider>
  );
}
