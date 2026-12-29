// Degree checklist: which requirement groups a student's courses satisfy, under the catalog's double-counting rules.
// Pure functions over web/public/data/degrees/<id>.json (pipeline/degrees.py) and "My courses" (lib/mycourses.ts).
import type { CourseStatus, MyCourse } from "./mycourses";
import type { DegreeProf } from "./rank";

export { rankCourse, rankTeachers,  type Ranked } from "./rank";

export type DegreeGroup = {
  id: string;
  name: string;
  section: string;
  kind: "program" | "gened";
  rule: "all" | "n_of" | "hours" | "manual";
  n: number | null;
  hours: number | null;
  items: string[][][]; // item -> alternatives -> sequence of codes taken together
  from: string[];
  eligible: string[];
  exclude: string[];
  max_hours: Record<string, number>;
  min_from: Record<string, number>;
  not_with: string[];
  exclusive: string | null;
  source: string | null;
  notes: string[];
};

/**
 * A double-counting rule. `approved_for` narrows it to courses approved for one of those gen-ed categories plus another
 * one (campus policy lets an ACP or QR II course count for both of its categories); without the course it never applies.
 * `courses` narrows it to the courses its quote names ("fulfilled by ABE 469").
 */
export type DcRule = { allow: boolean; within?: string; between?: [string, string]; approved_for?: string[]; courses?: string[]; quote: string; source: string };

export type DegreeCourse = {
  t: string;
  cr: [number, number];
  g: string[];
  page: boolean;
  gpa?: number | null;
  gn?: number;
  nx?: number;
  nSec?: number;
  nOpen?: number | null;
  known?: boolean;
  pre?: string;
  profs?: DegreeProf[];
};

export type Degree = {
  id: string;
  type?: "major" | "minor" | "certificate"; // missing in files exported before minors were added: a major
  program: string;
  college: string;
  catalog_year: string;
  source: string;
  read_on: string;
  total_hours: number | null;
  notes: string[];
  double_counting: DcRule[];
  major_overlap?: OverlapRule[]; // a minor's coursework that must be distinct from the major (missing in older files)
  not_open_to?: NotOpenRule[];
  course_map?: CatalogLink | null; // the course map its catalog page links (illini-scheduler/data#8); missing or null until read
  sample_sequence?: CatalogLink | null; // the page's Sample Sequence tab, the same way
  groups: DegreeGroup[];
  courses: Record<string, DegreeCourse>;
  unknown: string[];
  generated?: string; // date, when the file was imported automatically from the catalog (pipeline/catalog_import.py)
  choices?: Choice[]; // set by withTrack: what the student picks (one track, or a primary and a secondary field)
};

/** One pick a program asks for: its label, what it offers, and what's picked (null until then). */
type Choice = { label: "Track" | "Primary field" | "Secondary field"; options: string[]; picked: string | null };

/**
 * A minor's rule from its catalog page (#112): at least `distinct_hours` (or `distinct_courses`) of the minor's
 * coursework, at `min_level` or above, must not also count toward the major, nor toward another minor with
 * `minors_too`. `from`/`exclude` name the courses it's about when the minor's own lists don't.
 */
export type OverlapRule = {
  distinct_hours?: number;
  distinct_courses?: number;
  min_level?: number;
  from?: string[];
  exclude?: string[];
  minors_too?: boolean;
  quote: string;
  source: string;
};

/** Eligibility restrictions transcribed from a minor/certificate page (#230). */
export type NotOpenRule = {
  majors?: string[]; // these programs can't take it
  colleges?: string[];
  only_majors?: string[]; // everyone outside these programs/colleges can't take it
  only_colleges?: string[];
  quote: string;
  source: string;
  caveat?: string;
};

export type CatalogLink = { url: string; label: string };

/**
 * Links to a program's plan of courses for the checklist's header (D118). The data's own links, read off the catalog
 * page, when the catalog import has them (illini-scheduler/data#8). Until then a major gets its catalog page opened at
 * the Sample Sequence tab (`#samplesequencetext`, the hash the catalog's pages list for it): most majors have one, and
 * a page without it opens on its overview. Minors and certificates rarely have one, so they get none.
 */
