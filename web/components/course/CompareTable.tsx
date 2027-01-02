"use client";
import { useMemo, useState } from "react";
import { fmtGpa, fmtInt, fmtPct } from "@/lib/format";
import { Delta } from "../ui/Badge";
import Icon from "../ui/Icon";
import type { Scored } from "@/lib/rank";
import { profSummary, type ProfSummary, type PublicReview } from "@/lib/reviews";

type Col = { key: string; label: string; get: (p: Scored) => number | null; show: (p: Scored) => React.ReactNode; lowerIsBetter?: boolean };

/** `sums`: each professor's averages from this site's reviews (lib/reviews.ts profSummary), by key. */
const columns = (sums: Map<string, ProfSummary | null>): Col[] => [
  { key: "score", label: "Score", get: (p) => p.score.score, show: (p) => p.score.score ?? "–" },
  { key: "gpa", label: "GPA here", get: (p) => p.ins.gpa?.avg ?? null, show: (p) => fmtGpa(p.ins.gpa?.avg) },
  { key: "delta", label: "vs course", get: (p) => p.ins.gpa?.delta ?? null, show: (p) => <Delta value={p.ins.gpa?.delta} /> },
  { key: "a", label: "A grades", get: (p) => p.ins.gpa?.pct.A ?? null, show: (p) => fmtPct(p.ins.gpa?.pct.A) },
  { key: "students", label: "Students", get: (p) => p.ins.gpa?.students ?? null, show: (p) => fmtInt(p.ins.gpa?.students) },
  { key: "quality", label: "Quality", get: (p) => sums.get(p.key)?.quality ?? null, show: (p) => sums.get(p.key)?.quality?.toFixed(1) ?? "–" },
  { key: "difficulty", label: "Difficulty", get: (p) => sums.get(p.key)?.difficulty ?? null, show: (p) => sums.get(p.key)?.difficulty.toFixed(1) ?? "–", lowerIsBetter: true },
  { key: "reviews", label: "Reviews", get: (p) => sums.get(p.key)?.reviews ?? null, show: (p) => sums.get(p.key)?.reviews ?? "–" },
  { key: "lectures", label: "Lectures", get: (p) => p.lectures || null, show: (p) => (p.lectures ? `${p.lectures} listed` : "–") },
];

/** Professors side by side; every column sorts (missing values always last). */
export default function CompareTable({ rows, reviews, onPick }: { rows: Scored[]; reviews: PublicReview[] | null | undefined; onPick: (key: string) => void }) {
  const cols = useMemo(() => columns(new Map(rows.map((p) => [p.key, profSummary(reviews ?? [], p.key)]))), [rows, reviews]);
  const [sort, setSort] = useState<{ key: string; desc: boolean }>({ key: "score", desc: true });
  const col = cols.find((c) => c.key === sort.key) ?? cols[0];
  const sorted = [...rows].sort((a, b) => {
    const x = col.get(a);
    const y = col.get(b);
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return sort.desc ? y - x : x - y;
  });
  return (
    <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Professors compared">
      <table className="w-full min-w-[56rem] border-collapse text-left">
        <caption className="sr-only">Professors compared side by side. Column headers sort the table.</caption>
        <thead>
          <tr className="border-b border-line text-sm text-muted">
            <th scope="col" className="py-2 pr-3 font-normal">
              Professor
            </th>
            {cols.map((c) => (
              <th key={c.key} scope="col" className="py-2 pr-3 text-right font-normal" aria-sort={sort.key === c.key ? (sort.desc ? "descending" : "ascending") : "none"}>
                <button
                  type="button"
                  className={`inline-flex items-center gap-1 hover:text-action ${sort.key === c.key ? "font-semibold text-heading" : ""}`}
                  onClick={() => setSort((s) => ({ key: c.key, desc: s.key === c.key ? !s.desc : !c.lowerIsBetter }))}
                >
                  {c.label}
                  <Icon name="sort" />
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((p) => (
            <tr key={p.key} className="border-b border-line">
              <th scope="row" className="py-2 pr-3 font-semibold">
                <button type="button" className="text-left text-action hover:underline" onClick={() => onPick(p.key)}>
                  {p.ins.name}
                </button>
              </th>
              {cols.map((c) => (
                <td key={c.key} className="tnum py-2 pr-3 text-right">
                  {c.show(p)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
