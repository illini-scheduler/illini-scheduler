import { describe, expect, it, vi } from "vitest";
import {
  consistency,
  trend,
  workload,
  awardPoints,
  awardScore,
  baseWeights,
  decayed,
  DEFAULT_WEIGHTS,
  likeWeight,
  reviewShare,
  SCORE_CONFIG,
  scoreOf,
  type ScoreInput,
  type ScorePriors,
} from "@/lib/score";
import { reviewStats, type PublicReview } from "@/lib/reviews";
import { curved, curveStretch, qualityScore, reviewScore } from "@/lib/score";

const priors: ScorePriors = { subject_gpa: { CS: 3.3 }, campus_gpa: 3.4, award_share: { CS: 0.2, ECE: 0.8 } };

const base: ScoreInput = {
  subject: "CS",
  courseGpa: 3.3,
  courseN: 5000,
  coursePctA: 0.45,
  coursePctW: 0.03,
  delta: 0,
  deltaN: 2000,
  profPctA: 0.45,
  profPctW: 0.03,
  terms: 6,
  awards: [],
  reviews: null,
};

const score = (x: Partial<ScoreInput>, p: ScorePriors = priors) => scoreOf({ ...base, ...x }, p).score!;
const part = (x: Partial<ScoreInput>, key: string) => scoreOf({ ...base, ...x }, priors).parts.find((p) => p.key === key)!;

describe("best pick score", () => {
  it("is 0–100, from four parts whose weights add up to 1, and uses no Rate My Professors data", () => {
    const r = scoreOf(base, priors);
    expect(r.score).toBeGreaterThan(0);
    expect(r.score).toBeLessThanOrEqual(100);
    expect(r.parts.map((p) => p.key)).toEqual(["easiness", "likeability", "experience", "consistency"]);
    expect(r.parts.reduce((a, p) => a + p.weight, 0)).toBeCloseTo(1, 9);
    expect(JSON.stringify(r)).not.toMatch(/RMP|Rate My/);
  });

  it("easiness goes up with GPA and A grades and down with withdrawals, for the course and the professor", () => {
    const s0 = score({});
    expect(score({ courseGpa: 3.7 })).toBeGreaterThan(s0);
    expect(score({ coursePctA: 0.6, profPctA: 0.6 })).toBeGreaterThan(s0);
    expect(score({ coursePctW: 0.08, profPctW: 0.08 })).toBeLessThan(s0);
    expect(score({ delta: 0.3 })).toBeGreaterThan(s0);
    expect(score({ profPctA: 0.6 })).toBeGreaterThan(s0);
    // a professor whose students withdraw more than in the course's other sections ranks lower
    expect(score({ profPctW: 0.07 })).toBeLessThan(s0);
    expect(score({ profPctW: 0.01 })).toBeGreaterThan(s0);
  });

  it("pulls a small-sample course GPA toward the subject average, and a small-sample professor toward the course", () => {
    expect(score({ courseGpa: 4, courseN: 23 })).toBeLessThan(score({ courseGpa: 4, courseN: 5000 }));
    expect(part({ courseGpa: 4, courseN: 23 }, "easiness").lines[0]).toMatch(/CS average/);
    expect(score({ delta: 0.6, deltaN: 40 })).toBeLessThan(score({ delta: 0.6, deltaN: 4000 }));
  });

  it("counts a professor with no grade history as the course average", () => {
    const none = scoreOf({ ...base, delta: null, deltaN: 0, profPctA: null, profPctW: null }, priors);
    expect(none.parts[0].value).toBeCloseTo(part({}, "easiness").value, 9);
    expect(none.parts[0].lines.join(" ")).toMatch(/no grade history/);
  });

  it("has no score without grade data, rather than ranking on awards alone", () => {
    const r = scoreOf({ ...base, courseGpa: null, courseN: 0, coursePctA: null, coursePctW: null, awards: ["2024-sp Outstanding"] }, priors);
    expect(r.score).toBeNull();
    expect(r.missing.join(" ")).toMatch(/grade data/);
  });

  it("weights recent terms more", () => {
    // newest first: a 4.0 last term and a 2.0 three terms back
    const g = decayed([
      { value: 4, students: 100 },
      { value: 3, students: 100 },
      { value: 3, students: 100 },
      { value: 2, students: 100 },
    ]);
    expect(g!).toBeGreaterThan(3);
    expect(decayed([{ value: null, students: 100 }])).toBeNull();
    expect(decayed([{ value: 4, students: 100 }, { value: 2, students: 100 }], 1)).toBe(3);
  });

  it("experience goes up with terms taught, with diminishing returns", () => {
    const one = part({ terms: 1 }, "experience").value;
    const four = part({ terms: 4 }, "experience").value;
    const twelve = part({ terms: 12 }, "experience").value;
    expect(one).toBeLessThan(four);
    expect(four - one).toBeGreaterThan(twelve - four - 0.2);
    expect(twelve).toBeLessThan(1);
    // no history and no reviews with hours: about 1 term, and workload as the course average
    expect(part({ terms: null }, "experience").value).toBeCloseTo(SCORE_CONFIG.EXP_SHARE * SCORE_CONFIG.EXP_NO_HISTORY + SCORE_CONFIG.WORKLOAD_SHARE * 0.5, 9);
  });

  it("uses the student's sliders; 0 removes a part and all 0 gives no score", () => {
    const r = scoreOf({ ...base, awards: ["2024-sp Outstanding", "2023-fa Outstanding"] }, priors, { ...DEFAULT_WEIGHTS, likeability: 0 });
    expect(r.parts.find((p) => p.key === "likeability")!.weight).toBe(0);
    expect(r.score!).toBeLessThan(scoreOf({ ...base, awards: ["2024-sp Outstanding", "2023-fa Outstanding"] }, priors).score!);
    expect(scoreOf(base, priors, { easiness: 0, likeability: 0, experience: 0 }).score).toBeNull();
  });
});

