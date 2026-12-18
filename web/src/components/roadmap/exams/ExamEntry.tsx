'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { Assessment, AssessmentRequest, Day, ExamAttempt, Failure, Milestone, RoadmapStore } from '@/lib/roadmap-contract';
import {
  GROUP_LABEL, MISTAKE_GROUPS, SCORING_LABEL, STATUS_LABEL, attemptRequest, buildAttempt, compareAttempts,
  changedElsewhere, createRetryable, emptyForm, expectedSections, isIncomplete, emptySection, examAttempts, formFromAttempt, nextAttempt, sameScope, totalMinutes,
  totalOf, weakGroups, type AttemptForm, type ExamContext, type ExamGroup, type Issue, type MistakeGroup,
} from '@/lib/roadmap-exams';
import { formatDay, noBreak } from '@/lib/roadmap-main';
import { ErrorNotice } from '../main/shared';

export type SaveState = { saving: boolean; error: Failure | null };

/**
 * Giữ nguyên cả yêu cầu đã gửi khi thử lại sau lỗi lưu (store so toàn bộ nội dung khi replay),
 * dựng mới khi ý định đổi hoặc sau khi xong/bị từ chối. Chặn bấm đôi trong lúc đang lưu.
 */
export function useAssessmentSave(onSave: RoadmapStore['saveAssessment'], newId?: () => string) {
  const [retry] = useState(() => createRetryable(newId ?? (() => crypto.randomUUID())));
  const [state, setState] = useState<SaveState>({ saving: false, error: null });
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  async function save(intent: string, build: (requestId: string, at: string) => AssessmentRequest) {
    if (busy.current) return null;
    busy.current = true;
    setState({ saving: true, error: null });
    try {
      const request = retry.prepare(intent, id => build(id, new Date().toISOString()));
      const result = await onSave(request);
      if (result.ok || result.code !== 'storage') retry.release();
      if (alive.current) setState({ saving: false, error: result.ok ? null : result });
      return result;
    } catch {
      // Không biết yêu cầu đã tới store chưa: giữ nguyên để gửi lại y hệt.
      if (alive.current) setState({ saving: false, error: { ok: false, code: 'storage' } });
      return null;
    } finally {
      busy.current = false;
    }
  }
  return { ...state, save, clear: () => setState(s => ({ ...s, error: null })) };
}

const ISSUE_TEXT: Record<Issue['code'], string> = {
  required: 'Chưa nhập', number: 'Cần là số', range: 'Từ 0 đến mức tối đa', integer: 'Cần là số nguyên',
  maximum: 'Tối đa phải lớn hơn 0', minutes: 'Không âm', date: 'Ngày không hợp lệ',
  target: 'Mã không có trong dữ liệu', status: 'Chỉ rà khi đã có kết quả',
};

const control = 'min-h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive disabled:opacity-50 md:text-sm dark:bg-input/30';

function Field({ label, error, className, children }: { label: string; error?: Issue['code']; className?: string; children: ReactNode }) {
  return (
    <label className={cn('flex min-w-0 flex-col gap-1', className)}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {error && <span role="alert" className="text-xs text-destructive">{ISSUE_TEXT[error]}</span>}
    </label>
  );
}

function Check({ checked, onChange, disabled, children }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; children: ReactNode }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} className="size-5 shrink-0 accent-primary" />
      <span>{children}</span>
    </label>
  );
}

const btn = (variant: 'default' | 'secondary' | 'outline' = 'secondary') => cn(buttonVariants({ variant }), 'min-h-11 rounded-full px-4');

export type ExamEntryProps = {
  examId: string; originalDay: Day; attempts: Assessment[]; busy: boolean; error: Failure | null;
  onOpen: (attempt: number) => void;
};

