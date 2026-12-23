import type { ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { Furigana } from '@/components/Furigana';
import { emphasisSegments, splitMixedText } from '@/lib/grammar';
import type { GrammarPoint, GrammarTable } from '@/types';

/** Chữ Việt giữ font giao diện, từng cụm chữ Nhật có furigana; phần trong `*…*` tô đỏ son. */
function MixedText({ text, className }: { text: string; className?: string }) {
  return splitMixedText(text).map((part, i) =>
    part.japanese ? <Furigana key={i} text={part.text} marks={emphasisSegments(part.text)} className={className} /> : part.text,
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

/** Câu đúng nổi hơn câu sai, để mắt nhớ câu đúng. */
function RightWrong({ right, wrong }: { right: string; wrong: string }) {
  const label = 'inline-flex w-16 shrink-0 items-center gap-1.5 text-sm font-semibold';
  return (
    <dl className="mt-2 space-y-1">
      <div className="flex items-baseline gap-2">
        <dt className={`${label} text-success`}>
          <Check className="size-4 shrink-0" aria-hidden />
          Đúng
        </dt>
        <dd className="font-semibold text-foreground">
          <Furigana text={right} />
        </dd>
      </div>
      <div className="flex items-baseline gap-2">
        <dt className={`${label} text-destructive`}>
          <X className="size-4 shrink-0" aria-hidden />
          Sai
        </dt>
        <dd className="text-muted-foreground">
          <Furigana text={wrong} />
        </dd>
      </div>
    </dl>
  );
}

function GuideTable({ table, label }: { table: GrammarTable; label: string }) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={label}
      className="overflow-x-auto rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      <table className="w-full border-collapse text-left text-base">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr className="border-b border-border text-sm text-muted-foreground">
            {table.headers.map((header) => (
              <th key={header} scope="col" className="py-2 pr-3 font-semibold">
                <MixedText text={header} />
              </th>
            ))}
          </tr>
        </thead>
        {table.groups.map((group, g) => (
          <tbody key={g} className="divide-y divide-border border-b border-border last:border-b-0">
            {group.label && (
              <tr className="bg-secondary">
                <th scope="rowgroup" colSpan={table.headers.length} className="px-3 py-1.5 text-sm font-semibold text-foreground">
                  <MixedText text={group.label} />
                </th>
              </tr>
            )}
            {group.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td key={c} className="py-1.5 pr-3 align-middle text-foreground">
                    {/* Cột hẹp chỉ xuống dòng giữa các cụm, không cắt giữa từ. */}
                    <MixedText text={cell} className="whitespace-nowrap" />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

/** Giải thích chia phần: cách nối, ý nghĩa, bảng, từng ý cách dùng. */
export function GrammarGuide({ point, guide }: { point: GrammarPoint; guide: NonNullable<GrammarPoint['guide']> }) {
  return (
    <div className="space-y-6">
      <Part title="Cách nối">
        <ul className="space-y-1 rounded-lg bg-secondary px-4 py-3 font-semibold text-foreground">
          {guide.formulas.map((formula) => (
            <li key={formula}>
              <MixedText text={formula} />
            </li>
          ))}
        </ul>
      </Part>
      <Part title="Ý nghĩa">
        <p className="text-base leading-relaxed text-foreground">{point.explanation.vi}</p>
      </Part>
      {guide.table && <GuideTable table={guide.table} label={`Bảng: ${point.title.vi}`} />}
      <Part title="Cách dùng">
        <ul className="list-disc space-y-3 pl-5 text-base leading-relaxed text-foreground marker:text-primary">
          {guide.usage.map((item) => (
            <li key={item.text}>
              <MixedText text={item.text} />
              {item.compare && <RightWrong {...item.compare} />}
              {item.example && (
                <div className="mt-1 border-l-2 border-border pl-3">
                  <Furigana text={item.example.jp} />
                  <p className="translation text-sm text-muted-foreground">{item.example.vi}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Part>
    </div>
  );
}
