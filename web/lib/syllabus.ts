// Syllabus facts on reviews (#529, DECISIONS D162): how the grade is split, the midterms, dropped scores, the letter
// grade cutoffs, attendance, late work, extra credit and group work, as a student who took the class reports them.
// No syllabus file or text is ever taken: instructors own their syllabi's copyright (Senate GP.18.04) and the Student
// Code (§ 1-302(t)) bars students from distributing course materials. Only a link to a syllabus the instructor posted
// where anyone can open it is kept, and only its address. The site, the API and the database check the same shapes:
// `syllabusProblems` here, `private.syllabus_ok` in supabase/migrations/20261214000000_syllabus_facts.sql.

/** The parts a grade is split into; a course's own part is typed, up to MAX_PART_TEXT characters. */
export const GRADE_PARTS = [
  "Midterm exams",
  "Final exam",
  "Homework",
  "Quizzes",
  "Labs",
  "Projects",
  "Papers",
  "Participation",
  "Attendance",
  "iClicker",
  "Discussion section",
] as const;
export const MAX_WEIGHTS = 12;
export const MAX_PART_TEXT = 40;
export const MAX_DROP = 10;
export const MAX_MIDTERMS = 6;
export const MAX_LINK = 300;

/** Where the midterms were given: value, the form's label, and how the facts say it. */
export const MIDTERM_WHERE = [
  ["in_class", "In class", "in class"],
  ["evening", "Evening exam", "as evening exams"],
  ["cbtf", "CBTF", "at the CBTF"],
  ["online", "Online", "online"],
  ["take_home", "Take-home", "take-home"],
] as const;
export type MidtermWhere = (typeof MIDTERM_WHERE)[number][0];

export const CUTOFFS = [
  ["fixed", "Fixed cutoffs"],
  ["curved", "Curved"],
] as const;
export type Cutoffs = (typeof CUTOFFS)[number][0];

export const SYLLABUS_ATTENDANCE = [
  ["graded", "Graded", "Attendance graded"],
  ["required", "Required, not graded", "Attendance required, not graded"],
  ["not_required", "Not required", "Attendance not required"],
] as const;
export type SyllabusAttendance = (typeof SYLLABUS_ATTENDANCE)[number][0];

export const LATE = [
  ["none", "Not accepted"],
  ["penalty", "Points off a day"],
  ["grace", "Grace days"],
] as const;
export type Late = (typeof LATE)[number][0];

/** One part of the grade: its share in whole percents and, optionally, how many of its lowest scores are dropped. */
export type Weight = { part: string; pct: number; drop?: number | null };

/** What a student reports from the syllabus; every answer optional, null when not given. */
export type SyllabusFacts = {
  /** empty, or parts whose percents add up to 100 */
  weights: Weight[];
  midterms: number | null;
  midterm_where: MidtermWhere | null;
  cutoffs: Cutoffs | null;
  /** the lowest score for an A, only with fixed cutoffs */
  a_cutoff: number | null;
  attendance: SyllabusAttendance | null;
  late: Late | null;
  /** percent off a day (penalty) or grace days for the term (grace) */
  late_n: number | null;
  extra_credit: boolean | null;
  group_work: boolean | null;
  /** a public https address of the syllabus, never Canvas or another login page */
  link: string | null;
};

export const NO_FACTS: SyllabusFacts = {
  weights: [],
  midterms: null,
  midterm_where: null,
  cutoffs: null,
  a_cutoff: null,
  attendance: null,
  late: null,
  late_n: null,
  extra_credit: null,
  group_work: null,
  link: null,
};

const KEYS = new Set(Object.keys(NO_FACTS));

/**
 * Hosts that need a sign-in, or keep files a student may have copied: a link there is refused (#529). Canvas, Box,
 * Google Drive and Docs, OneDrive and SharePoint, and the university's login and course-site hosts.
 */
const LOGIN_HOSTS = [
  "canvas.illinois.edu",
  "instructure.com",
  "box.com",
  "drive.google.com",
  "docs.google.com",
  "onedrive.live.com",
  "1drv.ms",
  "sharepoint.com",
  "login.illinois.edu",
  "shibboleth.illinois.edu",
  "learn.illinois.edu",
  "compass2g.illinois.edu",
  "mediaspace.illinois.edu",
  "prairielearn.com",
  "gradescope.com",
  "campuswire.com",
  "piazza.com",
  "edstem.org",
];

