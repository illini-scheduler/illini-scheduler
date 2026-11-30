import fs from "node:fs";
import path from "node:path";
import ICAL from "ical.js";
import { describe, expect, it } from "vitest";
import { buildIcs, fold } from "@/lib/ics";
import {
  backToBack,
  clashingPairs,
  explainEmpty,
  buildBundles,
  DEFAULT_PREFS,
  generate,
  hasLunch,
  locksToBlame,
  sectionsToWatch,
  isValidBundle,
  meetingsConflict,
  type CourseInput,
} from "@/lib/schedule";
import type { Course, Section } from "@/lib/types";

const M = 1, T = 2, W = 4, R = 8, F = 16;
const mt = (d: number, s: number, e: number, part = "1") => ({ d, s, e, part });

describe("conflicts", () => {
  it("overlapping times on shared days conflict", () => {
    expect(meetingsConflict(mt(M | W | F, 600, 650), mt(W, 630, 700))).toBe(true);
  });
  it("same times on different days don't", () => {
    expect(meetingsConflict(mt(M | W | F, 600, 650), mt(T | R, 600, 650))).toBe(false);
  });
  it("MWF vs TR never conflict", () => {
    expect(meetingsConflict(mt(M | W | F, 540, 1200), mt(T | R, 540, 1200))).toBe(false);
  });
  it("10:00-10:50 and 10:50-11:40 are back-to-back but not a conflict", () => {
    const a = mt(M, 600, 650), b = mt(M, 650, 700);
    expect(meetingsConflict(a, b)).toBe(false);
    expect(backToBack(a, b)).toBe(true);
  });
  it("first-half and second-half sections don't conflict", () => {
    expect(meetingsConflict(mt(M, 600, 650, "A"), mt(M, 600, 650, "B"))).toBe(false);
    expect(meetingsConflict(mt(M, 600, 650, "1"), mt(M, 600, 650, "B"))).toBe(true);
  });
  it("online / arranged never conflict", () => {
    expect(meetingsConflict({ d: 0, s: null, e: null, part: "1" }, mt(M, 600, 650))).toBe(false);
  });
});

// ---- synthetic courses ------------------------------------------------------------------------------------
let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
const DAYS = [M | W | F, T | R, M | W, W, F, T, R];
let crn = 10000;

function sec(code: string, component: string, group: string, online = false): Section {
  const s = 480 + 30 * Math.floor(rnd() * 20);
  const len = pick([50, 80, 110]);
  return {
    crn: String(crn++), code, type: component === "primary" ? "LEC" : component, type_name: "", component, group, part: pick(["1", "1", "1", "A", "B"]),
    status: "", status_code: "A", credits: "", title: "", text: "", instructors: [], instructors_raw: [], special: "",
    meetings: [online ? { d: 0, s: null, e: null, b: "", r: "" } : { d: pick(DAYS), s, e: s + len, b: "Lincoln Hall", r: "1" }],
  };
}

function randomCourse(i: number): Course {
  const kind = Math.floor(rnd() * 3);
  const sections: Section[] = [];
  if (kind === 0) for (let k = 0; k < 1 + Math.floor(rnd() * 6); k++) sections.push(sec(`A${k}`, "primary", "*", rnd() < 0.1));
  else if (kind === 1) {
    for (const g of ["A", "B"].slice(0, 1 + Math.floor(rnd() * 2))) {
      sections.push(sec(`${g}L1`, "primary", g));
      for (let k = 0; k < 1 + Math.floor(rnd() * 5); k++) sections.push(sec(`${g}D${k}`, "DIS", g));
    }
  } else {
    for (let k = 0; k < 1 + Math.floor(rnd() * 2); k++) sections.push(sec(`L${k}`, "primary", "*"));
    for (let k = 0; k < 1 + Math.floor(rnd() * 4); k++) sections.push(sec(`Y${k}`, "LBD", "*"));
  }
  return {
    subject: "X", number: String(100 + i), title: "t", subject_name: "", credits: "3 hours.", credit_range: [3, 3], description: "", prereq: "",
    section_info: "", schedule_info: "", latest_term: "2027-sp", geneds: { codes: [], categories: [] }, gpa: null, pattern: null, history: [],
    terms: { "2027-sp": { label: "Spring 2027", checked_at: "", source: "", status_known: false, n_primary: 0, n_open: null, sections } },
    instructors: {}, changes: [], biggest_change: null, exam_course: null, notes: [],
  };
}