export function planLinks(deg: Pick<Degree, "type" | "source" | "course_map" | "sample_sequence">): {
  map: CatalogLink | null;
  sequence: CatalogLink | null;
} {
  const major = !deg.type || deg.type === "major";
  const fromPage = major && deg.source.startsWith("https://catalog.illinois.edu/");
  const sequence =
    deg.sample_sequence ?? (fromPage ? { url: `${deg.source.split("#")[0]}#samplesequencetext`, label: "Sample Sequence" } : null);
  return { map: deg.course_map ?? null, sequence };
}

export type DegreeIndex = { id: string; type?: "major" | "minor" | "certificate"; program: string; college: string; catalog_year: string; groups: number; generated?: string; not_open_to?: NotOpenRule[] }[];

/** Eligibility rules that match this exact major, without throwing away a saved or shared minor selection. */
export function notOpenRules(minor: Pick<Degree, "not_open_to">, major: Pick<DegreeIndex[number], "id" | "college">): NotOpenRule[] {
  return (minor.not_open_to ?? []).filter(
    (r) =>
      r.majors?.includes(major.id) ||
      r.colleges?.includes(major.college) ||
      ((r.only_majors || r.only_colleges) && !r.only_majors?.includes(major.id) && !r.only_colleges?.includes(major.college)),
  );
}

/**
 * Add the shared gen-ed courses (degrees/gened-courses.json, the same for every program) to a program's own courses,
 * and fill each gen-ed-only group's eligible list from them (the export leaves those lists out to stay small).
 */
export function hydrate(deg: Degree, gened: Record<string, DegreeCourse>): Degree {
  const courses = { ...gened, ...deg.courses };
  const byCode = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
  return {
    ...deg,
    courses,
    groups: deg.groups.map((g) =>
      g.from.length && !g.eligible.length && g.from.every((x) => x.startsWith("gened:"))
        ? { ...g, eligible: Object.keys(courses).filter((c) => !g.exclude.includes(c) && g.from.some((x) => selectorMatches(x, c, courses[c]))).sort(byCode) }
        : g,
    ),
  };
}

export type Verdict = { allow: boolean | "unclear"; rule: DcRule | null; why: string };

const code = (c: MyCourse) => `${c.s} ${c.n}`;

/** Credit hours a course contributes: its fixed value, or the minimum of a variable range (shown as a caveat). */
function hoursOf(course: DegreeCourse | undefined): number {
  if (!course) return 0;
  return course.cr[0] || course.cr[1] || 0;
}

export function selectorMatches(sel: string, c: string, course: DegreeCourse | undefined): boolean {
  const g = /^gened:([A-Z0-9]+)$/.exec(sel);
  if (g) return !!course && course.g.includes(g[1]);
  const r = /^([A-Z]{2,5}) (\d{3})-(\d{3})$/.exec(sel);
  if (!r) return false;
  const [subj, num] = c.split(" ");
  if (subj !== r[1]) return false;
  // AP elective credit ("FIN 4--") fills a range only when the range takes every number at that level
  const level = /^([1-4])--$/.exec(num);
  if (level) return Number(r[2]) <= Number(level[1]) * 100 && Number(r[3]) >= Number(level[1]) * 100 + 99;
  return Number(num) >= Number(r[2]) && Number(num) <= Number(r[3]);
}

/** Does this group take this course at all (ignoring what else it is used for)? */
export function accepts(g: DegreeGroup, c: string, deg: Degree): boolean {
  if (g.items.some((item) => item.some((alt) => alt.includes(c)))) return true;
  if (g.exclude.includes(c)) return false;
  return g.from.some((s) => selectorMatches(s, c, deg.courses[c]));
}

/** Does a rule's `approved_for` (if any) cover this course: approved for a listed category and at least one other? */
function approvedFor(r: DcRule, course: DegreeCourse | undefined): boolean {
  if (!r.approved_for) return true;
  const cats = new Set(course?.g ?? []);
  return cats.size >= 2 && r.approved_for.some((x) => cats.has(x));
}

