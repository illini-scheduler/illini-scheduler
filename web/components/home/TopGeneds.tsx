import Link from "next/link";
import { topGenedPages } from "@/lib/geneds";
import { termLabel } from "@/lib/format";
import type { GenedRow } from "@/lib/types";
import type { ScorePriors } from "@/lib/score";
import Icon from "../ui/Icon";
import TopGenedsRotator from "./TopGenedsRotator";

/** The Top gen-eds box on the home page (D117, D123, D125): rotating pages of courses, then All gen-eds. */
export default function TopGeneds({ rows, priors, nextTerm }: { rows: GenedRow[]; priors: ScorePriors | null | undefined; nextTerm: string }) {
  const pages = topGenedPages(rows, priors);
  if (!pages.length) return null;
  return (
    <section aria-labelledby="top-geneds-h" className="relative rounded border-2 border-action p-4" data-testid="home-top-geneds">
      <h2 id="top-geneds-h" className="flex items-center gap-2 pr-10 text-lg font-semibold text-heading">
        <Icon name="award" className="text-action" />
        Top gen-eds for {termLabel(nextTerm)}
      </h2>
      <TopGenedsRotator pages={pages} />
      <Link href="/geneds/" className="mt-3 block rounded border border-action px-3 py-2 text-center font-semibold text-action hover:bg-action-tint">
        All gen-eds
      </Link>
    </section>
  );
}