describe("generator properties", () => {
  it("1,000 random carts: every schedule is conflict-free and every bundle valid", () => {
    let schedules = 0;
    for (let cart = 0; cart < 1000; cart++) {
      const n = 1 + Math.floor(rnd() * 5);
      const inputs: CourseInput[] = Array.from({ length: n }, (_, i) => {
        const c = randomCourse(i);
        return { key: `X ${c.number}`, course: c, credits: 3, locked: [] };
      });
      const res = generate(inputs, "2027-sp", DEFAULT_PREFS, 50);
      for (const s of res.schedules) {
        schedules++;
        expect(s.bundles.length).toBe(n - res.emptyCourses.length);
        const all = s.bundles.flatMap((b) => b.meetings);
        for (let i = 0; i < all.length; i++)
          for (let j = i + 1; j < all.length; j++) if (all[i].course !== all[j].course) expect(meetingsConflict(all[i], all[j])).toBe(false);
        for (const b of s.bundles) {
          const course = inputs.find((x) => x.key === b.course)!.course;
          expect(isValidBundle(b.sections, course.terms["2027-sp"].sections)).toBe(true);
        }
      }
    }
    expect(schedules).toBeGreaterThan(1000);
  }, 30_000); // ~2 s on CI; a busy laptop can pass 5 s (#148)

  it("pruning never drops the best schedule when Best professor is on (300 random carts, top 1 vs all)", () => {
    for (let cart = 0; cart < 300; cart++) {
      const n = 1 + Math.floor(rnd() * 4);
      const inputs: CourseInput[] = Array.from({ length: n }, (_, i) => {
        const c = randomCourse(i);
        const scores: Record<string, number | null> = {};
        for (const s of c.terms["2027-sp"].sections)
          if (s.component === "primary") {
            s.instructors = [`p${s.crn}`];
            scores[`p${s.crn}`] = rnd() < 0.2 ? null : Math.round(rnd() * 100);
          }
        return { key: `X ${c.number}`, course: c, credits: 3, locked: [], profScores: scores };
      });
      const prefs = { ...DEFAULT_PREFS, weights: { ...DEFAULT_PREFS.weights, prof: 3 } };
      const all = generate(inputs, "2027-sp", prefs, 100000, 60000);
      const top = generate(inputs, "2027-sp", prefs, 1);
      if (!all.schedules.length) continue;
      expect(top.schedules[0].score).toBeCloseTo(all.schedules[0].score, 9);
    }
  });

  it("respects hard prefs: no 8am, no Friday, blocked times, locked CRN", () => {
    for (let k = 0; k < 200; k++) {
      const inputs: CourseInput[] = [0, 1, 2].map((i) => {
        const c = randomCourse(i);
        return { key: `X ${c.number}`, course: c, credits: 3, locked: [] };
      });
      const lockSec = inputs[0].course.terms["2027-sp"].sections.find((s) => s.component === "primary")!;
      inputs[0].locked = [lockSec.crn];
      const prefs = { ...DEFAULT_PREFS, earliest: 540, latest: 1140, daysOff: F, blocked: [{ d: T, s: 720, e: 840 }] };
      const res = generate(inputs, "2027-sp", prefs);
      for (const s of res.schedules) {
        for (const m of s.bundles.flatMap((b) => b.meetings)) {
          if (m.s === null) continue;
          expect(m.s).toBeGreaterThanOrEqual(540);
          expect(m.e!).toBeLessThanOrEqual(1140);
          expect(m.d & F).toBe(0);
          expect(meetingsConflict(m, { d: T, s: 720, e: 840, part: "1" })).toBe(false);
        }
        if (!res.emptyCourses.includes(inputs[0].key)) expect(s.bundles.find((b) => b.course === inputs[0].key)!.crns).toContain(lockSec.crn);
      }
    }
  });

  it("STAT 107-style any-lecture-any-lab and grouped AL/AD bundles", () => {
    const lec = sec("AL1", "primary", "A"), dis = sec("AD1", "DIS", "A"), lec2 = sec("BL1", "primary", "B"), dis2 = sec("BD1", "DIS", "B");
    const bs = buildBundles([lec, dis, lec2, dis2], "X 1");
    for (const b of bs) expect(new Set(b.map((s) => s.group)).size).toBe(1);
  });
});

