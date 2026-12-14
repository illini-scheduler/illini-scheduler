import { termLabel } from "@/lib/format";
import { factLines, syllabusHref, type SyllabusSummary } from "@/lib/syllabus";

/** Shades for the grade split's bar, in order; they repeat past 6 parts, and each part is named in the list below. */
const SHADES = ["bg-action", "bg-up", "bg-heading", "bg-down", "bg-muted", "bg-action/50"];

/**
 * What students reported from a professor's syllabus for this course (#529, D162): the grade split as a bar with its
 * parts listed, then one line for each other answer. Only approved facts reach the page (public.course_reviews).
 */
export default function SyllabusFacts({ sum, testId = "syllabus-facts" }: { sum: SyllabusSummary; testId?: string }) {
  const lines = factLines(sum.facts);
  const link = syllabusHref(sum.link);
  return (
    <div data-testid={testId}>
      {sum.weights.length > 0 && (
        <>
          <div className="mt-1 flex h-3 max-w-sm overflow-hidden rounded" aria-hidden="true">
            {sum.weights.map((w, i) => (
              <span key={w.part} className={SHADES[i % SHADES.length]} style={{ width: `${w.pct}%` }} />
            ))}
          </div>
          <ul className="mt-1 flex flex-wrap gap-x-3 text-sm tnum" aria-label="How the grade is split">
            {sum.weights.map((w, i) => (
              <li key={w.part} className="inline-flex items-center gap-1">
                <span className={`inline-block size-2.5 rounded-sm ${SHADES[i % SHADES.length]}`} aria-hidden="true" />
                {w.part} {w.pct}%{w.drop ? `, lowest ${w.drop} dropped` : ""}
              </li>
            ))}
          </ul>
        </>
      )}
      {lines.length > 0 && <p className="mt-1 text-sm">{lines.join(". ")}.</p>}
      <p className="mt-1 text-sm text-muted">
        From {sum.students} student{sum.students === 1 ? "" : "s"}, {termLabel(sum.term)}
        {sum.weights.length > 0 && sum.weightsCount < sum.students ? `; ${sum.weightsCount} gave this split` : ""}. What students report, not the syllabus
        itself.
        {link && (
          <>
            {" "}
            <a className="font-semibold text-action underline" href={link} rel="noopener noreferrer nofollow" target="_blank">
              Syllabus
            </a>
          </>
        )}
      </p>
    </div>
  );
}
