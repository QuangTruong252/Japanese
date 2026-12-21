import type { Day, Failure, Result } from './roadmap-contract.ts';
import type { FixtureId } from './roadmap-fixtures.ts';

export const PREVIEW_NAMESPACE = 'maipace.roadmap-preview.v1';
/** Khóa nhớ chặng đang mở của một tình huống: nằm trong namespace thử nên Đặt lại và Thoát xóa được. */
export const expandedKeyOf = (id: string) => PREVIEW_NAMESPACE + ':' + id + ':expanded';

/** Preview chỉ chạy ngoài production. Không có đường nào bật nó bằng query hay storage. */
export function previewAllowed(nodeEnv?: string) {
  // Môi trường thật luôn thắng tham số: tham số chỉ để thử thêm trường hợp bị tắt.
  return process.env.NODE_ENV !== 'production' && nodeEnv !== 'production';
}

export type PreviewPanel = 'budget' | 'recovery' | 'progress' | 'exam';
export type PreviewLink = {
  label: string;
  path: string;
  tuan?: number;
  ngay?: Day;
  panel?: PreviewPanel;
  priority: 'A' | 'B';
  action: string;
  expect: string;
};
export type PreviewScenario = {
  id: FixtureId;
  label: string;
  state: string;
  data: string;
  panels: readonly PreviewPanel[];
  links: readonly [PreviewLink, ...PreviewLink[]];
};

/** Thứ tự theo bảng fixture: mục lục hiện đúng thứ tự này. */
export const PREVIEW_SCENARIOS: readonly PreviewScenario[] = process.env.NODE_ENV === 'production' ? [] : [
  {
    id: 'start', label: 'Bắt đầu', state: 'Chưa tham gia',
    data: 'Chưa đăng ký, đã học N5 đến bài 12.', panels: [],
    links: [{
      label: 'Bắt đầu', path: '/lo-trinh/bat-dau', priority: 'A',
      action: 'Xem tuần 1, quay lại, xác nhận', expect: 'Biết rõ bắt đầu bài nào, chưa lưu trước xác nhận',
    }],
  },
  {
    id: 'normal', label: 'Bình thường', state: 'Ngày 04/01',
    data: '24 mục đến hạn, 31 từ bài 13, hạn mức 20.', panels: [],
    links: [
      {
        label: 'Bản đồ', path: '/lo-trinh', priority: 'A',
        action: 'Mở chặng 1, vào tuần 1, quay lại', expect: 'Giữ chặng đang xem, không co các thẻ còn lại',
      },
      {
        label: 'Cấu hình', path: '/lo-trinh/cau-hinh', priority: 'A',
        action: 'Đổi giới hạn, Hủy rồi Lưu', expect: 'Hủy giữ giá trị cũ, Lưu không đổi lô đã giao',
      },
      {
        label: 'Hôm nay', path: '/', priority: 'A',
        action: 'Bấm hành động chính', expect: 'Đúng 20 mục ôn, 4 mục thêm tách riêng',
      },
    ],
  },
  {
    id: 'resume', label: 'Học dở 7/15', state: 'Đang dở',
    data: 'Cùng ngày, ôn xong, đã học 7/15 từ.', panels: [],
    links: [{
      label: 'Học dở 7/15', path: '/', priority: 'A',
      action: 'Tiếp tục, học 1 từ và reload', expect: 'Mở mục thứ 8, sau lưu còn 7',
    }],
  },
  {
    id: 'empty', label: 'Hết thẻ ôn', state: 'Không có mục đến hạn',
    data: '0 mục đến hạn.', panels: [],
    links: [{
      label: 'Hết thẻ ôn', path: '/', priority: 'B',
      action: 'Bắt đầu học', expect: 'Vào việc mới, không mở phiên rỗng',
    }],
  },
  {
    id: 'busy', label: 'Chỉ có 15 phút', state: 'Quỹ thời gian 15 phút',
    data: '15 phút, 20 mục đến hạn.', panels: ['budget', 'recovery'],
    links: [{
      label: 'Chỉ có 15 phút', path: '/', panel: 'budget', priority: 'A',
      action: 'So lịch trước/sau, hủy rồi áp dụng', expect: 'Thấy chính xác phần dời và ngày nhận',
    }],
  },
  {
    id: 'late', label: 'Trễ ba ngày', state: 'Ngày 08/01',
    data: 'Bỏ 05–07/01, 150 mục đến hạn.', panels: ['budget', 'recovery'],
    links: [{
      label: 'Trễ ba ngày', path: '/', panel: 'recovery', priority: 'A',
      action: 'Xem phương án bù', expect: 'Không bị ép học cả ba ngày một lúc',
    }],
  },
  {
    id: 'done', label: 'Xong việc chính', state: 'Ngày 07/01',
    data: 'Còn một việc tùy chọn.', panels: [],
    links: [{
      label: 'Xong việc chính', path: '/', priority: 'B',
      action: 'Xem việc tùy chọn', expect: 'Vẫn báo xong',
    }],
  },
  {
    id: 'rest', label: 'Ngày nghỉ', state: 'Ngày 10/01',
    data: 'Không có việc trong ngày.', panels: [],
    links: [{
      label: 'Ngày nghỉ', path: '/', priority: 'B',
      action: 'Mở tuần', expect: 'Không có cảnh báo thiếu việc',
    }],
  },
  {
    id: 'week', label: 'Tự kiểm tra', state: 'Ngày 09/01',
    data: 'Tự kiểm 4 mục đạt, 2 mục cần ôn.', panels: ['progress'],
    links: [{
      label: 'Tự kiểm tra', path: '/lo-trinh/tuan/1/tong-ket', priority: 'B',
      action: 'Xếp hai mục chưa đạt', expect: 'Không mất khi quay lại',
    }],
  },
  {
    id: 'external', label: 'Bài 26', state: 'Học ngoài app',
    data: 'Ngày 05/04, bài 26 chưa có nguồn trong app.', panels: [],
    links: [{
      label: 'Bài 26', path: '/lo-trinh', tuan: 14, ngay: '2027-04-05', priority: 'B',
      action: 'Thử học ngoài app', expect: 'Không vào route N5 sai',
    }],
  },
  {
    id: 'mock', label: 'Hai đề liền nhau', state: 'Ngày 20–21/11',
    data: 'Hai đề thi thử có ID riêng.', panels: ['exam'],
    links: [{
      label: 'Hai đề liền nhau', path: '/lo-trinh', tuan: 46, ngay: '2027-11-21', priority: 'B',
      action: 'Chuyển ngày 20 và 21', expect: 'Hai kết quả riêng',
    }],
  },
  {
    id: 'error', label: 'Lỗi lưu', state: 'Lần ghi đầu tiên lỗi',
    data: 'Ghi hợp lệ đầu tiên thất bại, lần sau bình thường.', panels: [],
    links: [{
      label: 'Lỗi lưu', path: '/', priority: 'B',
      action: 'Thử lại', expect: 'Không mất dữ liệu, không nhân đôi',
    }],
  },
];

