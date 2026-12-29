import type { Section, Material } from "@/lib/types";
import { fmtDate, ILLINOIS_HOSTS, termLabel } from "@/lib/format";
import { BOOKSTORE_COPIED, BOOKSTORE_URL, DAY1ACCESS_LIST_URL, day1Confirmed, day1Mismatches, materialsView } from "@/lib/materials";
import { Badge } from "../ui/Badge";
import DataLink from "../ui/DataLink";
import Icon from "../ui/Icon";
import Info from "../ui/Info";

/**
 * "What you'll need to buy" for one term (#62), at the top of the Sections tab: each item from the export with its need,
 * price and read date, the sections it's for, and the sentence it was found in. Always ends with the syllabus and the
 * bookstore, which have the final word; a course with no list says so rather than "nothing to buy".
 */
export default function Materials({
  course,
  term,
  items,
  sections,
  iclickerNotes,
}: {
  course: string;
  term: string;
  items: Material[] | undefined;
  sections: Section[];
  iclickerNotes?: { text: string; url: string }[];
}) {
  const v = materialsView(items, sections);
  const mismatches = day1Mismatches(course, term, items, sections);
  return (
    <section aria-labelledby="materials-h" className="mb-6 max-w-3xl rounded bg-panel px-4 py-3" data-testid="materials">
      <h3 id="materials-h" className="flex items-center font-semibold text-heading">
        What you&apos;ll need to buy
        <Info label="Where the list comes from">
          Course Explorer&apos;s section text and the official course pages Illini Scheduler reads. The bookstore&apos;s Day1Access
          list, copied by hand, confirms a price or shows where it differs. Lists change during the term and a course with no list may still need things, so the syllabus and the bookstore have the final word.
        </Info>
      </h3>
      {!v ? (
        <p className="mt-1" data-testid="materials-none">
          No materials list found for {termLabel(term)}.
        </p>
      ) : (
        <>
          {v.sectionsDiffer && <p className="mt-1 text-sm text-muted">Some items are for some sections only.</p>}
          <ul className="mt-2 divide-y divide-line" aria-label={`What you'll need to buy for ${termLabel(term)}`}>
            {v.rows.map((r, i) => (
              <li key={i} className="flex gap-3 py-2" data-testid="material">
                <Icon name={r.icon} className="mt-1 text-muted" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold">{r.item.title}</span>
                    {r.need && <Badge>{r.need}</Badge>}
                    {r.price && <span className="tnum">{r.price}</span>}
                  </p>
                  {r.sections && <p className="text-sm">{r.sections}</p>}
                  <p className="text-sm break-words text-muted">
                    &ldquo;{r.item.quote}&rdquo;{" "}
                    {/* the url is the course page itself, or for Day1Access the program's page (docs/API.md) */}
                    {r.item.url && r.item.source === "Course page" ? (
                      <DataLink href={r.item.url} hosts={ILLINOIS_HOSTS} className="underline hover:text-action" target="_blank" rel="noopener noreferrer">
                        Course page
                      </DataLink>
                    ) : (
                      <>
                        {r.item.source}
                        {r.item.url && (
                          <>
                            {". "}
                            <DataLink href={r.item.url} hosts={ILLINOIS_HOSTS} className="underline hover:text-action" target="_blank" rel="noopener noreferrer">
                              {r.item.kind === "day1access" ? "About Day1Access" : "More about it"}
                            </DataLink>
                          </>
                        )}
                      </>
                    )}
                  </p>
                  {day1Confirmed(course, term, r.item, sections) ? (
                    <p className="text-sm" data-testid="day1-confirmed">
                      <strong>Confirmed price of Day1Access course materials,</strong> based on 2 sources: Course Explorer and{" "}
                      <a href={DAY1ACCESS_LIST_URL} className="text-action underline" target="_blank" rel="noopener noreferrer">
                        the bookstore&apos;s list
                      </a>{" "}
                      (copied {fmtDate(BOOKSTORE_COPIED)}).
                    </p>
                  ) : r.item.kind === "day1access" && !mismatches.length && (
                    <p className="text-sm">
                      The bookstore can list a different price:{" "}
                      <a href={DAY1ACCESS_LIST_URL} className="text-action underline" target="_blank" rel="noopener noreferrer">
                        compare its list
                      </a>
                      .
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {v.iclicker && (
            <p className="mt-1 border-t border-line pt-2" data-testid="materials-iclicker">
              iClicker: {v.iclicker}.
              {iclickerNotes?.length ? (
                <Info label="The campus iClicker rules">
                  {iclickerNotes.map((n, i) => (
                    <span key={i} className="block">
                      {n.text}
                    </span>
                  ))}
                  <DataLink href={iclickerNotes[0].url} hosts={ILLINOIS_HOSTS} className="underline" target="_blank" rel="noopener noreferrer">
                    The campus iClicker guide
                  </DataLink>
                </Info>
              ) : null}
            </p>
          )}
        </>
      )}
      {mismatches.length > 0 && (
        <div className="mt-2 border-t border-line pt-2 text-sm" data-testid="day1-mismatch">
          <p className="font-semibold">The two Day1Access lists disagree</p>
          {mismatches.map((t) => (
            <p key={t}>{t}</p>
          ))}
          <p className="text-muted">
            We can&apos;t tell which is right.{" "}
            <a href={DAY1ACCESS_LIST_URL} className="underline hover:text-action" target="_blank" rel="noopener noreferrer">
              The bookstore&apos;s list
            </a>
            , copied {fmtDate(BOOKSTORE_COPIED)}.
          </p>
        </div>
      )}
      <p className="mt-2 text-sm">
        Check your syllabus, and the{" "}
        <a href={BOOKSTORE_URL} className="inline-flex items-center gap-1 text-action underline" target="_blank" rel="noopener noreferrer">
          Illini Union Bookstore&apos;s course materials
          <Icon name="external" />
        </a>
        .
      </p>
    </section>
  );
}
