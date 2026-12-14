import Link from "next/link";
import SearchBox from "@/components/SearchBox";
import ReviewStrip from "@/components/home/ReviewStrip";
import TopGeneds from "@/components/home/TopGeneds";
import { getGeneds, getMeta, getSearchIndex, getWinter } from "@/lib/data";
import { courseHref, termLabel } from "@/lib/format";

const POPULAR: [string, string][] = [
  ["CS", "124"],
  ["MATH", "221"],
  ["STAT", "107"],
  ["RHET", "105"],
  ["MATH", "231"],
  ["STAT", "200"],
  ["ECON", "102"],
];

const chip = "rounded border border-line px-2 leading-7 font-semibold text-action hover:border-action hover:bg-action-tint";

// The home page is the search and the courses students look up most (DECISIONS D39, D61). Beside it, where Just opened
// was until seat tracking came down (D114), the top gen-ed in each category for the coming term (D117). The gen-ed
// finder is its own header tab (D73). Under both, students' reviews slide past (D161). Every other page is one click away.
export default function Home() {
  const meta = getMeta();
  if (!meta) {
    return (
      <p>
        No data has been built yet. Run <code>make data</code>, then rebuild the site.
      </p>
    );
  }
  const known = new Set(getSearchIndex().courses.map((c) => `${c.s} ${c.n}`));
  const often = POPULAR.filter(([s, n]) => known.has(`${s} ${n}`));

  return (
    <>
      <section className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_21rem]" aria-labelledby="home-h">
        <div className="min-w-0">
          <h1 id="home-h" className="font-display text-2xl font-bold text-heading">
            Plan your {termLabel(meta.next_term)} schedule
          </h1>
          <p className="mt-2 max-w-prose text-lg">Find a course, compare its professors by GPA and ratings, and build a week with no conflicts.</p>
          <div className="mt-6">
            <SearchBox nextTerm={meta.next_term} winter={getWinter() !== null} autoFocus />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="home-popular">
            <span className="mr-1 text-muted">Often searched:</span>
            {often.map(([s, n]) => (
              <Link key={s + n} href={courseHref(s, n)} className={chip}>
                {s} {n}
              </Link>
            ))}
          </div>
        </div>
        <TopGeneds rows={getGeneds()} priors={meta.score_priors} nextTerm={meta.next_term} />
      </section>
      <ReviewStrip />
    </>
  );
}