/** May one course count toward both groups? From `not_with` and the program's quoted rules; "unclear" otherwise. */
export function canShare(a: DegreeGroup, b: DegreeGroup, rules: DcRule[], course?: DegreeCourse, c?: string): Verdict {
  if (a.not_with.includes(b.id) || b.not_with.includes(a.id))
    return { allow: false, rule: null, why: `"${(a.not_with.includes(b.id) ? a : b).name}" asks for courses in addition to "${(a.not_with.includes(b.id) ? b : a).name}"` };
  const tags = (g: DegreeGroup) => [g.kind, ...(g.exclusive ? [g.exclusive] : [])];
  for (const r of rules) {
    if (r.within && a.exclusive === r.within && b.exclusive === r.within) return { allow: r.allow, rule: r, why: r.quote };
    if (r.between && approvedFor(r, course) && (!r.courses || (!!c && r.courses.includes(c)))) {
      const [x, y] = r.between;
      if ((tags(a).includes(x) && tags(b).includes(y)) || (tags(a).includes(y) && tags(b).includes(x))) return { allow: r.allow, rule: r, why: r.quote };
    }
  }
  return { allow: "unclear", rule: null, why: "The catalog doesn't say whether one course can count for both." };
}

type Used = { code: string; status: CourseStatus; hours: number; ap?: string };
type Blocked = { code: string; other: string; verdict: Verdict };
export type GroupStatus = "done" | "in_progress" | "partial" | "open";
export type GroupResult = {
  group: DegreeGroup;
  status: GroupStatus;
  used: Used[];
  have: number;
  need: number;
  unit: "courses" | "hours" | "items";
  missingItems: string[][][]; // explicit items still to take (all / n_of)
  blocked: Blocked[]; // courses that match but already count elsewhere where sharing isn't allowed (or isn't clear)
  hoursCaveat: boolean; // a variable-credit course was counted at its minimum
  byHand: boolean; // the student ticked it as met
};

export type Evaluation = { results: GroupResult[]; usedBy: Map<string, string[]> };

