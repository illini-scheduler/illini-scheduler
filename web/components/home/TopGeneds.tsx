import Link from "next/link";
import { topGeneds } from "@/lib/geneds";
import { courseHref, fmtGpa, termLabel } from "@/lib/format";
import type { GenedRow } from "@/lib/types";
import type { ScorePriors } from "@/lib/score";
import Icon from "../ui/Icon";

/**
 * The best-ranked gen-ed in each category for the coming term (D116), where Just opened used to be. Built with the
 * page, from geneds.json: no request when the page opens, and no seat status, which isn't tracked (D114).
 */
export default function TopGeneds({ rows, priors, nextTerm }: { rows: GenedRow[]; priors: ScorePriors | null | undefined; nextTerm: string }) {
  const top = topGeneds(rows, priors);
  if (!top.length) return null;
  return (
    <section aria-labelledby="top-geneds-h" className="rounded border-2 border-action p-4" data-testid="home-top-geneds">
      <h2 id="top-geneds-h" className="flex items-center gap-2 text-lg font-semibold text-heading">
        <Icon name="award" className="text-action" />
        Top gen-eds for {termLabel(nextTerm)}
      </h2>
      <p className="mt-1 text-sm text-muted">The best pick in each category with sections next term. Check seats on the course page.</p>
      <ul className="mt-2">
        {top.map(({ cat, label, row: r }) => (
          <li key={cat} className="border-t border-line py-2">
            <span className="block text-sm text-muted">{label}</span>
            <Link href={courseHref(r.s, r.n)} className="group flex items-baseline justify-between gap-3">
              <span className="min-w-0">
                <span className="font-semibold text-action group-hover:underline">
                  {r.s} {r.n}
                </span>{" "}
                <span className="text-sm">{r.t}</span>
              </span>
              <span className="shrink-0 text-sm tabular-nums" title="Average GPA">
                {fmtGpa(r.gpa)} GPA
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/geneds/" className="mt-2 inline-block font-semibold text-action hover:underline">
        All gen-eds
      </Link>
    </section>
  );
}
