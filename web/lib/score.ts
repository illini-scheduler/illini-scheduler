// One "best pick" score for a professor in a course (and, through the best professor, for a course), 0 to 100.
// Four parts and a penalty, all from sources we may use (no Rate My Professors, no Reddit):
//   easiness     official grades only: course GPA, % A and withdrawals, and how this professor compares on each
//   likeability  teaching awards (Teachers Ranked as Excellent, ISG FLEX Award) blended with this site's reviews
//   experience   terms the professor has taught this course, and the workload per credit hour reviews report
//   consistency  the professor's grades fall against spring, and year to year
//   trend        points off only for a statistically significant decline over 4 or more terms
// Then a curve (D134): the weighted average is stretched around 50, so with no reviews the best picks land in the high
// 80s instead of the mid 70s. The stretch eases a little over a professor's first 20 reviews, as their stars replace
// the neutral 50 likeability starts at, and then stays: a professor rated 4 stars or more stays in the high 80s.
// Every setting is in SCORE_CONFIG. The formula and the reasons are in docs/DECISIONS.md (D119, replacing D13.18).

/** Every adjustable setting of the score, in one place. Weights inside a group add up to 1. */
export const SCORE_CONFIG = {
  // Easiness (no reviews needed). The course's own numbers, then this professor against the course.
  W_GPA: 0.3, // course GPA, recent terms weighted more
  W_PCT_A: 0.15, // course share of A grades (A+, A, A-)
  W_WITHDRAW: 0.1, // course withdrawal rate: more withdrawals = harder
  W_PROF_GPA: 0.2, // professor's GPA minus the course GPA in the same terms
  W_PROF_PCT_A: 0.15, // professor's share of A grades minus the course's
  W_PROF_WITHDRAW: 0.1, // professor's withdrawal rate minus the course's: higher = lower score
  /** each older term counts this much of the term after it (0.85: a term 4 years back counts about 7%) */
  TERM_DECAY: 0.85,
  /** 0 to 1 scales: GPA 2.0 -> 0 and 4.0 -> 1; withdrawals 0% -> 1 and this share or more -> 0 */
  GPA_FLOOR: 2.0,
  WITHDRAW_MAX: 0.1,
  /** a professor this far from the course average reaches 0 or 1 */
  PROF_GPA_RANGE: 0.5,
  PROF_PCT_A_RANGE: 0.25,
  PROF_WITHDRAW_RANGE: 0.05,
  /** students it takes to count half as measured, half as the average (shrinkage) */
  K_COURSE_STUDENTS: 200,
  K_PROF_STUDENTS: 150,

  // Likeability: awards and reviews. Both on 0 to 100; 50 is "no signal either way".
  /** award points per term an award was won, before the department adjustment */
  AWARDS: {
    Outstanding: { kind: "teaching", studentVoted: true, value: 1.0 },
    Excellent: { kind: "teaching", studentVoted: true, value: 0.7 },
    "ISG FLEX Award": { kind: "teaching", studentVoted: true, value: 1.0 },
  } as Record<string, { kind: AwardKind; studentVoted: boolean; value: number }>,
  /** an award not in AWARDS counts as this */
  UNKNOWN_AWARD: { kind: "other", studentVoted: false, value: 0.5 } as { kind: AwardKind; studentVoted: boolean; value: number },
  /** what the award is for: teaching counts most, research least, a long-service award nearly nothing */
  AWARD_KIND: { teaching: 1.0, likeability: 1.0, other: 0.6, research: 0.3, service: 0.2 } as Record<AwardKind, number>,
  /** students voted for it (ratings or nominations) */
  STUDENT_VOTED_BONUS: 1.25,
  /** share of a department's instructors on the list in a term, when the data doesn't say */
  DEFAULT_AWARD_SHARE: 0.2,
  /** terms with no award added to "terms taught", so 1 award in 1 term isn't a perfect record */
  AWARD_PRIOR_TERMS: 2,
  /** award points per term taught that reaches 100 */
  AWARD_RATE_FOR_MAX: 1.0,
  /** a review's 0 to 100: would take again, and good tags against bad ones */
  W_AGAIN: 0.7,
  W_TAGS: 0.3,
  /** once reviews rate the class 1 to 5 (D133.1, D134.3): quality, would take again and tags; they add up to 1 */
  W_Q_QUALITY: 0.45,
  W_Q_AGAIN: 0.35,
  W_Q_TAGS: 0.2,
  /** mean stars that score 0 and 100 on the quality part: 4 stars is 86, 4.5 and up is 100 */
  QUALITY_ZERO: 1,
  QUALITY_FULL: 4.5,
  /** C: with fewer than REVIEW_TIERS[0].from reviews, reviews count n / (n + C) against the awards */
  C: 20,
  /** from this many reviews on: reviews' share of likeability, and likeability's weight in the total */
  REVIEW_TIERS: [
    { from: 5, reviewShare: 0.55, wLike: 0.3 },
    { from: 10, reviewShare: 0.75, wLike: 0.4 },
    { from: 20, reviewShare: 0.9, wLike: 0.45 }, // the last tier: 21 and 80 reviews weigh the same
  ],
  /** likeability's weight in the total with fewer reviews than the first tier */
  W_LIKE_FEW: 0.2,

  // Experience and workload, together W_EXP of the total.
  W_EXP: 0.1,
  /** inside it: terms taught, and workload per credit hour; they add up to 1 */
  EXP_SHARE: 0.6,
  WORKLOAD_SHARE: 0.4,
  /** terms taught this course in the GPA data. 1 - e^(-terms / scale): 1 term 0.22, 4 terms 0.63, 8 terms 0.86 */
  EXP_SCALE: 4,
  /** no grade history yet: counted as about 1 term */
  EXP_NO_HISTORY: 0.2,
  /** hours a week per credit hour that reviews report, against the course's reviews: this much more scores 0, less 1 */
  WORKLOAD_RANGE: 1.5,
  /** reviews it takes to count half as the professor's hours, half as the course's (shrinkage) */
  K_WORKLOAD_REVIEWS: 3,

  // Consistency: the professor's GPA in this course term by term, each term against the course's GPA that term so
  // a campus-wide change (2020) isn't counted against them.
  /** fall against spring: under 1% of the total */
  W_SEASON: 0.005,
  /** a fall-spring gap this big (GPA points) scores 0; needs this many falls and springs each */
  SEASON_GAP_MAX: 0.3,
  SEASON_MIN_TERMS: 2,
  /** steady from year to year */
  W_YEARS: 0.03,
  /** spread beyond what class size explains (GPA points) that scores 0; needs this many terms */
  YEARS_SD_MAX: 0.3,
  YEARS_MIN_TERMS: 3,
  /** spread of one student's grade, for how much a class average moves by chance (sd / sqrt(students)) */
  STUDENT_GPA_SD: 0.9,

  // Trend: 0% unless the professor's GPA has fallen significantly (one-sided t test on a students-weighted line).
  /** most points a decline takes off the total (10 of 100) */
  W_TREND: 0.1,
  /** "over 3 terms": at least this many terms, from the professor's newest TREND_WINDOW */
  TREND_MIN_TERMS: 4,
  TREND_WINDOW: 8,
  /** a drop this big over the terms looked at takes all of W_TREND off */
  TREND_DROP_FOR_FULL: 0.5,

  /** written summaries of reviews only from this many reviews of a course */
  MIN_REVIEWS: 4,

  // The curve (D134). shown = PIVOT + (average - PIVOT) * stretch, kept to 0 to 100. With no reviews the stretch is
  // CURVE_STRETCH: today's highest average (75) shows as 88, a typical 62 as 68, and anything under 50 goes lower. It
  // eases in a straight line to CURVE_FLOOR at CURVE_REVIEWS reviews (where the review weights stop changing, D119)
  // and stays there, so more good reviews never lower a score. Easiness rarely passes 0.8, so without the floor a
  // professor with all 5-star reviews would top out near 80.
  CURVE_PIVOT: 50,
  CURVE_STRETCH: 1.52,
  CURVE_FLOOR: 1.4,
  CURVE_REVIEWS: 20,
};

