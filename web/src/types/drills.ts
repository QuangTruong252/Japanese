import type { IllustrationAsset } from './index.ts';

/** Gốc của câu: reuse lấy nguyên văn từ dữ liệu đã kiểm, adapted/new cần người soạn và người review khác nhau. */
export interface Provenance {
  /** Chỉ để truy vết, ví dụ "標準問題集 第3課 問5". */
  pattern?: string;
  origin: 'reuse' | 'adapted' | 'new';
  /** `dialogue:<id>#<n>` | `dialogue:<id>#<a>-<b>` | `example:<grammarId>#<n>` | `translation:<id>` | `dictation:<id>`. */
  from?: string;
  author?: string;
  review?: { by: string; at: string; verdict: 'pass' };
}

export interface DataBase extends Provenance {
  /** `d01-fill-01` (bài tập) hoặc `c01-01` (nghe hiểu); số bài 2 chữ số làm tiền tố. */
  id: string;
  lesson: number;
  /** Điểm ngữ pháp mục tiêu, thuộc đúng bài `lesson`. */
  grammarIds: string[];
  /** Từ dùng trong mục, thuộc bài ≤ `lesson`. */
  vocabIds: string[];
}

/** `speaker` là id trong characters.json; `jp` dùng cú pháp furigana. */
export interface Line {
  speaker: string;
  jp: string;
  vi: string;
}

export interface FillDrill extends DataBase {
  kind: 'fill';
  /** 1–4 dòng; chỗ trống ghi `{0}`, `{1}`… */
  lines: Line[];
  situationVi?: string;
  blanks: { choices: string[]; answer: string; accept?: string[]; cueVi?: string }[];
}

export interface MatchDrill extends DataBase {
  kind: 'match';
  /** 3–5 cặp hỏi–đáp. */
  pairs: { q: Line; a: Line }[];
}

export interface OrderDrill extends DataBase {
  kind: 'order';
  jp: string;
  vi: string;
  speaker?: string;
  /** Đúng thứ tự; nối lại bằng `jp` bỏ dấu cách. */
  blocks: string[];
}

export interface ReadingDrill extends DataBase {
  kind: 'reading';
  speaker?: string;
  /** Câu chứa số viết kanji kèm furigana. */
  jp: string;
  /** Đoạn số được nhấn mạnh, chuỗi con của `jp` đã bỏ furigana. */
  target: string;
  /** Cách đọc đúng và 2–3 cách đọc sai, đều bằng kana. */
  answer: string;
  distractors: string[];
  vi: string;
}

export type Drill = FillDrill | MatchDrill | OrderDrill | ReadingDrill;

export type ComprehensionOption =
  | { id: string; kind: 'text'; jp: string }
  /** `labelJp`: từ vựng của chính tranh (cú pháp furigana), nguyên văn từ vocab hoặc tên trong characters.json; tranh không có từ thì bỏ trống. */
  | { id: string; kind: 'picture'; image: IllustrationAsset; label?: string; labelJp?: string };

export type ComprehensionSource =
  /** Dòng 1-based của hội thoại có sẵn; clip `dialogues/<dialogueId>-<n>`. */
  | { kind: 'dialogue'; dialogueId: string; from: number; to: number }
  /** Lời thoại soạn riêng; clip `listening/<itemId>-<n>`. */
  | { kind: 'lines'; lines: Line[] };

export interface ComprehensionItem extends DataBase {
  mode: 'text' | 'picture' | 'number';
  source: ComprehensionSource;
  questionVi: string;
  /** text, picture: 2–4 lựa chọn. */
  options?: ComprehensionOption[];
  answerId?: string;
  /** number: giá trị nghe được và hậu tố của ô nhập. */
  answerNumber?: { value: number; unit: '歳' | '円' };
}