// ---- real data ---------------------------------------------------------------------------------------------
const DATA = path.join(__dirname, "../../public/data/course");
const real = (s: string, n: string): Course | null => {
  const p = path.join(DATA, s, `${n}.json`);
  return fs.existsSync(p) ? (JSON.parse(fs.readFileSync(p, "utf8")) as Course) : null;
};

describe("real data", () => {
  const heavy = [["PHYS", "211"], ["RHET", "105"], ["CHEM", "102"], ["MATH", "231"], ["CS", "124"], ["ECON", "102"]] as const;
  const courses = heavy.map(([s, n]) => real(s, n));
  it.skipIf(courses.some((c) => !c))("6-course heavy cart generates in < 2 s", () => {
    const inputs = courses.map((c) => ({ key: `${c!.subject} ${c!.number}`, course: c!, credits: c!.credit_range[1], locked: [] }));
    const t0 = performance.now();
    const res = generate(inputs, "2027-sp", DEFAULT_PREFS);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(2000);
    expect(res.schedules.length).toBeGreaterThan(0);
  });

  it.skipIf(courses.some((c) => !c))(".ics parses with ical.js and has weekly recurrences", () => {
    const inputs = courses.slice(0, 4).map((c) => ({ key: `${c!.subject} ${c!.number}`, course: c!, credits: 3, locked: [] }));
    const res = generate(inputs, "2027-sp", DEFAULT_PREFS);
    const ics = buildIcs(res.schedules[0], "2027-sp", "Spring 2027", new Date("2026-11-04T00:00:00Z"));
    expect(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    const comp = new ICAL.Component(ICAL.parse(ics));
    const events = comp.getAllSubcomponents("vevent");
    expect(events.length).toBeGreaterThan(0);
    for (const ev of events) {
      const e = new ICAL.Event(ev);
      expect(e.isRecurring()).toBe(true);
      expect(ev.getFirstProperty("dtstart")!.getParameter("tzid")).toBe("America/Chicago");
      const it2 = e.iterator();
      let count = 0;
      while (it2.next() && count < 100) count++;
      expect(count).toBeGreaterThan(5);
      expect(count).toBeLessThan(60);
    }
  });
});

describe("ics folding", () => {
  it("folds long lines", () => {
    const long = "DESCRIPTION:" + "x".repeat(200);
    expect(fold(long).split("\r\n ").every((l) => l.length <= 75)).toBe(true);
    expect(fold(long).replace(/\r\n /g, "")).toBe(long);
  });
});

describe("explanations", () => {
  const mk = (n: string, secs: Section[]): CourseInput => {
    const c = randomCourse(0);
    c.number = n;
    c.terms["2027-sp"].sections = secs;
    return { key: `X ${n}`, course: c, credits: 3, locked: [] };
  };
  const fixed = (code: string, comp: string, group: string, d: number, s: number, e: number, special = ""): Section => ({
    ...sec(code, comp, group),
    part: "1",
    special,
    meetings: [{ d, s, e, b: "", r: "" }],
  });
  it("names two courses that always overlap", () => {
    const a = mk("261", [fixed("A", "primary", "*", T | R, 660, 740)]);
    const b = mk("200", [fixed("L1", "primary", "*", T | R, 660, 740)]);
    expect(clashingPairs([a, b], "2027-sp", DEFAULT_PREFS)[0].text).toMatch(/X 261 .* always overlaps X 200/);
  });
  it("explains invalid locked combinations", () => {
    const c = mk("231", [fixed("AL1", "primary", "A", M, 600, 650), fixed("AD1", "DIS", "A", T, 600, 650), fixed("CL1", "primary", "C", M, 700, 750), fixed("CD1", "DIS", "C", T, 700, 750)]);
    const [al1, , , cd1] = c.course.terms["2027-sp"].sections;
    c.locked = [al1.crn, cd1.crn];
    expect(explainEmpty(c, "2027-sp", DEFAULT_PREFS)).toMatch(/AL1 \+ CD1 can't be taken together/);
  });
  it("skips special sections unless allowed or locked", () => {
    const c = mk("124", [fixed("WWC", "primary", "W", M, 600, 650, "special")]);
    expect(generate([c], "2027-sp", DEFAULT_PREFS).emptyCourses).toEqual(["X 124"]);
    expect(explainEmpty(c, "2027-sp", DEFAULT_PREFS)).toMatch(/special/);
    expect(generate([c], "2027-sp", { ...DEFAULT_PREFS, includeSpecial: true }).schedules.length).toBe(1);
    c.locked = [c.course.terms["2027-sp"].sections[0].crn];
    expect(generate([c], "2027-sp", DEFAULT_PREFS).schedules.length).toBe(1);
  });
  it("open sections only skips closed ones (unless locked) and says why when nothing is left", () => {
    const c = mk("150", [{ ...fixed("A", "primary", "*", M, 600, 650), status: "Closed" }, { ...fixed("B", "primary", "*", T, 600, 650), status: "Open" }]);
    const only = { ...DEFAULT_PREFS, openOnly: true };
    expect(generate([c], "2027-sp", only).schedules.map((x) => x.bundles[0].sections[0].code)).toEqual(["B"]);
    const closed = mk("151", [{ ...fixed("A", "primary", "*", M, 600, 650), status: "Closed" }]);
    expect(generate([closed], "2027-sp", only).emptyCourses).toEqual(["X 151"]);
    expect(explainEmpty(closed, "2027-sp", only)).toMatch(/Closed at the last check/);
    closed.locked = [closed.course.terms["2027-sp"].sections[0].crn];
    expect(generate([closed], "2027-sp", only).schedules.length).toBe(1);
  });
  it("prefers open sections when that weight is on", () => {
    const c = mk("152", [{ ...fixed("A", "primary", "*", M, 600, 650), status: "Closed" }, { ...fixed("B", "primary", "*", T, 600, 650), status: "Open" }]);
    const w0 = { gpa: 0, rmp: 0, early: 0, late: 0, daysOff: 0, compact: 0, walking: 0, open: 0, prof: 0 };
    expect(generate([c], "2027-sp", { ...DEFAULT_PREFS, weights: { ...w0, open: 3 } }).schedules[0].bundles[0].sections[0].code).toBe("B");
  });
  it("lists the closed sections a schedule needs, and ranks schedules that need fewer of them first (#27)", () => {
    const a = mk("154", [{ ...fixed("A", "primary", "*", M, 600, 650), status: "Closed" }, { ...fixed("B", "primary", "*", T, 600, 650), status: "Open" }]);
    const b = mk("155", [{ ...fixed("C", "primary", "*", W, 600, 650), status: "Closed" }, { ...fixed("D", "primary", "*", R, 600, 650), status: "Closed" }]);
    const w0 = { gpa: 0, rmp: 0, early: 0, late: 0, daysOff: 0, compact: 0, walking: 0, open: 1, prof: 0 };
    const { schedules } = generate([a, b], "2027-sp", { ...DEFAULT_PREFS, weights: w0 });
    const watch = schedules.map((s) => sectionsToWatch(s).map((x) => `${x.course} ${x.section.code}`));
    expect(watch[0]).toHaveLength(1); // B is open; X 155 has no open section, so one closed section is the least
    expect(watch[0][0]).toMatch(/^X 155 [CD]$/);
    expect(watch[watch.length - 1]).toHaveLength(2);
    expect(schedules[0].score).toBeGreaterThan(schedules[schedules.length - 1].score);
  });
  it("late classes count against the 'avoid classes after' time the student picks", () => {
    const c = mk("153", [fixed("A", "primary", "*", M, 1080, 1170), fixed("B", "primary", "*", M, 600, 650)]);
    const w0 = { gpa: 0, rmp: 0, early: 0, late: 3, daysOff: 0, compact: 0, walking: 0, open: 0, prof: 0 };
    expect(generate([c], "2027-sp", { ...DEFAULT_PREFS, weights: w0 }).schedules[0].bundles[0].sections[0].code).toBe("B");
    // with "too late" at 8pm, the 6pm class is fine too and the two tie
    const tie = generate([c], "2027-sp", { ...DEFAULT_PREFS, softLate: 1200, weights: w0 }).schedules;
    expect(tie[0].score).toBeCloseTo(tie[1].score);
  });
  it("lunch break: 45 free minutes between 11am and 2pm on every day with class", () => {
    expect(hasLunch([{ d: M, s: 660, e: 710 }, { d: M, s: 780, e: 840 }])).toBe(true); // 11:50-1:00 free
    expect(hasLunch([{ d: M, s: 660, e: 750 }, { d: M, s: 780, e: 840 }])).toBe(false); // only 30 min
    expect(hasLunch([{ d: M, s: 600, e: 840 }, { d: T, s: 600, e: 650 }])).toBe(false);
    expect(hasLunch([{ d: T, s: 480, e: 650 }])).toBe(true);
    const a = mk("154", [fixed("A", "primary", "*", M, 660, 750)]);
    const b = mk("155", [fixed("B", "primary", "*", M, 780, 840), fixed("C", "primary", "*", M, 900, 950)]);
    const res = generate([a, b], "2027-sp", { ...DEFAULT_PREFS, lunch: true });
    expect(res.schedules.map((x) => x.bundles[1].sections[0].code)).toEqual(["C"]);
  });
  it("lunch break with the student's own window and length (#56)", () => {
    const day = [{ d: M, s: 660, e: 710 }, { d: M, s: 760, e: 840 }]; // 11:50-12:40 free: 50 minutes
    expect(hasLunch(day)).toBe(true);
    expect(hasLunch(day, { from: 660, to: 840, min: 60 })).toBe(false);
    expect(hasLunch(day, { from: 720, to: 900, min: 60 })).toBe(true); // 2:00-3:00 free
    const a = mk("156", [fixed("A", "primary", "*", M, 660, 710)]);
    const b = mk("157", [fixed("B", "primary", "*", M, 760, 840), fixed("C", "primary", "*", M, 900, 950)]);
    expect(generate([a, b], "2027-sp", { ...DEFAULT_PREFS, lunch: true }).schedules).toHaveLength(2);
    const hour = generate([a, b], "2027-sp", { ...DEFAULT_PREFS, lunch: true, lunchMin: 60 });
    expect(hour.schedules.map((x) => x.bundles[1].sections[0].code)).toEqual(["C"]);
  });
  it("a course whose own sections leave no lunch break says so", () => {
    const long = mk("158", [fixed("A", "primary", "*", T, 630, 830)]); // 10:30am-1:50pm
    const p = { ...DEFAULT_PREFS, lunch: true };
    expect(generate([long], "2027-sp", p).emptyCourses).toEqual(["X 158"]);
    expect(explainEmpty(long, "2027-sp", p)).toMatch(/lunch break/);
    long.locked = [long.course.terms["2027-sp"].sections[0].crn];
    expect(explainEmpty(long, "2027-sp", p)).toBe(
      "your locked A LEC (T 10:30am–1:50pm) breaks a must-have: it leaves no 45-minute lunch break between 11:00am and 2:00pm",
    );
  });
  it("names the must-have a locked section breaks (#67)", () => {
    const c = mk("159", [fixed("AL1", "primary", "*", M | W | F, 480, 530), fixed("AL2", "primary", "*", M | W | F, 600, 650)]);
    c.locked = [c.course.terms["2027-sp"].sections[0].crn];
    const p = { ...DEFAULT_PREFS, earliest: 540 };
    expect(generate([c], "2027-sp", p).emptyCourses).toEqual(["X 159"]);
    expect(explainEmpty(c, "2027-sp", p)).toBe("your locked AL1 LEC (MWF 8:00am–8:50am) breaks a must-have: it starts at 8:00am, before 9:00am");
    expect(explainEmpty(c, "2027-sp", { ...DEFAULT_PREFS, daysOff: F })).toMatch(/it meets on F, a day you keep free/);
  });
  it("when a lock rules every schedule out, says which one and that unlocking it helps (#67)", () => {
    const stat = mk("107", [fixed("L1", "primary", "*", M | W | F, 600, 650), fixed("L2", "primary", "*", M | W | F, 660, 710)]);
    const cs = mk("124", [fixed("AL1", "primary", "*", M | W | F, 660, 710)]);
    stat.locked = [stat.course.terms["2027-sp"].sections[1].crn]; // the 11am lecture, when CS 124's only lecture is
    expect(generate([stat, cs], "2027-sp", DEFAULT_PREFS).schedules).toEqual([]);
    const [clash] = clashingPairs([stat, cs], "2027-sp", DEFAULT_PREFS);
    expect(clash).toEqual({
      a: "X 107",
      b: "X 124",
      locked: true,
      text: "Your locked X 107 L2 (MWF 11:00am–11:50am) overlaps every section of X 124 that fits your must-haves",
    });
    expect(locksToBlame([stat, cs], "2027-sp", DEFAULT_PREFS)).toEqual({ each: ["X 107"], all: false });
    stat.locked = [];
    expect(generate([stat, cs], "2027-sp", DEFAULT_PREFS).schedules).toHaveLength(1);
    expect(locksToBlame([stat, cs], "2027-sp", DEFAULT_PREFS)).toEqual({ each: [], all: false });
  });
  it("locks that only rule schedules out together: no single unlock helps, unlocking all does", () => {
    const a = mk("201", [fixed("A10", "primary", "*", M, 600, 650), fixed("A11", "primary", "*", M, 660, 710)]);
    const b = mk("202", [fixed("B10", "primary", "*", M, 600, 650), fixed("B11", "primary", "*", M, 660, 710)]);
    const c = mk("203", [fixed("C10", "primary", "*", M, 600, 650), fixed("C12", "primary", "*", M, 720, 770)]);
    a.locked = [a.course.terms["2027-sp"].sections[1].crn];
    b.locked = [b.course.terms["2027-sp"].sections[1].crn];
    c.locked = [c.course.terms["2027-sp"].sections[0].crn];
    expect(generate([a, b, c], "2027-sp", DEFAULT_PREFS).schedules).toEqual([]);
    expect(clashingPairs([a, b, c], "2027-sp", DEFAULT_PREFS).map((x) => x.text)).toEqual([
      "Your locked X 201 A11 (M 11:00am–11:50am) overlaps your locked X 202 B11 (M 11:00am–11:50am)",
    ]);
    expect(locksToBlame([a, b, c], "2027-sp", DEFAULT_PREFS)).toEqual({ each: [], all: true });
  });
  it("firstOnly stops at the first schedule that fits", () => {
    const a = mk("204", [fixed("A", "primary", "*", M, 600, 650), fixed("B", "primary", "*", T, 600, 650)]);
    const b = mk("205", [fixed("C", "primary", "*", W, 600, 650), fixed("D", "primary", "*", R, 600, 650)]);
    expect(generate([a, b], "2027-sp", DEFAULT_PREFS).total).toBe(4);
    expect(generate([a, b], "2027-sp", DEFAULT_PREFS, 50, 1500, true).total).toBe(1);
  });
  it("RMP ratings from a few students are pulled toward the UIUC average when a prior is given", () => {
    const c = mk("300", [
      { ...fixed("A", "primary", "*", M, 600, 650), instructors: ["few"] },
      { ...fixed("B", "primary", "*", T, 600, 650), instructors: ["many"] },
    ]);
    const rmp = (rating: number, n: number) => ({ id: "1", url: "", rating, difficulty: 3, would_take_again: 80, num_ratings: n, tags: [], reviews: [], fetched_at: "" });
    c.course.instructors = {
      few: { name: "Few", teaching: ["2027-sp"], gpa: null, rmp: rmp(5, 2), exam: null, tre: [], in_gpa_dataset: false },
      many: { name: "Many", teaching: ["2027-sp"], gpa: null, rmp: rmp(4.6, 200), exam: null, tre: [], in_gpa_dataset: false },
    };
    const prefs = { ...DEFAULT_PREFS, weights: { gpa: 0, rmp: 3, early: 0, late: 0, daysOff: 0, compact: 0, walking: 0, open: 0, prof: 0 } };
    const first = (input: CourseInput) => generate([input], "2027-sp", prefs).schedules[0].bundles[0].sections[0].code;
    expect(first(c)).toBe("A"); // raw ratings: 2 ratings of 5.0 beat 200 ratings of 4.6
    expect(first({ ...c, rmpPrior: 3.6 })).toBe("B"); // shrunk: (2*5 + 10*3.6) / 12 = 3.83 < 4.55
  });

  // #49: the builder prefers the lecture taught by the course's best professor (the course page's best-pick score)
  const profOnly = { ...DEFAULT_PREFS, weights: { gpa: 0, rmp: 0, early: 0, late: 0, daysOff: 0, compact: 0, walking: 0, open: 0, prof: 3 } };
  const twoProfs = (sameTime: boolean) =>
    mk("310", [
      { ...fixed("A", "primary", "*", M, 600, 650), instructors: ["weak"] },
      { ...fixed("B", "primary", "*", sameTime ? M : T, 600, 650), instructors: ["strong"] },
    ]);
  it("Best professor: the best-pick professor's lecture is chosen, and the bundle says who and why (#49)", () => {
    const c = { ...twoProfs(false), profScores: { weak: 41, strong: 83 } };
    const top = generate([c], "2027-sp", profOnly).schedules[0].bundles[0];
    expect(top.sections[0].code).toBe("B");
    expect(top.prof).toEqual({ key: "strong", score: 83 });
    expect(generate([{ ...c, profScores: { weak: 90, strong: 20 } }], "2027-sp", profOnly).schedules[0].bundles[0].sections[0].code).toBe("A");
    // off: the two lectures tie on this priority
    const off = generate([c], "2027-sp", { ...profOnly, weights: { ...profOnly.weights, prof: 0 } }).schedules;
    expect(off[0].score).toBeCloseTo(off[1].score);
  });
  it("same-time lectures: the better professor's section stands for them (#49)", () => {
    const c = { ...twoProfs(true), profScores: { weak: 41, strong: 83 } };
    const res = generate([c], "2027-sp", DEFAULT_PREFS);
    expect(res.schedules).toHaveLength(1); // same times and building: one choice, two alternatives
    const b = res.schedules[0].bundles[0];
    expect(b.alternatives).toHaveLength(2);
    expect(b.sections[0].code).toBe("B");
    expect(b.prof?.key).toBe("strong");
  });
  it("a lecture nobody has scored counts as average, not as zero", () => {
    const c = { ...twoProfs(false), profScores: { strong: 40 } }; // "weak" has no score
    expect(generate([c], "2027-sp", profOnly).schedules[0].bundles[0].sections[0].code).toBe("A");
  });
});

describe("bundle parity with the pipeline", () => {
  it("matches fixtures/bundle-parity.json, whose copy in illini-scheduler/data pipeline/tests/test_export.py also checks", () => {
    const { cases } = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/bundle-parity.json"), "utf8")) as {
      cases: {
        name: string;
        include_special?: boolean;
        sections: { crn: string; code: string; component: string; group: string; part?: string; special?: string; meetings: { d: number; s: number | null; e: number | null }[] }[];
        bundles: string[][];
      }[];
    };
    for (const c of cases) {
      const secs: Section[] = c.sections.map((s) => ({ ...sec(s.code, s.component, s.group), crn: s.crn, part: s.part ?? "1", special: s.special ?? "", meetings: s.meetings.map((m) => ({ ...m, b: "", r: "" })) }));
      const got = buildBundles(secs, "X 1", c.include_special ?? true).map((b) => b.map((s) => s.crn).sort()).sort();
      expect(got, c.name).toEqual(c.bundles.map((b) => [...b].sort()).sort());
    }
  });
});
