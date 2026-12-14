import type { Metadata } from "next";
import PlanPage from "@/components/PlanPage";
import Info from "@/components/ui/Info";
import { getDegreeIndex, getMeta } from "@/lib/data";

export const metadata: Metadata = {
  title: "Four-year plan",
  description: "Lay out the courses you'll take each fall, winter, spring and summer until you graduate, and see the term each requirement gets finished in.",
};

export default function FourYearPlanPage() {
  const meta = getMeta();
  if (!meta) return <p>No data has been built yet.</p>;
  return (
    <div>
      <h1 className="font-display text-2xl font-bold text-heading">Four-year plan</h1>
      <p className="mt-2 mb-6 inline-flex max-w-3xl flex-wrap items-center">
        The courses you mean to take in each term until you graduate, year by year.
        <Info label="About this plan">
          Your plan stays in this browser (and in the link, if you share it, and in your account if you sign in). It&apos;s the same plan as the degree
          checklist&apos;s Plan by term box. Offering and prerequisite warnings come from past terms and the catalog: confirm with your advisor.
        </Info>
      </p>
      <PlanPage
        programs={getDegreeIndex()}
        meta={{
          next_term: meta.next_term,
          score_priors: meta.score_priors ?? null,
        }}
      />
    </div>
  );
}
