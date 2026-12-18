'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { clearPreviewNamespace, clearPreviewScenario, hasPreviewSession } from '@/lib/roadmap-preview';
import { PREVIEW_SCENARIOS, previewAllowed, previewHref } from '@/lib/roadmap-preview-catalog';

const btn = cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4');

/** Mục lục tình huống thử. Mọi link là đường dẫn tương đối, sao chép dùng origin của chính trang này. */
export default function PreviewIndex() {
  const [, redraw] = useState(0);
  // Đọc sessionStorage trong snapshot: server và lần render đầu luôn là chuỗi rỗng.
  const startedKey = useSyncExternalStore(
    () => () => {},
    () => PREVIEW_SCENARIOS.filter(s => hasPreviewSession(s.id)).map(s => s.id).join(','),
    () => '',
  );
  const started = new Set(startedKey.split(','));
  const [copied, setCopied] = useState('');
  const [copyError, setCopyError] = useState(false);

  const refresh = () => redraw(n => n + 1);

  if (!previewAllowed()) {
    return <p role="alert" className="px-4 py-10 text-center text-sm">Bản thử không hoạt động ở môi trường chạy thật.</p>;
  }

  async function copy(key: string, href: string) {
    try {
      await navigator.clipboard.writeText(window.location.origin + href);
      setCopyError(false);
      setCopied(key);
    } catch {
      setCopied('');
      setCopyError(true);
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <header className="space-y-1">
        <h1 className="font-serif text-2xl font-semibold">Tình huống thử</h1>
        <p className="text-sm text-muted-foreground">Dữ liệu giả, riêng từng tab. Không ghi vào dữ liệu học thật.</p>
        <button type="button" className={btn} onClick={() => { clearPreviewNamespace(); refresh(); }}>
          Xóa mọi phiên thử
        </button>
      </header>
      {copyError && <p role="alert" className="text-sm text-destructive">Không sao chép được. Hãy chép link từ thanh địa chỉ.</p>}
      <ul className="space-y-3">
        {PREVIEW_SCENARIOS.map(s => (
          <li key={s.id} className="space-y-3 rounded-2xl border border-border bg-card p-4">
            <div>
              <h2 className="font-semibold">{s.label}</h2>
              <p className="text-sm text-muted-foreground">
                {s.state} · {started.has(s.id) ? 'Đang dở trong tab này' : 'Chưa mở'}
              </p>
              <p className="text-sm">{s.data}</p>
            </div>
            {s.links.map(link => {
              const href = previewHref(s, link);
              const key = s.id + link.path + link.label;
              return (
                <div key={key} className="space-y-2 border-t border-border pt-3">
                  <p className="text-sm"><span className="font-medium">{link.label}</span> · Hạng {link.priority}</p>
                  <p className="text-sm text-muted-foreground">Thử: {link.action}. Kỳ vọng: {link.expect}.</p>
                  <div className="flex flex-wrap gap-2">
                    <Link href={href} className={btn} aria-label={'Mở ' + link.label + ' tiếp tục'}>Mở</Link>
                    <Link
                      href={href}
                      className={btn}
                      aria-label={'Mở ' + link.label + ' từ đầu'}
                      onClick={() => { clearPreviewScenario(s.id); refresh(); }}
                    >
                      Mở lại từ đầu
                    </Link>
                    <button type="button" className={btn} aria-label={'Sao chép link ' + link.label} onClick={() => copy(key, href)}>
                      {copied === key ? 'Đã chép' : 'Sao chép link'}
                    </button>
                  </div>
                </div>
              );
            })}
          </li>
        ))}
      </ul>
    </main>
  );
}
