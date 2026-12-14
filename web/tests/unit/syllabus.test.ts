import { describe, expect, it } from "vitest";
import { postProblems, toPost, type ReviewDraft } from "@/lib/reviews";
import { cleanFacts, factLines, linkProblem, NO_FACTS, pointsToPercents, syllabusHref, syllabusProblems, syllabusSummary, type SyllabusFacts } from "@/lib/syllabus";

// Syllabus facts on reviews (#529, D162): the checks the form, the API and the database share, and what pages show.

const facts = (over: Partial<SyllabusFacts> = {}): SyllabusFacts => ({ ...NO_FACTS, weights: [{ part: "Final exam", pct: 40 }, { part: "Homework", pct: 60, drop: 2 }], ...over });

describe("syllabusProblems", () => {
  it("takes weights that add up to 100 and the other answers", () => {
    expect(syllabusProblems(facts({ midterms: 2, midterm_where: "evening", cutoffs: "fixed", a_cutoff: 93, attendance: "graded", late: "grace", late_n: 3, extra_credit: true, group_work: false }))).toEqual([]);
    expect(syllabusProblems({ ...NO_FACTS, attendance: "required" })).toEqual([]);
  });

  it("refuses weights that don't add up to 100, a part twice, and out-of-range numbers", () => {
    expect(syllabusProblems(facts({ weights: [{ part: "Final exam", pct: 40 }] })).join()).toMatch(/add up to 100% \(they add up to 40%\)/);
    expect(syllabusProblems(facts({ weights: [{ part: "Quizzes", pct: 50 }, { part: "Quizzes", pct: 50 }] }))).toHaveLength(1);
    expect(syllabusProblems(facts({ weights: [{ part: "Quizzes", pct: 50.5 }, { part: "Labs", pct: 49.5 }] }))).toHaveLength(1);
    expect(syllabusProblems(facts({ weights: [{ part: "Quizzes", pct: 100, drop: 11 }] }))).toHaveLength(1);
    expect(syllabusProblems(facts({ midterms: 7 }))).toHaveLength(1);
    expect(syllabusProblems(facts({ a_cutoff: 90 }))).toHaveLength(1); // without fixed cutoffs
    expect(syllabusProblems(facts({ late_n: 5 }))).toHaveLength(1); // without a late policy
  });

  it("refuses unknown keys, syllabus text and an empty set", () => {
    expect(syllabusProblems({ ...facts(), text: "Course policies: ..." })).toEqual(["only the syllabus questions the form asks"]);
    expect(syllabusProblems(NO_FACTS)).toEqual(["at least one syllabus answer, or none at all"]);
    expect(syllabusProblems("a pdf")).toHaveLength(1);
  });
});

describe("linkProblem", () => {
  it("keeps a public https link and refuses sign-in pages and other schemes", () => {
    expect(linkProblem("https://cs.illinois.edu/cs124/syllabus")).toBeNull();
    expect(linkProblem("https://canvas.illinois.edu/courses/1/assignments/syllabus")).toMatch(/sign-in/);
    expect(linkProblem("https://uofi.box.com/s/abc")).toMatch(/sign-in/);
    expect(linkProblem("https://drive.google.com/file/d/x")).toMatch(/sign-in/);
    expect(linkProblem("http://example.edu/s")).toMatch(/https/);
    expect(linkProblem("javascript:alert(1)")).toMatch(/https/);
    expect(syllabusHref("javascript:alert(1)")).toBeNull();
    expect(syllabusHref("https://example.edu/s")).toBe("https://example.edu/s");
  });
});

describe("pointsToPercents", () => {
  it("turns points into whole percents that add up to exactly 100", () => {
    expect(pointsToPercents([300, 200, 500])).toEqual([30, 20, 50]);
    const thirds = pointsToPercents([1, 1, 1]);
    expect(thirds.reduce((a, b) => a + b, 0)).toBe(100);
    expect(thirds).toEqual([34, 33, 33]);
    expect(pointsToPercents([0, 0])).toEqual([]);
  });
});

describe("posting facts", () => {
  const draft: ReviewDraft = {
    s: "CS",
    n: "124",
    term: "2026-fa",
    prof: "challen|geoffrey",
    profName: "Geoffrey Challen",
    hours: 8,
    major: true,
    attendance: "optional",
    difficulty: 3,
    again: true,
    quality: 4,
    grade: null,
    courseTags: [],
    finalFormat: null,
    platforms: [],
    textbook: null,
    syllabus: facts({ weights: [{ part: " Homework ", pct: 100 }] }),
    tags: [],
    comment: "",
    saved: "2026-12-14",
  } as ReviewDraft;

  it("sends cleaned facts, and postProblems refuses bad ones like the form does", () => {
    const body = toPost(draft);
    expect(body.syllabus?.weights).toEqual([{ part: "Homework", pct: 100 }]);
    expect(postProblems(body)).toEqual([]);
    expect(postProblems({ ...body, syllabus: facts({ weights: [{ part: "Homework", pct: 90 }] }) }).join()).toMatch(/100%/);
    expect(toPost({ ...draft, syllabus: null }).syllabus).toBeNull();
    expect(cleanFacts(NO_FACTS)).toBeNull();
  });
});

describe("syllabusSummary", () => {
  const r = (term: string, professor: string | null, syllabus: SyllabusFacts | null) => ({ term, professor, syllabus });

  it("uses the latest term with facts, and the answer most students gave", () => {
    const a = facts({ midterms: 2 });
    const b = facts({ weights: [{ part: "Final exam", pct: 50 }, { part: "Homework", pct: 50 }], midterms: 2 });
    const list = [r("2025-fa", "p|q", facts({ midterms: 0 })), r("2026-sp", "p|q", a), r("2026-sp", "p|q", a), r("2026-sp", "p|q", b), r("2026-sp", "x|y", b), r("2026-sp", "p|q", null)];
    const s = syllabusSummary(list, "p|q")!;
    expect(s.term).toBe("2026-sp");
    expect(s.students).toBe(3);
    expect(s.weights).toEqual(a.weights);
    expect(s.weightsCount).toBe(2);
    expect(s.facts.midterms).toBe(2);
    expect(syllabusSummary(list, "none|here")).toBeNull();
  });

  it("says the facts the way a course page does", () => {
    expect(factLines(facts({ midterms: 2, midterm_where: "cbtf", cutoffs: "curved", late: "none", extra_credit: false }))).toEqual([
      "2 midterms, at the CBTF",
      "Curved",
      "Late work not accepted",
      "No extra credit",
    ]);
  });
});