export type ScoreConfig = typeof SCORE_CONFIG;

export type AwardKind = "teaching" | "likeability" | "research" | "service" | "other";

/** The student's own sliders (0 off to 3 high, 2 = as configured), saved in the browser (lib/weights.ts). */
export type ScoreWeights = { easiness: number; likeability: number; experience: number };
export const DEFAULT_WEIGHTS: ScoreWeights = { easiness: 2, likeability: 2, experience: 2 };

/** Averages small samples are shrunk toward (computed by the data repository's pipeline/export.py). */
export type ScorePriors = {
  subject_gpa: Record<string, number>; // subject -> student-weighted recent GPA
  campus_gpa: number | null;
  /** subject -> share of its instructors on a teaching award list in a term, 0 to 1 (docs/API.md) */
  award_share?: Record<string, number>;
  campus_award_share?: number | null;
  /** still exported; only the schedule builder's own RMP weight reads it, never this score */
  rmp?: { quality: number | null; difficulty: number | null; would_take_again: number | null; n_instructors?: number };
};

/** What the score needs about a course and one professor. Anything unknown is null. */
export type ScoreInput = {
  subject: string;
  courseGpa: number | null; // recent course GPA (or term-weighted, see decayed)
  courseN: number; // graded students behind it
  coursePctA?: number | null; // 0 to 1
  coursePctW?: number | null; // 0 to 1
  delta: number | null; // professor GPA minus course GPA in the same terms
  deltaN: number; // graded students behind the professor's numbers
  profPctA?: number | null;
  profPctW?: number | null;
  terms?: number | null; // terms they taught this course in the GPA data
  awards?: string[]; // "2024-sp Excellent", newest first
  reviews?: ReviewStats | null; // this site's reviews of this professor in this course
  courseHours?: number | null; // mean hours a week over all this course's reviews
  credits?: number | null; // the course's credit hours
  /** the professor's GPA in this course term by term; `course` is the course's GPA that term */
  profTerms?: TermGpa[];
};

