'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Criterion, CriterionResult, Failure } from '@/lib/roadmap-contract';
import type { ProgressPanelProps } from '@/components/roadmap/Provider';
import {
  buildRequest, checklistId, confirmReinforce, editKey, findChecklist, requestFor, requestSignature, type RememberedRequest, sameState, setNote,
  setStatus, stateFrom, type ChecklistAssessment, type ChecklistState,
} from '@/lib/roadmap-progress-checklist';

/** Lưu nháp tự động sau khi ngừng sửa; một yêu cầu bay một lúc, lỗi giữ nguyên nháp. */
const SAVE_DELAY_MS = 500;

/**
 * Nháp gắn với lần tham gia + tuần của chính nó: đổi tuần không làm timer hay kết quả cũ chạm sang
 * tuần mới, và nháp tuần cũ vẫn được giữ và lưu riêng bằng đúng khóa của nó.
 */
type Edit = {
  key: string; enrollmentId: string; week: number; state: ChecklistState; base: number;
  /** Đã nhận conflict, chờ bản mới từ nguồn trước khi được gửi lại. */
  stale: boolean;
};

export function useChecklistDraft(
  { history, week, onSave, locked, onReload }:
    Pick<ProgressPanelProps, 'history' | 'week' | 'onSave'> & { locked: boolean; onReload?: () => void },
) {
  const enrollmentId = history.enrollment.id;
  const key = editKey(enrollmentId, week);
  const [savedByKey, setSavedByKey] = useState<Record<string, ChecklistAssessment>>({});
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ key: string; failure: Failure } | null>(null);
  const [failed, setFailed] = useState<Edit | null>(null);
  const [tick, setTick] = useState(0);
  const flight = useRef(false);
  // Giữ nguyên cả request (gồm updatedAt) để thử lại cùng nội dung được store nhận là cùng yêu cầu.
  const lastRequest = useRef<RememberedRequest | null>(null);

  const serverOf = useCallback((k: string, enrollment: string, w: number): ChecklistAssessment | null => {
    const own = savedByKey[k] ?? null;
    const remote = history.enrollment.id === enrollment ? findChecklist(history.assessments, w) : null;
    return own && (!remote || own.version >= remote.version) ? own : remote;
  }, [savedByKey, history]);

  const server = serverOf(key, enrollmentId, week);
  const edit = edits[key] ?? null;
  const newerThan = (e: Edit) => {
    const s = serverOf(e.key, e.enrollmentId, e.week);
    return !!s && s.version > e.base;
  };
  const blocked = (e: Edit) => e.stale || newerThan(e);

  const state = edit?.state ?? stateFrom(server);
  const conflict = !!edit && newerThan(edit);
  const waitingReload = !!edit && edit.stale && !conflict;

  const update = (fn: (s: ChecklistState) => ChecklistState) =>
    setEdits(all => {
      const prev = all[key];
      const current = prev?.state ?? stateFrom(server);
      const next = fn(current);
      if (!prev && sameState(next, current)) return all;
      return {
        ...all,
        [key]: { key, enrollmentId, week, state: next, base: prev?.base ?? server?.version ?? 0, stale: prev?.stale ?? false },
      };
    });

  const save = useCallback(async (e: Edit): Promise<boolean> => {
    if (flight.current || blocked(e)) return false;
    flight.current = true;
    setSaving(true);
    setProblem(null);
    setFailed(null);
    const id = serverOf(e.key, e.enrollmentId, e.week)?.id ?? checklistId(e.enrollmentId, e.week);
    const sig = requestSignature(id, e.base, e.state);
    lastRequest.current = requestFor(lastRequest.current, sig, () => buildRequest({
      enrollmentId: e.enrollmentId, week: e.week, id, version: e.base, state: e.state,
      requestId: crypto.randomUUID(), now: new Date().toISOString(),
    }));
    let ok = false;
    try {
      const result = await onSave(lastRequest.current.request);
      if (result.ok) {
        ok = true;
        lastRequest.current = null;
        const value = result.value;
        if (value.type === 'checklist') setSavedByKey(m => ({ ...m, [e.key]: value }));
        setEdits(all => {
          const cur = all[e.key];
          if (!cur) return all;
          const rest = { ...all };
          if (sameState(cur.state, e.state)) delete rest[e.key];
          else rest[e.key] = { ...cur, base: value.version };
          return rest;
        });
      } else {
        setProblem({ key: e.key, failure: result });
        if (result.code === 'conflict') {
          setEdits(all => (all[e.key] ? { ...all, [e.key]: { ...all[e.key], stale: true } } : all));
          onReload?.();
        } else setFailed(e);
      }
    } catch {
      setProblem({ key: e.key, failure: { ok: false, code: 'storage' } });
      setFailed(e);
    }
    flight.current = false;
    setSaving(false);
    setTick(t => t + 1);
    return ok;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- blocked/serverOf đọc từ cùng render
  }, [onSave, onReload, serverOf]);

  useEffect(() => {
    if (flight.current) return;
    const dirty = Object.values(edits).filter(e => e !== failed && !blocked(e) && (e.key !== key || !locked));
    const next = dirty.find(e => e.key === key) ?? dirty[0];
    if (!next) return;
    const timer = setTimeout(() => { void save(next); }, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- blocked đọc từ cùng render
  }, [edits, key, locked, failed, tick, save]);

  const error = problem?.key === key ? problem.failure : null;
  return {
    state,
    dirty: !!edit,
    saving,
    saved: !!server && !edit,
    error,
    conflict,
    waitingReload,
    setStatus: (id: Criterion, status: CriterionResult['status']) => update(s => setStatus(s, id, status)),
    setNote: (id: Criterion, note: string) => update(s => setNote(s, id, note)),
    confirm: () => update(confirmReinforce),
    retry: () => { if (edit) void save(edit); },
    reload: () => onReload?.(),
    /** Ghi đè bản mới hơn sau khi người học xác nhận. */
    overwrite: () => {
      if (!server) return;
      setProblem(null);
      setFailed(null);
      setEdits(all => (all[key] ? { ...all, [key]: { ...all[key], base: server.version, stale: false } } : all));
    },
    /** Lưu mọi nháp đang chờ trước khi đóng; false nếu còn nháp chưa lưu được. */
    flush: async (): Promise<boolean> => {
      if (flight.current) return false;
      for (const e of Object.values(edits)) if (!(await save(e))) return false;
      return true;
    },
  };
}
