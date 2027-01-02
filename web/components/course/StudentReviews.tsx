"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Course } from "@/lib/types";
import { courseRunSummary, meanQuality, NO_FILTER, sortFilterReviews, topCourseTags } from "@/lib/reviews";
import { PublicCard, ReturnedReport, usePublicReviews } from "../ReviewsHome";
import { GradeSummary, ReviewFilterBar, TagChips, useReviewFilter } from "../ReviewFilters";

/**
 * Students' reviews of this course, posted on the Reviews page (#132, D101), with professor names from the course file.
 * Each can be reported here; signing in to report comes back to this page and asks to confirm (#383). Above them: the
 * mean quality, the course tags picked most, how the course is run once 3 reviews answer (#456), the grades reviewers
 * got once 5 give one, and a sort and filter bar (#426).
 * The Reviews page shows it too, as a class's All professors view (#437): there `onWrite` opens its form in place, and
 * there's no By professor link, since the professors are listed beside it.
 * On a course page, `inRows` has the professors whose rows above show their own reviews (#281): the summary still covers
 * every review, and only the others are listed: of past professors, teaching assistants, or no one.
 */
export default function StudentReviews({
  course,
  onWrite,
  inRows,
  className = "mt-6 max-w-3xl",
}: {
  course: Course;
  onWrite?: () => void;
  inRows?: ReadonlySet<string>;
  className?: string;
}) {
  const list = usePublicReviews(course.subject, course.number);
  const [all, setAll] = useState(false);
  const [filter, setFilter] = useReviewFilter();
  const code = `${course.subject}${course.number}`;
  const listed = useMemo(() => (list ?? []).filter((r) => !r.professor || !inRows?.has(r.professor)), [list, inRows]);
  const kept = useMemo(() => sortFilterReviews(listed, filter), [listed, filter]);
  const shown = all ? kept : kept.slice(0, 4);
  const quality = list ? meanQuality(list) : null;
  const tags = list ? topCourseTags(list) : [];
  // how the course is run (#456), over the reviews the term and professor filters keep
  const run = useMemo(() => courseRunSummary(sortFilterReviews(list ?? [], { ...NO_FILTER, term: filter.term, prof: filter.prof })), [list, filter.term, filter.prof]);
  const profName = (key: string) => course.instructors[key]?.name ?? "A former professor";
  return (
    <div className={className} data-testid="student-reviews">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-semibold text-heading">Student reviews{list?.length ? ` (${list.length})` : ""}</h3>
        <span className="flex gap-3 text-sm">
          {onWrite ? (
            <button type="button" className="font-semibold text-action underline" onClick={onWrite}>
              Write a review
            </button>
          ) : (
            <Link href={`/reviews/?write=1&course=${code}`} className="font-semibold text-action underline">
              Write a review
            </Link>
          )}
          {!onWrite && !!list?.length && (
            <Link href={`/reviews/?course=${code}`} className="font-semibold text-action underline">
              By professor
            </Link>
          )}
        </span>
      </div>
      {/* the Reviews page has its own, above everything */}
      {!onWrite && (
        <div className="mt-2">
          <ReturnedReport />
        </div>
      )}
      {list === undefined ? (
        <p className="text-sm text-muted">Loading reviews...</p>
      ) : list === null ? (
        <p className="text-sm text-muted">Reviews couldn&apos;t be loaded right now.</p>
      ) : !list.length ? (
        <p className="text-sm text-muted">No reviews of {course.subject} {course.number} yet. Took it? Write the first one.</p>
      ) : (
        <>
          {(quality || tags.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="review-overview">
              {quality && (
                <span className="tnum">
                  <span className="font-semibold">Quality {quality.mean.toFixed(1)} of 5</span>{" "}
                  <span className="text-muted">
                    from {quality.n} review{quality.n === 1 ? "" : "s"}
                  </span>
                </span>
              )}
              <TagChips tags={tags} label="Course tags picked most" />
            </div>
          )}
          {run.length > 0 && (
            <p className="mt-1 text-sm" data-testid="course-run-summary">
              {run.join(". ")}.
            </p>
          )}
          <GradeSummary subject={course.subject} number={course.number} />
          {listed.length < list.length && (
            <p className="mt-1 text-sm text-muted" data-testid="reviews-in-rows">
              {listed.length ? "Open a professor above for their reviews. The others:" : "Open a professor above to read their reviews."}
            </p>
          )}
          {listed.length > 1 && <ReviewFilterBar list={listed} shown={kept.length} value={filter} onChange={setFilter} profName={profName} />}
          {kept.length ? (
            <ul className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
              {shown.map((r) => (
                <PublicCard key={r.id} r={r} profName={r.professor ? (course.instructors[r.professor]?.name ?? null) : null} />
              ))}
            </ul>
          ) : (
            listed.length > 0 && <p className="mt-2 text-sm text-muted">No reviews match these filters.</p>
          )}
          {kept.length > 4 && (
            <button type="button" className="mt-2 font-semibold text-action hover:underline" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? "Show fewer reviews" : `Show all ${kept.length} reviews`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
