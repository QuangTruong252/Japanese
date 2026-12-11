export interface PitchMora {
  mora: string;
  high: boolean;
  drop: boolean;
}

const COMBINING_KANA = new Set([
  'ゃ', 'ゅ', 'ょ', 'ぁ', 'ぃ', 'ぅ', 'ぇ', 'ぉ', 'ゎ',
  'ャ', 'ュ', 'ョ', 'ァ', 'ィ', 'ゥ', 'ェ', 'ォ', 'ヮ',
]);

/** Tách chuỗi kana thành các mora chuẩn (gộp âm ghép nhỏ vào mora trước; っ/ん/ー đứng riêng). */
export function splitMorae(kana: string): string[] {
  const cleaned = kana.normalize('NFKC').replace(/[\s・[\]()（）]/g, '');
  const morae: string[] = [];
  for (const ch of cleaned) {
    if (COMBINING_KANA.has(ch) && morae.length > 0) {
      morae[morae.length - 1] += ch;
    } else {
      morae.push(ch);
    }
  }
  return morae;
}

/** Tính trạng thái cao/thấp và điểm hạ giọng cho từng mora theo trọng âm chuẩn Tokyo. */
export function pitchPattern(kana: string, accent: number): PitchMora[] {
  const morae = splitMorae(kana);
  const n = morae.length;
  if (n === 0) return [];

  if (!Number.isInteger(accent) || accent < 0 || accent > n) {
    return morae.map((mora) => ({ mora, high: false, drop: false }));
  }

  if (accent === 0) {
    return morae.map((mora, i) => ({ mora, high: i > 0, drop: false }));
  }

  if (accent === 1) {
    return morae.map((mora, i) => ({ mora, high: i === 0, drop: i === 0 }));
  }

  return morae.map((mora, i) => ({
    mora,
    high: i >= 1 && i < accent,
    drop: i === accent - 1,
  }));
}

/** Trọng âm mặc định của động từ thể ～ます (hạ giọng ngay sau ま = số mora - 1). */
export function defaultMasuPitch(masuKana: string): number | null {
  const morae = splitMorae(masuKana);
  if (morae.length < 2) return null;
  if (morae[morae.length - 2] !== 'ま' || morae[morae.length - 1] !== 'す') {
    return null;
  }
  return morae.length - 1;
}
