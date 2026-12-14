"use client";
import { useCallback, useEffect, useState } from "react";
import { termLabel } from "@/lib/format";
import {
  filterOptions,
  gradeShares,
  isFiltered,
  isGoodTag,
  loadReviewGrades,
  NO_FILTER,
  readFilter,
  REVIEW_SORTS,
  writeFilter,
  type GradeCounts,
  type PublicReview,
  type ReviewFilter,
  type ReviewSort,
  TA_FILTER,
  TA_LABEL,
} from "@/lib/reviews";

/** A quality rating as 5 stars, filled up to `n`, read out as "Quality 4 of 5". */
export function Stars({ n }: { n: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold" data-testid="review-quality">
      <span aria-hidden className="tracking-tight">
        <span className="text-heading">{"★".repeat(n)}</span>
        <span className="text-line">{"★".repeat(5 - n)}</span>
      </span>
      <span className="sr-only">Quality {n} of 5</span>
    </span>
  );
}

/** Tags as green or red chips, under a label read out to screen readers ("The course", "The professor"). */
export function TagChips({ tags, label, testId }: { tags: string[]; label: string; testId?: string }) {
  if (!tags.length) return null;
  return (
    <ul className="flex flex-wrap gap-1" aria-label={label} data-testid={testId}>
      {tags.map((t) => (
        <li key={t} className={`rounded-full border px-2 text-sm font-semibold ${isGoodTag(t) ? "border-up/40 bg-up/10 text-up" : "border-down/40 bg-down/10 text-down"}`}>
          {t}
        </li>
      ))}
    </ul>
  );
}

/** The sort and filters for a list of reviews, kept in the page's link so a filtered list can be shared (#426). */
export function useReviewFilter(): [ReviewFilter, (f: ReviewFilter) => void] {
  const [f, setF] = useState<ReviewFilter>(NO_FILTER);
  useEffect(() => {
    const read = () => setF(readFilter(new URLSearchParams(window.location.search)));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const set = useCallback((next: ReviewFilter) => {
    setF(next);
    const qs = writeFilter(new URLSearchParams(window.location.search), next).toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
  }, []);
  return [f, set];
}

const select = "rounded border border-line bg-white px-2 py-1 text-sm";

/**
 * Sort by and filter a course's reviews (#426): term, fewest stars, a tag and, where the list has more than one
 * professor's reviews, the professor. Only what the list has is offered. Says how many show when a filter is on.
 */
export function ReviewFilterBar({
  list,
  shown,
  value,
  onChange,
  profName,
}: {
  list: PublicReview[];
  shown: number;
  value: ReviewFilter;
  onChange: (f: ReviewFilter) => void;
  /** a professor's name from their key; leave out where the list is one professor's */
  profName?: (key: string) => string;
}) {
  const opts = filterOptions(list);
  const set = (p: Partial<ReviewFilter>) => onChange({ ...value, ...p });
  // a filter from a link that matches nothing here still shows, so it can be cleared
  const terms = value.term && !opts.terms.includes(value.term) ? [value.term, ...opts.terms] : opts.terms;
  const tags = value.tag && !opts.tags.includes(value.tag) ? [value.tag, ...opts.tags] : opts.tags;
  const profs = value.prof && !opts.profs.includes(value.prof) ? [value.prof, ...opts.profs] : opts.profs;
  return (
    <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-2 rounded border border-line bg-panel px-3 py-2" role="group" aria-label="Sort and filter reviews" data-testid="review-filters">
      <label className="flex flex-col text-sm font-semibold">
        Sort by
        <select className={select} value={value.sort} onChange={(e) => set({ sort: e.target.value as ReviewSort })} data-testid="review-sort">
          {REVIEW_SORTS.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {terms.length > 1 || value.term ? (
        <label className="flex flex-col text-sm font-semibold">
          Term
          <select className={select} value={value.term} onChange={(e) => set({ term: e.target.value })} data-testid="review-term">
            <option value="">Any term</option>
            {terms.map((t) => (
              <option key={t} value={t}>
                {termLabel(t)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="flex flex-col text-sm font-semibold">
        Rating
        <select className={select} value={value.stars} onChange={(e) => set({ stars: Number(e.target.value) })} data-testid="review-stars">
          <option value={0}>Any rating</option>
          {[5, 4, 3, 2].map((n) => (
            <option key={n} value={n}>
              {n === 5 ? "5 stars" : `${n} stars and up`}
            </option>
          ))}
        </select>
      </label>
      {tags.length > 0 && (
        <label className="flex flex-col text-sm font-semibold">
          Tag
          <select className={`${select} max-w-48`} value={value.tag} onChange={(e) => set({ tag: e.target.value })} data-testid="review-tag">
            <option value="">Any tag</option>
            {tags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      )}
      {profName && (profs.length > 1 || value.prof) && (
        <label className="flex flex-col text-sm font-semibold">
          Professor
          <select className={`${select} max-w-48`} value={value.prof} onChange={(e) => set({ prof: e.target.value })} data-testid="review-prof">
            <option value="">Any professor</option>
            {profs.map((k) => (
              <option key={k} value={k}>
                {k === TA_FILTER ? TA_LABEL : profName(k)}
              </option>
            ))}
          </select>
        </label>
      )}
      {isFiltered(value) && (
        <p className="flex items-center gap-2 self-center text-sm" aria-live="polite" data-testid="review-filter-count">
          <span className="tnum">
            {shown} of {list.length} review{list.length === 1 ? "" : "s"}
          </span>
          <button type="button" className="font-semibold text-action underline" onClick={() => onChange({ ...NO_FILTER, sort: value.sort })}>
            Clear filters
          </button>
        </p>
      )}
    </div>
  );
}

/** A course's grade counts from course_review_grades, undefined while loading; null when they can't be read. */
function useReviewGrades(s: string, n: string): GradeCounts[] | null | undefined {
  const [rows, setRows] = useState<GradeCounts[] | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setRows(undefined);
    loadReviewGrades(s, n).then((x) => live && setRows(x));
    return () => {
      live = false;
    };
  }, [s, n]);
  return rows;
}

/**
 * The grades reviewers say they got, for a course or one professor in it, as shares by letter (#426, D134). The view
 * has a row only once 5 reviews give a grade, so this shows nothing before then; a single review never shows its grade.
 */
export function GradeSummary({ subject, number, professor = null }: { subject: string; number: string; professor?: string | null }) {
  const rows = useReviewGrades(subject, number);
  const row = rows?.find((r) => (r.professor ?? null) === professor);
  if (!row) return null;
  return (
    <p className="text-sm" data-testid="review-grades">
      <span className="font-semibold">Grades reviewers got</span> <span className="text-muted">(from {row.graded}, as they told us)</span>:{" "}
      <span className="tnum">{gradeShares(row).map(([g, pct]) => `${g} ${pct}%`).join(", ")}</span>
    </p>
  );
}