describe("awards", () => {
  it("count 50 with none, and more for a steadier record", () => {
    expect(awardScore(base, priors)).toBe(50);
    const once = awardScore({ ...base, terms: 1, awards: ["2024-sp Excellent"] }, priors);
    const often = awardScore({ ...base, terms: 4, awards: ["2025-sp Excellent", "2024-fa Excellent", "2024-sp Excellent", "2023-fa Excellent"] }, priors);
    expect(once).toBeGreaterThan(50);
    expect(often).toBeGreaterThan(once);
    // 1 award in 10 terms says less than 1 in 2
    expect(awardScore({ ...base, terms: 10, awards: ["2024-sp Excellent"] }, priors)).toBeLessThan(awardScore({ ...base, terms: 2, awards: ["2024-sp Excellent"] }, priors));
  });

  it("count one award a term", () => {
    const two = awardScore({ ...base, terms: 2, awards: ["2025-fa ISG FLEX Award", "2025-fa Excellent"] }, priors);
    expect(two).toBe(awardScore({ ...base, terms: 2, awards: ["2025-fa ISG FLEX Award"] }, priors));
  });

  it("count less in a department where most instructors get them", () => {
    expect(awardPoints("2024-sp Excellent", "ECE", priors)).toBeLessThan(awardPoints("2024-sp Excellent", "CS", priors));
    // no share for the subject: campus, then the configured default
    expect(awardPoints("2024-sp Excellent", "ZZZ", { ...priors, campus_award_share: 0.5 })).toBeCloseTo(0.7 * 1.25 * 0.5, 9);
    expect(awardPoints("2024-sp Excellent", "ZZZ", priors)).toBeCloseTo(0.7 * 1.25 * (1 - SCORE_CONFIG.DEFAULT_AWARD_SHARE), 9);
  });

  it("count by what they're for, with student-voted teaching awards highest", () => {
    const cfg = {
      ...SCORE_CONFIG,
      AWARDS: {
        ...SCORE_CONFIG.AWARDS,
        Research: { kind: "research" as const, studentVoted: false, value: 1 },
        Service: { kind: "service" as const, studentVoted: false, value: 1 },
        Faculty: { kind: "teaching" as const, studentVoted: false, value: 1 },
      },
    };
    const pts = (name: string) => awardPoints(`2024-sp ${name}`, "CS", priors, cfg);
    expect(pts("Outstanding")).toBeGreaterThan(pts("Faculty"));
    expect(pts("Faculty")).toBeGreaterThan(pts("Research"));
    expect(pts("Research")).toBeGreaterThan(pts("Service"));
    expect(pts("Outstanding")).toBeGreaterThan(pts("Excellent"));
  });
});