/** Danh sách lần làm của một đề (đúng ngày gốc), so sánh cùng phạm vi và nhóm cần củng cố. */
export function ExamEntry({ examId, originalDay, attempts, busy, error, onOpen }: ExamEntryProps) {
  const mine = examAttempts(attempts, examId, originalDay);
  const latest = mine[mine.length - 1]?.payload;
  const scoped = latest ? sameScope(mine.map(a => a.payload), latest) : [];
  const series = compareAttempts(scoped);
  const weak = weakGroups(scoped);
  return (
    <section aria-label="Kết quả thi thử" className="space-y-4">
      {error && <ErrorNotice error={error} />}
      {mine.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          Chưa có lần làm nào.
        </p>
      ) : (
        <ul className="space-y-2">
          {mine.map(a => <AttemptRow key={a.id} a={a.payload} draft={a.payload.status === 'draft'} onOpen={() => onOpen(a.payload.attempt)} />)}
        </ul>
      )}
      <button type="button" disabled={busy} onClick={() => onOpen(nextAttempt(attempts, examId, originalDay))} className={btn(mine.length ? 'secondary' : 'default')}>
        <Plus className="size-4" aria-hidden="true" />
        {mine.length ? 'Ghi lần làm lại' : 'Ghi lần làm'}
      </button>
      {series.some(s => s.attempts.length > 1) && <Comparison series={series} />}
      {weak.length > 0 && (
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">Nên củng cố</h3>
          <ol className="space-y-1 text-sm">
            {weak.map(w => (
              <li key={w.group}>
                {GROUP_LABEL[w.group]}: {w.count} lần sai{w.attempts > 1 ? `, lặp ở ${w.attempts} lần làm` : ''}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

function AttemptRow({ a, draft, onOpen }: { a: ExamAttempt; draft: boolean; onOpen: () => void }) {
  const total = totalOf(a);
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex min-h-14 w-full flex-col items-start gap-0.5 rounded-xl border border-border bg-card px-4 py-3 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring">
        <span className="text-sm font-medium">
          Lần {a.attempt}
          {a.takenOn ? ` · ${noBreak(formatDay(a.takenOn))}` : ''}
          {total ? ` · ${noBreak(`${total.score}/${total.maximum}`)}` : ''}
        </span>
        <span className="text-xs text-muted-foreground">
          {STATUS_LABEL[a.status]}
          {a.status === 'complete' || a.status === 'partial' ? (a.reviewed ? ' · Đã rà lỗi' : ' · Chưa rà lỗi') : ''}
          {draft ? ' · Chưa đủ để so sánh' : ''}
        </span>
      </button>
    </li>
  );
}

function Comparison({ series }: { series: ReturnType<typeof compareAttempts> }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">So sánh cùng phạm vi</h3>
      {series.filter(s => s.attempts.length > 1).map(s => {
        const mins = s.attempts.map(totalMinutes);
        return (
          <div key={s.key} className="rounded-xl border border-border bg-card px-4 py-3 text-sm">
            <p>{SCORING_LABEL[s.attempts[0].scoring]} · {s.attempts[0].level}</p>
            <ul className="mt-1 space-y-0.5">
              {s.attempts.map((a, i) => {
                const t = totalOf(a)!;
                return (
                  <li key={a.attempt} className="flex justify-between gap-3">
                    <span>Lần {a.attempt}</span>
                    <span>{noBreak(`${t.score}/${t.maximum}`)}{mins[i] !== null ? ` · ${mins[i]} phút` : ''}</span>
                  </li>
                );
              })}
            </ul>
            {s.change && (
              <p className="mt-1 text-muted-foreground">
                So với lần trước: {s.change.score > 0 ? '+' : ''}{s.change.score} trên {s.change.maximum}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export type EditSession = {
  /** Đề và ngày gốc lúc mở: form luôn ghi vào đây dù panel đã chuyển sang đề khác. */
  examId: string; originalDay: Day; attempt: number; milestone: Milestone | null; group: ExamGroup | null;
};

type EditorProps = {
  session: EditSession; attempts: Assessment[]; ctx: ExamContext; disabled: boolean;
  parentError: Failure | null; saver: ReturnType<typeof useAssessmentSave>;
  onClose: () => void;
};

export function AttemptEditor({ session, attempts, ctx, disabled, parentError, saver, onClose }: EditorProps) {
  const { examId, originalDay, milestone, group } = session;
  const expected = expectedSections(group);
  const [num, setNum] = useState(session.attempt);
  const current = examAttempts(attempts, examId, originalDay).find(a => a.payload.attempt === num);
  // Bản gốc lúc mở. Chỉ đổi khi chính editor lưu xong hoặc người học chọn rõ ràng.
  const [base, setBase] = useState<Assessment | null>(current ?? null);
  const initial = (): AttemptForm => current
    ? formFromAttempt(current.payload)
    : emptyForm({
      name: milestone?.name ?? '', level: milestone?.level ?? 'N4', scope: milestone?.scope ?? '',
      sections: expected.length ? expected : [''],
    });
  const [form, setForm] = useState<AttemptForm>(initial);
  const [baseline, setBaseline] = useState(() => JSON.stringify(form));
  const [issues, setIssues] = useState<Issue[]>([]);
  const [saved, setSaved] = useState('');
  const [leaving, setLeaving] = useState(false);
  const lastMode = useRef<'draft' | 'final'>('final');
  const uid = useId();
  const stale = changedElsewhere(base, current);
  const dirty = JSON.stringify(form) !== baseline;
  const waitingReload = saver.error?.code === 'conflict' && !stale;
  const lock = disabled || saver.saving;
  const set = (patch: Partial<AttemptForm>) => setForm(f => ({ ...f, ...patch }));
  const err = (path: string) => issues.find(i => i.path === path)?.code;

  function useTheirs() {
    if (!current) return;
    const next = formFromAttempt(current.payload);
    setForm(next); setBaseline(JSON.stringify(next)); setBase(current); saver.clear(); setIssues([]);
  }
  function overwrite() { setBase(current ?? null); saver.clear(); }
  function separate() {
    setNum(nextAttempt(attempts, examId, originalDay)); setBase(null); saver.clear();
  }

  async function submit(mode: 'draft' | 'final') {
    if (stale || waitingReload) return;
    lastMode.current = mode;
    const built = buildAttempt(form, { examId, originalDay, attempt: num, expected }, mode, ctx.knownTargets);
    if (!built.ok) { setIssues(built.issues); return; }
    setIssues([]);
    const intent = [mode, base?.version ?? 0, num, JSON.stringify(built.attempt)].join('|');
    const result = await saver.save(intent, (requestId, at) => attemptRequest(ctx, built.attempt, base ?? undefined, requestId, at));
    if (result && !result.ok && result.code === 'conflict') ctx.reload?.();
    if (!result?.ok) return;
    setBase(result.value);
    setBaseline(JSON.stringify(form));
    if (mode === 'final') onClose();
    else setSaved('Đã lưu nháp.');
  }

  function close() {
    if (dirty) setLeaving(true);
    else onClose();
  }

  const incomplete = isIncomplete(form, expected);
  const plannedRow = (name: string) => expected.some(n => n.trim().toLowerCase() === name.trim().toLowerCase());

  return (
    <form
      aria-label={`Lần làm ${num}`}
      className="space-y-4"
      onSubmit={e => { e.preventDefault(); void submit('final'); }}
      noValidate
    >
      <h3 className="text-base font-semibold">{milestone?.name ?? examId} · Lần {num}</h3>
      {stale && (
        <div role="alert" className="space-y-2 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <p>{base ? 'Lần làm này vừa được lưu bản mới ở nơi khác.' : 'Lần làm này vừa được tạo ở nơi khác.'} Nháp của bạn vẫn còn, chưa ghi gì.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={useTheirs} className={btn('outline')}>Dùng bản mới</button>
            <button type="button" onClick={overwrite} className={btn('outline')}>Ghi đè bằng nháp</button>
            <button type="button" onClick={separate} className={btn('outline')}>Lưu thành lần riêng</button>
          </div>
        </div>
      )}
      {saver.error && <ErrorNotice error={saver.error} onRetry={saver.error.code === 'conflict' ? ctx.reload : () => void submit(lastMode.current)} />}
      {!saver.error && parentError && <ErrorNotice error={parentError} />}
      {issues.length > 0 && <p role="alert" className="text-sm text-destructive">Có {issues.length} mục chưa hợp lệ, xem các dòng đỏ.</p>}

      <fieldset disabled={lock} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tên đề" error={err('name')}>
            <Input className="min-h-11" value={form.name} aria-invalid={!!err('name')} onChange={e => set({ name: e.target.value })} />
          </Field>
          <Field label="Ngày làm" error={err('takenOn')}>
            <input type="date" className={control} value={form.takenOn} aria-invalid={!!err('takenOn')} onChange={e => set({ takenOn: e.target.value })} />
          </Field>
          <Field label="Cấp độ">
            <select className={control} value={form.level} onChange={e => set({ level: e.target.value as AttemptForm['level'] })}>
              <option value="N5">N5</option>
              <option value="N4">N4</option>
            </select>
          </Field>
          <Field label="Cách tính điểm">
            <select className={control} value={form.scoring} onChange={e => set({ scoring: e.target.value as AttemptForm['scoring'] })}>
              <option value="correct">{SCORING_LABEL.correct}</option>
              <option value="points">{SCORING_LABEL.points}</option>
            </select>
          </Field>
          <Field label="Phạm vi" className="sm:col-span-2">
            <Input className="min-h-11" value={form.scope} onChange={e => set({ scope: e.target.value })} />
          </Field>
        </div>
        <Check checked={form.absent} onChange={v => set({ absent: v })}>Vắng, không làm</Check>

        {!form.absent && (
          <>
            <div className="space-y-3">
              <h4 className="text-sm font-semibold">Các phần</h4>
              {form.sections.map((s, i) => {
                const patch = (p: Partial<typeof s>) => set({ sections: form.sections.map((x, j) => (j === i ? { ...x, ...p } : x)) });
                return (
                  <div key={`${uid}-${i}`} className="space-y-3 rounded-xl border border-border bg-card p-3">
                    <div className="flex items-end gap-2">
                      <Field label="Tên phần" error={err(`sections.${i}.name`)} className="flex-1">
                        <Input className="min-h-11" value={s.name} readOnly={plannedRow(s.name)} aria-invalid={!!err(`sections.${i}.name`)} onChange={e => patch({ name: e.target.value })} />
                      </Field>
                      {(form.sections.length > 1 || plannedRow(s.name)) && (
                        <button type="button" aria-label={`Xóa phần ${s.name || i + 1}`} onClick={() => set({ sections: form.sections.filter((_, j) => j !== i) })} className={cn(btn('outline'), 'px-3')}>
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <Field label={form.scoring === 'correct' ? 'Đúng' : 'Đạt'} error={err(`sections.${i}.score`)}>
                        <input inputMode="decimal" className={control} value={s.score} aria-invalid={!!err(`sections.${i}.score`)} onChange={e => patch({ score: e.target.value })} />
                      </Field>
                      <Field label="Tối đa" error={err(`sections.${i}.maximum`)}>
                        <input inputMode="decimal" className={control} value={s.maximum} aria-invalid={!!err(`sections.${i}.maximum`)} onChange={e => patch({ maximum: e.target.value })} />
                      </Field>
                      <Field label="Phút" error={err(`sections.${i}.minutes`)}>
                        <input inputMode="decimal" className={control} value={s.minutes} aria-invalid={!!err(`sections.${i}.minutes`)} onChange={e => patch({ minutes: e.target.value })} />
                      </Field>
                    </div>
                    <Field label="Ghi chú">
                      <Input className="min-h-11" value={s.note} onChange={e => patch({ note: e.target.value })} />
                    </Field>
                  </div>
                );
              })}
              {err('sections') && <p role="alert" className="text-sm text-destructive">Còn phần chưa đủ điểm. Lưu nháp hoặc xác nhận chỉ làm một phần.</p>}
              <button type="button" onClick={() => set({ sections: [...form.sections, emptySection()] })} className={btn('outline')}>
                <Plus className="size-4" aria-hidden="true" />Thêm phần
              </button>
              {incomplete && <Check checked={form.partial} onChange={v => set({ partial: v })}>Chỉ làm một phần, lưu phần đã nhập</Check>}
            </div>

            <div className="space-y-3">
              <h4 className="text-sm font-semibold">Câu sai</h4>
              {form.mistakes.length === 0 && <p className="text-sm text-muted-foreground">Chưa ghi câu sai nào.</p>}
              {form.mistakes.map((m, i) => {
                const patch = (p: Partial<typeof m>) => set({ mistakes: form.mistakes.map((x, j) => (j === i ? { ...x, ...p } : x)) });
                return (
                  <div key={`${uid}-m${i}`} className="space-y-3 rounded-xl border border-border bg-card p-3">
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Câu số" error={err(`mistakes.${i}.question`)}>
                        <Input className="min-h-11" value={m.question} aria-invalid={!!err(`mistakes.${i}.question`)} onChange={e => patch({ question: e.target.value })} />
                      </Field>
                      <Field label="Nhóm">
                        <select className={control} value={m.group} onChange={e => patch({ group: e.target.value as MistakeGroup })}>
                          {MISTAKE_GROUPS.map(g => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}
                        </select>
                      </Field>
                    </div>
                    <Field label="Nguyên nhân">
                      <Input className="min-h-11" value={m.cause} onChange={e => patch({ cause: e.target.value })} />
                    </Field>
                    <Field label="Ghi chú">
                      <Input className="min-h-11" value={m.note} onChange={e => patch({ note: e.target.value })} />
                    </Field>
                    <Field label="Mã mục liên quan (nếu biết)" error={err(`mistakes.${i}.targetId`)}>
                      <Input className="min-h-11" value={m.targetId ?? ''} aria-invalid={!!err(`mistakes.${i}.targetId`)} onChange={e => patch({ targetId: e.target.value })} />
                    </Field>
                    <button type="button" onClick={() => set({ mistakes: form.mistakes.filter((_, j) => j !== i) })} className={btn('outline')}>
                      <Trash2 className="size-4" aria-hidden="true" />Xóa câu này
                    </button>
                  </div>
                );
              })}
              <button type="button" onClick={() => set({ mistakes: [...form.mistakes, { question: '', group: 'vocab', cause: '', note: '' }] })} className={btn('outline')}>
                <Plus className="size-4" aria-hidden="true" />Ghi câu sai
              </button>
              <Check checked={form.reviewed} onChange={v => set({ reviewed: v })}>
                {form.mistakes.length ? 'Đã rà xong các câu sai' : 'Không có câu sai nào'}
              </Check>
              {err('reviewed') && <p role="alert" className="text-xs text-destructive">{ISSUE_TEXT.status}</p>}
            </div>
          </>
        )}
      </fieldset>

      {saved && !dirty && !saver.error && <p role="status" className="text-sm text-success">{saved}</p>}
      {leaving && (
        <div role="alertdialog" aria-label="Thay đổi chưa lưu" className="space-y-2 rounded-xl border border-border bg-card px-4 py-3 text-sm">
          <p>Có thay đổi chưa lưu.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={lock || stale} onClick={() => void submit('draft').then(() => setLeaving(false))} className={btn()}>Lưu nháp</button>
            <button type="button" onClick={onClose} className={btn('outline')}>Bỏ thay đổi</button>
            <button type="button" onClick={() => setLeaving(false)} className={btn('outline')}>Tiếp tục sửa</button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={lock || stale || waitingReload} className={btn('default')}>{saver.saving ? 'Đang lưu' : 'Lưu kết quả'}</button>
        {!form.absent && <button type="button" disabled={lock || stale || waitingReload} onClick={() => void submit('draft')} className={btn()}>Lưu nháp</button>}
        <button type="button" onClick={close} className={btn('outline')}>Quay lại</button>
      </div>
    </form>
  );
}
