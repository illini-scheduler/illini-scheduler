import type { Metadata } from "next";
import Link from "next/link";
import FrameGuard from "@/components/FrameGuard";
import YourData from "@/components/YourData";

export const metadata: Metadata = {
  title: "Your data",
  description: "See everything Illini Scheduler holds about you, in this browser and on its review server, exactly as stored, and delete any of it.",
};

/** Your data (#377, #379): what the site holds about a student, as stored, with a Delete for each. */
export default function YourDataPage() {
  return (
    <div className="space-y-8">
      <header>
        <h1 className="font-display text-2xl font-bold text-heading">Your data</h1>
        <p className="mt-2 max-w-prose">
          Everything Illini Scheduler holds about you is in two places: this browser, and, if you posted or reported a review, the review
          database. This page shows both exactly as they&apos;re stored, so you can check for yourself that your reviews don&apos;t carry your
          name or address, and deletes any of it. The{" "}
          <Link className="text-action underline hover:text-action-dark" href="/privacy/">
            privacy page
          </Link>{" "}
          says why each thing is kept.
        </p>
      </header>
      <FrameGuard>
        <YourData />
      </FrameGuard>
    </div>
  );
}
