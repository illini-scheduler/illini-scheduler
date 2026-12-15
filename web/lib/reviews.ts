// Course reviews (#128): the Reviews page's form, what it posts and what it shows. A review is kept in this browser
// (localStorage) and posted to POST /v1/reviews (#132) after the student signs in with their Illinois account
// (DECISIONS D100). The API checks the address ends in @illinois.edu, keeps only a keyed hash of it (one review per
// student, course and term) and shows no name. The questions are provisional until Reviews 3 (#131) settles them (D84).
import { API_URL, PUBLISHABLE_KEY, SUPABASE_URL } from "./backend";
import { noticeHidden } from "./saved";
import { finishSignIn, SIGN_IN_PARAM, startSignIn } from "./session";
import { basePath, termLabel } from "./format";
import { loadData } from "./load";
import { search } from "./search";
import { parseRestrictions } from "./restrictions";
import { normCourse } from "./sections";
import type { Course, Rmp, SearchCourse, SearchIndex } from "./types";
import type { ReviewStats } from "./score";
import type { CourseReviews } from "./rank";
import { cleanFacts, syllabusProblems, type SyllabusFacts } from "./syllabus";

export type ReviewDraft = {
  /** subject and number, "CS" and "124" */
  s: string;
  n: string;
  /** the term the student took it, "2026-fa" */
  term: string;
  /** the professor's key in the course file ("challen|geoffrey") and name, or null when not given */
  prof: string | null;
  profName: string | null;
  /** taken with a teaching assistant instead of a professor (D137); prof is then null. Missing on older drafts. */
  ta?: boolean;
  /** hours a week spent on the class, lectures included, 0 to 40 */
  hours: number | null;
  /** taken for the student's major (or a minor in it) */
  major: boolean | null;
  attendance: Attendance | null;
  /** short descriptions of the professor's teaching, from TAGS */
  tags: string[];
  /** 1 (easy) to 5 (hard) */
  difficulty: number | null;
  again: boolean | null;
  /** how good the class was overall, 1 (poor) to 5 (excellent); null only on drafts saved before it was asked (#426) */
  quality: number | null;
  /** the grade the student got, or null when they'd rather not say; only ever shown in totals (#426, D134) */
  grade: Grade | null;
  /** up to MAX_TAGS of COURSE_TAGS: how the course is run */
  courseTags: string[];
  /** how the course is run (#456), each optional: the final, where assignments go (up to MAX_PLATFORMS) and the textbook */
  finalFormat: FinalFormat | null;
  /** the final as typed when it's Other (#535); missing on older drafts */
  finalOther?: string | null;
  /** how many midterms, 0 to 4 (4 or more), and where (#535); missing on older drafts */
  midterms?: number | null;
  midtermWhere?: MidtermWhere | null;
  platforms: string[];
  textbook: Textbook | null;
  /** what the syllabus said (#529): grading weights, exams and policies; null or missing when not given */
  syllabus?: SyllabusFacts | null;
  comment: string;
  /** when it was last saved, an ISO date */
  saved: string;
  /** when it was posted, an ISO date; left out until then */
  posted?: string;
};

export type Attendance = "required" | "optional";
export const ATTENDANCE: [Attendance, string][] = [
  ["required", "Required"],
  ["optional", "Not required"],
];

/**
 * One-tap descriptions of the professor's teaching, so a reader gets the gist without the comment. About the teaching,
 * never the person (#131's posting policy). Shown first on a review, good ones before bad.
 */
export const TAGS: { good: readonly string[]; bad: readonly string[] } = {
  good: ["Clear lectures", "Helpful office hours", "Fair grading", "Good feedback", "Engaging", "Organized", "Responds quickly"],
  bad: ["Unclear lectures", "Tough grader", "Hard exams", "Little feedback", "Disorganized", "Heavy workload", "Slow to respond"],
};
export const MAX_TAGS = 5;
const TAG_SET = new Set([...TAGS.good, ...TAGS.bad]);

/**
 * One-tap descriptions of how the course is run, apart from the professor's teaching (#426, D134): green for what most
 * students take as good news, red for the rest. Up to MAX_TAGS, shown before the professor's tags.
 */
export const COURSE_TAGS: { good: readonly string[]; bad: readonly string[] } = {
  good: ["Curved exams", "Participation", "Projects"],
  // Lots of reading is red since D143
  bad: ["Lots of reading", "Lots of quizzes", "Weekly homework"],
};
const COURSE_TAG_SET = new Set([...COURSE_TAGS.good, ...COURSE_TAGS.bad]);

/** Good tags first, then bad, each in their list's order (TAGS, or COURSE_TAGS). */
export const sortTags = (tags: string[], list: typeof TAGS = TAGS) => [...list.good, ...list.bad].filter((t) => tags.includes(t));
export const sortCourseTags = (tags: string[]) => sortTags(tags, COURSE_TAGS);
export const isGoodTag = (t: string) => TAGS.good.includes(t) || COURSE_TAGS.good.includes(t);

/** How good the class was overall, 1 to 5 (#426). */
export const QUALITY = ["Poor", "Fair", "Good", "Very good", "Excellent"] as const;

/** The grades a student can give (#426): letters, pass or credit, and withdrew. "Rather not say" is null. */
export const GRADES = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "F", "P", "W"] as const;
export type Grade = (typeof GRADES)[number];
export const gradeLabel = (g: Grade) => (g === "P" ? "Pass or credit" : g === "W" ? "Withdrew (W)" : g);

/** How the final was given (#456, D148): its value, the form's button and how a review says it. */
export const FINAL_FORMATS = [
  ["in_person", "In-person exam", "Final: in-person exam"],
  ["online", "Online exam", "Final: online exam"],
  ["project", "Final project", "Final: a project"],
  ["presentation", "Capstone or presentation", "Final: capstone or presentation"],
  ["none", "No final", "No final"],
  ["other", "Other", "Final: another format"],
] as const;
export type FinalFormat = (typeof FINAL_FORMATS)[number][0];
export const MAX_FINAL_TEXT = 40;

/** How many midterms (#535, D163): the value, the form's button. 4 means 4 or more. */
export const MIDTERM_COUNTS = [
  [0, "None"],
  [1, "1"],
  [2, "2"],
  [3, "3"],
  [4, "4 or more"],
] as const;

/** Where the midterms were given (#535): value, the form's button, and how a review says it. */
export const MIDTERM_WHERE = [
  ["in_class", "In class", "in class"],
  ["evening", "Evening exam", "as evening exams"],
  ["cbtf", "CBTF", "at the CBTF"],
  ["online", "Online", "online"],
  ["take_home", "Take-home", "take-home"],
] as const;
export type MidtermWhere = (typeof MIDTERM_WHERE)[number][0];
const WHERE_SET = new Set<string>(MIDTERM_WHERE.map(([k]) => k));

/**
 * Where assignments are turned in (#456, D148): only platforms UIUC's course pages name. A course's own platform goes
 * in Other, as typed text of up to MAX_PLATFORM_TEXT characters.
 */
export const PLATFORMS = ["Canvas", "PrairieLearn", "Gradescope", "WebAssign", "Blackboard"] as const;
export const MAX_PLATFORMS = 3;
export const MAX_PLATFORM_TEXT = 40;

/** Whether the course needed its textbook (#456): what the student saw in the class, not the bookstore's list. */
export const TEXTBOOKS = [
  ["required", "Required", "Textbook required"],
  ["optional", "Optional", "Textbook optional"],
  ["none", "None used", "No textbook used"],
] as const;
export type Textbook = (typeof TEXTBOOKS)[number][0];

const FINAL_SET = new Set<string>(FINAL_FORMATS.map(([k]) => k));
const TEXTBOOK_SET = new Set<string>(TEXTBOOKS.map(([k]) => k));

/** Whether a platform pick can be stored: a listed name, or typed text of 1 to MAX_PLATFORM_TEXT characters. */
const platformOk = (p: unknown) => typeof p === "string" && p === p.trim() && p.length > 0 && p.length <= MAX_PLATFORM_TEXT;

