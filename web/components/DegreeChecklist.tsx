"use client";
import type { DegreeIndex } from "@/lib/degree";
import type { ScorePriors } from "@/lib/score";
import { PrereqMe } from "./Prereq";
import { LeftStep } from "./degree/LeftStep";
import { PlanBox } from "./degree/PlanBox";
import { ProgramStep } from "./degree/ProgramStep";
import { SharedBanner } from "./degree/SharedBanner";
import { TakenStep } from "./degree/TakenStep";
import { useChecklist } from "./degree/useChecklist";

/** The degree checklist (#511): its state is in degree/useChecklist.tsx, each step in degree/. */
export default function DegreeChecklist(props: { programs: DegreeIndex; meta: { next_term: string; score_priors: ScorePriors | null } }) {
  const c = useChecklist(props);
  const { ready, me } = c;
  if (!ready) return <div className="min-h-screen" aria-busy="true" />;
  return (
    <PrereqMe.Provider value={me}>
    <div className="space-y-8">
      <SharedBanner c={c} />

      <ProgramStep c={c} />


      <TakenStep c={c} />


      <LeftStep c={c} />


      <PlanBox c={c} />
    </div>
    </PrereqMe.Provider>
  );
}