export function evaluate(deg: Degree, mine: MyCourse[], ticked: string[] = []): Evaluation {
  const taken = new Map<string, CourseStatus>(mine.map((c) => [code(c), c.status]));
  const own = new Map(mine.map((c) => [code(c), c]));
  // AP credit counts at CITL's hours, which can differ from the catalog's (AP French gives FR 205 at 2 hours)
  const hoursFor = (c: string) => own.get(c)?.hours ?? hoursOf(deg.courses[c]);
  const usedBy = new Map<string, string[]>();
  const byId = new Map(deg.groups.map((g) => [g.id, g]));
  const results: GroupResult[] = [];

  const tryUse = (g: DegreeGroup, c: string, blocked: Blocked[]): boolean => {
    if (usedBy.get(c)?.includes(g.id)) return false; // one course can't fill two items of a requirement
    for (const other of usedBy.get(c) ?? []) {
      const v = canShare(byId.get(other)!, g, deg.double_counting, deg.courses[c], c);
      if (v.allow !== true) {
        blocked.push({ code: c, other, verdict: v });
        return false;
      }
    }
    return true;
  };
  const commit = (g: DegreeGroup, c: string) => usedBy.set(c, [...(usedBy.get(c) ?? []), g.id]);
  // Completed courses first, so a requirement counts as done rather than "in progress" whenever it can.
  const order = (codes: string[]) => [...codes].sort((a, b) => (taken.get(a) === "in_progress" ? 1 : 0) - (taken.get(b) === "in_progress" ? 1 : 0));

  for (const g of deg.groups) {
    const used: Used[] = [];
    const blocked: Blocked[] = [];
    let hoursCaveat = false;
    const take = (c: string) => {
      commit(g, c);
      used.push({ code: c, status: taken.get(c)!, hours: hoursFor(c), ...(own.get(c)?.ap ? { ap: own.get(c)!.ap } : {}) });
    };
    let have = 0;
    let need = 0;
    let unit: GroupResult["unit"] = "items";
    const missingItems: string[][][] = [];

    // a hand-checked requirement, or a gen-ed the student says they've finished (#587), however its courses add up
    const byHand = (g.rule === "manual" || g.kind === "gened") && ticked.includes(g.id);

    if (g.rule === "manual") {
      need = 1;
    } else if (g.items.length && (g.rule === "all" || g.rule === "n_of")) {
      need = g.rule === "all" ? g.items.length : (g.n ?? 1);
      unit = "courses";
      for (const item of g.items) {
        if (have >= need) break;
        const alt = item.find((seq) => seq.every((c) => taken.has(c)) && seq.every((c) => tryUse(g, c, blocked)));
        if (alt) {
          alt.forEach(take);
          have += 1;
        } else missingItems.push(item);
      }
    } else if (g.rule === "n_of") {
      need = g.n ?? 1;
      unit = "courses";
      const cands = order([...taken.keys()].filter((c) => accepts(g, c, deg)));
      // satisfy "at least k from selector" first, then fill with anything else the group takes
      for (const [sel, k] of Object.entries(g.min_from)) {
        let got = used.filter((u) => selectorMatches(sel, u.code, deg.courses[u.code])).length;
        for (const c of cands) {
          if (got >= k || have >= need) break;
          if (used.some((u) => u.code === c) || !selectorMatches(sel, c, deg.courses[c]) || !tryUse(g, c, blocked)) continue;
          take(c);
          have += 1;
          got += 1;
        }
      }
      for (const c of cands) {
        if (have >= need) break;
        if (used.some((u) => u.code === c) || !tryUse(g, c, blocked)) continue;
        if (have === need - 1 && Object.entries(g.min_from).some(([sel, k]) => used.filter((u) => selectorMatches(sel, u.code, deg.courses[u.code])).length < k && !selectorMatches(sel, c, deg.courses[c])))
          continue; // the last slot must go to a course that meets "at least k from"
        take(c);
        have += 1;
      }
    } else if (g.rule === "hours") {
      need = g.hours ?? 0;
      unit = "hours";
      const cands = order([...taken.keys()].filter((c) => accepts(g, c, deg)));
      for (const c of cands) {
        if (have >= need) break;
        if (!tryUse(g, c, blocked)) continue;
        const course = deg.courses[c];
        if (course && course.cr[0] !== course.cr[1] && own.get(c)?.hours === undefined) hoursCaveat = true;
        const h = Math.min(hoursFor(c), g.max_hours[c] ?? Infinity);
        take(c);
        used[used.length - 1].hours = h;
        have += h;
      }
    }

    if (byHand) {
      need = need || 1;
      have = need;
      missingItems.length = 0;
    }

    const met = have >= need && need > 0;
    const anyInProgress = used.some((u) => u.status === "in_progress");
    const status: GroupStatus = met ? (anyInProgress ? "in_progress" : "done") : have > 0 || used.length ? "partial" : "open";
    results.push({ group: g, status, used, have: Math.min(have, need), need, unit, missingItems, blocked, hoursCaveat, byHand });
  }
  return { results, usedBy };
}

export type HoursSoFar = { done: number; inProgress: number; unknown: string[]; variable: boolean };

/**
 * Credit hours in My courses (completed and credit, then in progress), counting AP credit at CITL's hours. `lookup`
 * gives a course's [min, max] hours from the course data; courses it doesn't know are listed in `unknown`.
 */
export function hoursSoFar(mine: MyCourse[], lookup: (code: string) => [number, number] | null): HoursSoFar {
  const out: HoursSoFar = { done: 0, inProgress: 0, unknown: [], variable: false };
  for (const c of mine) {
    const cr = c.hours !== undefined ? ([c.hours, c.hours] as [number, number]) : lookup(code(c));
    if (!cr) {
      out.unknown.push(code(c));
      continue;
    }
    if (cr[0] !== cr[1]) out.variable = true;
    if (c.status === "in_progress") out.inProgress += cr[0];
    else out.done += cr[0];
  }
  return out;
}

/** "3", "3 OR 4", "1 TO 4" (the search index's hours text) as [min, max]. */
export function parseHours(text: string | undefined): [number, number] | null {
  const nums = (text ?? "").match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
  return nums.length ? [Math.min(...nums), Math.max(...nums)] : null;
}