describe("reviews against awards", () => {
  const rv = (n: number, againPercent = 100) => ({ n, againPercent, good: n, bad: 0 });

  it("barely move the score with one or two reviews", () => {
    expect(reviewShare(1)).toBeLessThan(0.05);
    expect(reviewShare(2)).toBeLessThan(0.1);
    expect(Math.abs(score({ reviews: rv(1) }) - score({}))).toBeLessThanOrEqual(2);
    expect(Math.abs(score({ reviews: rv(2, 0) }) - score({}))).toBeLessThanOrEqual(2);
  });

  it("move a professor with 3 of our ratings less than one with 30 (#156)", () => {
    for (const again of [0, 100]) {
      const moved = (n: number) => Math.abs(score({ reviews: rv(n, again) }) - score({}));
      expect(moved(3)).toBeLessThan(moved(30));
    }
  });

  it("lean on awards below 5 reviews, then on reviews, the most from 20 on and no more after", () => {
    expect(reviewShare(4)).toBeLessThan(0.5);
    expect(reviewShare(5)).toBeGreaterThan(0.5);
    expect(reviewShare(10)).toBeGreaterThan(reviewShare(9));
    expect(reviewShare(20)).toBeGreaterThan(reviewShare(19));
    expect(reviewShare(21)).toBe(reviewShare(80));
    // the weights stop changing at 21; only the curve still fades (D135)
    const avg = (n: number) => scoreOf({ ...base, reviews: rv(n) }, priors).curve!.average;
    expect(avg(21)).toBe(avg(80));
  });

  it("give likeability more of the total as reviews come in, up to 20", () => {
    const w = [0, 4, 5, 9, 10, 19, 20, 80].map((n) => likeWeight(n));
    expect(w).toEqual([...w].sort((a, b) => a - b));
    expect(likeWeight(4)).toBeLessThan(likeWeight(5));
    expect(likeWeight(21)).toBe(likeWeight(80));
    for (const n of [0, 5, 10, 20]) {
      const b = baseWeights(n);
      expect(b.easiness + b.likeability + b.experience + b.consistency).toBeCloseTo(1, 9);
    }
  });

  it("are counted per professor from this site's reviews", () => {
    const r = (professor: string | null, again: boolean, tags: string[], hours: number) => ({ professor, again, tags, hours }) as PublicReview;
    const { byProf: s, courseHours } = reviewStats([r("a", true, ["Clear lectures"], 8), r("a", false, ["Unclear lectures"], 12), r("b", true, [], 4), r(null, true, [], 0)]);
    expect(Object.keys(s)).toEqual(["a", "b"]);
    expect(s.a.n).toBe(2);
    expect(s.a.againPercent).toBe(50);
    expect(s.a.good).toBe(1);
    expect(s.a.bad).toBe(1);
    expect(s.a.hours).toBe(10);
    expect(courseHours).toBe(6);
  });
});

describe("saved weights", () => {
  it("are read back clamped to 0–3, with defaults for anything missing, broken or from the old score", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    const { readWeights } = await import("@/lib/weights");
    expect(readWeights()).toEqual(DEFAULT_WEIGHTS);
    store.set("illini-score-weights", JSON.stringify({ easiness: 9, likeability: 1.4, experience: "x" }));
    expect(readWeights()).toEqual({ ...DEFAULT_WEIGHTS, easiness: 3, likeability: 1 });
    // the RMP-based weights saved before D119 are ignored
    store.set("illini-score-weights", JSON.stringify({ quality: 3, difficulty: 0, courseGpa: 1 }));
    expect(readWeights()).toEqual(DEFAULT_WEIGHTS);
    store.set("illini-score-weights", "{not json");
    expect(readWeights()).toEqual(DEFAULT_WEIGHTS);
    vi.unstubAllGlobals();
  });
});

// A professor's terms, oldest first, against a course that held at 3.3.
const terms = (gpas: number[], students = 150, from = 2019) =>
  gpas.map((gpa, i) => ({ term: `${from + Math.floor((i + 1) / 2)}-${i % 2 === 0 ? "fa" : "sp"}`, gpa, students, course: 3.3 }));