/** "Canvas", "Canvas and PrairieLearn", "Canvas, Gradescope and PrairieLearn". */
const andList = (xs: readonly string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** Listed platforms first, in PLATFORMS order, then typed ones as given. */
export const sortPlatforms = (ps: readonly string[]) => [...PLATFORMS.filter((p) => ps.includes(p)), ...ps.filter((p) => !(PLATFORMS as readonly string[]).includes(p))];

/** A review's answers about how the course is run, as the public view and the API name them (#456, #535). */
export type CourseRun = {
  final_format?: FinalFormat | null;
  final_other?: string | null;
  midterms?: number | null;
  midterm_where?: MidtermWhere | null;
  platforms?: readonly string[];
  textbook?: Textbook | null;
};

/** "Final: in-person exam", or what the student typed for Other (#535); null when not answered. */
function finalLabel(r: Pick<CourseRun, "final_format" | "final_other">): string | null {
  if (r.final_format === "other" && r.final_other) return `Final: ${r.final_other}`;
  return FINAL_FORMATS.find(([k]) => k === r.final_format)?.[2] ?? null;
}

/** "No midterms", "2 midterms, at the CBTF", "4 or more midterms" (#535); null when not answered. */
function midtermsLabel(r: Pick<CourseRun, "midterms" | "midterm_where">): string | null {
  if (r.midterms == null) return null;
  if (r.midterms === 0) return "No midterms";
  const where = MIDTERM_WHERE.find(([k]) => k === r.midterm_where)?.[2];
  const n = r.midterms >= 4 ? "4 or more midterms" : `${r.midterms} ${r.midterms === 1 ? "midterm" : "midterms"}`;
  return where ? `${n}, ${where}` : n;
}

/** "Assignment platform: Canvas and PrairieLearn" (#535); null when not answered. */
const platformLabel = (ps: readonly string[] | undefined) => (ps?.length ? `Assignment platform: ${andList(sortPlatforms(ps))}` : null);

/** A review card's heading (#544): "ATMS 120, Fall 2026", or just the class when the term isn't known. */
export const reviewHeading = (r: { subject: string; number: string; term: string | null }) => `${r.subject} ${r.number}${r.term ? `, ${termLabel(r.term)}` : ""}`;

/** What a review shows for an answer it doesn't give (#544). */
const NOT_GIVEN = "-";

/** What a review's Details view lists (#537): every course answer as [label, value], NOT_GIVEN when not answered. */
export function courseDetails(r: CourseRun & { hours: number | null; major: boolean | null; attendance: Attendance | null; again: boolean | null }): [string, string][] {
  const NO = NOT_GIVEN;
  const strip = (l: string | null, prefix: string) => (l ? l.slice(prefix.length) : NO);
  const book = TEXTBOOKS.find(([k]) => k === r.textbook)?.[1];
  return [
    ["The final", r.final_format === "other" && r.final_other ? r.final_other : (FINAL_FORMATS.find(([k]) => k === r.final_format)?.[1] ?? NO)],
    ["Midterms", midtermsLabel(r) ?? NO],
    ["Assignment platform", strip(platformLabel(r.platforms), "Assignment platform: ")],
    ["The textbook", book ?? NO],
    ["Hours a week", r.hours == null ? NO : `${r.hours} ${r.hours === 1 ? "hour" : "hours"}`],
    ["For their major", r.major == null ? NO : r.major ? "Yes" : "No"],
    ["Attendance", r.attendance == null ? NO : r.attendance === "required" ? "Required" : "Not required"],
    ["Would take it again", r.again == null ? NO : r.again ? "Yes" : "No"],
  ];
}

/**
 * A review's answers about how the course is run, as one line, only for the answers given (#456, #535):
 * "Final: in-person exam. 2 midterms, at the CBTF. Assignment platform: Canvas. Textbook required." "" when none.
 */
export function courseRunLine(r: CourseRun): string {
  const out: string[] = [];
  for (const l of [finalLabel(r), midtermsLabel(r), platformLabel(r.platforms)]) if (l) out.push(`${l}.`);
  const t = TEXTBOOKS.find(([k]) => k === r.textbook);
  if (t) out.push(`${t[2]}.`);
  return out.join(" ");
}

/** A question about how the course is run shows in a course's summary once this many reviews answer it (#456, D148). @public: D148.4 names it. */
export const MIN_RUN_ANSWERS = 3;

/**
 * A course's reviews summed up for how the course is run (#456): for each question answered by MIN_RUN_ANSWERS or more
 * reviews, the most common answer and how many gave it, like "Final: in-person exam, 6 of 8 who answered". For the
 * platforms, the one picked most. Ties go to the earlier answer in the form's list.
 */
export function courseRunSummary(list: readonly CourseRun[]): string[] {
  const top = (answers: string[], order: readonly string[]) => {
    const count = new Map<string, number>();
    for (const a of answers) count.set(a, (count.get(a) ?? 0) + 1);
    const rank = (a: string) => (order.includes(a) ? order.indexOf(a) : order.length);
    return [...count].sort(([a, n], [b, m]) => m - n || rank(a) - rank(b) || a.localeCompare(b))[0];
  };
  const out: string[] = [];
  const finals = list.flatMap((r) => (r.final_format && FINAL_SET.has(r.final_format) ? [r.final_format] : []));
  if (finals.length >= MIN_RUN_ANSWERS) {
    const [k, n] = top(finals, FINAL_FORMATS.map(([x]) => x));
    out.push(`${FINAL_FORMATS.find(([x]) => x === k)![2]}, ${n} of ${finals.length} who answered`);
  }
  // how many midterms (#535): the count most gave, without where
  const mids = list.flatMap((r) => (typeof r.midterms === "number" && r.midterms >= 0 && r.midterms <= 4 ? [String(r.midterms)] : []));
  if (mids.length >= MIN_RUN_ANSWERS) {
    const [k, n] = top(mids, ["0", "1", "2", "3", "4"]);
    out.push(`${midtermsLabel({ midterms: Number(k) })}, ${n} of ${mids.length} who answered`);
  }
  const answered = list.filter((r) => r.platforms?.length);
  if (answered.length >= MIN_RUN_ANSWERS) {
    const [p, n] = top(answered.flatMap((r) => [...new Set(r.platforms)]), PLATFORMS);
    out.push(`Assignment platform: ${p}, ${n} of ${answered.length} who answered`);
  }
  const books = list.flatMap((r) => (r.textbook && TEXTBOOK_SET.has(r.textbook) ? [r.textbook] : []));
  if (books.length >= MIN_RUN_ANSWERS) {
    const [k, n] = top(books, TEXTBOOKS.map(([x]) => x));
    out.push(`${TEXTBOOKS.find(([x]) => x === k)![2]}, ${n} of ${books.length} who answered`);
  }
  return out;
}

/**
 * The course dropdown: every course for a subject ("CS" lists CS 100 up), courses whose number starts with what's
 * typed ("CS 1"), or courses by title ("calculus"), ranked by the site's search (lib/search.ts).
 */
export function courseOptions(index: SearchIndex, text: string, limit = 400): SearchCourse[] {
  if (!text.trim()) return [];
  return search(index, text, limit).flatMap((h) => (h.kind === "course" ? [h.course] : []));
}

const KEY = "illini-scheduler:reviews:v1";
export const MAX_COMMENT = 1000;
export const MAX_HOURS = 40;
/** A few dozen drafts at most keeps the stored value small. */
const MAX_DRAFTS = 50;

/** "cs 124", "CS124" or "cs-124" -> ["CS", "124"]; null when it isn't a course code. */
export function parseCode(text: string): [string, string] | null {
  const m = /^\s*([A-Za-z]{2,5})\s*-?\s*(\d{3})\s*$/.exec(text);
  return m ? [m[1].toUpperCase(), m[2]] : null;
}

const SEASONS = ["sp", "su", "fa"] as const;

/** The term the student is in and the ones before it, newest first: "2026-fa", "2026-su", "2026-sp", "2025-fa"... */
export function recentTerms(current: string, count: number): string[] {
  const m = /^(\d{4})-(sp|su|fa|wi)$/.exec(current);
  if (!m) return [];
  let year = Number(m[1]);
  // a winter term counts as the fall it follows
  let i = m[2] === "wi" ? 2 : SEASONS.indexOf(m[2] as (typeof SEASONS)[number]);
  const out: string[] = [];
  while (out.length < count) {
    out.push(`${year}-${SEASONS[i]}`);
    if (--i < 0) {
      i = SEASONS.length - 1;
      year--;
    }
  }
  return out;
}

const EMAIL_RE = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i;
/** A US phone number written with separators: 217-555-0123, (217) 555-0123, 217.555.0123, +1 217 555 0123. */
const PHONE_RE = /(?<![\d-])(?:\+?1[\s.-])?(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]\d{4}(?![\d-])/;
/**
 * Ten digits in a row shaped like a US number (area code and exchange start 2 to 9), alone or after +1 (#376). Only a
 * phone number when it isn't also a valid ISBN-10 (D106.1).
 */
const BARE_PHONE_RE = /(?<![\d-])(?:\+?1)?([2-9]\d{2}[2-9]\d{6})(?![\d-])/g;

/** Whether ten digits are a valid ISBN-10: the digits times 10, 9, ... 1 add up to a multiple of 11. */
export function isIsbn10(digits: string): boolean {
  if (!/^\d{10}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (10 - i) * Number(digits[i]);
  return sum % 11 === 0;
}

/**
 * An address written out to get past the @ check: "netid [at] illinois [dot] edu", "netid (at) gmail.com",
 * "netid at illinois dot edu", "netid at illinois.edu" (#376). Group 1 is the "at", group 2 the domain.
 */
const SPELLED_EMAIL_RE = /[\w.+-]+\s*([[({]\s*at\s*[\])}]|\s+at\s+)\s*([\w-]+(?:\s*(?:[[({]\s*dot\s*[\])}]|\s+dot\s+|\.)\s*[\w-]+)+)/gi;
/** "dot" spelled out, in brackets or between spaces. */
const DOT_WORD = /[[({]\s*dot\s*[\])}]|\s+dot\s+/i;
const TLDS = /(?:^|[\s.\])}])(?:edu|com|org|net|gov|io|us)$/i;
/** Mail domains that plain "at illinois.edu" names; "look at courses.illinois.edu" is a link, not an address. */
const MAIL_DOMAINS = new Set(["illinois.edu", "gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com"]);

