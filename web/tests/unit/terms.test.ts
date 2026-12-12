import { expect, it } from "vitest";
import { estimateTermDates, inSession, openTerms, TERM_DATES, tabTerms, termAfter, termDates } from "@/lib/terms";

// Course pages' term tabs (#140): this term, next term, and the next summer and fall.
it("tabTerms lists this term, the next, and the next summer and fall in order", () => {
  expect(termAfter("2026-fa")).toBe("2027-sp");
  expect(termAfter("2027-sp")).toBe("2027-su");
  expect(tabTerms("2026-fa")).toEqual(["2026-fa", "2027-sp", "2027-su", "2027-fa"]);
  expect(tabTerms("2027-sp")).toEqual(["2027-sp", "2027-su", "2027-fa"]);
  expect(tabTerms("2027-su")).toEqual(["2027-su", "2027-fa", "2028-sp", "2028-su"]);
});

const dated = ({ start, end, aEnd, bStart, breaks }: NonNullable<ReturnType<typeof termDates>>) => ({ start, end, aEnd, bStart, breaks });

it("the estimate matches the Registrar's real calendars for Fall 2026 and Spring 2027, and says it's an estimate (D131)", () => {
  for (const t of ["2026-fa", "2027-sp"]) {
    expect(dated(estimateTermDates(t)!)).toEqual(dated(TERM_DATES[t]));
    expect(estimateTermDates(t)!.estimated).toBe(true);
  }
  // Fall 2025 started Monday August 25; Spring 2026 the Tuesday after Martin Luther King Jr. Day (January 19)
  expect(estimateTermDates("2025-fa")).toMatchObject({ start: "2025-08-25", end: "2025-12-10" });
  expect(estimateTermDates("2026-sp")).toMatchObject({ start: "2026-01-20", end: "2026-05-06" });
  expect(estimateTermDates("2027-su")).toBeNull();
  expect(estimateTermDates("nonsense")).toBeNull();
});

it("termDates: the nightly export's Registrar dates first, then the hand copy, then the estimate (D131)", () => {
  const exported = { "2027-fa": { start: "2027-08-23", end: "2027-12-08", a_end: "2027-10-15", b_start: "2027-10-18", breaks: [["2027-09-06", "2027-09-06", "Labor Day"]] as [string, string, string][], source: "https://registrar.illinois.edu/fall-2027-academic-calendar/", read_on: "2027-03-02" } };
  expect(termDates("2027-fa", exported)).toEqual({ start: "2027-08-23", end: "2027-12-08", aEnd: "2027-10-15", bStart: "2027-10-18", breaks: [["2027-09-06", "2027-09-06", "Labor Day"]], source: exported["2027-fa"].source, read_on: "2027-03-02" });
  expect(termDates("2026-fa", exported)).toBe(TERM_DATES["2026-fa"]);
  expect(termDates("2027-fa")).toMatchObject({ start: "2027-08-23", estimated: true });
  expect(termDates("2027-su")).toBeNull();
});

it("inSession is true on days of instruction only: inside the term and outside its breaks (#97)", () => {
  const d = TERM_DATES["2026-fa"];
  expect(inSession(d, d.start)).toBe(true);
  expect(inSession(d, d.end)).toBe(true);
  expect(inSession(d, "2026-08-01")).toBe(false);
  expect(inSession(d, "2026-12-21")).toBe(false);
  const [from, to] = d.breaks[0];
  expect(inSession(d, from)).toBe(false);
  expect(inSession(d, to)).toBe(false);
});

// The builder's term menu and the AI apps (#502, D158): every open term, oldest first.
it("openTerms reads open_terms, and falls back to this term and the next", () => {
  expect(openTerms({ current_term: "2026-fa", next_term: "2027-sp", open_terms: ["2027-sp", "2027-wi"] })).toEqual(["2027-wi", "2027-sp"]);
  expect(openTerms({ current_term: "2027-sp", next_term: "2027-fa", open_terms: ["2027-sp", "2027-su", "2027-fa"] })).toEqual(["2027-sp", "2027-su", "2027-fa"]);
  expect(openTerms({ current_term: "2026-fa", next_term: "2027-sp" })).toEqual(["2026-fa", "2027-sp"]);
  expect(openTerms({ current_term: "2027-sp", next_term: "2027-sp", open_terms: [] })).toEqual(["2027-sp"]);
});
