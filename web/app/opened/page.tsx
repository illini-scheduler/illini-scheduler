import type { Metadata } from "next";
import Link from "next/link";
import { getMeta } from "@/lib/data";
import { termLabel } from "@/lib/format";

export const metadata: Metadata = {
  title: "Just opened",
  description: "Illini Scheduler no longer tracks seats. Course Explorer can email you when a section opens.",
};

const LINK = "text-action underline hover:text-action-dark";

// Just opened came down on 2026-12-04 (#409, DECISIONS D114): Technology Services, who run Course Explorer, said an
// outside app may not stay in sync with the seat status of thousands of sections. The URL stays so old links land here.
// Check seats now (#410, D115) reads one course when a student asks, which they said is fine.
export default function OpenedPage() {
  const meta = getMeta();
  return (
    <div className="max-w-prose space-y-3" data-testid="opened-retired">
      <h1 className="font-display text-2xl font-bold text-heading">Just opened has been removed</h1>
      <p>
        Illini Scheduler no longer tracks seats. Technology Services, who run Course Explorer, asked outside apps not to keep checking the seat status of
        thousands of sections, so Just opened, the watch list and seat alerts are gone.
      </p>
      <p>
        To hear when a full section opens, ask{" "}
        <a className={LINK} href="https://courses.illinois.edu/" data-testid="opened-cis">
          Course Explorer
        </a>{" "}
        to email you when it goes from closed to open. It comes straight from the university, so nothing can tell you sooner.
      </p>
      <p>
        On a course page, Check seats now reads that course&apos;s Course Explorer page once and shows which sections are open, and each section links to its
        Course Explorer page. Self-Service shows exact seats and waitlists when you register.
      </p>
      <p>
        <Link className={LINK} href="/schedule/">
          Build your {meta ? termLabel(meta.next_term) : ""} schedule
        </Link>
      </p>
    </div>
  );
}