function spelledEmail(comment: string): boolean {
  for (const m of comment.matchAll(SPELLED_EMAIL_RE)) {
    const [, at, domain] = m;
    if (!TLDS.test(domain)) continue;
    // [at] or (at) is only ever an address; a plain "at" needs a spelled "dot" or a mail domain after it
    if (/[\[({]/.test(at) || DOT_WORD.test(domain) || MAIL_DOMAINS.has(domain.toLowerCase().replace(/\s+/g, ""))) return true;
  }
  return false;
}

function barePhone(comment: string): boolean {
  for (const m of comment.matchAll(BARE_PHONE_RE)) if (!isIsbn10(m[1])) return true;
  return false;
}

/**
 * Why a comment can't be posted because it holds contact details (#134, #376), or null. The form checks before posting
 * and the API refuses the same comments, so an email address or phone number never reaches the database. `where` names
 * the text in the answer: the typed Other platform is checked the same way (#456).
 */
export function contactProblem(comment: string, where = "your comment"): string | null {
  const found = [(EMAIL_RE.test(comment) || spelledEmail(comment)) && "email address", (PHONE_RE.test(comment) || barePhone(comment)) && "phone number"].filter(Boolean);
  if (!found.length) return null;
  return `Take the ${found.join(" and ")} out of ${where}: reviews can't include contact details.`;
}

/** Where the typed Other platform is, in `contactProblem`'s answer. */
const PLATFORM_WHERE = "the platform you typed";

/** The first contact-details problem in a review's free text: its comment, then its typed platforms; null when none. */
export function reviewContactProblem(r: { comment: string; platforms?: readonly string[]; final_other?: string | null; syllabus?: SyllabusFacts | null }): string | null {
  return (
    contactProblem(r.comment) ??
    (r.platforms ?? []).map((p) => contactProblem(p, PLATFORM_WHERE)).find(Boolean) ??
    (r.final_other ? contactProblem(r.final_other, "the final you typed") : null) ??
    (r.syllabus?.weights ?? []).map((w) => contactProblem(w.part, "the grade part you typed")).find(Boolean) ??
    null
  );
}

/** What `missing` says when there's no quality rating. */
export const QUALITY_GAP = "how good the class was (1 to 5)";

/** What `missing` says when a course lists professors and none was picked. */
export const PROF_GAP = "the professor you had";

/** How a review taken with a teaching assistant names who taught it (D137), and its key in the `by` filter. */
export const TA_LABEL = "A teaching assistant";
export const TA_FILTER = "ta";

/**
 * What's missing before a draft can be saved, in the order the form asks; [] when it's complete. `profsListed` is how
 * many professors the form lists for the course (`courseProfs`): when it lists any, the professor is required (D134.7).
 * The API counts them from the course file; without the course (drafts, `postProblems`) it's 0.
 */
export function missing(
  d: Pick<ReviewDraft, "s" | "n" | "term" | "hours" | "major" | "attendance" | "difficulty" | "again" | "quality" | "grade" | "courseTags" | "tags" | "comment"> & {
    prof?: string | null;
    ta?: boolean;
    finalFormat?: FinalFormat | null;
    finalOther?: string | null;
    midterms?: number | null;
    midtermWhere?: MidtermWhere | null;
    platforms?: string[];
    textbook?: Textbook | null;
    syllabus?: SyllabusFacts | null;
  },
  profsListed = 0,
): string[] {
  const out: string[] = [];
  if (!d.s || !d.n) out.push("the course");
  if (!d.term) out.push("the term you took it");
  if (profsListed > 0 && !d.prof && !d.ta) out.push(PROF_GAP);
  if (d.quality === null || !Number.isInteger(d.quality) || d.quality < 1 || d.quality > 5) out.push(QUALITY_GAP);
  if (d.hours === null || !Number.isInteger(d.hours) || d.hours < 0 || d.hours > MAX_HOURS) out.push(`hours a week (0 to ${MAX_HOURS})`);
  if (d.major === null) out.push("whether it's for your major");
  if (d.attendance === null || !ATTENDANCE.some(([a]) => a === d.attendance)) out.push("attendance");
  if (d.difficulty === null || d.difficulty < 1 || d.difficulty > 5) out.push("difficulty");
  if (d.again === null) out.push("whether you'd take it again");
  if (d.grade !== null && !(GRADES as readonly string[]).includes(d.grade)) out.push("a grade from the list, or none");
  if (!Array.isArray(d.courseTags) || d.courseTags.length > MAX_TAGS || d.courseTags.some((t) => !COURSE_TAG_SET.has(t))) out.push(`at most ${MAX_TAGS} of the listed course tags`);
  if (!Array.isArray(d.tags) || d.tags.length > MAX_TAGS || d.tags.some((t) => !TAG_SET.has(t))) out.push(`at most ${MAX_TAGS} of the listed tags`);
  // how the course is run (#456): optional, so only a wrong answer is a gap
  if (d.finalFormat != null && !FINAL_SET.has(d.finalFormat)) out.push("the final's format from the list, or none");
  if (d.finalOther != null && (d.finalFormat !== "other" || !platformOk(d.finalOther) || d.finalOther.length > MAX_FINAL_TEXT))
    out.push(`the final as typed, up to ${MAX_FINAL_TEXT} characters, only with Other`);
  if (d.midterms != null && (!Number.isInteger(d.midterms) || d.midterms < 0 || d.midterms > 4)) out.push("how many midterms, from the list");
  if (d.midtermWhere != null && (!WHERE_SET.has(d.midtermWhere) || !d.midterms)) out.push("where the midterms were, only when there were some");
  const ps = d.platforms ?? [];
  if (!Array.isArray(ps) || ps.length > MAX_PLATFORMS || !ps.every(platformOk) || new Set(ps).size !== ps.length)
    out.push(`at most ${MAX_PLATFORMS} platforms, a typed one up to ${MAX_PLATFORM_TEXT} characters`);
  if (d.textbook != null && !TEXTBOOK_SET.has(d.textbook)) out.push("whether the textbook was needed, from the list, or none");
  // what the syllabus said (#529): optional too
  if (d.syllabus != null) out.push(...syllabusProblems(d.syllabus));
  if (d.comment.length > MAX_COMMENT) out.push(`a comment under ${MAX_COMMENT} characters`);
  return out;
}

const valid = (d: unknown): d is ReviewDraft => {
  if (!d || typeof d !== "object") return false;
  const r = d as Record<string, unknown>;
  return (
    typeof r.s === "string" &&
    typeof r.n === "string" &&
    typeof r.term === "string" &&
    typeof r.comment === "string" &&
    typeof r.saved === "string" &&
    (r.prof === null || typeof r.prof === "string") &&
    (r.profName === null || typeof r.profName === "string") &&
    (r.ta === undefined || typeof r.ta === "boolean") &&
    (r.hours === null || typeof r.hours === "number") &&
    (r.difficulty === null || typeof r.difficulty === "number") &&
    (r.again === null || typeof r.again === "boolean") &&
    (r.quality === null || typeof r.quality === "number") &&
    (r.grade === null || typeof r.grade === "string") &&
    Array.isArray(r.courseTags) &&
    (r.finalFormat === null || typeof r.finalFormat === "string") &&
    (r.finalOther == null || typeof r.finalOther === "string") &&
    (r.midterms == null || typeof r.midterms === "number") &&
    (r.midtermWhere == null || typeof r.midtermWhere === "string") &&
    Array.isArray(r.platforms) &&
    (r.textbook === null || typeof r.textbook === "string") &&
    (r.syllabus == null || (typeof r.syllabus === "object" && syllabusProblems(r.syllabus).length === 0)) &&
    (r.major === null || typeof r.major === "boolean") &&
    (r.attendance === null || typeof r.attendance === "string") &&
    (r.posted === undefined || typeof r.posted === "string") &&
    Array.isArray(r.tags) &&
    complete(r as ReviewDraft)
  );
};

/** Complete, or complete but for the quality rating, which drafts saved before #426 don't have: the form asks for it before posting one. */
const complete = (d: ReviewDraft) => {
  const gaps = missing(d);
  return gaps.length === 0 || (d.quality === null && gaps.length === 1 && gaps[0] === QUALITY_GAP);
};

/** One draft per course and term, like the posted reviews will be (#132). */
export const draftKey = (d: Pick<ReviewDraft, "s" | "n" | "term">) => `${d.s} ${d.n}|${d.term}`;

/** Fired on window after a review is posted, so My reviews reads its rows from the database again. */
export const REVIEWS_CHANGED = "illini-scheduler:reviews-changed";

/**
 * The drafts in this browser, never posted ones: once posted, a review is the database's (My reviews reads it from
 * there, D169). Copies kept by older versions after posting are dropped here.
 */
export function readDrafts(): ReviewDraft[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    // drafts saved before the professor question have no professor, those before #426 no quality, grade or course tags,
    // and those before #456 nothing about how the course is run
    const filled = parsed.map((d: unknown) =>
      d && typeof d === "object" ? { prof: null, profName: null, quality: null, grade: null, courseTags: [], finalFormat: null, platforms: [], textbook: null, ...d } : d,
    );
    const drafts = filled.filter(valid).slice(0, MAX_DRAFTS) as ReviewDraft[];
    const open = drafts.filter((d) => !d.posted);
    if (open.length !== drafts.length) writeDrafts(open);
    return open;
  } catch {
    return [];
  }
}

function writeDrafts(drafts: ReviewDraft[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(drafts.slice(0, MAX_DRAFTS)));
  } catch {
    /* storage unavailable: the draft lives only while the page is open */
  }
}

/** Save a draft, replacing the one for the same course and term; newest first. Returns the new list. */
export function saveDraft(drafts: ReviewDraft[], d: ReviewDraft): ReviewDraft[] {
  const next = [d, ...drafts.filter((x) => draftKey(x) !== draftKey(d))].slice(0, MAX_DRAFTS);
  writeDrafts(next);
  return next;
}

export function deleteDraft(drafts: ReviewDraft[], key: string): ReviewDraft[] {
  const next = drafts.filter((x) => draftKey(x) !== key);
  writeDrafts(next);
  return next;
}

/** A term in which a professor teaches only restricted sections of a class: their codes and Course Explorer's
 * "Restricted to ..." and "Not intended for ..." sentences, word for word (#371). */
export type RestrictedTerm = { term: string; codes: string[]; notes: string[] };

export type CourseProf = { key: string; name: string; teaching: string[]; lastTerm: string | null; rmp: Rmp | null; restricted: RestrictedTerm[] };

/**
 * The terms in which a professor teaches only restricted sections while the class has open ones (#371): every primary
 * section they teach has a "Restricted to" or "Not intended for" sentence (`parseRestrictions`), and another primary
 * section has none. MATH 231's EL1 and EL2 are for new engineering freshmen, AL1 to BL1 are open. When every primary
 * section is restricted, it applies to everyone in the class, so it isn't listed. Oldest term first.
 */
export function restrictedTerms(course: Pick<Course, "terms">, key: string): RestrictedTerm[] {
  const out: RestrictedTerm[] = [];
  for (const [term, block] of Object.entries(course.terms ?? {})) {
    const primary = (block?.sections ?? []).filter((x) => x.component === "primary");
    const notes = new Map(primary.map((x) => [x, parseRestrictions(x.text).map((c) => c.text)]));
    const mine = primary.filter((x) => x.instructors.includes(key));
    if (!mine.length || !mine.every((x) => notes.get(x)!.length)) continue;
    if (!primary.some((x) => !x.instructors.includes(key) && !notes.get(x)!.length)) continue;
    out.push({ term, codes: [...new Set(mine.map((x) => x.code))], notes: [...new Set(mine.flatMap((x) => notes.get(x)!))] });
  }
  return out.sort((x, y) => (termRank(x.term) ?? 0) - (termRank(y.term) ?? 0));
}

/** How far back a professor who isn't teaching the class now still counts: 3 years of terms (D96). */
const RECENT_YEARS = 3;

/** A term as a number that sorts in time order (spring, summer, fall); winter counts as the fall it follows. null when
 * the term can't be read. */
function termRank(term: string): number | null {
  const m = /^(\d{4})-(sp|su|fa|wi)$/.exec(term);
  return m ? Number(m[1]) * SEASONS.length + (m[2] === "wi" ? 2 : SEASONS.indexOf(m[2] as (typeof SEASONS)[number])) : null;
}

/** The oldest term a professor can have last taught the class and still be listed: "2023-fa" when it's "2026-fa". */
export function recentSince(current: string): string | null {
  return recentTerms(current, RECENT_YEARS * SEASONS.length + 1).at(-1) ?? null;
}

/**
 * A course's professors for the Reviews page: those teaching it this term or a coming one, and those who last taught it
 * in the last 3 years (D96), so a class taught by dozens over the years lists only who students could have had. `keep`
 * is always listed, so a link or a draft naming an older professor still works. Those teaching it first, then by the
 * last term they taught it (newest first), then by name.
 */
export function courseProfs(course: Course, current: string, keep = ""): CourseProf[] {
  const since = termRank(recentSince(current) ?? "");
  const recent = (key: string, i: Course["instructors"][string]) => {
    if (since === null || key === keep || i.teaching.length > 0) return true;
    const last = termRank(i.gpa?.last_term ?? "");
    return last !== null && last >= since;
  };
  const list = Object.entries(course.instructors).filter(([key, i]) => recent(key, i)).map(([key, i]) => ({
    key,
    name: i.name,
    teaching: [...i.teaching].sort((x, y) => (termRank(x) ?? 0) - (termRank(y) ?? 0)),
    lastTerm: i.gpa?.last_term ?? null,
    rmp: i.rmp,
    restricted: restrictedTerms(course, key),
  }));
  const latest = (p: CourseProf) => termRank(p.teaching[p.teaching.length - 1] ?? p.lastTerm ?? "") ?? -1;
  return list.sort((a, b) => Number(b.teaching.length > 0) - Number(a.teaching.length > 0) || latest(b) - latest(a) || a.name.localeCompare(b.name));
}

/** Show the professor search box above a list longer than this (#360). */
export const PROF_SEARCH_MIN = 8;

/** A name or query in lower case without accents, punctuation or extra spaces: "A. D'Arienzo" is "a darienzo". */
function plainName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The professors whose name contains what was typed, ignoring case, accents and punctuation; all of them for "". */
export function matchProfs<P extends { name: string }>(profs: P[], query: string): P[] {
  const q = plainName(query);
  return q ? profs.filter((p) => plainName(p.name).includes(q)) : profs;
}

export type RmpReview = Rmp["reviews"][number] & { code: string; mine: boolean };

/**
 * A professor's Rate My Professors reviews for one course (its old numbers count too). When there are none, their
 * reviews for other courses, marked `others`, so students still get an idea of the professor (DECISIONS D73). Shared
 * by the course page and the Reviews page.
 */
export function rmpReviewsFor(rmp: Rmp | null, course: Pick<Course, "subject" | "number" | "formerly">): { reviews: RmpReview[]; others: boolean } {
  const codes = new Set([`${course.subject} ${course.number}`, ...(course.formerly ?? []).map((f) => f.code)]);
  const list = (rmp?.reviews ?? []).map((r) => ({ ...r, code: normCourse(r.course), mine: codes.has(normCourse(r.course)) }));
  const mine = list.filter((r) => r.mine);
  return mine.length ? { reviews: mine, others: false } : { reviews: list, others: list.length > 0 };
}

/** A course's file (data/course/CS/124.json), fetched once per page; null when it can't be read. */
export const loadCourse = (s: string, n: string): Promise<Course | null> => loadData<Course>(`course/${s}/${n}.json`).catch(() => null);

/** What the site sends to POST /v1/reviews: the answers and the professor's key. Who wrote it comes from the sign-in. */
export type ReviewPost = {
  subject: string;
  number: string;
  term: string;
  professor: string | null;
  /** taken with a teaching assistant instead of a professor (D137); professor is then null */
  ta: boolean;
  hours: number;
  major: boolean;
  attendance: Attendance;
  difficulty: number;
  again: boolean;
  /** 1 (poor) to 5 (excellent) */
  quality: number;
  /** null when the student would rather not say */
  grade: Grade | null;
  /** from COURSE_TAGS */
  course_tags: string[];
  /** how the course is run (#456), each optional: null or [] when not answered */
  final_format: FinalFormat | null;
  /** the final as typed with Other, the midterms and where (#535), each null when not answered */
  final_other: string | null;
  midterms: number | null;
  midterm_where: MidtermWhere | null;
  platforms: string[];
  textbook: Textbook | null;
  /** what the syllabus said (#529), or null; shown only once approved (D162) */
  syllabus: SyllabusFacts | null;
  tags: string[];
  comment: string;
};

/** A professor's key in a course file: "challen|geoffrey". */
const PROF_RE = /^[^|]{1,60}\|[^|]{0,60}$/;

/** A complete review as the body of POST /v1/reviews. */
export function toPost(d: ReviewDraft): ReviewPost {
  return {
    subject: d.s,
    number: d.n,
    term: d.term,
    professor: d.ta ? null : d.prof,
    ta: d.ta ?? false,
    hours: d.hours ?? -1,
    major: d.major ?? false,
    attendance: d.attendance ?? "optional",
    difficulty: d.difficulty ?? 0,
    again: d.again ?? false,
    quality: d.quality ?? 0,
    grade: d.grade,
    course_tags: sortCourseTags(d.courseTags),
    final_format: d.finalFormat ?? null,
    final_other: d.finalFormat === "other" ? d.finalOther?.trim() || null : null,
    midterms: d.midterms ?? null,
    midterm_where: d.midterms ? (d.midtermWhere ?? null) : null,
    platforms: sortPlatforms(d.platforms ?? []),
    textbook: d.textbook ?? null,
    syllabus: cleanFacts(d.syllabus),
    tags: sortTags(d.tags),
    comment: d.comment.trim(),
  };
}

/**
 * What's wrong with a POST /v1/reviews body, [] when it can be stored: the form's own checks (`missing`) and the shapes
 * the database takes (supabase/migrations). The site and the API both use it, so they agree.
 */
export function postProblems(x: unknown): string[] {
  if (!x || typeof x !== "object" || Array.isArray(x)) return ["the review, as a JSON object"];
  const r = x as Record<string, unknown>;
  const out: string[] = [];
  if (typeof r.subject !== "string" || !/^[A-Z]{2,5}$/.test(r.subject) || typeof r.number !== "string" || !/^\d{3}$/.test(r.number)) out.push("the course, as subject and number");
  if (typeof r.term !== "string" || !/^\d{4}-(sp|su|fa|wi)$/.test(r.term)) out.push("the term you took it, like 2026-fa");
  if (r.professor != null && (typeof r.professor !== "string" || !PROF_RE.test(r.professor))) out.push("the professor's key from the course file, or null");
  if (r.ta !== undefined && typeof r.ta !== "boolean") out.push("whether a teaching assistant taught it, as true or false");
  else if (r.ta && r.professor != null) out.push("a professor or a teaching assistant, not both");
  if (typeof r.major !== "boolean") out.push("whether it's for your major");
  if (typeof r.again !== "boolean") out.push("whether you'd take it again");
  if (typeof r.difficulty !== "number" || !Number.isInteger(r.difficulty)) out.push("difficulty");
  if (typeof r.comment !== "string") out.push("a comment, as text");
  if (typeof r.quality !== "number" || !Number.isInteger(r.quality)) out.push(QUALITY_GAP);
  if (r.grade != null && typeof r.grade !== "string") out.push("a grade from the list, or none");
  if (r.course_tags !== undefined && (!Array.isArray(r.course_tags) || r.course_tags.some((t) => typeof t !== "string"))) out.push("course tags, as a list");
  if (r.final_format != null && typeof r.final_format !== "string") out.push("the final's format from the list, or none");
  if (r.final_other != null && typeof r.final_other !== "string") out.push("the final as typed, as text, or none");
  if (r.midterms != null && typeof r.midterms !== "number") out.push("how many midterms, as a number, or none");
  if (r.midterm_where != null && typeof r.midterm_where !== "string") out.push("where the midterms were, from the list, or none");
  if (r.platforms != null && (!Array.isArray(r.platforms) || r.platforms.some((t) => typeof t !== "string"))) out.push("platforms, as a list");
  if (r.textbook != null && typeof r.textbook !== "string") out.push("whether the textbook was needed, from the list, or none");
  if (!Array.isArray(r.tags) || r.tags.some((t) => typeof t !== "string")) out.push("tags, as a list");
  if (out.length) return out;
  return missing({
    s: r.subject as string,
    n: r.number as string,
    term: r.term as string,
    hours: typeof r.hours === "number" ? r.hours : null,
    major: r.major as boolean,
    attendance: typeof r.attendance === "string" ? (r.attendance as Attendance) : null,
    difficulty: r.difficulty as number,
    again: r.again as boolean,
    quality: r.quality as number,
    grade: (r.grade ?? null) as Grade | null,
    courseTags: (r.course_tags ?? []) as string[],
    finalFormat: (r.final_format ?? null) as FinalFormat | null,
    finalOther: (r.final_other ?? null) as string | null,
    midterms: (r.midterms ?? null) as number | null,
    midtermWhere: (r.midterm_where ?? null) as MidtermWhere | null,
    platforms: (r.platforms ?? []) as string[],
    textbook: (r.textbook ?? null) as Textbook | null,
    syllabus: (r.syllabus ?? null) as SyllabusFacts | null,
    tags: r.tags as string[],
    comment: r.comment as string,
  });
}

/** The sign-in providers the site offers, in the order the sign-in page shows them; Supabase calls Microsoft "azure". */
export const PROVIDERS = [
  { id: "google", label: "Google" },
  { id: "azure", label: "Microsoft" },
] as const;
export type Provider = (typeof PROVIDERS)[number]["id"];

/** The providers turned on for the project (Supabase Auth's public settings), in PROVIDERS order; null when unknown. */
export async function signInProviders(fetcher: typeof fetch = fetch): Promise<Provider[] | null> {
  try {
    const r = await fetcher(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: PUBLISHABLE_KEY } });
    if (!r.ok) return null;
    const s = (await r.json()) as { external?: Partial<Record<Provider, boolean>> };
    return PROVIDERS.filter((p) => s.external?.[p.id] === true).map((p) => p.id);
  } catch {
    return null;
  }
}

