const pad2 = (n: number): string => String(n).padStart(2, '0');

export type VerbFormId =
  | 'masen'
  | 'mashita'
  | 'masendeshita'
  | 'tai'
  | 'takunai'
  | 'te'
  | 'nai'
  | 'dictionary'
  | 'ta'
  | 'nakatta'
  | 'potential'
  | 'nagara'
  | 'volitional'
  | 'imperative'
  | 'prohibitive'
  | 'ba'
  | 'passive'
  | 'causative'
  | 'sonkei'
  | 'kenjou';

export type AdjFormId =
  | 'adj-neg'
  | 'adj-past'
  | 'adj-past-neg'
  | 'adj-plain-neg'
  | 'adj-plain-past'
  | 'adj-plain-past-neg';

export type FormKind = 'verb' | 'adj-i' | 'adj-na';

interface TaughtAt {
  lesson: number;
  id: string;
  pos: number;
}

const at = (lesson: number, id: string, pos: number): TaughtAt => ({ lesson, id, pos });

const VERBS_TAUGHT_AT: Record<VerbFormId, TaughtAt> = {
  masen: at(4, 'verbos-masu', 2),
  mashita: at(4, 'verbos-masu', 2),
  masendeshita: at(4, 'verbos-masu', 2),
  tai: at(13, 'tai-desu', 2),
  takunai: at(13, 'tai-desu', 2),
  te: at(14, 'forma-te', 2),
  nai: at(17, 'forma-nai', 1),
  dictionary: at(18, 'forma-diccionario', 1),
  ta: at(19, 'forma-ta', 1),
  nakatta: at(20, 'estilos', 1),
  potential: at(27, 'kanoukei', 1),
  nagara: at(28, 'nagara', 1),
  volitional: at(31, 'ikoukei', 1),
  imperative: at(33, 'meirei-kinshi', 1),
  prohibitive: at(33, 'meirei-kinshi', 1),
  ba: at(35, 'jouken-ba', 1),
  passive: at(37, 'ukemi-hito', 1),
  causative: at(48, 'shieki-o', 1),
  sonkei: at(49, 'sonkei-rareru', 1),
  kenjou: at(50, 'o-shimasu', 1),
};

const ADJ_TAUGHT_AT: Record<AdjFormId, Record<'adj-i' | 'adj-na', TaughtAt>> = {
  'adj-neg': { 'adj-i': at(8, 'predicado-adjetivo', 2), 'adj-na': at(8, 'predicado-adjetivo', 2) },
  'adj-past': { 'adj-i': at(12, 'pasado-adjetivo-i', 2), 'adj-na': at(12, 'pasado-nominal', 1) },
  'adj-past-neg': { 'adj-i': at(12, 'pasado-adjetivo-i', 2), 'adj-na': at(12, 'pasado-nominal', 1) },
  'adj-plain-neg': { 'adj-i': at(20, 'estilos', 1), 'adj-na': at(20, 'estilos', 1) },
  'adj-plain-past': { 'adj-i': at(20, 'estilos', 1), 'adj-na': at(20, 'estilos', 1) },
  'adj-plain-past-neg': { 'adj-i': at(20, 'estilos', 1), 'adj-na': at(20, 'estilos', 1) },
};

function taughtAt(formId: string, kind: FormKind, lessonNumber: number): TaughtAt | undefined {
  if (formId === 'te' && lessonNumber === 16) return at(16, 'te-encadenar', 1);
  if (kind === 'verb') return VERBS_TAUGHT_AT[formId as VerbFormId];
  return ADJ_TAUGHT_AT[formId as AdjFormId]?.[kind];
}

export function conjTargetId(formId: string, kind: FormKind, lessonNumber: number): string {
  const taught = taughtAt(formId, kind, lessonNumber);
  if (!taught || taught.lesson > lessonNumber) return `conj-${formId}`;
  return `grammar-${pad2(taught.lesson)}-${pad2(taught.pos)}`;
}

const CONJ_FORM_IDS = [...Object.keys(VERBS_TAUGHT_AT), ...Object.keys(ADJ_TAUGHT_AT)].sort((a, b) => b.length - a.length);

export function conjTargetIdForSaved(q: { id: string; lesson: number; conjugationMeta?: { groupLabel?: string } }): string | undefined {
  const m = /^conj-l\d{2}-(.+)-(?:mc|cloze)$/.exec(q.id);
  if (!m) return undefined;
  const formId = CONJ_FORM_IDS.find((f) => m[1]!.endsWith(`-${f}`));
  if (!formId) return undefined;
  const label = q.conjugationMeta?.groupLabel;
  const kind: FormKind | undefined = label === 'Tính từ い' ? 'adj-i' : label === 'Tính từ な' ? 'adj-na' : label?.startsWith('Nhóm') ? 'verb' : undefined;
  return kind ? conjTargetId(formId, kind, q.lesson) : undefined;
}

