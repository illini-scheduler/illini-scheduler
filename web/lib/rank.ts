// Professors of a course ranked by the "best pick" score. Pure: used by the server-rendered header and the client page.
import type { Course } from "./types";
import type { ProfEntry } from "./sections";
import { termOrder } from "./format";
import { decayed, scoreOf, type ReviewStats, type ScoreInput, type ScorePriors, type ScoreResult, type ScoreWeights } from "./score";

/** This site's reviews of a course as the score reads them: per professor, and the course's mean hours a week. */
export type CourseReviews = { byProf: Record<string, ReviewStats>; courseHours: number | null };

export type Scored = ProfEntry & { score: ScoreResult };

/**
 * A professor's score inputs from the course file. The course's GPA, % A and % W weight recent terms more
 * (TERM_DECAY); `reviews` are this site's reviews of them in this course, when the page has read them.
 */
export function profInput(course: Course, p: ProfEntry, reviews?: CourseReviews | null): ScoreInput {
  const g = course.gpa;
  const terms = g ? [...g.by_term].sort((a, b) => termOrder(b.term) - termOrder(a.term)) : [];
  const by = (f: (t: (typeof terms)[number]) => number | null) => decayed(terms.map((t) => ({ value: f(t), students: t.students })));
  const ig = p.ins.gpa;
  const courseByTerm = new Map((g?.by_term ?? []).map((t) => [t.term, t.gpa]));
  const [lo, hi] = course.credit_range ?? [0, 0];
  return {
    subject: course.subject,
    courseGpa: g ? (by((t) => t.gpa) ?? g.recent ?? g.avg) : null,
    courseN: g ? (g.recent !== null ? g.recent_students : g.students) : 0,
    coursePctA: g ? (by((t) => t.pct.A) ?? g.pct.A) : null,
    coursePctW: g ? (by((t) => t.pct.W) ?? g.pct.W) : null,
    delta: ig?.delta ?? null,
    deltaN: ig?.students ?? 0,
    profPctA: ig?.pct.A ?? null,
    profPctW: ig?.pct.W ?? null,
    terms: ig?.n_terms ?? null,
    awards: p.ins.tre,
    reviews: reviews?.byProf[p.key] ?? null,
    courseHours: reviews?.courseHours ?? null,
    credits: lo > 0 ? lo : hi > 0 ? hi : null,
    profTerms: (ig?.by_term ?? []).map((t) => ({ ...t, course: courseByTerm.get(t.term) ?? null })),
  };
}

export function rankProfs(course: Course, list: ProfEntry[], priors: ScorePriors | null | undefined, w: ScoreWeights, reviews?: CourseReviews | null): Scored[] {
  return list
    .map((p) => ({ ...p, score: priors ? scoreOf(profInput(course, p, reviews), priors, w) : { score: null, parts: [], missing: [] } }))
    .sort((a, b) => (b.score.score ?? -1) - (a.score.score ?? -1) || (b.ins.gpa?.avg ?? -1) - (a.ins.gpa?.avg ?? -1) || a.ins.name.localeCompare(b.ins.name));
}

/** A next-term lecturer's score inputs as exported for course lists (degree checklist, gen-ed finder). */
/** `g`: their own recent GPA in this course (from exports after 0.16; older data leaves it out). */
/** `a`, `w`, `t`, `aw`: their % A, % W, terms taught and teaching awards (docs/API.md; older data leaves them out). */
export type DegreeProf = {
  k: string;
  name: string;
  d: number | null;
  dn: number;
  g?: number | null;
  a?: number | null;
  w?: number | null;
  t?: number;
  aw?: string[];
  rmp: [number | null, number | null, number | null, number] | null;
  open: [number, number] | null;
};

/** The course facts a list needs to score a course (pipeline/export.py course_summary). `pa`, `pw`: % A and % W. */
export type CourseFacts = { gpa?: number | null; gn?: number; pa?: number | null; pw?: number | null; nSec?: number; nOpen?: number | null; known?: boolean; profs?: DegreeProf[] };

export type Ranked<C extends CourseFacts = CourseFacts> = { code: string; course: C; score: ScoreResult | null; best: DegreeProf | null };

/** The best-pick score of a course taught by `p`, or by the course alone when `p` is null. */
function scoreWith(c: string, course: CourseFacts, p: DegreeProf | null, priors: ScorePriors, w: ScoreWeights): ScoreResult {
  const base = { subject: c.split(" ")[0], courseGpa: course.gpa ?? null, courseN: course.gn ?? 0, coursePctA: course.pa ?? null, coursePctW: course.pw ?? null };
  if (!p) return scoreOf({ ...base, delta: null, deltaN: 0 }, priors, w);
  return scoreOf({ ...base, delta: p.d, deltaN: p.dn, profPctA: p.a ?? null, profPctW: p.w ?? null, terms: p.t ?? null, awards: p.aw ?? [] }, priors, w);
}

/** Every next-term professor of a course with the course's score when they teach it, best first (listed order without priors). */
export function rankTeachers<C extends CourseFacts>(c: string, course: C, priors: ScorePriors | null | undefined, w: ScoreWeights): Ranked<C>[] {
  const profs = course.profs ?? [];
  if (!priors) return profs.map((p) => ({ code: c, course, score: null, best: p }));
  return profs.map((p) => ({ code: c, course, score: scoreWith(c, course, p, priors, w), best: p })).sort((a, b) => (b.score?.score ?? -1) - (a.score?.score ?? -1));
}

/** Score a course by its best next-term professor (or by the course alone when no one is listed yet). */
export function rankCourse<C extends CourseFacts>(c: string, course: C, priors: ScorePriors | null | undefined, w: ScoreWeights): Ranked<C> {
  if (!priors) return { code: c, course, score: null, best: null };
  if (!course.profs?.length) return { code: c, course, score: scoreWith(c, course, null, priors, w), best: null };
  return rankTeachers(c, course, priors, w)[0];
}