/** Whether any sign-in is turned on; null when unknown. */
export async function googleSignInOn(fetcher: typeof fetch = fetch): Promise<boolean | null> {
  const on = await signInProviders(fetcher);
  return on === null ? null : on.length > 0;
}

/**
 * Where to send the student to sign in with their Illinois account, through `provider` (D100, D108). Supabase sends
 * them back to `back` with the sign-in in the part of the address after the #, which never reaches a server. `back`
 * gets this tab's one-time check (startSignIn), which takeSignIn needs to accept the sign-in. Microsoft needs the
 * `email` scope asked for, or Supabase gets no address.
 */
export function signInUrl(back: string, check: string = startSignIn(), provider: Provider = "google"): string {
  const u = new URL(back);
  u.searchParams.set(SIGN_IN_PARAM, check);
  const q = new URLSearchParams({ provider, redirect_to: u.toString() });
  if (provider === "azure") q.set("scopes", "email");
  return `${SUPABASE_URL}/auth/v1/authorize?${q}`;
}

/** The sign-in page, asked to come back to `back` (a full address on this site) once the student has picked a provider. */
export function signInPageUrl(origin: string, back: string): string {
  return `${origin}${basePath()}/sign-in/?${new URLSearchParams({ next: back })}`;
}

/**
 * Start signing in to come back to `back`: straight to the provider when only one is on, else to the sign-in page to
 * pick one (D108). Answers "off" when none is on and "failed" when Supabase can't be reached; otherwise the page leaves.
 */
