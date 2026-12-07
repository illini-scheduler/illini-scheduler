// "Ask your AI" (#103): a short plain-text summary of a schedule, with a starter question, for the
// student to paste into any AI app. The site sends nothing; the student sees exactly this text before copying it.
import { daysStr, fmtTime, termLabel } from "./format";
import type { Schedule } from "./schedule";
import type { Course, Section } from "./types";

const times = (s: Section) => s.meetings.map((m) => (m.s === null ? "no set time" : `${daysStr(m.d)} ${fmtTime(m.s)}-${fmtTime(m.e)}`)).join("; ");

function rmpLine(course: Course, key: string): string {
  const r = course.instructors[key]?.rmp;
  return r && r.rating !== null ? `, Rate My Professors ${r.rating.toFixed(1)}/5 from ${r.num_ratings} ratings` : "";
}

/** A built schedule, with the student's must-haves, for an AI app. */
export function scheduleSummary(schedule: Schedule, term: string, mustHaves: string[], courses: Record<string, Course | undefined>): string {
  const lines = [`My ${termLabel(term)} schedule at the University of Illinois Urbana-Champaign:`];
  for (const b of schedule.bundles)
    for (const s of b.sections) {
      const c = courses[b.course];
      const who = s.instructors.map((k) => `${c?.instructors[k]?.name ?? k}${c ? rmpLine(c, k) : ""}`).join("; ") || "instructor TBA";
      lines.push(`- ${b.course} ${s.code} ${s.type} (CRN ${s.crn}): ${times(s)}, ${who}`);
    }
  const st = schedule.stats;
  const facts = [
    st.expectedGpa !== null ? `expected GPA ${st.expectedGpa.toFixed(2)}` : "",
    st.daysOff.length ? `${st.daysOff.join(", ")} off` : "",
    st.walks.length ? `${st.walks.length} rushed walk${st.walks.length > 1 ? "s" : ""} between classes` : "",
  ].filter(Boolean);
  if (facts.length) lines.push(`${facts.join(", ")}.`);
  if (mustHaves.length) lines.push(`My must-haves: ${mustHaves.join(", ")}.`);
  lines.push("From Illini Scheduler; check Course Explorer before registering.");
  lines.push("", "Question: Does this schedule look manageable? What would you change, and what should I watch out for?");
  return lines.join("\n");
}
