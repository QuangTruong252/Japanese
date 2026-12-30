'use client';

import { useCallback, useSyncExternalStore } from 'react';
import {
  clearPracticeDraft,
  getPracticeDraftSnapshot,
  subscribePracticeDraft,
  type PracticeDraft,
} from './practice-draft.ts';

export function useReviewDraft(): {
  draft: PracticeDraft | null;
  clearDraft: () => void;
} {
  const snapshot = useSyncExternalStore(
    subscribePracticeDraft,
    getPracticeDraftSnapshot,
    () => null,
  );

  const isDueDraft = snapshot !== null && snapshot.config?.mode === 'due';

  const clear = useCallback(() => {
    clearPracticeDraft();
  }, []);

  return {
    draft: isDueDraft ? snapshot : null,
    clearDraft: clear,
  };
}
