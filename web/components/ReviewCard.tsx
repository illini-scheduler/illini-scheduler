"use client";
// One review card for every page that shows reviews (#544, DECISIONS D166): a course page, the Reviews page, the home
// page and My reviews. In order: the class and term, the professor, tags, the three bars (a hyphen for one not given),
// the take again, major and attendance line, a rule, the comment, then Details and the page's own links on one row.
import Link from "next/link";
import { useRef } from "react";
import ReviewDetails, { type DetailsReview } from "./ReviewDetails";
import { ReviewBars, ReviewSummary, TagChips } from "./ReviewFilters";
import { reviewHeading, sortCourseTags, sortTags } from "@/lib/reviews";

/** Every tag on one line, so cards line up. Drag it sideways with the mouse (touch scrolls it natively). */
function TagRow({ course, prof }: { course: string[]; prof: string[] }) {
  const row = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; left: number } | null>(null);
  return (
    <div
      ref={row}
      data-testid="tag-row"
      className="flex h-7 cursor-grab touch-pan-x items-center gap-1 overflow-x-auto select-none active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      onPointerDown={(e) => {
        if (e.pointerType !== "mouse" || e.button !== 0 || !row.current) return;
        drag.current = { x: e.clientX, left: row.current.scrollLeft };
        row.current.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (drag.current && row.current) row.current.scrollLeft = drag.current.left - (e.clientX - drag.current.x);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <TagChips tags={course} label="The course" nowrap />
      <TagChips tags={prof} label="The professor" nowrap />
    </div>
  );
}

export default function ReviewCard({
  r,
  profName = null,
  grade = null,
  top = null,
  footer = null,
  detailsFooter = footer,
  testId,
  className = "",
  href = null,
  clamp = false,
}: {
  r: DetailsReview;
  profName?: string | null;
  /** the student's own grade, on their own review only */
  grade?: string | null;
  /** beside the heading, like My reviews' remove button */
  top?: React.ReactNode;
  /** on the row after Details, like Ask for removal or Post it */
  footer?: React.ReactNode;
  /** under the Details view's comment; the footer unless given */
  detailsFooter?: React.ReactNode;
  testId?: string;
  className?: string;
  /** the heading links here, like the course page from the home page */
  href?: string | null;
  /** cut the comment to 4 lines, for the home page's strip; Details has all of it */
  clamp?: boolean;
}) {
  return (
    <article className={`flex flex-col gap-2 rounded-lg border border-line bg-white p-4 ${className}`} data-testid={testId}>
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display text-lg leading-tight font-bold text-heading">
            {href ? (
              <Link href={href} className="hover:text-action hover:underline">
                {reviewHeading(r)}
              </Link>
            ) : (
              reviewHeading(r)
            )}
          </h3>
          {profName && <p className="text-sm text-muted">{profName}</p>}
        </div>
        {top}
      </header>
      <TagRow course={sortCourseTags(r.course_tags ?? [])} prof={sortTags(r.tags)} />
      <ReviewBars r={r} />
      <ReviewSummary r={r} />
      {r.comment && <p className={`border-t border-line pt-2 text-sm whitespace-pre-line ${clamp ? "line-clamp-4" : ""}`}>{r.comment}</p>}
      <div className="mt-auto flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-line pt-2 text-sm">
        <ReviewDetails r={r} profName={profName} grade={grade}>
          {detailsFooter}
        </ReviewDetails>
        {footer}
      </div>
    </article>
  );
}