/** Why a syllabus link can't be kept, or null when it can: an https address anyone can open, not a login page. */
export function linkProblem(link: string): string | null {
  if (link.length > MAX_LINK) return `a syllabus link under ${MAX_LINK} characters`;
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return "a syllabus link that starts with https://";
  }
  if (u.protocol !== "https:" || /\s/.test(link) || u.username || u.password) return "a syllabus link that starts with https://";
  const host = u.hostname.toLowerCase();
  if (LOGIN_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)))
    return "a syllabus link anyone can open: Canvas, Box, Google Drive and other sign-in pages can't be shared";
  return null;
}

/** A syllabus link fit to put in an href, or null: the same rule as `linkProblem`, so a stored `javascript:` can't run. */
export const syllabusHref = (link: unknown): string | null => (typeof link === "string" && linkProblem(link) === null ? link : null);

const int = (x: unknown, lo: number, hi: number) => typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi;
const oneOf = (list: readonly (readonly [string, ...string[]])[], x: unknown) => typeof x === "string" && list.some(([k]) => k === x);
const nullOr = (x: unknown, ok: (x: unknown) => boolean) => x === null || x === undefined || ok(x);

/** Whether a set of facts answers nothing; such a set is sent as null. */
function isEmptyFacts(f: SyllabusFacts): boolean {
  return (
    f.weights.length === 0 &&
    f.midterms === null &&
    f.midterm_where === null &&
    f.cutoffs === null &&
    f.attendance === null &&
    f.late === null &&
    f.extra_credit === null &&
    f.group_work === null &&
    !f.link
  );
}

/** The sum of the weights' percents. */
const weightTotal = (ws: readonly Weight[]) => ws.reduce((t, w) => t + (Number.isFinite(w.pct) ? w.pct : 0), 0);

/**
 * What's wrong with a set of syllabus facts, [] when they can be stored. The form, the API (via `postProblems`) and
 * private.syllabus_ok agree on these shapes.
 */
export function syllabusProblems(x: unknown): string[] {
  if (!x || typeof x !== "object" || Array.isArray(x)) return ["the syllabus facts, as a JSON object"];
  const f = x as Record<string, unknown>;
  const out: string[] = [];
  if (Object.keys(f).some((k) => !KEYS.has(k))) out.push("only the syllabus questions the form asks");
  const ws = f.weights ?? [];
  if (!Array.isArray(ws) || ws.length > MAX_WEIGHTS) out.push(`at most ${MAX_WEIGHTS} parts of the grade`);
  else {
    const parts = new Set<string>();
    let bad = false;
    for (const w of ws as unknown[]) {
      const r = (w ?? {}) as Record<string, unknown>;
      const keysOk = w !== null && typeof w === "object" && !Array.isArray(w) && Object.keys(r).every((k) => k === "part" || k === "pct" || k === "drop");
      const part = r.part;
      if (!keysOk || typeof part !== "string" || part !== part.trim() || part.length < 1 || part.length > MAX_PART_TEXT || parts.has(part) || !int(r.pct, 1, 100) || !nullOr(r.drop, (d) => int(d, 0, MAX_DROP)))
        bad = true;
      else parts.add(part);
    }
    if (bad) out.push(`each part of the grade once, named in up to ${MAX_PART_TEXT} characters, with a whole percent from 1 to 100 and at most ${MAX_DROP} dropped scores`);
    else if (ws.length && weightTotal(ws as Weight[]) !== 100) out.push(`grade parts that add up to 100% (they add up to ${weightTotal(ws as Weight[])}%)`);
  }
  if (!nullOr(f.midterms, (n) => int(n, 0, MAX_MIDTERMS))) out.push(`how many midterms, 0 to ${MAX_MIDTERMS}`);
  if (!nullOr(f.midterm_where, (w) => oneOf(MIDTERM_WHERE, w))) out.push("where the midterms were given, from the list");
  if (!nullOr(f.cutoffs, (c) => oneOf(CUTOFFS, c))) out.push("fixed cutoffs or a curve");
  if (!nullOr(f.a_cutoff, (n) => int(n, 50, 100)) || (f.a_cutoff != null && f.cutoffs !== "fixed")) out.push("the A cutoff, 50 to 100, only with fixed cutoffs");
  if (!nullOr(f.attendance, (a) => oneOf(SYLLABUS_ATTENDANCE, a))) out.push("the attendance policy, from the list");
  if (!nullOr(f.late, (l) => oneOf(LATE, l))) out.push("the late work policy, from the list");
  if (!nullOr(f.late_n, (n) => int(n, 1, 100)) || (f.late_n != null && f.late !== "penalty" && f.late !== "grace")) out.push("the late penalty or grace days, 1 to 100, only with that policy");
  if (!nullOr(f.extra_credit, (b) => typeof b === "boolean")) out.push("whether there was extra credit");
  if (!nullOr(f.group_work, (b) => typeof b === "boolean")) out.push("whether there was group work");
  if (!nullOr(f.link, (l) => typeof l === "string")) out.push("a syllabus link, as text");
  else if (typeof f.link === "string") {
    const p = linkProblem(f.link);
    if (p) out.push(p);
  }
  if (!out.length && isEmptyFacts({ ...NO_FACTS, ...(f as Partial<SyllabusFacts>) })) out.push("at least one syllabus answer, or none at all");
  return out;
}

