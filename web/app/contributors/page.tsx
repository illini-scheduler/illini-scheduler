import type { Metadata } from "next";
import FrameGuard from "@/components/FrameGuard";
import TeamDashboard from "@/components/TeamDashboard";
import { getMeta, getStatus } from "@/lib/data";
import pkg from "../../package.json";

export const metadata: Metadata = {
  title: "Contributors",
  description: "The backend at a glance, for Illini Scheduler's contributors.",
  robots: { index: false, follow: false },
};

/** The contributors' page (D127): for contributors signed in with their Illinois account. */
export default function ContributorsPage() {
  return (
    <div className="max-w-4xl">
      <h1 className="font-display text-2xl font-bold text-heading">Contributors</h1>
      <p className="mt-1 mb-4 max-w-prose">The backend in one place: status, health, course data, reviews, workflows, open work and links.</p>
      <FrameGuard>
        <TeamDashboard status={getStatus()} meta={getMeta()} siteVersion={pkg.version} />
      </FrameGuard>
    </div>
  );
}
