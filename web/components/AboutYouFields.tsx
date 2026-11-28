"use client";
// Level and class standing (#80), in one place for the degree checklist's step 1 and the schedule builder's About you
// (#243). Both read and write the same saved value (lib/useAboutYou.ts), so setting it on either page sets it on both.
import type { Level, Standing } from "@/lib/restrictions";
import { termLabel } from "@/lib/format";

export default function AboutYouFields({
  about,
  setAbout,
  term,
}: {
  about: { level: Level | ""; standing: Standing | "" };
  setAbout: (k: "level" | "standing", v: string) => void;
  /** the term the standing is for (next term) */
  term: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="block">
        <span className="text-sm font-semibold text-heading">You are</span>
        <select className="mt-1 block w-full rounded border border-line bg-white px-2 py-1.5" value={about.level} onChange={(e) => setAbout("level", e.target.value)} aria-label="Student level">
          <option value="">Not set</option>
          <option value="undergrad">An undergraduate</option>
          <option value="graduate">A graduate student</option>
          <option value="professional">In a professional program</option>
        </select>
      </label>
      <label className="block">
        <span className="text-sm font-semibold text-heading">Class standing in {termLabel(term)}</span>
        <select className="mt-1 block w-full rounded border border-line bg-white px-2 py-1.5" value={about.standing} onChange={(e) => setAbout("standing", e.target.value)} aria-label="Class standing">
          <option value="">Not set</option>
          <option value="freshman">Freshman</option>
          <option value="sophomore">Sophomore</option>
          <option value="junior">Junior</option>
          <option value="senior">Senior</option>
          <option value="graduate">Graduate</option>
        </select>
      </label>
    </div>
  );
}