/** Facts as they're sent and stored: every key, typed parts trimmed, empty answers null; null when nothing is answered. */
export function cleanFacts(f: SyllabusFacts | null | undefined): SyllabusFacts | null {
  if (!f) return null;
  const out: SyllabusFacts = {
    ...NO_FACTS,
    ...f,
    weights: (f.weights ?? []).map((w) => (w.drop ? { part: w.part.trim(), pct: w.pct, drop: w.drop } : { part: w.part.trim(), pct: w.pct })),
    a_cutoff: f.cutoffs === "fixed" ? f.a_cutoff : null,
    late_n: f.late === "penalty" || f.late === "grace" ? f.late_n : null,
    link: f.link?.trim() || null,
  };
  return isEmptyFacts(out) ? null : out;
}

/** "Homework 20% (lowest 2 dropped)". */
export const weightLabel = (w: Weight) => `${w.part} ${w.pct}%${w.drop ? ` (lowest ${w.drop} dropped)` : ""}`;

/** One line per answered question other than the weights, the way a course page says them. */
export function factLines(f: SyllabusFacts): string[] {
  const out: string[] = [];
  if (f.midterms !== null) {
    const where = MIDTERM_WHERE.find(([k]) => k === f.midterm_where)?.[2];
    out.push(f.midterms === 0 ? "No midterms" : `${f.midterms} ${f.midterms === 1 ? "midterm" : "midterms"}${where ? `, ${where}` : ""}`);
  } else if (f.midterm_where) out.push(`Midterms ${MIDTERM_WHERE.find(([k]) => k === f.midterm_where)?.[2]}`);
  if (f.cutoffs === "curved") out.push("Curved");
  else if (f.cutoffs === "fixed") out.push(f.a_cutoff ? `Fixed cutoffs, an A from ${f.a_cutoff}%` : "Fixed cutoffs");
  const a = SYLLABUS_ATTENDANCE.find(([k]) => k === f.attendance);
  if (a) out.push(a[2]);
  if (f.late === "none") out.push("Late work not accepted");
  else if (f.late === "penalty") out.push(f.late_n ? `Late work: ${f.late_n}% off a day` : "Late work: points off a day");
  else if (f.late === "grace") out.push(f.late_n ? `${f.late_n} grace ${f.late_n === 1 ? "day" : "days"} for late work` : "Grace days for late work");
  if (f.extra_credit !== null) out.push(f.extra_credit ? "Extra credit offered" : "No extra credit");
  if (f.group_work !== null) out.push(f.group_work ? "Group work" : "No group work");
  return out;
}

/** The weights as one key, parts in order, so identical splits group together. */
const weightsKey = (ws: readonly Weight[]) =>
  [...ws]
    .sort((a, b) => a.part.localeCompare(b.part))
    .map((w) => `${w.part}:${w.pct}:${w.drop ?? 0}`)
    .join("|");