export function needText(r: GroupResult): string {
  const left = Math.max(0, r.need - r.have);
  if (r.byHand) return "Marked as done";
  if (r.group.rule === "manual") return "Mark it done when it's met";
  if (left === 0) return r.status === "in_progress" ? "Met once your in-progress courses finish" : "Met";
  if (r.unit === "hours") return `${left} more hour${left === 1 ? "" : "s"} (${r.have} of ${r.need})`;
  return `${left} more course${left === 1 ? "" : "s"} (${r.have} of ${r.need})`;
}

/** Courses that could still fill a group: the missing listed items, or the eligible list for a `from` group. */
export function options(r: GroupResult, deg: Degree, taken: Set<string>): string[] {
  const g = r.group;
  const codes = r.missingItems.length ? r.missingItems.flat(2) : g.from.length ? g.eligible : [];
  return [...new Set(codes)].filter((c) => !taken.has(c) && !(g.from.length && g.exclude.includes(c)));
}

export type DoubleMark = { group: DegreeGroup; verdict: Verdict };

/** Other unfinished groups this course would also fill, with whether the rules let it count for both. */
export function alsoCounts(c: string, from: DegreeGroup, open: GroupResult[], deg: Degree): DoubleMark[] {
  return open
    .filter((r) => r.group.id !== from.id && r.status !== "done" && r.status !== "in_progress" && r.group.rule !== "manual" && accepts(r.group, c, deg))
    .map((r) => ({ group: r.group, verdict: canShare(from, r.group, deg.double_counting, deg.courses[c], c) }));
}


export type OverlapCheck = {
  rule: OverlapRule;
  unit: "hours" | "courses";
  need: number;
  have: number;
  distinct: string[]; // the minor's courses that count toward it
  shared: string[]; // the minor's courses that don't, because the major (or another minor) uses them too
  maybe: string[]; // counted, but also on the major's (or another minor's) hand-ticked lists, so they may count there
};

/** What the major and the student's other minors use (`major`, `minors`), and what their hand-ticked lists name. */
export type OtherPrograms = { major: Set<string>; minors: Set<string>; majorLists: Set<string>; minorLists: Set<string> };
export const NO_PROGRAMS: OtherPrograms = { major: new Set(), minors: new Set(), majorLists: new Set(), minorLists: new Set() };

/** The courses a checklist counts toward the program's own requirements: its gen-eds aren't "the major". */
export function programCourses(ev: Evaluation): Set<string> {
  const out = new Set<string>();
  for (const r of ev.results) if (r.group.kind === "program") for (const u of r.used) out.add(u.code);
  return out;
}

/** Courses named in a program's hand-ticked requirements: they may count toward it, but the checklist can't tell. */
export function listedByHand(deg: Degree): Set<string> {
  const out = new Set<string>();
  for (const g of deg.groups) if (g.kind === "program" && g.rule === "manual") for (const item of g.items) for (const alt of item) for (const c of alt) out.add(c);
  return out;
}

/** "CS 4--" (AP elective credit) is at the 400 level like "CS 410". */
const levelOf = (c: string) => Number(/^\S+ (\d)/.exec(c)?.[1] ?? 0) * 100;

/**
 * Where a minor stands on each of its overlap rules. Its coursework: courses in My courses that its requirement lists
 * take (or that match the rule's `from`), at `min_level` or above. They count unless the major (or, with `minors_too`,
 * another minor) uses them too. `hoursFor` gives a course's credit hours.
 */
export function overlapChecks(minor: Degree, mine: MyCourse[], other: OtherPrograms, hoursFor: (code: string) => number): OverlapCheck[] {
  return (minor.major_overlap ?? []).map((rule) => {
    const counts = (c: string) =>
      rule.from?.length ? rule.from.some((s) => selectorMatches(s, c, minor.courses[c])) && !rule.exclude?.includes(c) : minor.groups.some((g) => accepts(g, c, minor));
    const cands = [...new Set(mine.map(code))].filter((c) => counts(c) && levelOf(c) >= (rule.min_level ?? 0));
    const used = (c: string) => other.major.has(c) || (!!rule.minors_too && other.minors.has(c));
    const listed = (c: string) => other.majorLists.has(c) || (!!rule.minors_too && other.minorLists.has(c));
    const distinct = cands.filter((c) => !used(c));
    const unit = rule.distinct_courses ? "courses" : "hours";
    return {
      rule,
      unit,
      need: rule.distinct_courses ?? rule.distinct_hours ?? 0,
      have: unit === "courses" ? distinct.length : distinct.reduce((t, c) => t + hoursFor(c), 0),
      distinct,
      shared: cands.filter(used),
      maybe: distinct.filter(listed),
    };
  });
}

