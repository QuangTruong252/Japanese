const MIN_BLOCKS = 4;
const MAX_BLOCKS = 6;
const HONORIFIC_PREFIX = /[おご]$/;
const DEMONSTRATIVE_SUFFIX = /[こそあど]の$/;
const CLAUSE_SUBJECT = /^[一-龥々]+(\[[^\]]*\])?が$/;
const STARTS_WITH_WORD = /^[\u4e00-\u9fa5\u3005]/;

const endsSentence = (block: string): boolean => /[。？！?!]$/.test(block);
const startsAfterBreak = (block: string): boolean => block.startsWith('…');
const canMerge = (left: string, right: string): boolean => !endsSentence(left) && !startsAfterBreak(right);

function joinNumerals(chunks: string[]): string[] {
  const out: string[] = [];
  for (const chunk of chunks) {
    const last = out[out.length - 1];
    if (last !== undefined && /[0-9０-９]$/.test(last)) out[out.length - 1] = last + chunk;
    else out.push(chunk);
  }
  return out;
}

function breakAtSentences(chunk: string): string[] {
  return chunk.split(/(?<=[。？！?!])(?=.)|(?=…)/u).filter(Boolean);
}

export function splitReorderBlocks(jp: string): string[] | null {
  if (/[→／]/.test(jp)) return null;
  let blocks = joinNumerals(jp.trim().split(/[ \u3000]+/)).flatMap(breakAtSentences);
  blocks = blocks.reduce<string[]>((out, block) => {
    if (out.length && out[out.length - 1] === '…') out[out.length - 1] = '…' + block;
    else out.push(block);
    return out;
  }, []);
  for (let i = blocks.length - 2; i >= 0; i--) {
    const block = blocks[i]!;
    const next = blocks[i + 1]!;
    if (!STARTS_WITH_WORD.test(next) || endsSentence(block)) continue;
    const length = HONORIFIC_PREFIX.test(block) ? 1 : DEMONSTRATIVE_SUFFIX.test(block) && !CLAUSE_SUBJECT.test(next) ? 2 : 0;
    if (!length) continue;
    const rest = block.slice(0, -length);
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
