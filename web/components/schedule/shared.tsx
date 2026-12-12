"use client";
import { useId } from "react";
import { daysStr, fmtTime } from "@/lib/format";
import { loadData } from "@/lib/load";
import type { Deleted, Plan } from "@/lib/plans";
import { prefsToParams, timeRulesSummary } from "@/lib/prefs";
import type { AboutYou } from "@/lib/restrictions";
import { LUNCH, type Prefs, type Schedule } from "@/lib/schedule";
import type { ScorePriors } from "@/lib/score";
import { type ExportedTermDates } from "@/lib/terms";
import type { Course, Section } from "@/lib/types";
import Icon from "../ui/Icon";

export type MetaLite = {
  next_term: string;
  current_term: string;
  open_terms?: string[];
  rmpAvailable: boolean;
  rmpPrior?: number | null;
  scorePriors?: ScorePriors | null;
  termDates?: Record<string, ExportedTermDates> | null;
};
export type W = keyof Prefs["weights"];

export const COMPONENT_NAMES: Record<string, string> = { primary: "Lecture", DIS: "Discussion", LAB: "Lab", LBD: "Lab-discussion", Q: "Quiz", OD: "Online discussion", OLB: "Online lab", PR: "Practice" };
export const WEEKDAYS: [number, string, string][] = [
  [1, "M", "Monday"],
  [2, "T", "Tuesday"],
  [4, "W", "Wednesday"],
  [8, "R", "Thursday"],
  [16, "F", "Friday"],
];
export const LEVEL = ["Off", "Low", "Medium", "High"];
const range = (from: number, to: number, step = 30) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
export const START_TIMES = range(420, 720); // 7:00am - 12:00pm
export const END_TIMES = range(720, 1320); // 12:00pm - 10:00pm
export const SOFT_EARLY = range(480, 720, 60); // 8am - 12pm
export const SOFT_LATE = range(900, 1260, 60); // 3pm - 9pm
export const LUNCH_FROM = range(600, 810); // 10:00am - 1:30pm
export const LUNCH_TO = range(720, 930); // 12:00pm - 3:30pm
export const LUNCH_LENGTHS = [30, 45, 60, 75, 90];

export const loadCourse = (s: string, n: string): Promise<Course> => loadData<Course>(`course/${s}/${n}.json`);

export function parseHHMM(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function sectionLabel(s: Section): string {
  const t = s.meetings.map((m) => (m.s === null ? "no set time" : `${daysStr(m.d)} ${fmtTime(m.s)}`)).join(", ");
  return `${s.code} ${s.type}, ${t}, CRN ${s.crn}${s.special ? ", special" : ""}`;
}

/** A share link that opened as a new plan (a banner), or as one of yours, or a delete to undo (toasts). */
export type Notice = { kind: "created"; name: string; id: string; from: Plan } | { kind: "switched"; name: string } | { kind: "deleted"; deleted: Deleted };

// the shared-link banner and its two buttons (#240)
export const BANNER = "rounded bg-panel p-3";
export const BTN_MAIN = "rounded bg-action px-3 py-1.5 font-semibold text-white hover:bg-action-dark";
export const BTN_SECOND = "rounded border border-action bg-white px-3 py-1.5 font-semibold text-action hover:bg-action-tint";

/** The rules as their share-link parameters ("" for the defaults). */
export function prefsParams(p: Prefs): string {
  const u = new URLSearchParams();
  prefsToParams(p, u);
  return u.toString();
}

export function fmtHours(min: number): string {
  if (!min) return "none";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}

/** The options of a select plus its current value (a shared link can carry a time between the listed steps). */
export const withCurrent = (opts: number[], cur: number) => (opts.includes(cur) ? opts : [...opts, cur].sort((a, b) => a - b));

/** A schedule's sections as one string, to find the same schedule again after the list changes. */
export const crnKey = (s: Schedule) => s.bundles.flatMap((b) => b.crns).sort().join(",");

const lunchIsDefault = (p: Prefs) => p.lunchFrom === LUNCH.from && p.lunchTo === LUNCH.to && p.lunchMin === LUNCH.min;

/** "Junior, undergraduate, Computer Science, BS" for the collapsed About you panel. */
export function aboutSummary(me: AboutYou): string {
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const level = me.level === "undergrad" ? "undergraduate" : me.level;
  return [me.standing ? cap(me.standing) : "", me.standing === "graduate" ? "" : level, me.program?.name ?? ""].filter(Boolean).join(", ");
}

/** Plain-words list of the must-haves that are on, for a collapsed panel. */
export function mustSummary(p: Prefs): string[] {
  const out = timeRulesSummary(p);
  if (p.lunch) out.push(lunchIsDefault(p) ? "lunch break" : `${p.lunchMin}-minute lunch ${fmtTime(p.lunchFrom)}–${fmtTime(p.lunchTo)}`);
  if (p.noRushedWalks) out.push("no rushed walks");
  if (p.includeSpecial) out.push("special sections allowed");
  if (!p.eligibleOnly) out.push("restricted sections allowed");
  if (p.blocked.length) out.push(`${p.blocked.length} blocked time${p.blocked.length > 1 ? "s" : ""}`);
  return out;
}

/** A titled block of the left column that folds away; the summary says what's inside while it's folded. */
export function Panel({ title, summary, open, onToggle, children, testId }: { title: string; summary?: string; open: boolean; onToggle: () => void; children: React.ReactNode; testId?: string }) {
  const id = useId();
  return (
    <section className="border-t-4 border-navy pt-3" data-testid={testId}>
      <h2 className="font-display text-xl font-bold text-heading">
        <button type="button" className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={open} aria-controls={id} onClick={onToggle}>
          {title}
          <Icon name="chevronDown" className={`size-5 text-action transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
        </button>
      </h2>
      {!open && summary && <p className="mt-1 text-sm text-muted">{summary}</p>}
      <div id={id} hidden={!open} className="mt-3 space-y-4">
        {children}
      </div>
    </section>
  );
}
