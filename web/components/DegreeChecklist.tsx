"use client";
import type { DegreeIndex } from "@/lib/degree";
import { writeMine } from "@/lib/mycourses";
import type { ScorePriors } from "@/lib/score";
import { PrereqMe } from "./Prereq";
import { LeftStep } from "./degree/LeftStep";
import { PlanBox } from "./degree/PlanBox";
import { ProgramStep } from "./degree/ProgramStep";
import { TakenStep } from "./degree/TakenStep";
import { useChecklist } from "./degree/useChecklist";

/** The degree checklist (#511): its state is in degree/useChecklist.tsx, each step in degree/. */
export default function DegreeChecklist(props: { programs: DegreeIndex; meta: { next_term: string; score_priors: ScorePriors | null } }) {
  const c = useChecklist(props);
  const { st, setSt, shared, setShared, ready, me } = c;
  if (!ready) return <div className="min-h-screen" aria-busy="true" />;
  return (
    <PrereqMe.Provider value={me}>
    <div className="space-y-8">
      {shared && (
        <div className="rounded bg-panel p-4" role="status">
          You opened a shared checklist. Your own list ({shared.courses.length} course{shared.courses.length === 1 ? "" : "s"}
          {shared.ap.length ? `, ${shared.ap.length} AP exam${shared.ap.length === 1 ? "" : "s"}` : ""}
          {shared.ib.length ? `, ${shared.ib.length} IB exam${shared.ib.length === 1 ? "" : "s"}` : ""}) is untouched.
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded bg-action px-3 py-1.5 font-semibold text-white hover:bg-action-dark"
              onClick={() => {
                writeMine(st);
                setShared(null);
              }}
            >
              Use this list
            </button>
            <button
              type="button"
              className="rounded border border-action bg-white px-3 py-1.5 font-semibold text-action hover:bg-action-tint"
              onClick={() => {
                setSt(shared);
                setShared(null);
              }}
            >
              Back to my list
            </button>
          </div>
        </div>
      )}

      <ProgramStep c={c} />


      <TakenStep c={c} />


      <LeftStep c={c} />


      <PlanBox c={c} />
    </div>
    </PrereqMe.Provider>
  );
}
