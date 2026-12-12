"use client";
import FourYearPlan from "../FourYearPlan";
import Expandable from "../ui/Expandable";
import { titleIn } from "./MyCourses";
import type { Check } from "./useChecklist";

export function PlanBox({ c }: { c: Check }) {
  const { meta, st, index, update, allCourses, deg, patterns, lookup, planning } = c;
  return (
        <section aria-label="Plan by term" className="rounded border border-line p-4 sm:p-5" data-testid="plan-box">
          {/* closed until there's a plan, so the first view is the three steps (#243) */}
          <Expandable summary={<span className="font-display text-xl font-bold text-heading">Plan by term</span>} defaultOpen={planning} buttonClassName="text-left">
              <FourYearPlan
                st={st}
                update={update}
                nextTerm={meta.next_term}
                mine={allCourses}
                lookup={lookup}
                titleOf={(code) => titleIn(deg, index, code)}
                patternOf={(code) => patterns.get(code)}
                preOf={(code) => deg?.courses[code]?.pre}
                totalHours={deg?.total_hours ?? null}
              />
          </Expandable>
        </section>
  );
}