describe("consistency", () => {
  it("is high for steady grades and low for grades that swing, beyond what class size explains", () => {
    const steady = consistency({ ...base, profTerms: terms([3.3, 3.32, 3.28, 3.31, 3.29, 3.3]) }).value;
    const swinging = consistency({ ...base, profTerms: terms([2.8, 3.8, 2.9, 3.7, 2.8, 3.8]) }).value;
    expect(steady).toBeGreaterThan(0.9);
    expect(swinging).toBeLessThan(0.2);
    // a 0.1 swing in 25-student classes is chance; the same swing in 400-student classes isn't
    const swing = [3.2, 3.4, 3.2, 3.4, 3.2, 3.4];
    expect(consistency({ ...base, profTerms: terms(swing, 25) }).value).toBeGreaterThan(consistency({ ...base, profTerms: terms(swing, 400) }).value);
  });

  it("counts fall against spring, and is 0.5 with too few terms", () => {
    // every fall 3.5, every spring 3.1: steady within each, a 0.4 gap between them
    const seasonal = consistency({ ...base, profTerms: terms([3.5, 3.1, 3.5, 3.1, 3.5, 3.1], 25) });
    expect(seasonal.lines[0]).toMatch(/Fall against spring: \+0\.40/);
    expect(consistency({ ...base, profTerms: terms([3.3, 3.3]) }).value).toBe(0.5);
    expect(consistency({ ...base }).value).toBe(0.5);
  });

  it("weighs fall against spring under 1% and year to year a bit more", () => {
    expect(SCORE_CONFIG.W_SEASON).toBeLessThan(0.01);
    expect(SCORE_CONFIG.W_YEARS).toBeGreaterThan(SCORE_CONFIG.W_SEASON);
    const p = scoreOf(base, priors).parts.find((x) => x.key === "consistency")!;
    expect(p.weight).toBeCloseTo(SCORE_CONFIG.W_SEASON + SCORE_CONFIG.W_YEARS, 9);
  });

  it("compares each term with the course that term, so a campus-wide change isn't the professor's", () => {
    const withCourse = terms([3.6, 3.5, 3.4, 3.3, 3.2, 3.1]).map((t, i) => ({ ...t, course: 3.6 - 0.1 * i }));
    expect(consistency({ ...base, profTerms: withCourse }).value).toBeGreaterThan(0.9);
    expect(trend({ ...base, profTerms: withCourse })!.significant).toBe(false);
  });
});

describe("trend", () => {
  it("takes points off only for a significant fall over 4 or more terms", () => {
    const falling = terms([3.6, 3.5, 3.42, 3.3, 3.21, 3.1]);
    const t = trend({ ...base, profTerms: falling })!;
    expect(t.significant).toBe(true);
    expect(t.points).toBeGreaterThan(0);
    expect(t.points).toBeLessThanOrEqual(100 * SCORE_CONFIG.W_TREND);
    const r = scoreOf({ ...base, profTerms: falling }, priors);
    expect(r.penalty!.points).toBeCloseTo(t.points, 9);
    expect(r.score!).toBeLessThan(scoreOf({ ...base, profTerms: terms([3.35, 3.35, 3.35, 3.35, 3.35, 3.35]) }, priors).score!);
  });

  it("is 0% when rising, noisy, or over 3 terms or fewer", () => {
    expect(trend({ ...base, profTerms: terms([3.1, 3.2, 3.3, 3.4, 3.5]) })!.points).toBe(0);
    expect(trend({ ...base, profTerms: terms([3.5, 3.0, 3.6, 3.1, 3.4, 3.2]) })!.significant).toBe(false);
    expect(trend({ ...base, profTerms: terms([3.6, 3.4, 3.2]) })).toBeNull();
    expect(scoreOf({ ...base, profTerms: terms([3.6, 3.4, 3.2]) }, priors).penalty).toBeNull();
  });
});

describe("workload", () => {
  const hours = (h: number, n: number) => ({ ...base, credits: 4, courseHours: 10, reviews: { n, againPercent: 50, good: 0, bad: 0, hours: h } });

  it("is per credit hour against the course's reviews, lighter scoring higher", () => {
    expect(workload(hours(6, 10)).value).toBeGreaterThan(0.5);
    expect(workload(hours(16, 10)).value).toBeLessThan(0.5);
    expect(workload(hours(10, 10)).value).toBeCloseTo(0.5, 9);
    expect(workload(hours(6, 10)).line).toMatch(/1\.5 hours a week per credit hour/);
  });

  it("is pulled toward the course with few reviews, and 0.5 without any", () => {
    expect(workload(hours(4, 1)).value).toBeLessThan(workload(hours(4, 20)).value);
    expect(workload(base).value).toBe(0.5);
  });

  it("is part of the third part with experience", () => {
    const light = scoreOf(hours(4, 20), priors).parts.find((p) => p.key === "experience")!;
    const heavy = scoreOf(hours(18, 20), priors).parts.find((p) => p.key === "experience")!;
    expect(light.value).toBeGreaterThan(heavy.value);
    expect(light.label).toBe("Experience and workload");
  });
});

