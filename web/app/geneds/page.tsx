import type { Metadata } from "next";
import GenedFinder from "@/components/GenedFinder";
import Info from "@/components/ui/Info";
import { getMeta, getSummer, getWinter } from "@/lib/data";
import { fmtDate, termLabel, termRange } from "@/lib/format";
import { openTerms } from "@/lib/terms";

export const metadata: Metadata = { title: "Gen-ed finder" };

export default function GenedsPage() {
  const meta = getMeta();
  if (!meta) return <p>No data has been built yet.</p>;
  const next = meta.terms[meta.next_term];
  const summer = getSummer()?.data ?? null;
  const winter = getWinter()?.data ?? null;
  const showWinter = winter?.upcoming ? winter : null;
  return (
    <div>
      <h1 className="font-display text-2xl font-bold text-heading">Gen-ed finder</h1>
      <p className="mt-2 mb-6 inline-flex flex-wrap items-center">
        Gen-eds for {termLabel(meta.next_term)} that count for every category you pick, ranked by the best pick score. Only courses with an open section show until you turn that off.
        {summer ? ` Pick ${summer.label} for classes you can take over the summer, online or on campus.` : ""}
        {showWinter ? ` Pick ${showWinter.label} for winter session classes, between fall and spring.` : ""}
        <Info label="Where the gen-ed data comes from">
          Gen-ed codes from the UIUC gen-ed list (as of {fmtDate(meta.geneds_snapshot)}) and Course Explorer. GPA is the recent average over{" "}
          {termRange(meta.gpa.recent[0], meta.gpa.recent[meta.gpa.recent.length - 1])} from the UIUC GPA dataset. Sections from the{" "}
          {termLabel(meta.next_term)} schedule as of {fmtDate(next?.checked_at)}. Summer classes come from Course Explorer&apos;s summer schedules, through Wade
          Fagen-Ulmschneider&apos;s course-catalog mirror (the newest summer, and the two before it for &quot;Summers&quot;); independent study, internships,
          research and study abroad aren&apos;t listed. Winter session classes come from Course Explorer&apos;s schedule for the coming winter, and the
          mirror for the two winters before it.
        </Info>
      </p>
      <GenedFinder nextTerm={meta.next_term} openTerms={openTerms(meta)} summerTerm={summer?.term ?? null} winterTerm={showWinter?.term ?? null} rmpAvailable={!meta.rmp_status.startsWith("unavailable")} priors={meta.score_priors ?? null} />
    </div>
  );
}
