"use client";
import { useMemo } from "react";
import { reviewStats } from "@/lib/reviews";
import { scoreOf, type ScoreInput, type ScorePriors } from "@/lib/score";
import { profDomId } from "@/lib/sections";
import { useWeights } from "@/lib/weights";
import { usePublicReviews } from "../ReviewsHome";
import Info from "../ui/Info";
import ScoreBreakdown from "./ScoreBreakdown";

/**
 * "Best pick" professor for the course header. The server passes each professor's score inputs (small), and the
 * score is recomputed here so the student's own weights and this site's reviews apply.
 */
export default function BestPick({ course, candidates, priors, termLabel }: { course: [string, string]; candidates: { key: string; name: string; input: ScoreInput }[]; priors: ScorePriors; termLabel: string }) {
  const w = useWeights();
  // This site's reviews are read in the browser and added here, so the header agrees with the professor rows.
  const ours = usePublicReviews(course[0], course[1]);
  const stats = useMemo(() => reviewStats(ours), [ours]);
  const ranked = candidates.map((c) => ({ ...c, r: scoreOf({ ...c.input, reviews: stats.byProf[c.key] ?? null, courseHours: stats.courseHours }, priors, w) })).sort((a, b) => (b.r.score ?? -1) - (a.r.score ?? -1));
  const best = ranked[0];
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">Best pick, {termLabel}</dt>
      <dd className="mt-0.5">
        {best && best.r.score !== null ? (
          <>
            {/* the name, then the score on its own line, like the other two blocks' second lines (ui/Stat.tsx) */}
            <span className="flex min-h-6 items-center">
              <a href={`#${profDomId(best.key)}`} className="font-display text-xl font-semibold text-heading hover:underline">
                {best.name}
              </a>
            </span>
            <span className="flex text-sm text-muted">
              <Info label={`Score ${best.r.score}: how ${best.name}'s score is worked out`} trigger={<span className="tnum">score {best.r.score}</span>}>
                <ScoreBreakdown result={best.r} />
                {ranked.length > 1 && <span className="mt-2 block">Next: {ranked.slice(1, 3).map((c) => `${c.name} (${c.r.score ?? "–"})`).join(", ")}.</span>}
              </Info>
            </span>
          </>
        ) : (
          <span className="text-lg text-muted">No professor listed yet</span>
        )}
      </dd>
    </div>
  );
}