describe("the curve (D135)", () => {
  it("stretches around 50 with no reviews: the highest average today (75) shows as 88, 62 as 68, 40 as 35", () => {
    expect(curveStretch(0)).toBe(SCORE_CONFIG.CURVE_STRETCH);
    expect(Math.round(curved(75, 0))).toBe(88);
    expect(Math.round(curved(62, 0))).toBe(68);
    expect(Math.round(curved(50, 0))).toBe(50);
    expect(Math.round(curved(40, 0))).toBe(35);
    expect(curved(95, 0)).toBe(100);
    expect(curved(10, 0)).toBe(0);
  });

  it("eases to 1.40 over the first 20 reviews and stays there, so more good reviews never lower a score", () => {
    expect(curveStretch(10)).toBeCloseTo(1.46, 9);
    expect(curveStretch(20)).toBeCloseTo(SCORE_CONFIG.CURVE_FLOOR, 9);
    expect(curveStretch(500)).toBe(curveStretch(20));
    const strong: Partial<ScoreInput> = { courseGpa: 3.6, courseN: 2000, coursePctA: 0.6, coursePctW: 0.01, delta: 0.15, deltaN: 600, profPctA: 0.66, profPctW: 0.005, terms: 8 };
    const fives = [0, 5, 10, 15, 20, 40, 80].map((n) => score({ ...strong, reviews: n ? { n, againPercent: 100, good: n, bad: 0, quality: 5 } : null }));
    // the stretch eases while the stars come in, so a score can wobble by a point, but it never falls far
    fives.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(fives[i] - 1));
    expect(fives.slice(4)).toEqual([fives[4], fives[4], fives[4]]);
  });

  it("keeps the order of the averages, so it never changes which professor ranks first", () => {
    for (let a = 0; a < 100; a += 0.5) expect(curved(a + 0.5, 0)).toBeGreaterThanOrEqual(curved(a, 0));
  });

  it("is shown in the breakdown, and the score is the curved average less any trend penalty", () => {
    const r = scoreOf(base, priors);
    expect(r.curve!.line).toMatch(/^Curved: the weighted average \d+ is stretched 1\.52 times its distance from 50, easing to 1\.40 at 20 reviews \(none yet\)$/);
    expect(r.score).toBe(Math.round(curved(r.curve!.average, 0)));
  });
});

describe("star ratings in the score (D135.3)", () => {
  it("count most once reviews have them: 4 stars is 86 of 100, 4.5 and up 100", () => {
    expect(Math.round(qualityScore(4))).toBe(86);
    expect(qualityScore(4.5)).toBe(100);
    expect(qualityScore(5)).toBe(100);
    expect(Math.round(qualityScore(3))).toBe(57);
    expect(qualityScore(1)).toBe(0);
    const old = { n: 10, againPercent: 80, good: 8, bad: 2 };
    expect(reviewScore(old)).toBeCloseTo(0.7 * 80 + 0.3 * 80, 9);
    expect(reviewScore({ ...old, quality: 4.5 })).toBeCloseTo(0.45 * 100 + 0.35 * 80 + 0.2 * 80, 9);
  });

  it("keep a professor rated 4 stars or more in the high 80s once there are many reviews and little curve left", () => {
    const strong: Partial<ScoreInput> = { courseGpa: 3.6, courseN: 2000, coursePctA: 0.6, coursePctW: 0.01, delta: 0.15, deltaN: 600, profPctA: 0.66, profPctW: 0.005, terms: 8 };
    const reviews = (n: number, quality: number) => ({ n, againPercent: 92, good: 3 * n, bad: n, quality });
    for (const n of [20, 40, 80]) expect(score({ ...strong, reviews: reviews(n, 4.3) })).toBeGreaterThanOrEqual(85);
    // and a weak rating pulls the same professor well down
    expect(score({ ...strong, reviews: reviews(40, 2) })).toBeLessThan(score({ ...strong, reviews: reviews(40, 4.3) }) - 10);
  });

  it("are averaged per professor over the reviews that have stars", () => {
    const r = (professor: string, quality: number | null) => ({ professor, again: true, tags: [], hours: 5, quality }) as unknown as PublicReview;
    const { byProf } = reviewStats([r("a", 5), r("a", 4), r("a", null), r("b", null)]);
    expect(byProf.a.quality).toBe(4.5);
    expect(byProf.a.n).toBe(3);
    expect(byProf.b.quality).toBeNull();
  });
});