export async function beginSignIn(back: string, go: (url: string) => void = (u) => window.location.assign(u), fetcher: typeof fetch = fetch): Promise<"off" | "failed" | "left"> {
  const on = await signInProviders(fetcher);
  if (on === null) return "failed";
  if (!on.length) return "off";
  // straight to the provider only once the notice about what an account keeps was hidden for good (D154.2)
  go(on.length === 1 && noticeHidden() ? signInUrl(back, undefined, on[0]) : signInPageUrl(new URL(back).origin, back));
  return "left";
}

/**
 * The address a sign-in page link may come back to: a full address on this site (`next`) or a path on it (`back`), or
 * null for anything else, so the page can't be used to send someone to another site.
 */
export function safeReturn(value: string | null, origin: string): string | null {
  // a backslash or a control character can turn "/\evil.test" into another site in a browser
  if (!value || /[\\\u0000-\u001f\u007f]/.test(value)) return null;
  let u: URL;
  try {
    u = new URL(value, origin);
  } catch {
    return null;
  }
  if (u.origin !== origin) return null;
  if (!value.startsWith("/")) return u.href;
  // check what comes out, not only what went in: "/.//evil.test" resolves to the path "//evil.test", another site
  const path = `${u.pathname}${u.search}${u.hash}`;
  return path.startsWith("//") ? null : path;
}

