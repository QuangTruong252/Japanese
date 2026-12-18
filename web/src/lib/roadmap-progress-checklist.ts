import type {
  Assessment, AssessmentRequest, Criterion, CriterionResult,
} from './roadmap-contract.ts';

export const CRITERIA: readonly { id: Criterion; label: string; hint: string }[] = [
  { id: 'dialogue', label: 'Hội thoại', hint: 'Hiểu không xem dịch' },
  { id: 'grammar', label: 'Ngữ pháp', hint: '3 câu mỗi mẫu' },
  { id: 'recall', label: 'Nhớ từ', hint: 'Việt → Nhật từ 80%' },
  { id: 'kanji', label: 'Kanji', hint: 'Đọc trong từ, viết hoặc gõ' },
  { id: 'listening', label: 'Nghe', hint: 'Nghe một lượt và hiểu' },
  { id: 'speaking', label: 'Nói', hint: 'Nói 30 giây' },
];

export type ChecklistAssessment = Extract<Assessment, { type: 'checklist' }>;
export type ChecklistState = { items: CriterionResult[]; confirmed: boolean };
type Recall = NonNullable<CriterionResult['recall']>;

const validRecall = (r: CriterionResult['recall']): r is Recall =>
  !!r && Number.isInteger(r.correct) && Number.isInteger(r.total) && r.total > 0 &&
  r.correct >= 0 && r.correct <= r.total;

/** Tối thiểu 80% theo số nguyên (24/31 chưa đạt, 25/31 đạt), không làm tròn trước khi so. */
export function recallStatus(recall: CriterionResult['recall']): CriterionResult['status'] {
  if (!validRecall(recall)) return 'unchecked';
  return recall.correct * 5 >= recall.total * 4 ? 'passed' : 'review';
}

/** Điểm máy chấm quyết định trạng thái; tự đánh giá không ghi đè được. */
export const isMeasured = (item: CriterionResult): boolean => validRecall(item.recall);

/** Luôn đủ sáu tiêu chí theo thứ tự cố định; mã lạ hoặc trùng bị bỏ. */
export function normalizeItems(saved?: readonly CriterionResult[]): CriterionResult[] {
  return CRITERIA.map(({ id }) => {
    const found = saved?.find(item => item.id === id);
    const base: CriterionResult = {
      id, status: found?.status ?? 'unchecked', note: found?.note ?? '', targetIds: [...(found?.targetIds ?? [])],
    };
    if (found && validRecall(found.recall)) {
      return { ...base, recall: { ...found.recall }, status: recallStatus(found.recall) };
    }
    return base;
  });
}

export const isComplete = (items: readonly CriterionResult[]): boolean =>
  items.length === CRITERIA.length && items.every(i => i.status !== 'unchecked');

export const reviewItems = (items: readonly CriterionResult[]): CriterionResult[] =>
  items.filter(i => i.status === 'review');

export function counts(items: readonly CriterionResult[]) {
  return {
    checked: items.filter(i => i.status !== 'unchecked').length,
    passed: items.filter(i => i.status === 'passed').length,
    review: items.filter(i => i.status === 'review').length,
  };
}

const reviewKey = (items: readonly CriterionResult[]) =>
  reviewItems(items).map(i => i.id + ':' + i.targetIds.join(',')).join('|');

export function stateFrom(saved: ChecklistAssessment | null): ChecklistState {
  return {
    items: normalizeItems(saved?.payload.items),
    confirmed: !!saved?.payload.complete && saved.payload.confirmed,
  };
}

/** Đổi danh sách cần ôn thì xác nhận củng cố cũ không còn đúng. */
export function setStatus(
  state: ChecklistState, id: Criterion, status: CriterionResult['status'],
): ChecklistState {
  const target = state.items.find(i => i.id === id);
  if (!target || isMeasured(target) || target.status === status) return state;
  const items = state.items.map(i => (i.id === id ? { ...i, status } : i));
  const keep = isComplete(items) && reviewKey(items) === reviewKey(state.items);
  return { items, confirmed: keep && state.confirmed };
}

export function setNote(state: ChecklistState, id: Criterion, note: string): ChecklistState {
  if (!state.items.some(i => i.id === id && i.note !== note)) return state;
  return { ...state, items: state.items.map(i => (i.id === id ? { ...i, note } : i)) };
}

/** Chỉ xác nhận được khi đã đánh giá đủ sáu mục. */
export function confirmReinforce(state: ChecklistState): ChecklistState {
  return isComplete(state.items) && !state.confirmed ? { ...state, confirmed: true } : state;
}

export const checklistId = (enrollmentId: string, week: number): string => enrollmentId + ':week-' + week;

/** Bản mới nhất của tuần; trùng tuần thì lấy version cao. */
export function findChecklist(assessments: readonly Assessment[], week: number): ChecklistAssessment | null {
  let best: ChecklistAssessment | null = null;
  for (const a of assessments) {
    if (a.type === 'checklist' && a.week === week && (!best || a.version > best.version)) best = a;
  }
  return best;
}

export const payloadOf = (state: ChecklistState): ChecklistAssessment['payload'] => ({
  items: state.items, complete: isComplete(state.items), confirmed: isComplete(state.items) && state.confirmed,
});

export const sameState = (a: ChecklistState, b: ChecklistState): boolean =>
  JSON.stringify(payloadOf(a)) === JSON.stringify(payloadOf(b));

/** version = expectedVersion của bản đang giữ; tạo mới dùng 0. Không đụng FSRS hay lịch ôn. */
export function buildRequest(a: {
  enrollmentId: string; week: number; id?: string; version: number;
  state: ChecklistState; requestId: string; now: string;
}): AssessmentRequest {
  return {
    id: a.id ?? checklistId(a.enrollmentId, a.week), enrollmentId: a.enrollmentId,
    week: a.week, version: a.version, updatedAt: a.now, type: 'checklist', payload: payloadOf(a.state),
    expectedVersion: a.version, requestId: a.requestId,
  };
}

/** Cùng phiên bản và cùng nội dung thì thử lại dùng lại requestId. */
export const requestSignature = (id: string, version: number, state: ChecklistState): string =>
  JSON.stringify([id, version, payloadOf(state)]);

/** Khóa nháp: nháp của tuần hoặc lần tham gia khác không bao giờ dùng chung timer hay kết quả. */
export const editKey = (enrollmentId: string, week: number): string => enrollmentId + '#' + week;

export type RememberedRequest = { sig: string; request: AssessmentRequest };

/**
 * Thử lại cùng (id, version, nội dung) gửi lại nguyên request cũ, kể cả updatedAt, vì store so cả
 * request khi nhận requestId đã thấy. Nội dung hoặc version đổi thì dựng request mới.
 */
export function requestFor(
  previous: RememberedRequest | null, sig: string, make: () => AssessmentRequest,
): RememberedRequest {
  return previous?.sig === sig ? previous : { sig, request: make() };
}