const byId = new Map<string, PreviewScenario>(PREVIEW_SCENARIOS.map(s => [s.id, s]));
export function findScenario(id: string): PreviewScenario | null {
  return byId.get(id) ?? null;
}

export const PREVIEW_QUERY_KEYS = ['scenario', 'panel', 'tuan', 'ngay', 'work'] as const;
const PANELS: readonly string[] = ['budget', 'recovery', 'progress', 'exam'];
const bad = (detail: string): Failure => ({ ok: false, code: 'invalid', detail });

export type PreviewParams = {
  scenario: FixtureId; panel: PreviewPanel | null; tuan: number | null; ngay: Day | null; work: string | null;
};
export type QueryInput = URLSearchParams | Record<string, string | readonly string[] | undefined>;

function validDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '2027-01-01' || day > '2027-12-31') return false;
  return new Date(day + 'T00:00:00Z').toISOString().startsWith(day);
}

/**
 * Chỉ nhận các key trong danh sách và đúng một giá trị mỗi key. Query lạ, scenario lạ,
 * panel không thuộc scenario, tuần/ngày sai định dạng đều bị từ chối thay vì bỏ qua.
 */
export function parsePreviewQuery(input: QueryInput): Result<PreviewParams> {
  const entries: [string, string | readonly string[] | undefined][] =
    input instanceof URLSearchParams
      ? [...new Set(input.keys())].map(k => [k, input.getAll(k)] as [string, string[]])
      : Object.entries(input);
  const values = new Map<string, string>();
  for (const [key, raw] of entries) {
    if (raw === undefined) continue;
    if (!(PREVIEW_QUERY_KEYS as readonly string[]).includes(key)) return bad('unknown-query');
    const list = typeof raw === 'string' ? [raw] : raw;
    if (list.length !== 1) return bad('duplicate-query');
    values.set(key, list[0]);
  }
  const id = values.get('scenario');
  if (id === undefined) return bad('missing-scenario');
  const scenario = findScenario(id);
  if (!scenario) return bad('unknown-scenario');

  const panel = values.get('panel') ?? null;
  if (panel !== null && !(PANELS.includes(panel) && scenario.panels.includes(panel as PreviewPanel))) {
    return bad('unknown-panel');
  }
  const week = values.get('tuan');
  if (week !== undefined && !/^(?:[1-9]|[1-3]\d|4[0-8])$/.test(week)) return bad('bad-week');
  const day = values.get('ngay');
  if (day !== undefined && !validDay(day)) return bad('bad-day');
  const work = values.get('work');
  if (work !== undefined && !/^[\w:.-]{1,80}$/.test(work)) return bad('bad-work');
  return {
    ok: true,
    value: {
      scenario: scenario.id, panel: panel as PreviewPanel | null,
      tuan: week === undefined ? null : Number(week), ngay: day ?? null, work: work ?? null,
    },
  };
}

