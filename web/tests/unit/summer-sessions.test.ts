// Summer parts of term (#503): the clash check and the calendar export use each part's own dates.
// The dates below are test data, not the Registrar's.
import ICAL from "ical.js";
import { describe, expect, it } from "vitest";
import { lanes } from "@/components/WeekCalendar";
import { buildIcs } from "@/lib/ics";
import { generate, meetingsConflict, sectionMeetings, DEFAULT_PREFS, type CourseInput, type Schedule } from "@/lib/schedule";
import { sessionName } from "@/lib/summer";
import type { ExportedTermDates } from "@/lib/terms";
import type { Course, Section } from "@/lib/types";

const PARTS: Record<string, [string, string]> = {
  S1: ["2027-05-17", "2027-06-11"],
  S2: ["2027-06-14", "2027-08-06"],
  S2A: ["2027-06-14", "2027-07-09"],
  S2B: ["2027-07-12", "2027-08-06"],
};
const TERM_DATES: Record<string, ExportedTermDates> = {
  "2027-su": { start: "2027-05-17", end: "2027-08-06", parts: PARTS, breaks: [["2027-07-05", "2027-07-05", "Independence Day"]], source: "test", read_on: "2026-12-12" },
};
const MWF = 1 | 4 | 16;

const sec = (crn: string, part: string): Section =>
  ({ crn, code: part, type: "LEC", type_name: "Lecture", component: "primary", group: "*", part, status_code: "A", credits: "3", title: "", text: "", meetings: [{ d: MWF, s: 600, e: 650, b: "", r: "" }], instructors: [], instructors_raw: [], special: "" }) as unknown as Section;

const course = (n: string, part: string): CourseInput => ({
  key: `X ${n}`,
  course: { subject: "X", number: n, terms: { "2027-su": { sections: [sec(`1${n}`, part)] } } } as unknown as Course,
  credits: 3,
  locked: [],
  parts: PARTS,
});

describe("summer sessions in the clash check", () => {
  const m = (part: string) => sectionMeetings(sec("1", part), "X 1", PARTS)[0];
  it("Session I and Session II at the same time don't clash; Session II and its first half do", () => {
    expect(meetingsConflict(m("S1"), m("S2"))).toBe(false);
    expect(meetingsConflict(m("S2"), m("S2A"))).toBe(true);
    expect(meetingsConflict(m("S2A"), m("S2B"))).toBe(false);
  });
  it("builds a schedule with a Session I and a Session II class at the same hour", () => {
    expect(generate([course("101", "S1"), course("102", "S2")], "2027-su", DEFAULT_PREFS).schedules).toHaveLength(1);
    expect(generate([course("101", "S2"), course("102", "S2A")], "2027-su", DEFAULT_PREFS).schedules).toHaveLength(0);
  });
  it("without the term's part dates, classes at the same hour clash as before", () => {
    const [a, b] = [sectionMeetings(sec("1", "S1"), "X 1")[0], sectionMeetings(sec("2", "S2"), "X 2")[0]];
    expect(meetingsConflict(a, b)).toBe(true);
  });
});

describe("summer sessions in the calendar export", () => {
  it("dates an S2A section from its part of term", () => {
    const schedule = { bundles: [{ course: "X 101", sections: [sec("10001", "S2A")] }], score: 0, stats: {} } as unknown as Schedule;
    const comp = new ICAL.Component(ICAL.parse(buildIcs(schedule, "2027-su", "Summer 2027", new Date(), { termDates: TERM_DATES })));
    const ev = new ICAL.Event(comp.getFirstSubcomponent("vevent")!);
    const it = ev.iterator();
    const dates: string[] = [];
    for (let t = it.next(); t && dates.length < 50; t = it.next()) dates.push(ev.getOccurrenceDetails(t).startDate.toString().slice(0, 10));
    expect(dates[0]).toBe("2027-06-14"); // Monday, first day of S2A
    expect(dates.at(-1)).toBe("2027-07-09"); // Friday, last day of S2A
    expect(dates).not.toContain("2027-07-05"); // the holiday
  });
});

describe("summer sessions on the weekly grid", () => {
  it("names a summer class's session, and nothing outside summer", () => {
    expect(sessionName("2027-su", "S2A")).toBe("Session II, first half");
    expect(sessionName("2027-su", "SF")).toBe("Full summer");
    expect(sessionName("2027-sp", "A")).toBeNull();
  });
  it("puts classes at the same time side by side", () => {
    expect(lanes([{ s: 600, e: 650 }, { s: 600, e: 650 }, { s: 700, e: 750 }])).toEqual([
      { lane: 0, of: 2 },
      { lane: 1, of: 2 },
      { lane: 0, of: 1 },
    ]);
  });
});