/** A course's approved facts for one professor: the latest term's, the most common answer to each question. */
export type SyllabusSummary = {
  term: string;
  /** how many students gave facts for that term */
  students: number;
  weights: Weight[];
  /** how many of them gave those exact weights */
  weightsCount: number;
  facts: SyllabusFacts;
  link: string | null;
};

const termRank = (t: string) => {
  const m = /^(\d{4})-(sp|su|fa|wi)$/.exec(t);
  return m ? Number(m[1]) * 4 + ["wi", "sp", "su", "fa"].indexOf(m[2]) : -1;
};

/** The most common non-null value and its count; ties go to the one seen first. */
function mode<T>(xs: readonly (T | null)[]): T | null {
  const counts = new Map<string, { v: T; n: number }>();
  for (const x of xs) {
    if (x === null || x === undefined) continue;
    const k = JSON.stringify(x);
    const c = counts.get(k);
    if (c) c.n += 1;
    else counts.set(k, { v: x, n: 1 });
  }
  let best: { v: T; n: number } | null = null;
  for (const c of counts.values()) if (!best || c.n > best.n) best = c;
  return best?.v ?? null;
}

/**
 * Sums up the approved facts of the reviews that name professor `key` (or, with key null, every professor): only the
 * latest term that has any, since a syllabus changes from term to term. Each question's answer is the one most
 * students gave. Null when there are none.
 */
export function syllabusSummary(list: readonly { professor?: string | null; term: string | null; syllabus?: SyllabusFacts | null }[], key: string | null): SyllabusSummary | null {
  const all = list.filter((r): r is typeof r & { term: string } => Boolean(r.syllabus && r.term) && (key === null || r.professor === key));
  if (!all.length) return null;
  const term = all.reduce((t, r) => (termRank(r.term) > termRank(t) ? r.term : t), all[0].term);
  const rows = all.filter((r) => r.term === term).map((r) => ({ ...NO_FACTS, ...r.syllabus! }));
  const withWeights = rows.filter((f) => f.weights.length);
  const groups = new Map<string, { ws: Weight[]; n: number }>();
  for (const f of withWeights) {
    const k = weightsKey(f.weights);
    const g = groups.get(k);
    if (g) g.n += 1;
    else groups.set(k, { ws: f.weights, n: 1 });
  }
  let top: { ws: Weight[]; n: number } | null = null;
  for (const g of groups.values()) if (!top || g.n > top.n) top = g;
  const pick = <K extends keyof SyllabusFacts>(k: K) => mode(rows.map((f) => f[k])) as SyllabusFacts[K];
  const cutoffs = pick("cutoffs");
  const late = pick("late");
  const facts: SyllabusFacts = {
    weights: top?.ws ?? [],
    midterms: pick("midterms"),
    midterm_where: pick("midterm_where"),
    cutoffs,
    a_cutoff: cutoffs === "fixed" ? mode(rows.filter((f) => f.cutoffs === "fixed").map((f) => f.a_cutoff)) : null,
    attendance: pick("attendance"),
    late,
    late_n: late === "penalty" || late === "grace" ? mode(rows.filter((f) => f.late === late).map((f) => f.late_n)) : null,
    extra_credit: pick("extra_credit"),
    group_work: pick("group_work"),
    link: pick("link"),
  };
  return { term, students: rows.length, weights: facts.weights, weightsCount: top?.n ?? 0, facts, link: facts.link };
}

/**
 * A points-based course's parts as whole percents that add up to exactly 100 (#529): each part's share, rounded down,
 * then the leftover points go to the parts with the largest remainders. [] when the points don't add up to more than 0.
 */
export function pointsToPercents(points: readonly number[]): number[] {
  const total = points.reduce((t, p) => t + (p > 0 ? p : 0), 0);
  if (!(total > 0)) return [];
  const exact = points.map((p) => ((p > 0 ? p : 0) * 100) / total);
  const out = exact.map(Math.floor);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let left = 100 - out.reduce((t, p) => t + p, 0), k = 0; left > 0; left--, k++) out[order[k % order.length][1]] += 1;
  return out;
}
