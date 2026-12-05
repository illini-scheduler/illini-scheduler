import Link from "next/link";
import { topGeneds } from "@/lib/geneds";
import { termLabel } from "@/lib/format";
import type { GenedRow } from "@/lib/types";
import type { ScorePriors } from "@/lib/score";
import Icon from "../ui/Icon";
import TopGenedsRotator from "./TopGenedsRotator";

/**
 * The best-ranked gen-eds in each category for the coming term (D117), where Just opened used to be: its top 4, shown
 * one at a time and rotating (D123). Built with the page, from geneds.json: no request when the page opens, and no seat
 * status, which isn't tracked (D114).
 */
export default function TopGeneds({ rows, priors, nextTerm }: { rows: GenedRow[]; priors: ScorePriors | null | undefined; nextTerm: string }) {
  const top = topGeneds(rows, priors, 4);
  if (!top.length) return null;
  const cats = top.map(({ cat, label, rows: picks }) => ({ cat, label, picks: picks.map((r) => ({ s: r.s, n: r.n, t: r.t, gpa: r.gpa })) }));
  return (
    <section aria-labelledby="top-geneds-h" className="rounded border-2 border-action p-4" data-testid="home-top-geneds">
      <h2 id="top-geneds-h" className="flex items-center gap-2 text-lg font-semibold text-heading">
        <Icon name="award" className="text-action" />
        Top gen-eds for {termLabel(nextTerm)}
      </h2>
      <p className="mt-1 text-sm text-muted">The 4 best picks in each category with sections next term, one at a time.</p>
      <TopGenedsRotator cats={cats} />
      <Link href="/geneds/" className="mt-2 inline-block font-semibold text-action hover:underline">
        All gen-eds
      </Link>
    </section>
  );
}
