const TE_TA_SOUND: Record<string, string> = {
  い: 'い, ち, り', ち: 'い, ち, り', り: 'い, ち, り', み: 'み, に, び', に: 'み, に, び', び: 'み, に, び',
};

const SAME_STEM_FORMS = new Set(['tai', 'takunai', 'nagara']);
const POLITE_FORMS = new Set(['masen', 'mashita', 'masendeshita']);

export function verbWhy(verb: { group: 1 | 2 | 3; masu: string }, form: string, answer: string): string {
  const stem = verb.masu.slice(0, -2);
  const last = stem.slice(-1);
  const base = stem.slice(0, -1);
  if (POLITE_FORMS.has(form)) return `Giữ nguyên phần trước ます, chỉ đổi ます thành ${answer.slice(stem.length)}. Động từ nào cũng đổi như vậy.`;
  if (SAME_STEM_FORMS.has(form)) return `Bỏ ます rồi thêm ${answer.slice(stem.length)}. Động từ nào cũng đổi như vậy.`;
  if (form === 'kenjou') return 'Thêm お ở trước, bỏ ます rồi thêm します.';
  if (verb.group === 2) return `Động từ nhóm 2: bỏ ます rồi thêm ${answer.slice(stem.length)}.`;
  if (verb.group === 3) return `Động từ nhóm 3 phải nhớ riêng: ${last}ます đổi thành ${answer.slice(base.length)}.`;
  if (!answer.startsWith(base) || !base) return `${verb.masu} là trường hợp riêng, phải nhớ: ${answer}.`;
  const tail = answer.slice(base.length);
  if (form === 'te' || form === 'ta') {
    if (last === 'き' && tail.startsWith('っ')) return `${verb.masu} là trường hợp riêng của nhóm 1: き đổi thành ${tail}, không phải い${tail.slice(1)}.`;
    const row = TE_TA_SOUND[last];
    return row
      ? `Động từ nhóm 1 có ${row} đứng trước ます thì đổi âm đó thành ${tail}.`
      : `Động từ nhóm 1 có ${last} đứng trước ます thì đổi ${last} thành ${tail}.`;
  }
  const [sound, ending] = [tail.slice(0, 1), tail.slice(1)];
  const change = `Động từ nhóm 1: đổi âm trước ます từ ${last} thành ${sound}`;
  return ending ? `${change}, rồi thêm ${ending}.` : `${change}.`;
}

export function adjectiveWhy(kind: 'adj-i' | 'adj-na', kana: string, answer: string): string {
  if (kind === 'adj-na') return `Tính từ đuôi な: giữ nguyên ${kana}, thêm ${answer.slice(kana.length)}.`;
  if (kana === 'いい') return `いい là trường hợp riêng: đổi thành よ rồi thêm ${answer.slice(1)}.`;
  return `Tính từ đuôi い: bỏ い rồi thêm ${answer.slice(kana.length - 1)}.`;
}
