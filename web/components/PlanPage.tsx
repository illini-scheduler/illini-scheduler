"use client";
import Link from "next/link";
import type { DegreeIndex } from "@/lib/degree";
import { needText } from "@/lib/degree";
import { termLabel } from "@/lib/format";
import type { ScorePriors } from "@/lib/score";
import FourYearPlan from "./FourYearPlan";
import { titleIn } from "./degree/MyCourses";
import { SharedBanner } from "./degree/SharedBanner";
import { TakenPanel } from "./degree/TakenStep";
import { isFinished } from "./degree/shared";
import { useChecklist } from "./degree/useChecklist";

/**
 * The four-year plan page (#526): the four-year plan on its own page, with the courses the student has taken (the checklist's My courses, one list) and a
 * short list of the program's requirements and the term the plan finishes each one in. It shares the checklist's state
 * (degree/useChecklist.tsx), so My courses, AP credit and the program all count here too.
 */
export default function PlanPage(props: { programs: DegreeIndex; meta: { next_term: string; score_priors: ScorePriors | null } }) {
  const c = useChecklist(props);
  const { ready, meta, st, update, allCourses, lookup, deg, index, patterns, ev, finish, selectedMajor } = c;
  if (!ready) return <div className="min-h-screen" aria-busy="true" />;
  const left = ev?.results.filter((r) => !isFinished(r)) ?? [];
  return (
    <div className="space-y-8">
      <SharedBanner c={c} />
      <section aria-labelledby="taken-h" data-testid="plan-taken">
        <h2 id="taken-h" className="font-display text-xl font-bold text-heading">
          What you&apos;ve taken
        </h2>
        <p className="mt-1 mb-3 max-w-3xl text-sm text-muted">The same list as on the degree checklist: add a course here and it counts there too.</p>
        <TakenPanel c={c} />
      </section>

      <section aria-label="Plan by term" data-testid="plan-page">
        <FourYearPlan
          st={st}
          update={update}
          nextTerm={meta.next_term}
          mine={allCourses}
          lookup={lookup}
          titleOf={(code) => titleIn(deg, index, code) || (index ? "" : null)}
          patternOf={(code) => patterns.get(code)}
          preOf={(code) => deg?.courses[code]?.pre}
          totalHours={deg?.total_hours ?? null}
          intro={
            <p className="max-w-3xl">
              Pick your expected graduation, then put courses into each term: type a code in a term, drag a course between terms, or use Add to plan on a course
              page, in the{" "}
              <Link href="/degree/" className="text-action underline hover:text-action-dark">
                degree checklist
              </Link>{" "}
              or in the{" "}
              <Link href="/schedule/" className="text-action underline hover:text-action-dark">
                schedule builder
              </Link>
              . Courses in My courses count as already done.
            </p>
          }
        />
      </section>

      <section aria-label="Requirements" className="rounded border border-line p-4 sm:p-5" data-testid="plan-requirements">
        <h2 className="font-display text-xl font-bold text-heading">Requirements</h2>
        {!deg ? (
          <p className="mt-2">
            <Link href="/degree/" className="text-action underline hover:text-action-dark">
              Pick your program on the degree checklist
            </Link>{" "}
            to see which term your plan finishes each requirement in.
          </p>
        ) : left.length === 0 ? (
          <p className="mt-2">Every requirement of {selectedMajor?.program ?? "your program"} is met by My courses.</p>
        ) : (
          <>
            <p className="mt-2 text-sm text-muted">
              {selectedMajor?.program ?? "Your program"}: what&apos;s left after My courses, and the term your plan finishes it in.{" "}
              <Link href="/degree/" className="text-action underline hover:text-action-dark">
                Open the degree checklist
              </Link>{" "}
              for the courses that count.
            </p>
            <ul className="mt-3 divide-y divide-line">
              {left.map((r) => {
                const at = finish?.get(r.group.id);
                return (
                  <li
                    key={r.group.id}
                    className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2"
                    data-testid="plan-requirement"
                    data-finish={at ?? ""}
                  >
                    <span>
                      <span className="font-semibold text-heading">{r.group.name}</span> <span className="text-sm text-muted">{needText(r)}</span>
                    </span>
                    <span className="text-sm">{at === "now" ? "Met by My courses" : at ? `Finished in ${termLabel(at)}` : "Not finished in your plan"}</span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
