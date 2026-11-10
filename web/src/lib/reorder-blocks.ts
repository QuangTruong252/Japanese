const MIN_BLOCKS = 4;
const MAX_BLOCKS = 6;
const HONORIFIC_PREFIX = /[おご]$/;
const DEMONSTRATIVE_SUFFIX = /[こそあど]の$/;
/** Khối chỉ gồm một danh từ + が (có thể kèm furigana): chủ ngữ của mệnh đề bổ nghĩa, không phải danh từ được định từ chỉ. */
const CLAUSE_SUBJECT = /^[一-龥々]+(\[[^\]]*\])?が$/;
const STARTS_WITH_WORD = /^[\u4e00-\u9fa5\u3005]/;

/** Hết một câu (。？！) hoặc đứng trước chỗ ngắt lượt thoại (…): khối không được vắt qua hai bên. */
const endsSentence = (block: string): boolean => /[。？！?!]$/.test(block);
const startsAfterBreak = (block: string): boolean => block.startsWith('…');
const canMerge = (left: string, right: string): boolean => !endsSentence(left) && !startsAfterBreak(right);

/** Số Ả Rập đứng trước ký tự đếm bị ngăn bởi dấu cách ("7 時[じ]10 分[ぷん]"): dính vào khối sau. */
function joinNumerals(chunks: string[]): string[] {
  const out: string[] = [];
  for (const chunk of chunks) {
    const last = out[out.length - 1];
    if (last !== undefined && /[0-9０-９]$/.test(last)) out[out.length - 1] = last + chunk;
    else out.push(chunk);
  }
  return out;
}

/** Tách chỗ vắt qua ranh giới câu: `ですか。…あした` → `ですか。`, `…あした`. */
function breakAtSentences(chunk: string): string[] {
  return chunk.split(/(?<=[。？！?!])(?=.)|(?=…)/u).filter(Boolean);
}

/**
 * Chia câu ví dụ thành 4–6 khối để sắp xếp lại. Dữ liệu ngăn khối bằng dấu cách nhưng dấu cách không đáng tin:
 * tiền tố お/ご có thể dính vào từ trước ("どうしてお 酒") và một khối có thể chứa hai câu. Nên:
 * - お/ご (đứng riêng hoặc dính cuối khối) luôn đi với khối ngay sau, nếu khối đó bắt đầu bằng chữ Hán;
 * - không khối nào vắt qua dấu kết câu hay "…";
 * - thừa khối thì chỉ gộp các khối liền nhau trong cùng một câu, gộp cặp ngắn nhất trước.
 * Không đạt 4–6 khối có nghĩa thì trả null (bỏ câu, không ép).
 */
export function splitReorderBlocks(jp: string): string[] | null {
  // Bảng chia động từ ("行く → 行かない") không phải câu để sắp xếp.
  if (/[→／]/.test(jp)) return null;
  let blocks = joinNumerals(jp.trim().split(/[ \u3000]+/)).flatMap(breakAtSentences);
  // "…" đứng riêng là dấu đổi lượt thoại: dính vào khối sau thay vì thành một khối vô nghĩa.
  blocks = blocks.reduce<string[]>((out, block) => {
    if (out.length && out[out.length - 1] === '…') out[out.length - 1] = '…' + block;
    else out.push(block);
    return out;
  }, []);
  // Chuyển お/ご về khối sau; lặp từ cuối để chuỗi khối liền nhau không bỏ sót.
  for (let i = blocks.length - 2; i >= 0; i--) {
    const block = blocks[i]!;
    const next = blocks[i + 1]!;
    if (!STARTS_WITH_WORD.test(next) || endsSentence(block)) continue;
    // Tiền tố đi liền danh từ sau: お/ご, hoặc định từ この/その/あの/どの. Định từ đứng trước một mệnh đề
    // ("あの 背が 高い 人です": 背が là chủ ngữ của mệnh đề) thì không dính.
    const length = HONORIFIC_PREFIX.test(block) ? 1 : DEMONSTRATIVE_SUFFIX.test(block) && !CLAUSE_SUBJECT.test(next) ? 2 : 0;
    if (!length) continue;
    const rest = block.slice(0, -length);
    // "…お" + 花見: dấu đổi lượt thoại đi cùng cả cụm, không ở lại thành khối riêng.
    const merged = (rest === '…' ? rest : '') + block.slice(-length) + next;
    blocks = [...blocks.slice(0, i), ...(rest && rest !== '…' ? [rest] : []), merged, ...blocks.slice(i + 2)];
  }
  while (blocks.length > MAX_BLOCKS) {
    let best = -1;
    for (let i = 0; i < blocks.length - 1; i++) {
      if (canMerge(blocks[i]!, blocks[i + 1]!) && (best < 0 || blocks[i]!.length + blocks[i + 1]!.length < blocks[best]!.length + blocks[best + 1]!.length)) best = i;
    }
    if (best < 0) return null;
    blocks = [...blocks.slice(0, best), blocks[best]! + blocks[best + 1]!, ...blocks.slice(best + 2)];
  }
  return blocks.length >= MIN_BLOCKS ? blocks : null;
}
