"use client";
import Link from "next/link";
import { useState } from "react";
import type { Course } from "@/lib/types";
import { PublicCard, ReturnedReport, usePublicReviews } from "../ReviewsHome";

/**
 * Students' reviews of this course, posted on the Reviews page (#132, D101), with professor names from the course file.
 * Each can be reported here; signing in to report comes back to this page and asks to confirm (#383).
 */
export default function StudentReviews({ course }: { course: Course }) {
  const list = usePublicReviews(course.subject, course.number);
  const [all, setAll] = useState(false);
  const code = `${course.subject}${course.number}`;
  const shown = all ? (list ?? []) : (list ?? []).slice(0, 4);
  return (
    <div className="mt-6 max-w-3xl" data-testid="student-reviews">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-semibold text-heading">Student reviews{list?.length ? ` (${list.length})` : ""}</h3>
        <span className="flex gap-3 text-sm">
          <Link href={`/reviews/?write=1&course=${code}`} className="font-semibold text-action underline">
            Write a review
          </Link>
          {!!list?.length && (
            <Link href={`/reviews/?course=${code}`} className="font-semibold text-action underline">
              By professor
            </Link>
          )}
        </span>
      </div>
      <div className="mt-2">
        <ReturnedReport />
      </div>
      {list === undefined ? (
        <p className="text-sm text-muted">Loading reviews...</p>
      ) : list === null ? (
        <p className="text-sm text-muted">Reviews couldn&apos;t be loaded right now.</p>
      ) : !list.length ? (
        <p className="text-sm text-muted">No reviews of {course.subject} {course.number} yet. Took it? Write the first one.</p>
      ) : (
        <>
          <ul className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
            {shown.map((r) => (
              <PublicCard key={r.id} r={r} profName={r.professor ? (course.instructors[r.professor]?.name ?? null) : null} />
            ))}
          </ul>
          {list.length > 4 && (
            <button type="button" className="mt-2 font-semibold text-action hover:underline" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? "Show fewer reviews" : `Show all ${list.length} reviews`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
