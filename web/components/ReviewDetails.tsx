"use client";
// A review's Details view (#537, DECISIONS D165): everything the review says, in a dialog opened from its card. The
// native <dialog> with showModal() keeps focus inside, closes on Escape and gives focus back to the button that
// opened it. It shows only what the card's data holds: never who wrote a posted review, and a grade only on the
// student's own draft, marked as theirs.
import { useEffect, useId, useRef, useState } from "react";
import Icon from "./ui/Icon";
import { ReviewBars, ReviewSummary, TagChips } from "./ReviewFilters";
import { termLabel } from "@/lib/format";
import { courseDetails, sortCourseTags, sortTags, type CourseRun, type Attendance } from "@/lib/reviews";
import { factLines, weightLabel, type SyllabusFacts } from "@/lib/syllabus";

export type DetailsReview = CourseRun & {
  subject: string;
  number: string;
  term: string | null;
  quality?: number | null;
  difficulty: number;
  hours: number;
  major: boolean;
  attendance: Attendance;
  again: boolean;
  course_tags?: string[];
  tags: string[];
  comment: string;
  syllabus?: SyllabusFacts | null;
};

export default function ReviewDetails({
  r,
  title = null,
  profName = null,
  grade = null,
  children,
}: {
  r: DetailsReview;
  /** the course's title, when the page has it */
  title?: string | null;
  profName?: string | null;
  /** the student's own grade, on their draft only */
  grade?: string | null;
  /** what goes under the comment: Report and Ask for removal, or Edit */
  children?: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  // the contents exist only while it's open, so a closed view doesn't repeat the card's text in the page
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open && ref.current && !ref.current.open) ref.current.showModal();
  }, [open]);
  const code = `${r.subject} ${r.number}`;
  const facts = r.syllabus ? [r.syllabus.weights.map(weightLabel).join(", "), ...factLines(r.syllabus)].filter(Boolean) : [];
  return (
    <>
      <button type="button" className="text-sm font-semibold text-action underline hover:text-action-dark" onClick={() => setOpen(true)} aria-haspopup="dialog">
        Details
      </button>
      <dialog
        ref={ref}
        aria-labelledby={heading}
        className="m-0 h-full max-h-none w-full max-w-none overflow-y-auto bg-white p-5 text-ink backdrop:bg-black/45 sm:m-auto sm:h-auto sm:max-h-[90vh] sm:max-w-xl sm:rounded-lg"
        onClick={(e) => e.target === ref.current && ref.current.close()}
        onClose={() => setOpen(false)}
        data-testid="review-details"
      >
        {open && (
          <>
            <button
              type="button"
              className="absolute top-3 right-3 inline-flex size-9 items-center justify-center rounded text-muted hover:text-ink"
              aria-label="Close"
              onClick={() => ref.current?.close()}
            >
              <Icon name="x" />
            </button>
            <h2 id={heading} className="mr-10 font-display text-xl font-bold text-heading">
              {title ?? code}
            </h2>
            <p className="text-sm text-muted">
              {title ? `${code} · ` : ""}
              {r.term ? termLabel(r.term) : "Term not given"}
            </p>
            {profName && <p className="mt-1 font-semibold">{profName}</p>}
            <div className="mt-2 space-y-1">
              <TagChips tags={sortCourseTags(r.course_tags ?? [])} label="The course" />
              <TagChips tags={sortTags(r.tags)} label="The professor" />
            </div>
            <div className="mt-3">
              <ReviewBars r={r} />
            </div>
            <div className="mt-2">
              <ReviewSummary r={r} />
            </div>

            <h3 className="mt-4 text-xs font-bold tracking-wider text-muted uppercase">Course details</h3>
            <dl className="mt-1 grid grid-cols-1 gap-x-5 gap-y-2 sm:grid-cols-2" data-testid="review-details-grid">
              {courseDetails(r).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-sm text-muted">{k}</dt>
                  <dd className="font-semibold">{v}</dd>
                </div>
              ))}
              {grade && (
                <div>
                  <dt className="text-sm text-muted">Your grade</dt>
                  <dd className="font-semibold">
                    {grade} <span className="text-sm font-normal text-muted">(only you see this)</span>
                  </dd>
                </div>
              )}
            </dl>

            {facts.length > 0 && (
              <>
                <h3 className="mt-4 text-xs font-bold tracking-wider text-muted uppercase">From the syllabus</h3>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
                  {facts.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </>
            )}

            {r.comment && (
              <>
                <h3 className="mt-4 text-xs font-bold tracking-wider text-muted uppercase">Review</h3>
                <p className="mt-1 whitespace-pre-line">{r.comment}</p>
              </>
            )}
            {children && (
              // a button in here (Edit) closes the view first, so the form it opens isn't behind it
              <div
                className="mt-4 flex flex-wrap items-start gap-x-4 border-t border-line pt-3"
                onClickCapture={(e) => (e.target as HTMLElement).closest("button") && ref.current?.close()}
              >
                {children}
              </div>
            )}
          </>
        )}
      </dialog>
    </>
  );
}