export type TermGpa = { term: string; gpa: number | null; students: number; course?: number | null };

/**
 * `hours`: their mean hours a week, lectures included (0 to 40 on the review form). `quality`: mean stars (1 to 5) over
 * the reviews that have them, null when none do (reviews posted before #426).
 */
export type ReviewStats = { n: number; againPercent: number; good: number; bad: number; hours?: number | null; quality?: number | null };

export type ScorePart = {
  key: keyof ScoreWeights | "consistency";
  label: string;
  value: number; // 0 to 1
  weight: number; // share of the total, after the student's sliders, 0 to 1
  lines: string[]; // what went into it, in words
};

/**
 * `penalty`: points taken off for a significant decline (trend), null when there's none. `curve`: the weighted average
 * before the curve, the stretch used, the curved value before any penalty, and a line saying so (D134); null when there's no score.
 */
export type ScoreResult = {
  score: number | null;
  parts: ScorePart[];
  missing: string[];
  penalty?: { points: number; lines: string[] } | null;
  curve?: { average: number; stretch: number; curved: number; line: string } | null;
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
// With no prior (no data to average), the measured value is used as is.
export const shrink = (x: number, n: number, prior: number | null, k: number) => (prior === null ? x : (n * x + k * prior) / (n + k));
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const signed = (x: number, f: (v: number) => string) => `${x >= 0 ? "+" : "−"}${f(Math.abs(x))}`;

/** Term-weighted average of per-term values: the newest term counts 1, the one before TERM_DECAY, and so on. */
export function decayed(terms: { value: number | null; students: number }[], decay: number = SCORE_CONFIG.TERM_DECAY): number | null {
  let num = 0;
  let den = 0;
  terms.forEach((t, age) => {
    if (t.value === null || t.students <= 0) return;
    const w = t.students * decay ** age;
    num += w * t.value;
    den += w;
  });
  return den > 0 ? num / den : null;
}

/** Easiness, 0 to 1, from official grades only. */
export function easiness(input: ScoreInput, priors: ScorePriors, cfg: ScoreConfig = SCORE_CONFIG): { value: number; lines: string[]; missing: string[] } | null {
  const parts: [number, number][] = []; // [weight, value]
  const lines: string[] = [];
  const missing: string[] = [];
  if (input.courseGpa !== null && input.courseN > 0) {
    const prior = priors.subject_gpa[input.subject] ?? priors.campus_gpa;
    const g = shrink(input.courseGpa, input.courseN, prior, cfg.K_COURSE_STUDENTS);
    parts.push([cfg.W_GPA, clamp01((g - cfg.GPA_FLOOR) / (4 - cfg.GPA_FLOOR))]);
    lines.push(`Course GPA ${input.courseGpa.toFixed(2)} (${input.courseN.toLocaleString("en-US")} students)${Math.abs(g - input.courseGpa) >= 0.005 ? `, ${g.toFixed(2)} after pulling toward the ${input.subject} average` : ""}`);
  } else missing.push("course GPA (no grade data)");
  if (input.coursePctA != null) {
    parts.push([cfg.W_PCT_A, clamp01(input.coursePctA)]);
    lines.push(`A grades ${pct(input.coursePctA)}`);
  }
  if (input.coursePctW != null) {
    parts.push([cfg.W_WITHDRAW, clamp01(1 - input.coursePctW / cfg.WITHDRAW_MAX)]);
    lines.push(`Withdrawals ${pct(input.coursePctW)}`);
  }
  if (!parts.length) return null;

  // The professor against the course. No grade history counts as the course average (0.5), not as unknown:
  // otherwise a new instructor would be ranked on the other parts alone.
  const has = input.delta !== null && input.deltaN > 0;
  const toward0 = (x: number | null | undefined) => (has && x != null ? shrink(x, input.deltaN, 0, cfg.K_PROF_STUDENTS) : 0);
  const d = toward0(input.delta);
  parts.push([cfg.W_PROF_GPA, clamp01(0.5 + d / (2 * cfg.PROF_GPA_RANGE))]);
  if (input.coursePctA != null) {
    const da = toward0(input.profPctA != null ? input.profPctA - input.coursePctA : null);
    parts.push([cfg.W_PROF_PCT_A, clamp01(0.5 + da / (2 * cfg.PROF_PCT_A_RANGE))]);
    if (has && input.profPctA != null) lines.push(`Professor's A grades ${signed(input.profPctA - input.coursePctA, pct)} vs the course`);
  }
  if (input.coursePctW != null) {
    const dw = toward0(input.profPctW != null ? input.profPctW - input.coursePctW : null);
    parts.push([cfg.W_PROF_WITHDRAW, clamp01(0.5 - dw / (2 * cfg.PROF_WITHDRAW_RANGE))]);
    if (has && input.profPctW != null) lines.push(`Professor's withdrawals ${signed(input.profPctW - input.coursePctW, pct)} vs the course`);
  }
  lines.push(has ? `Professor's GPA ${signed(input.delta!, (v) => v.toFixed(2))} vs the course (${input.deltaN.toLocaleString("en-US")} students)` : "Professor: no grade history, counted as the course average");
  const total = parts.reduce((a, [w]) => a + w, 0);
  return { value: parts.reduce((a, [w, v]) => a + w * v, 0) / total, lines, missing };
}

/** The share of a subject's instructors on an award list in a term: the rarer, the more an award says. */
function awardShare(subject: string, priors: ScorePriors, cfg: ScoreConfig = SCORE_CONFIG): number {
  return priors.award_share?.[subject] ?? priors.campus_award_share ?? cfg.DEFAULT_AWARD_SHARE;
}

/** Points for one award label ("2024-sp Excellent"): tier x what it's for x student vote x rarity in the department. */
export function awardPoints(label: string, subject: string, priors: ScorePriors, cfg: ScoreConfig = SCORE_CONFIG): number {
  const name = label.split(" ").slice(1).join(" ");
  const a = cfg.AWARDS[name] ?? cfg.UNKNOWN_AWARD;
  const rarity = 1 - clamp01(awardShare(subject, priors, cfg));
  return a.value * cfg.AWARD_KIND[a.kind] * (a.studentVoted ? cfg.STUDENT_VOTED_BONUS : 1) * rarity;
}

/** Awards, 0 to 100: 50 with none (no award isn't evidence of poor teaching), up to 100 for a steady record. */
export function awardScore(input: ScoreInput, priors: ScorePriors, cfg: ScoreConfig = SCORE_CONFIG): number {
  const labels = input.awards ?? [];
  if (!labels.length) return 50;
  // one award per term counts (the best of that term)
  const byTerm = new Map<string, number>();
  for (const l of labels) byTerm.set(l.split(" ")[0], Math.max(byTerm.get(l.split(" ")[0]) ?? 0, awardPoints(l, input.subject, priors, cfg)));
  const points = [...byTerm.values()].reduce((a, b) => a + b, 0);
  const taught = Math.max(input.terms ?? 0, byTerm.size) + cfg.AWARD_PRIOR_TERMS;
  return 50 + 50 * clamp01(points / taught / cfg.AWARD_RATE_FOR_MAX);
}

/** Mean stars (1 to 5) on 0 to 100: QUALITY_ZERO is 0, QUALITY_FULL and up 100, so 4 stars is 86 and 3 is 57. */
export const qualityScore = (q: number, cfg: ScoreConfig = SCORE_CONFIG) => 100 * clamp01((q - cfg.QUALITY_ZERO) / (cfg.QUALITY_FULL - cfg.QUALITY_ZERO));

/** One review set on 0 to 100: with star ratings, mostly the stars (D134.3); without, would take again and the tags. */
export function reviewScore(r: ReviewStats, cfg: ScoreConfig = SCORE_CONFIG): number {
  const tags = r.good + r.bad > 0 ? (100 * r.good) / (r.good + r.bad) : 50;
  if (r.quality != null) return cfg.W_Q_QUALITY * qualityScore(r.quality, cfg) + cfg.W_Q_AGAIN * r.againPercent + cfg.W_Q_TAGS * tags;
  return cfg.W_AGAIN * r.againPercent + cfg.W_TAGS * tags;
}

/** How much the curve stretches a score backed by n reviews: CURVE_STRETCH with none, CURVE_FLOOR from CURVE_REVIEWS on. */
export const curveStretch = (n: number, cfg: ScoreConfig = SCORE_CONFIG) =>
  cfg.CURVE_STRETCH - (cfg.CURVE_STRETCH - cfg.CURVE_FLOOR) * Math.min(1, Math.max(0, n) / cfg.CURVE_REVIEWS);

/** The curve (D134): a weighted average (0 to 100) stretched around CURVE_PIVOT for n reviews, kept to 0 to 100. */
export const curved = (average: number, n: number, cfg: ScoreConfig = SCORE_CONFIG) =>
  Math.min(100, Math.max(0, cfg.CURVE_PIVOT + (average - cfg.CURVE_PIVOT) * curveStretch(n, cfg)));

/** Reviews' share of likeability for n reviews: n / (n + C) below the first tier, then the tier's share. */
export function reviewShare(n: number, cfg: ScoreConfig = SCORE_CONFIG): number {
  if (n <= 0) return 0;
  const tier = [...cfg.REVIEW_TIERS].reverse().find((t) => n >= t.from);
  return tier ? tier.reviewShare : n / (n + cfg.C);
}

/** Likeability's weight in the total for n reviews. */
export function likeWeight(n: number, cfg: ScoreConfig = SCORE_CONFIG): number {
  const tier = [...cfg.REVIEW_TIERS].reverse().find((t) => n >= t.from);
  return tier ? tier.wLike : cfg.W_LIKE_FEW;
}

export function likeability(input: ScoreInput, priors: ScorePriors, cfg: ScoreConfig = SCORE_CONFIG): { value: number; lines: string[] } {
  const a = awardScore(input, priors, cfg);
  const n = input.reviews?.n ?? 0;
  const share = reviewShare(n, cfg);
  const r = input.reviews && n > 0 ? reviewScore(input.reviews, cfg) : 50;
  const lines = [
    input.awards?.length ? `Teaching awards: ${input.awards.length} (${Math.round(a)} of 100, adjusted for how common they are in ${input.subject})` : "No teaching awards on record (counted as 50 of 100)",
    n > 0
      ? `${n} review${n === 1 ? "" : "s"} on this site${input.reviews?.quality != null ? `, ${input.reviews.quality.toFixed(1)} stars on average` : ""}: ${Math.round(r)} of 100, counting ${Math.round(share * 100)}% against the awards`
      : "No reviews on this site yet",
  ];
  return { value: ((1 - share) * a + share * r) / 100, lines };
}

/** Workload, 0 to 1: the professor's hours a week per credit hour against the course's, 0.5 when unknown. */
export function workload(input: ScoreInput, cfg: ScoreConfig = SCORE_CONFIG): { value: number; line: string } {
  const r = input.reviews;
  const cr = input.credits;
  if (!r || !r.n || r.hours == null || input.courseHours == null || !cr || cr <= 0) return { value: 0.5, line: "Workload: no reviews with hours yet (counted as the course average)" };
  const mine = shrink(r.hours, r.n, input.courseHours, cfg.K_WORKLOAD_REVIEWS) / cr;
  const course = input.courseHours / cr;
  return {
    value: clamp01(0.5 - (mine - course) / (2 * cfg.WORKLOAD_RANGE)),
    line: `Workload ${(r.hours / cr).toFixed(1)} hours a week per credit hour from ${r.n} review${r.n === 1 ? "" : "s"}, against ${course.toFixed(1)} for the course`,
  };
}

/** Experience and workload, 0 to 1. */
export function experience(input: ScoreInput, cfg: ScoreConfig = SCORE_CONFIG): { value: number; lines: string[] } {
  const t = input.terms ?? 0;
  const exp = t <= 0 ? cfg.EXP_NO_HISTORY : 1 - Math.exp(-t / cfg.EXP_SCALE);
  const w = workload(input, cfg);
  return {
    value: cfg.EXP_SHARE * exp + cfg.WORKLOAD_SHARE * w.value,
    lines: [t <= 0 ? "No terms of this course in the grade data yet" : `Taught this course ${t} term${t === 1 ? "" : "s"} in the grade data`, w.line],
  };
}

/** The professor's terms with grades, oldest first, each as their GPA minus the course's that term when known. */
function relTerms(input: ScoreInput): { term: string; y: number; n: number }[] {
  const order = (t: string) => {
    const [y, s] = t.split("-");
    return Number(y) * 10 + ({ wi: 0, sp: 1, su: 2, fa: 3 } as Record<string, number>)[s];
  };
  return (input.profTerms ?? [])
    .filter((t) => t.gpa !== null && t.students > 0)
    .map((t) => ({ term: t.term, y: t.gpa! - (t.course ?? 0), n: t.students, rel: t.course != null }))
    .filter((t, _, all) => all.every((u) => u.rel) || !t.rel) // all against the course, or all raw
    .sort((a, b) => order(a.term) - order(b.term))
    .map(({ term, y, n }) => ({ term, y, n }));
}

const wmean = (xs: { y: number; n: number }[]) => xs.reduce((a, x) => a + x.n * x.y, 0) / xs.reduce((a, x) => a + x.n, 0);

/** Consistency, 0 to 1: fall against spring (W_SEASON) and year to year beyond chance (W_YEARS); 0.5 when unknown. */
export function consistency(input: ScoreInput, cfg: ScoreConfig = SCORE_CONFIG): { value: number; lines: string[] } {
  const ts = relTerms(input);
  const lines: string[] = [];
  let season = 0.5;
  const fall = ts.filter((t) => t.term.endsWith("-fa"));
  const spring = ts.filter((t) => t.term.endsWith("-sp"));
  if (fall.length >= cfg.SEASON_MIN_TERMS && spring.length >= cfg.SEASON_MIN_TERMS) {
    const gap = wmean(fall) - wmean(spring);
    season = clamp01(1 - Math.abs(gap) / cfg.SEASON_GAP_MAX);
    lines.push(`Fall against spring: ${signed(gap, (v) => v.toFixed(2))} GPA`);
  } else lines.push("Fall against spring: not enough of each yet");
  let years = 0.5;
  if (ts.length >= cfg.YEARS_MIN_TERMS) {
    // spread of the term GPAs, less what class size alone explains (sd^2 / students per term)
    const m = wmean(ts);
    const total = ts.reduce((a, t) => a + t.n, 0);
    const observed = ts.reduce((a, t) => a + t.n * (t.y - m) ** 2, 0) / total;
    // each term's chance variance sd^2 / n, weighted by n: sd^2 per term
    const chance = (ts.length * cfg.STUDENT_GPA_SD ** 2) / total;
    const sd = Math.sqrt(Math.max(0, observed - chance));
    years = clamp01(1 - sd / cfg.YEARS_SD_MAX);
    lines.push(`Term to term: ${sd.toFixed(2)} GPA spread beyond chance over ${ts.length} terms`);
  } else lines.push(`Term to term: ${ts.length ? `only ${ts.length} term${ts.length === 1 ? "" : "s"}` : "no term-by-term grades yet"}`);
  return { value: (cfg.W_SEASON * season + cfg.W_YEARS * years) / (cfg.W_SEASON + cfg.W_YEARS), lines };
}

// One-sided 5% critical values of Student's t, by degrees of freedom.
const T_05: [number, number][] = [[1, 6.314], [2, 2.92], [3, 2.353], [4, 2.132], [5, 2.015], [6, 1.943], [7, 1.895], [8, 1.86], [9, 1.833], [10, 1.812], [12, 1.782], [15, 1.753], [20, 1.725], [30, 1.697], [60, 1.671]];
const tCrit = (df: number) => [...T_05].reverse().find(([d]) => df >= d)?.[1] ?? 6.314;

/**
 * The professor's GPA trend over their newest terms: a students-weighted least-squares line through term index and
 * GPA (against the course), with a one-sided t test. A penalty only when it falls significantly over TREND_MIN_TERMS
 * or more terms; anything else (flat, rising, too few terms, not significant) takes nothing off.
 */
export function trend(input: ScoreInput, cfg: ScoreConfig = SCORE_CONFIG): { slope: number; t: number; df: number; significant: boolean; points: number } | null {
  const ts = relTerms(input).slice(-cfg.TREND_WINDOW);
  if (ts.length < cfg.TREND_MIN_TERMS) return null;
  const xs = ts.map((_, i) => i);
  const W = ts.reduce((a, t) => a + t.n, 0);
  const xm = ts.reduce((a, t, i) => a + t.n * xs[i], 0) / W;
  const ym = wmean(ts);
  const sxx = ts.reduce((a, t, i) => a + t.n * (xs[i] - xm) ** 2, 0);
  const slope = ts.reduce((a, t, i) => a + t.n * (xs[i] - xm) * (t.y - ym), 0) / sxx;
  const df = ts.length - 2;
  // residual variance on the same scale as the weights (normalised to a mean weight of 1)
  const s2 = ts.reduce((a, t, i) => a + (t.n / (W / ts.length)) * (t.y - ym - slope * (xs[i] - xm)) ** 2, 0) / df;
  const se = Math.sqrt(s2 / (sxx / (W / ts.length)));
  const t = se > 0 ? slope / se : slope < 0 ? -Infinity : 0;
  const significant = slope < 0 && t <= -tCrit(df);
  const drop = -slope * (ts.length - 1);
  return { slope, t, df, significant, points: significant ? 100 * cfg.W_TREND * clamp01(drop / cfg.TREND_DROP_FOR_FULL) : 0 };
}

/** The weights of the four parts for n reviews, before the student's sliders. They add up to 1. */
export function baseWeights(n: number, cfg: ScoreConfig = SCORE_CONFIG): ScoreWeights & { consistency: number } {
  const like = likeWeight(n, cfg);
  const cons = cfg.W_SEASON + cfg.W_YEARS;
  return { easiness: 1 - like - cfg.W_EXP - cons, likeability: like, experience: cfg.W_EXP, consistency: cons };
}

export function scoreOf(input: ScoreInput, priors: ScorePriors, w: ScoreWeights = DEFAULT_WEIGHTS, cfg: ScoreConfig = SCORE_CONFIG): ScoreResult {
  const missing: string[] = [];
  const base = baseWeights(input.reviews?.n ?? 0, cfg);
  const e = easiness(input, priors, cfg);
  const raw: Omit<ScorePart, "weight">[] = [];
  if (e) {
    raw.push({ key: "easiness", label: "Easiness", value: e.value, lines: e.lines });
    missing.push(...e.missing);
  } else missing.push("easiness (no grade data)");
  const l = likeability(input, priors, cfg);
  raw.push({ key: "likeability", label: "Likeability", value: l.value, lines: l.lines });
  const x = experience(input, cfg);
  raw.push({ key: "experience", label: "Experience and workload", value: x.value, lines: x.lines });
  const c = consistency(input, cfg);
  raw.push({ key: "consistency", label: "Consistency", value: c.value, lines: c.lines });

  // With no grade data at all, a score from awards and experience alone would rank unlike courses together.
  if (!e) return { score: null, parts: [], missing, penalty: null };
  // The student's sliders move easiness, likeability and experience; consistency stays as configured.
  const slider = (k: ScorePart["key"]) => (k === "consistency" ? 1 : w[k] / 2);
  const weighted = raw.map((p) => ({ ...p, weight: base[p.key] * slider(p.key) }));
  const total = weighted.reduce((a, p) => a + p.weight, 0);
  if (w.easiness + w.likeability + w.experience <= 0 || total <= 0) return { score: null, parts: weighted.map((p) => ({ ...p, weight: 0 })), missing, penalty: null };
  const parts = weighted.map((p) => ({ ...p, weight: p.weight / total }));
  const tr = trend(input, cfg);
  const penalty =
    tr && tr.significant
      ? { points: tr.points, lines: [`Professor's GPA falling ${Math.abs(tr.slope).toFixed(2)} a term over their last ${tr.df + 2} terms (significant, t = ${tr.t === -Infinity ? "−∞" : tr.t.toFixed(1)})`] }
      : null;
  const average = 100 * parts.reduce((a, p) => a + p.weight * p.value, 0);
  const n = input.reviews?.n ?? 0;
  const stretch = curveStretch(n, cfg);
  const curve = {
    average,
    stretch,
    curved: curved(average, n, cfg),
    line: `Curved: the weighted average ${Math.round(average)} is stretched ${stretch.toFixed(2)} times its distance from ${cfg.CURVE_PIVOT}${
      n >= cfg.CURVE_REVIEWS ? "" : `, easing to ${cfg.CURVE_FLOOR.toFixed(2)} at ${cfg.CURVE_REVIEWS} reviews (${n ? `${n} so far` : "none yet"})`
    }`,
  };
  const score = Math.max(0, Math.round(curve.curved - (penalty?.points ?? 0)));
  return { score, parts, missing, penalty, curve };
}

/** Whether a course has enough reviews for a written summary of them. */
export const showSummary = (reviews: number, cfg: ScoreConfig = SCORE_CONFIG) => reviews >= cfg.MIN_REVIEWS;
