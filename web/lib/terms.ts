// Instruction dates for the .ics export and the AI apps, from the Office of the Registrar's academic calendar for each
// term (`source`, read on `read_on`). `breaks` are days with no classes inside the term: all-campus holidays and breaks,
// from the same page. The nightly build reads the calendar itself and exports it as meta.json `term_dates` (D131), so a
// new term needs nothing here: termDates() takes the export first, then the hand copies below, then estimateTermDates()
// from the usual pattern with `estimated: true`, which the builder and the exported events say.

import { termOrder } from "./format";
import type { Meta } from "./types";

export type TermDates = {
  start: string; // first day of instruction (POT 1 and POT A)
  end: string; // last day of instruction (POT 1 and POT B)
  aEnd: string; // last day of POT A (first 8 weeks)
  bStart: string; // first day of POT B (second 8 weeks)
  breaks: [string, string, string][]; // [first day, last day, name]
  /** summer and winter: each part of term's first and last day (meta.json term_dates.<term>.parts) */
  parts?: Record<string, [string, string]>;
  source: string;
  read_on: string;
  estimated?: boolean;
};

export const TERM_DATES: Record<string, TermDates> = {
  "2026-fa": {
    start: "2026-08-24",
    end: "2026-12-09",
    aEnd: "2026-10-16",
    bStart: "2026-10-19",
    breaks: [
      ["2026-09-07", "2026-09-07", "Labor Day"],
      ["2026-11-21", "2026-11-29", "Fall Break"],
    ],
    source: "https://registrar.illinois.edu/fall-2026-academic-calendar/",
    read_on: "2026-11-17",
  },
  "2027-sp": {
    start: "2027-01-19", // Martin Luther King Jr. Day (Jan 18) is the day before
    end: "2027-05-05",
    aEnd: "2027-03-12",
    bStart: "2027-03-22", // POT B starts after Spring Break
    breaks: [["2027-03-13", "2027-03-21", "Spring Break"]],
    source: "https://registrar.illinois.edu/faculty-staff/calendars/academic-calendars/academic-calendars-archive/spring-academic-calendar-27/",
    read_on: "2026-11-17",
  },
};

/** meta.json `term_dates.<term>`, as the data repository's pipeline/registrar.py exports it (docs/API.md). */
export type ExportedTermDates = {
  start: string;
  end: string;
  /** fall and spring only */
  a_end?: string;
  b_start?: string;
  /** summer and winter only: part of term code -> [first day, last day] */
  parts?: Record<string, [string, string]>;
  breaks: [string, string, string][];
  source: string;
  read_on: string;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
const plus = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
/** The `nth` (1-based) `weekday` (0 = Sunday) of a month. */
const nthWeekday = (y: number, m: number, weekday: number, nth: number) => {
  const first = day(y, m, 1);
  return plus(first, ((weekday - first.getUTCDay() + 7) % 7) + 7 * (nth - 1));
};

/**
 * A fall or spring term's dates from the pattern every recent Registrar calendar follows (Fall 2024 to Spring 2027),
 * marked `estimated` (D131). Fall: instruction starts the Monday from August 22 to 28, POT A ends 53 days later, POT B
 * starts after 56, the last day is 107 days after the start; Labor Day, and Fall Break from the Saturday before
 * Thanksgiving to the Sunday after. Spring: the Tuesday after Martin Luther King Jr. Day; POT A ends 52 days later,
 * Spring Break is the 9 days after it, POT B starts the Monday after, and the last day is 106 days after the start.
 * Null for summer and winter, whose parts of term vary by course.
 */
export function estimateTermDates(term: string): TermDates | null {
  const [y, s] = [Number(term.slice(0, 4)), term.slice(5)];
  if (!Number.isInteger(y) || (s !== "fa" && s !== "sp")) return null;
  const est = { source: "https://registrar.illinois.edu/academic-calendars/", read_on: "", estimated: true };
  if (s === "fa") {
    const start = plus(day(y, 8, 22), (1 - day(y, 8, 22).getUTCDay() + 7) % 7);
    const labor = nthWeekday(y, 9, 1, 1);
    const thanksgiving = nthWeekday(y, 11, 4, 4);
    return {
      start: iso(start),
      end: iso(plus(start, 107)),
      aEnd: iso(plus(start, 53)),
      bStart: iso(plus(start, 56)),
      breaks: [
        [iso(labor), iso(labor), "Labor Day"],
        [iso(plus(thanksgiving, -5)), iso(plus(thanksgiving, 3)), "Fall Break"],
      ],
      ...est,
    };
  }
  const start = plus(nthWeekday(y, 1, 1, 3), 1);
  const aEnd = plus(start, 52);
  return {
    start: iso(start),
    end: iso(plus(start, 106)),
    aEnd: iso(aEnd),
    bStart: iso(plus(aEnd, 10)),
    breaks: [[iso(plus(aEnd, 1)), iso(plus(aEnd, 9)), "Spring Break"]],
    ...est,
  };
}

/** A term's instruction dates (D131): the nightly export's copy of the Registrar's calendar, else the hand copy, else an estimate. */
export function termDates(term: string, exported?: Record<string, ExportedTermDates> | null): TermDates | null {
  const e = exported?.[term];
  if (e?.start && e.end && e.a_end && e.b_start) return { start: e.start, end: e.end, aEnd: e.a_end, bStart: e.b_start, breaks: e.breaks ?? [], source: e.source, read_on: e.read_on };
  // summer and winter have parts of term instead of halves; a section in no listed part runs the whole term
  if (e?.start && e.end && e.parts) return { start: e.start, end: e.end, aEnd: e.end, bStart: e.start, breaks: e.breaks ?? [], parts: e.parts, source: e.source, read_on: e.read_on };
  return TERM_DATES[term] ?? estimateTermDates(term);
}

/** Whether `day` (YYYY-MM-DD) is a day of instruction: inside the term and not in one of its breaks. */
export function inSession(dates: TermDates, day: string): boolean {
  return day >= dates.start && day <= dates.end && !dates.breaks.some(([from, to]) => day >= from && day <= to);
}

/** "Labor Day and Fall Break" */
export function breakNames(dates: TermDates): string {
  const names = dates.breaks.map(([, , name]) => name);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
}

const SEASONS = ["sp", "su", "fa"] as const;
/** The term after `t` ("2026-fa" -> "2027-sp"), skipping winter. */
export function termAfter(t: string): string {
  const [y, s] = t.split("-");
  const i = SEASONS.indexOf(s as (typeof SEASONS)[number]);
  return i < 0 || i === 2 ? `${Number(y) + 1}-sp` : `${y}-${SEASONS[i + 1]}`;
}

/** Course pages' term tabs (#140): this term, next term, and the next summer and fall after this term, in order. */
export function tabTerms(current: string): string[] {
  const out = [current, termAfter(current)];
  let t = out[1];
  while (!out.some((x) => x.endsWith("-su") && x !== current) || !out.some((x) => x.endsWith("-fa") && x !== current)) {
    t = termAfter(t);
    out.push(t);
  }
  return out;
}

/**
 * The terms students can plan now, oldest first: meta.json `open_terms` (D158), or this term and the next for an export
 * from before it.
 */
export function openTerms(meta: Pick<Meta, "open_terms" | "current_term" | "next_term">): string[] {
  const list = meta.open_terms?.length ? meta.open_terms : [meta.current_term, meta.next_term];
  return [...new Set(list)].sort((a, b) => termOrder(a) - termOrder(b));
}
