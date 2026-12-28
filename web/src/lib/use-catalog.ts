'use client';

import { useCallback, useEffect, useState } from 'react';
import { levelsFor } from './catalogs.ts';
import { LAST_LESSON, LAST_N5_LESSON } from './lesson-range.ts';

interface Slot<C> {
  key: string;
  attempt: number;
  data: C | null;
  failed: boolean;
}

export function useCatalog<C>(load: (scope: number) => Promise<C>, scope: number): {
  data: C | null;
  loading: boolean;
  error: boolean;
  retry: () => void;
} {
  const [slot, setSlot] = useState<Slot<C>>({ key: '', attempt: 0, data: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  const key = levelsFor(scope).join('+');
  const levelScope = key === 'n5' ? LAST_N5_LESSON : LAST_LESSON;

  useEffect(() => {
    let alive = true;
    load(levelScope)
      .then((data) => { if (alive) setSlot({ key, attempt, data, failed: false }); })
      .catch(() => { if (alive) setSlot({ key, attempt, data: null, failed: true }); });
    return () => { alive = false; };
  }, [load, key, attempt, levelScope]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const current = slot.key === key && slot.attempt === attempt;

  return { data: current ? slot.data : null, loading: !current, error: current && slot.failed, retry };
}