/** Link tương đối tới trang thật, chỉ chứa query đã duyệt. */
export function previewHref(scenario: PreviewScenario, link: PreviewLink = scenario.links[0]): string {
  const query = new URLSearchParams();
  if (link.tuan) query.set('tuan', String(link.tuan));
  if (link.ngay) query.set('ngay', link.ngay);
  query.set('scenario', scenario.id);
  if (link.panel) query.set('panel', link.panel);
  return link.path + '?' + query;
}

export const PREVIEW_INDEX_PATH = '/lo-trinh/preview';
// Chỉ các route Lộ trình đã ghép vào store giả; route khác (kể cả dưới /lo-trinh) chưa cách ly được.
const ROUTE = /^\/lo-trinh(?:\/(?:bat-dau|cau-hinh)|\/tuan\/(?:[1-9]|[1-3]\d|4[0-8])(?:\/tong-ket)?)?$/;

/** Đường dẫn đã ghép vào store giả: màn Hôm nay, các route Lộ trình đã cách ly và mục lục bản thử. */
export function previewRoutable(pathname: string): boolean {
  return pathname === '/' || pathname === PREVIEW_INDEX_PATH || ROUTE.test(pathname);
}

/**
 * Gắn scenario vào link nội bộ của Lộ trình, hoặc trả null khi đích chưa cách ly được
 * (bài học, runner, cài đặt, URL ngoài, query lạ). Điều hướng bằng code cũng phải đi qua đây.
 */
export function scopeHref(href: string, scenario: FixtureId): string | null {
  if (!href.startsWith('/') || href.startsWith('//')) return null;
  let url: URL;
  try { url = new URL(href, 'http://preview.invalid'); } catch { return null; }
  if (url.origin !== 'http://preview.invalid') return null;
  const path = url.pathname;
  if (path === PREVIEW_INDEX_PATH) return path;
  if (!previewRoutable(path)) return null;
  url.searchParams.set('scenario', scenario);
  // Trang đích sẽ từ chối query lạ, trùng hoặc sai; chặn sớm thay vì gắn link hỏng.
  if (!parsePreviewQuery(url.searchParams).ok) return null;
  return path + url.search + url.hash;
}

export type AnchorLike = {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
};

/**
 * Đưa chính thuộc tính href của link về đích đã cách ly để mở tab mới hay sao chép link
 * không rời phiên thử. Đích chưa cách ly bị bỏ href và đánh dấu vô hiệu.
 */
export function scopeAnchor(anchor: AnchorLike, scenario: FixtureId) {
  const href = anchor.getAttribute('href');
  if (href === null) return;
  const scoped = scopeHref(href, scenario);
  if (scoped === null) {
    anchor.setAttribute('data-preview-blocked', href);
    anchor.setAttribute('aria-disabled', 'true');
    anchor.removeAttribute('href');
  } else if (scoped !== href) anchor.setAttribute('href', scoped);
}
