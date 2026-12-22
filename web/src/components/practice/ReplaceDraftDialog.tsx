'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { getActivePracticeDraftInfo } from '@/lib/active-drafts';
import { clearNewSessionRequest, loadPracticeDraft } from '@/lib/practice-draft';
import { formatDraftOverwriteWarning } from '@/lib/review-queue';

export interface PendingReplace {
  /** Việc sắp làm, ví dụ "Bắt đầu luyện điểm yếu". */
  action: string;
  /** Chạy khi người học chấp nhận mất phiên đang dở. */
  confirm: () => void;
}

export function ReplaceDraftDialog({ pending, onClose }: { pending: PendingReplace | null; onClose: () => void }) {
  const router = useRouter();
  const keepDraftRef = useRef<HTMLButtonElement>(null);
  // Giữ lời cảnh báo sau khi đóng để hộp thoại không trống chữ lúc đang mờ dần.
  const [shown, setShown] = useState<{ pending: PendingReplace; warning: string } | null>(null);
  if (pending && pending !== shown?.pending) {
    setShown({ pending, warning: formatDraftOverwriteWarning(getActivePracticeDraftInfo(loadPracticeDraft()), pending.action) });
  }

  return (
    <AlertDialog open={pending !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <AlertDialogContent size="lg" initialFocus={keepDraftRef}>
        <AlertDialogHeader>
          <AlertDialogTitle>Bạn có phiên đang dở</AlertDialogTitle>
          <AlertDialogDescription>{shown?.warning}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="ghost" onClick={onClose}>Quay lại</Button>
          <Button variant="outline" onClick={() => { onClose(); pending?.confirm(); }}>Bắt đầu mới</Button>
          <Button ref={keepDraftRef} onClick={() => {
            const draft = loadPracticeDraft();
            onClose();
            clearNewSessionRequest();
            if (draft) router.push(`${draft.config?.mode === 'due' ? '/on-tap/phien' : '/luyen-tap/phien'}?resume=${Date.now()}`);
          }}>Học tiếp</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