// Tracks: some programs ask the student to pick one track (the Economics minor's Microeconomics, Macroeconomics and
// Econometrics tracks, Physics's five). The catalog importer keeps each as groups named "... Track". Civil Engineering
// asks for two picks: a "... Primary" and a "... Secondary" field (D181).

/** The track a group belongs to: its name, when that ends in "Track", "Primary" or "Secondary" (ignoring a trailing "(two options)"). */
export function trackOf(g: Pick<DegreeGroup, "name">): string | null {
  const name = g.name.replace(/\s*\([^)]*\)\s*$/, "").trim();
  return / (Track|Primary|Secondary)$/.test(name) ? name : null;
}

const isSecondary = (t: string) => t.endsWith(" Secondary");
const fieldName = (t: string) => t.replace(/ (Primary|Secondary)$/, "");

export const trackSlug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The tracks a student picks one of: two or more differently named "... Track" groups; [] when there's no choice. */
export function tracksOf(deg: Pick<Degree, "groups">): string[] {
  const names = [...new Set(deg.groups.map(trackOf).filter((t): t is string => !!t))];
  return names.length > 1 ? names : [];
}

const PICK_NOTE = /select one of the following tracks/i;

/**
 * The picks a program asks for, given the slugs picked so far. A program with "... Secondary" groups has two: the
 * secondary field must differ from the primary one, and isn't asked for when the first pick is a track of its own
 * (Civil Engineering's General Option stands in for both fields).
 */
function choicesOf(tracks: string[], slugs: string[]): Choice[] {
  const pick = (options: string[]) => options.find((t) => slugs.includes(trackSlug(t))) ?? null;
  const first = tracks.filter((t) => !isSecondary(t));
  const picked = pick(first);
  const primary = first.some((t) => t.endsWith(" Primary"));
  const out: Choice[] = first.length ? [{ label: primary ? "Primary field" : "Track", options: first, picked }] : [];
  const second = tracks.filter((t) => isSecondary(t) && (!picked || fieldName(t) !== fieldName(picked)));
  if (second.length && (!picked || picked.endsWith(" Primary"))) out.push({ label: "Secondary field", options: second, picked: pick(second) });
  return out;
}

/**
 * The program with only the picked tracks' groups, beside everything outside the tracks. Until a pick is made, one
 * "Pick a track" requirement stands where its tracks were, so the program can't look finished. The catalog's bare
 * "Students will select one of the following tracks:" line is dropped: the picker says it.
 */
export function withTrack(deg: Degree, slugs: string[]): Degree {
  const tracks = tracksOf(deg);
  if (!tracks.length) return deg;
  const choices = choicesOf(tracks, slugs);
  const groups: DegreeGroup[] = [];
  for (const g of deg.groups) {
    const t = trackOf(g);
    if (!t) {
      if (!(g.rule === "manual" && !g.items.length && !g.from.length && g.notes.length === 1 && PICK_NOTE.test(g.notes[0]))) groups.push(g);
      continue;
    }
    const i = choices.findIndex((c) => c.options.includes(t));
    if (i < 0) continue; // a secondary field that can't be picked with this primary one
    const { label, options, picked } = choices[i];
    const id = i ? `track-${i + 1}` : "track";
    if (picked ? t === picked : !groups.some((x) => x.id === id)) {
      groups.push(picked ? g : { ...g, id, name: `Pick a ${label.toLowerCase()}`, rule: "manual", n: null, hours: null, items: [], from: [], eligible: [], notes: [`Choose one: ${options.join(", ")}.`] });
    }
  }
  return { ...deg, groups, choices };
}