/** The address to come back to after signing in: this page and its view, the form, and the review to post. */
export function backUrl(here: Location, d: Pick<ReviewDraft, "s" | "n" | "term">): string {
  const q = new URLSearchParams(here.search);
  q.set("write", "1");
  q.set("post", draftKey(d));
  return `${here.origin}${here.pathname}?${q}`;
}

/**
 * The sign-in Supabase put after the # on the way back: its access token, or the error it gave. Reading it removes it
 * from the address, so it isn't kept in history or a copied link. A token is only taken with the check this tab
 * started (signInUrl); one that arrives in a link someone sent is refused (#379).
 */
export function takeSignIn(here: Location, history: History, ok: (check: string | null) => boolean = finishSignIn): { token: string } | { error: string } | null {
  const h = new URLSearchParams(here.hash.replace(/^#/, ""));
  const q = new URLSearchParams(here.search);
  const token = h.get("access_token");
  const error = h.get("error_description") ?? q.get("error_description");
  if (!token && !error) return null;
  const check = q.get(SIGN_IN_PARAM);
  q.delete(SIGN_IN_PARAM);
  q.delete("error");
  q.delete("error_code");
  q.delete("error_description");
  const qs = q.toString();
  history.replaceState(null, "", `${here.pathname}${qs ? `?${qs}` : ""}`);
  if (error) return { error: error.replace(/\+/g, " ") };
  return ok(check) ? { token: token! } : { error: "that sign-in wasn't started from this tab, so it wasn't used. Sign in again here" };
}

export type PostResult = { ok: true; duplicate: boolean } | { ok: false; message: string; signIn?: boolean };

/** Posts a complete review with a sign-in token. `duplicate` means the server already holds one from this student for that course and term, and did not take this one. */
export async function postReview(d: ReviewDraft, token: string, fetcher: typeof fetch = fetch): Promise<PostResult> {
  try {
    const res = await fetcher(`${API_URL}/v1/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(toPost(d)),
    });
    if (res.ok) return { ok: true, duplicate: false };
    if (res.status === 409) return { ok: true, duplicate: true };
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return { ok: false, message: body?.error?.message ?? `The server answered ${res.status}.`, signIn: res.status === 401 || res.status === 403 };
  } catch {
    return { ok: false, message: "The review server couldn't be reached." };
  }
}

/** Why a reader reports a review (D100). */
export const REPORT_REASONS = ["Personal attack", "Names a student or TA", "Spam or fake", "Not about this course"] as const;

/** Reports a review with a sign-in token; reports from three students hide it until a maintainer looks. */
export async function reportReview(id: string, reason: string, token: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetcher(`${API_URL}/v1/reviews/${encodeURIComponent(id)}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** An approved review, as anyone can read it (the public.course_reviews view). */
export type PublicReview = {
  id: string;
  subject: string;
  number: string;
  /** the term the student took it */
  term: string | null;
  hours: number;
  major: boolean;
  attendance: Attendance;
  difficulty: number;
  again: boolean;
  tags: string[];
  comment: string;
  /** the professor's key, or null when the student didn't pick one */
  professor?: string | null;
  /** taken with a teaching assistant instead of a professor (D137) */
  ta?: boolean;
  /** 1 to 5; null for a review posted before it was asked (#426) */
  quality?: number | null;
  /** from COURSE_TAGS */
  course_tags?: string[];
  /** how the course is run (#456); null or [] when not answered, and missing from older reads */
  final_format?: FinalFormat | null;
  final_other?: string | null;
  midterms?: number | null;
  midterm_where?: MidtermWhere | null;
  platforms?: string[];
  textbook?: Textbook | null;
  /** what the syllabus said (#529), only once approved (D162); null otherwise, and missing from older reads */
  syllabus?: SyllabusFacts | null;
};

/** How long a read of the public review views is reused. A review deleted from another tab or device is gone here within this. */
export const REVIEWS_CACHE_MS = 60_000;
type Read<T> = { p: Promise<T | null>; at: number };
const reads = new Map<string, Read<unknown>>();
/** One read per key, kept for REVIEWS_CACHE_MS and never when it failed, so the next ask tries again. */
function cachedRead<T>(key: string, load: () => Promise<T | null>): Promise<T | null> {
  const old = reads.get(key) as Read<T> | undefined;
  if (old && Date.now() - old.at < REVIEWS_CACHE_MS) return old.p;
  const entry: Read<T> = { p: load(), at: Date.now() };
  reads.set(key, entry);
  void entry.p.then((x) => x === null && reads.get(key) === entry && reads.delete(key));
  return entry.p;
}
/**
 * Forget every review read made on this page. Called when the student deletes or posts a review, so the course page
 * they open next shows what the database holds now, not the list read before (a deleted review must be gone everywhere).
 */
export function forgetPublicReviews(): void {
  reads.clear();
}
// no-store: the views change whenever a review is posted or deleted, so the browser's own cache must not answer
const readView = (path: string, fetcher: typeof fetch) => fetcher(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: PUBLISHABLE_KEY }, cache: "no-store" });

/** Hours a week where the hours bar is full (#536); more still shows the number. */
export const HOURS_FULL = 20;

/**
 * How good each number on a review card is, 1 (worst, red) to 5 (best, green) (#536): quality as given, difficulty
 * turned around (harder is redder), and hours a week in bands, 3 or less best and over 15 worst.
 */
export const levelOf = {
  quality: (q: number) => Math.min(5, Math.max(1, Math.round(q))),
  difficulty: (d: number) => Math.min(5, Math.max(1, 6 - Math.round(d))),
  hours: (h: number) => (h <= 3 ? 5 : h <= 6 ? 4 : h <= 10 ? 3 : h <= 15 ? 2 : 1),
};

/** A course's approved reviews; null when they can't be read. Reused for REVIEWS_CACHE_MS, and forgotten when the student deletes or posts one. */
export function loadPublicReviews(s: string, n: string, fetcher: typeof fetch = fetch): Promise<PublicReview[] | null> {
  return cachedRead(`reviews ${s} ${n}`, () => {
    const q = new URLSearchParams({ subject: `eq.${s}`, number: `eq.${n}`, select: "*" });
    return readView(`course_reviews?${q}`, fetcher)
      .then((r) => (r.ok ? (r.json() as Promise<PublicReview[]>) : null))
      .catch(() => null);
  });
}

/** What the home page's review strip reads of each approved review (D161): all of it, for the shared card (#544). */
export type StripReview = PublicReview;
/** How many approved reviews the home page reads to pick from, and how many it shows. */
const STRIP_READ = 200;
export const STRIP_SHOWN = 12;
/** A comment shorter than this says too little to show on its own. */
const STRIP_MIN_COMMENT = 30;

/** Approved reviews for the home page's strip, the first STRIP_READ the view lists; null when they can't be read. */
export function loadStripReviews(fetcher: typeof fetch = fetch): Promise<StripReview[] | null> {
  return cachedRead("strip", () => {
    const q = new URLSearchParams({ select: "*", limit: String(STRIP_READ) });
    return readView(`course_reviews?${q}`, fetcher)
      .then((r) => (r.ok ? (r.json() as Promise<StripReview[]>) : null))
      .catch(() => null);
  });
}

/**
 * The reviews the strip shows (D161): ones with a comment of at least STRIP_MIN_COMMENT characters, in a random order
 * (the view lists them by course, so the first rows would all be one subject), at most 2 per course, STRIP_SHOWN in all.
 */
export function pickStripReviews(rows: StripReview[], random: () => number = Math.random): StripReview[] {
  const pool = rows.filter((r) => r.comment.trim().length >= STRIP_MIN_COMMENT);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const per = new Map<string, number>();
  const out: StripReview[] = [];
  for (const r of pool) {
    const code = `${r.subject} ${r.number}`;
    if ((per.get(code) ?? 0) >= 2) continue;
    per.set(code, (per.get(code) ?? 0) + 1);
    out.push(r);
    if (out.length === STRIP_SHOWN) break;
  }
  return out;
}

/** One course's averages over its approved reviews (the public.course_review_summaries view, D101). */
export type ReviewSummary = {
  subject: string;
  number: string;
  reviews: number;
  /** hours a week, to one decimal */
  hours: number;
  /** 1 (very easy) to 5 (very hard), to one decimal */
  difficulty: number;
  again_percent: number;
};

/** Every course's review summary, keyed "CS 124"; null when they can't be read, and tried again next time. The view
 * has a row only for courses with a review, so it stays one small request (#133). Reused like loadPublicReviews. */
export function loadReviewSummaries(fetcher: typeof fetch = fetch): Promise<Map<string, ReviewSummary> | null> {
  return cachedRead("summaries", () => {
    const q = new URLSearchParams({ select: "subject,number,reviews,hours,difficulty,again_percent" });
    return readView(`course_review_summaries?${q}`, fetcher)
      .then((r) => (r.ok ? (r.json() as Promise<ReviewSummary[]>) : null))
      .then((rows) => (rows ? new Map(rows.map((x) => [`${x.subject} ${x.number}`, x])) : null))
      .catch(() => null);
  });
}

/** What students said about one professor in a course, from the reviews that name them (#155). */
export type ProfSummary = { reviews: number; againPercent: number; difficulty: number; hours: number; tags: string[]; quality: number | null };

/** Averages over a course's public reviews that picked professor `key`; null when none did. Tags are the ones picked
 * most, at most 3, ties in TAGS order. */
export function profSummary(list: PublicReview[], key: string): ProfSummary | null {
  const mine = list.filter((r) => r.professor === key);
  if (!mine.length) return null;
  const avg = (f: (r: PublicReview) => number) => Math.round((10 * mine.reduce((n, r) => n + f(r), 0)) / mine.length) / 10;
  const count = new Map<string, number>();
  for (const r of mine) for (const t of r.tags ?? []) count.set(t, (count.get(t) ?? 0) + 1);
  const order = sortTags([...count.keys()]);
  const tags = [...order].sort((a, b) => count.get(b)! - count.get(a)! || order.indexOf(a) - order.indexOf(b)).slice(0, 3);
  return {
    reviews: mine.length,
    againPercent: Math.round((100 * mine.filter((r) => r.again).length) / mine.length),
    difficulty: avg((r) => r.difficulty),
    hours: avg((r) => r.hours),
    tags,
    quality: meanQuality(mine)?.mean ?? null,
  };
}

/**
 * A course's reviews as the best-pick score counts them (lib/score.ts): for each professor how many, % would take
 * again, mean stars (of the reviews that have them), mean hours a week and how many good and bad tags were picked (reviews that name no professor are left out),
 * and the mean hours a week over all of the course's reviews.
 */
export function reviewStats(list: PublicReview[] | null | undefined): CourseReviews {
  const byProf: Record<string, ReviewStats> = {};
  const all = list ?? [];
  const courseHours = all.length ? all.reduce((a, r) => a + r.hours, 0) / all.length : null;
  // how many of each professor's reviews have stars, for their mean quality
  const rated_: Record<string, number> = {};
  for (const r of all) {
    if (!r.professor) continue;
    const s = (byProf[r.professor] ??= { n: 0, againPercent: 0, good: 0, bad: 0, hours: 0, quality: null });
    if (typeof r.quality === "number") {
      const rated = (rated_[r.professor] = (rated_[r.professor] ?? 0) + 1);
      s.quality = ((s.quality ?? 0) * (rated - 1) + r.quality) / rated;
    }
    s.againPercent = (s.againPercent * s.n + (r.again ? 100 : 0)) / (s.n + 1);
    s.hours = ((s.hours ?? 0) * s.n + r.hours) / (s.n + 1);
    s.n += 1;
    for (const t of r.tags ?? []) {
      if (isGoodTag(t)) s.good += 1;
      else s.bad += 1;
    }
  }
  return { byProf, courseHours };
}

/** The ways a course's reviews can be sorted (#426), as kept in the link's `sort`. */
export const REVIEW_SORTS = [
  ["new", "Newest term"],
  ["old", "Oldest term"],
  ["best", "Highest quality"],
  ["worst", "Lowest quality"],
  ["hard", "Hardest"],
  ["easy", "Easiest"],
] as const;
export type ReviewSort = (typeof REVIEW_SORTS)[number][0];

/** What a reader picked to sort and filter a course's reviews by; "" or 0 for no filter. `prof` is a professor's key. */
export type ReviewFilter = { sort: ReviewSort; term: string; stars: number; tag: string; prof: string };
export const NO_FILTER: ReviewFilter = { sort: "new", term: "", stars: 0, tag: "", prof: "" };

/**
 * The sort and filters kept in a link (#426): `sort`, `term`, `stars` (the fewest stars, 2 to 5), `tag` and `by` (the
 * professor's key; the Reviews page's `prof` is the professor already picked). Anything it can't read is left out.
 */
export function readFilter(q: URLSearchParams): ReviewFilter {
  const sort = REVIEW_SORTS.find(([k]) => k === q.get("sort"))?.[0] ?? NO_FILTER.sort;
  const term = /^\d{4}-(sp|su|fa|wi)$/.test(q.get("term") ?? "") ? q.get("term")! : "";
  const stars = Number(q.get("stars"));
  const tag = q.get("tag") ?? "";
  return {
    sort,
    term,
    stars: Number.isInteger(stars) && stars >= 2 && stars <= 5 ? stars : 0,
    tag: TAG_SET.has(tag) || COURSE_TAG_SET.has(tag) ? tag : "",
    prof: (q.get("by") ?? "").slice(0, 121),
  };
}

/** The link's other parameters with `f` in place of any sort and filters it had; those left at their default are left out. */
export function writeFilter(q: URLSearchParams, f: ReviewFilter): URLSearchParams {
  const out = new URLSearchParams(q);
  const set = (k: string, v: string) => (v ? out.set(k, v) : out.delete(k));
  set("sort", f.sort === NO_FILTER.sort ? "" : f.sort);
  set("term", f.term);
  set("stars", f.stars ? String(f.stars) : "");
  set("tag", f.tag);
  set("by", f.prof);
  return out;
}

export const isFiltered = (f: ReviewFilter) => Boolean(f.term || f.stars || f.tag || f.prof);

/** A term's place in time, newest highest; -1 when it can't be read. */
const termOrder = (t: string | null) => termRank(t ?? "") ?? -1;

/**
 * A course's reviews with the reader's filters and sort (#426). The view has no posting time (D86.4), so "newest" goes
 * by the term the student took it. Reviews with no quality rating (posted before it was asked) come last when sorting
 * by quality. Ties keep the view's order, by the random id.
 */
export function sortFilterReviews<R extends PublicReview>(list: R[], f: ReviewFilter): R[] {
  const kept = list.filter(
    (r) =>
      (!f.term || r.term === f.term) &&
      (!f.stars || (r.quality ?? 0) >= f.stars) &&
      (!f.tag || r.tags.includes(f.tag) || (r.course_tags ?? []).includes(f.tag)) &&
      (!f.prof || (f.prof === TA_FILTER ? Boolean(r.ta) : r.professor === f.prof)),
  );
  const q = (r: R) => r.quality ?? null;
  const by: Record<ReviewSort, (a: R, b: R) => number> = {
    new: (a, b) => termOrder(b.term) - termOrder(a.term),
    old: (a, b) => termOrder(a.term) - termOrder(b.term),
    best: (a, b) => (q(a) === null ? 1 : 0) - (q(b) === null ? 1 : 0) || (q(b) ?? 0) - (q(a) ?? 0),
    worst: (a, b) => (q(a) === null ? 1 : 0) - (q(b) === null ? 1 : 0) || (q(a) ?? 0) - (q(b) ?? 0),
    hard: (a, b) => b.difficulty - a.difficulty,
    easy: (a, b) => a.difficulty - b.difficulty,
  };
  return kept.map((r, i) => [r, i] as const).sort(([a, i], [b, j]) => by[f.sort](a, b) || i - j).map(([r]) => r);
}

/** What the filters can offer for a course's reviews: the terms (newest first), the tags picked (course tags first) and the professors named. */
export function filterOptions(list: PublicReview[]): { terms: string[]; tags: string[]; profs: string[] } {
  const terms = [...new Set(list.flatMap((r) => (r.term ? [r.term] : [])))].sort((a, b) => termOrder(b) - termOrder(a));
  const picked = new Set(list.flatMap((r) => [...(r.course_tags ?? []), ...r.tags]));
  const tags = [...sortCourseTags([...picked]), ...sortTags([...picked])];
  const profs = [...new Set(list.flatMap((r) => (r.professor ? [r.professor] : r.ta ? [TA_FILTER] : [])))];
  return { terms, tags, profs };
}

/** Mean quality over the reviews that have one, to one decimal, and how many; null when none do. */
export function meanQuality(list: PublicReview[]): { mean: number; n: number } | null {
  const qs = list.flatMap((r) => (typeof r.quality === "number" ? [r.quality] : []));
  return qs.length ? { mean: Math.round((10 * qs.reduce((a, b) => a + b, 0)) / qs.length) / 10, n: qs.length } : null;
}

/** The course tags picked most over a course's reviews, at most `max`, ties in COURSE_TAGS order. */
export function topCourseTags(list: PublicReview[], max = 3): string[] {
  const count = new Map<string, number>();
  for (const r of list) for (const t of r.course_tags ?? []) count.set(t, (count.get(t) ?? 0) + 1);
  const order = sortCourseTags([...count.keys()]);
  return [...order].sort((a, b) => count.get(b)! - count.get(a)! || order.indexOf(a) - order.indexOf(b)).slice(0, max);
}

/** Reviews must give a grade this many times before a course's or a professor's grades show (#426, D134). @public: D134.2 names it. */
export const MIN_GRADES = 5;

/**
 * The grades reviewers gave, by letter, for a course (`professor` null) or a professor in it: one row of the
 * public.course_review_grades view, which has rows only once MIN_GRADES reviews give a grade. A+ to A- count as `a`,
 * and so on; `pass` is P, `withdrew` is W.
 */
export type GradeCounts = {
  subject: string;
  number: string;
  professor: string | null;
  graded: number;
  a: number;
  b: number;
  c: number;
  d: number;
  f: number;
  pass: number;
  withdrew: number;
};

const GRADE_GROUPS = [
  ["a", "A"],
  ["b", "B"],
  ["c", "C"],
  ["d", "D"],
  ["f", "F"],
  ["pass", "Pass"],
  ["withdrew", "W"],
] as const;

/** A row's grades as shares of those graded, largest letter first, leaving out letters nobody gave: [["A", 58], ["B", 25]...]. */
export function gradeShares(g: GradeCounts): [string, number][] {
  if (!g.graded) return [];
  return GRADE_GROUPS.filter(([k]) => g[k] > 0).map(([k, label]) => [label, Math.round((100 * g[k]) / g.graded)]);
}

/** A course's grade counts (the whole course, and each professor with enough); null when they can't be read. Reused like loadPublicReviews. */
export function loadReviewGrades(s: string, n: string, fetcher: typeof fetch = fetch): Promise<GradeCounts[] | null> {
  return cachedRead(`grades ${s} ${n}`, () => {
    const q = new URLSearchParams({ subject: `eq.${s}`, number: `eq.${n}`, select: "*" });
    return readView(`course_review_grades?${q}`, fetcher)
      .then((r) => (r.ok ? (r.json() as Promise<GradeCounts[]>) : null))
      .catch(() => null);
  });
}
