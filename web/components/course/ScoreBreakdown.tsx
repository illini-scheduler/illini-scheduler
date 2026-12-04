import type { ScoreResult } from "@/lib/score";

/** The parts behind a "best pick" score: each part's 0–100 value, its share of the total, and what went into it. */
export default function ScoreBreakdown({ result }: { result: ScoreResult }) {
  const used = result.parts.filter((p) => p.weight > 0);
  return (
    <span className="block">
      <span className="block font-semibold">Score {result.score ?? "–"} of 100</span>
      <span className="mt-1 block">
        Easiness from official grades, likeability from teaching awards and this site&apos;s reviews, experience and workload, and how steady the
        professor&apos;s grades are. Reviews count more as there are more of them: the most from 20 on. A significant fall in the professor&apos;s grades
        takes points off.
      </span>
      <span className="mt-2 block space-y-2">
        {used.map((p) => (
          <span key={p.key} className="block tnum">
            <span className="flex justify-between gap-3 font-semibold">
              <span>{p.label}</span>
              <span className="whitespace-nowrap">
                {Math.round(p.value * 100)} × {Math.round(p.weight * 100)}%
              </span>
            </span>
            {p.lines.map((l) => (
              <span key={l} className="block">
                {l}
              </span>
            ))}
          </span>
        ))}
      </span>
      {result.penalty && (
        <span className="mt-2 block tnum">
          <span className="flex justify-between gap-3 font-semibold">
            <span>Trend</span>
            <span className="whitespace-nowrap">−{Math.round(result.penalty.points)}</span>
          </span>
          {result.penalty.lines.map((l) => (
            <span key={l} className="block">
              {l}
            </span>
          ))}
        </span>
      )}
      {result.missing.length > 0 && <span className="mt-2 block">Left out: {result.missing.join("; ")}.</span>}
    </span>
  );
}
