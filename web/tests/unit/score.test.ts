import { describe, expect, it, vi } from "vitest";
import {
  awardPoints,
  awardScore,
  baseWeights,
  decayed,
  DEFAULT_WEIGHTS,
  likeWeight,
  reviewShare,
  SCORE_CONFIG,
  scoreOf,
  showSummary,
  type ScoreInput,
  type ScorePriors,
} from "@/lib/score";
import { reviewStats, type PublicReview } from "@/lib/reviews";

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
  it("is 0–100, from three parts whose weights add up to 1, and uses no Rate My Professors data", () => {
    const r = scoreOf(base, priors);
    expect(r.score).toBeGreaterThan(0);
    expect(r.score).toBeLessThanOrEqual(100);
    expect(r.parts.map((p) => p.key)).toEqual(["easiness", "likeability", "experience"]);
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
    expect(part({ terms: null }, "experience").value).toBe(SCORE_CONFIG.EXP_NO_HISTORY);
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

  it("lean on awards below 5 reviews, then on reviews, the most from 20 on and no more after", () => {
    expect(reviewShare(4)).toBeLessThan(0.5);
    expect(reviewShare(5)).toBeGreaterThan(0.5);
    expect(reviewShare(10)).toBeGreaterThan(reviewShare(9));
    expect(reviewShare(20)).toBeGreaterThan(reviewShare(19));
    expect(reviewShare(21)).toBe(reviewShare(80));
    expect(score({ reviews: rv(21) })).toBe(score({ reviews: rv(80) }));
  });

  it("give likeability more of the total as reviews come in, up to 20", () => {
    const w = [0, 4, 5, 9, 10, 19, 20, 80].map((n) => likeWeight(n));
    expect(w).toEqual([...w].sort((a, b) => a - b));
    expect(likeWeight(4)).toBeLessThan(likeWeight(5));
    expect(likeWeight(21)).toBe(likeWeight(80));
    for (const n of [0, 5, 10, 20]) {
      const b = baseWeights(n);
      expect(b.easiness + b.likeability + b.experience).toBeCloseTo(1, 9);
    }
  });

  it("are counted per professor from this site's reviews", () => {
    const r = (professor: string | null, again: boolean, tags: string[]) => ({ professor, again, tags }) as PublicReview;
    const s = reviewStats([r("a", true, ["Clear lectures"]), r("a", false, ["Unclear lectures"]), r("b", true, []), r(null, true, [])]);
    expect(Object.keys(s)).toEqual(["a", "b"]);
    expect(s.a.n).toBe(2);
    expect(s.a.againPercent).toBe(50);
    expect(s.a.good).toBe(1);
    expect(s.a.bad).toBe(1);
  });

  it("hide written summaries until a course has MIN_REVIEWS", () => {
    expect(showSummary(SCORE_CONFIG.MIN_REVIEWS - 1)).toBe(false);
    expect(showSummary(SCORE_CONFIG.MIN_REVIEWS)).toBe(true);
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
    // the RMP-based weights saved before D118 are ignored
    store.set("illini-score-weights", JSON.stringify({ quality: 3, difficulty: 0, courseGpa: 1 }));
    expect(readWeights()).toEqual(DEFAULT_WEIGHTS);
    store.set("illini-score-weights", "{not json");
    expect(readWeights()).toEqual(DEFAULT_WEIGHTS);
    vi.unstubAllGlobals();
  });
});
