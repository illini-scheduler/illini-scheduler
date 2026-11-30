import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { courseOptions, deleteDraft, draftKey, MAX_COMMENT, missing, parseCode, readDrafts, recentTerms, saveDraft, sortTags, TAGS, type ReviewDraft } from "@/lib/reviews";
import type { SearchCourse, SearchIndex } from "@/lib/types";

const draft = (p: Partial<ReviewDraft> = {}): ReviewDraft => ({ s: "CS", n: "124", term: "2026-sp", hours: 8, major: true, attendance: "optional", difficulty: 3, again: true, tags: [], comment: "", saved: "2026-11-29", ...p });

describe("parseCode", () => {
  it("reads a course code with or without a space or hyphen, in any case", () => {
    expect(parseCode("cs 124")).toEqual(["CS", "124"]);
    expect(parseCode(" STAT107 ")).toEqual(["STAT", "107"]);
    expect(parseCode("rhet-105")).toEqual(["RHET", "105"]);
  });
  it("rejects anything else", () => {
    for (const t of ["", "CS", "124", "CS 12", "CS 1245", "C 124", "COMPSCI 124"]) expect(parseCode(t)).toBeNull();
  });
});

describe("recentTerms", () => {
  it("counts back through spring, summer and fall, newest first", () => {
    expect(recentTerms("2026-fa", 5)).toEqual(["2026-fa", "2026-su", "2026-sp", "2025-fa", "2025-su"]);
    expect(recentTerms("2027-sp", 3)).toEqual(["2027-sp", "2026-fa", "2026-su"]);
  });
  it("treats winter as the fall it follows, and ignores a term it can't read", () => {
    expect(recentTerms("2026-wi", 2)).toEqual(["2026-fa", "2026-su"]);
    expect(recentTerms("fall", 3)).toEqual([]);
  });
});

describe("missing", () => {
  it("is empty for a complete draft; the comment is optional", () => {
    expect(missing(draft())).toEqual([]);
  });
  it("names each missing answer in the form's order", () => {
    expect(missing(draft({ s: "", n: "", term: "", hours: null, major: null, attendance: null, difficulty: null, again: null }))).toEqual([
      "the course",
      "the term you took it",
      "hours a week (0 to 40)",
      "whether it's for your major",
      "attendance",
      "difficulty",
      "whether you'd take it again",
    ]);
  });
  it("rejects hours out of range or not whole, and a comment that's too long", () => {
    expect(missing(draft({ hours: 41 }))).toEqual(["hours a week (0 to 40)"]);
    expect(missing(draft({ hours: 2.5 }))).toEqual(["hours a week (0 to 40)"]);
    expect(missing(draft({ comment: "x".repeat(MAX_COMMENT + 1) }))).toEqual([`a comment under ${MAX_COMMENT} characters`]);
  });
});

describe("tags", () => {
  it("allow up to five of the listed tags, good ones first", () => {
    expect(missing(draft({ tags: ["Fair grading", "Hard exams"] }))).toEqual([]);
    expect(missing(draft({ tags: ["Nice hair"] }))).toEqual(["at most 5 of the listed tags"]);
    expect(missing(draft({ tags: TAGS.good.slice(0, 6) }))).toEqual(["at most 5 of the listed tags"]);
    expect(sortTags(["Hard exams", "Fair grading", "Clear lectures"])).toEqual(["Clear lectures", "Fair grading", "Hard exams"]);
  });
});

describe("courseOptions", () => {
  const c = (s: string, n: string, t: string): SearchCourse => ({ s, n, t, c: "", g: [], gpa: null, nx: 0, cu: 0 });
  const index: SearchIndex = {
    courses: [c("CS", "225", "Data Structures"), c("CS", "124", "Introduction to Computer Science I"), c("CS", "128", "Introduction to Computer Science II"), c("MATH", "221", "Calculus I"), c("CSE", "401", "Thesis")],
    instructors: [{ name: "Ada Lovelace", k: "ada", c: [] }],
  };
  const codes = (q: string) => courseOptions(index, q).map((x) => `${x.s} ${x.n}`);
  it("lists every course in a subject, in number order, for just the subject", () => {
    expect(codes("cs")).toEqual(["CS 124", "CS 128", "CS 225"]);
  });
  it("narrows by the start of the number, and finds one course by its code", () => {
    expect(codes("CS 12")).toEqual(["CS 124", "CS 128"]);
    expect(codes("cs124")).toEqual(["CS 124"]);
  });
  it("finds courses by title, never professors, and nothing for an empty box", () => {
    expect(codes("calculus")).toEqual(["MATH 221"]);
    expect(codes("lovelace")).toEqual([]);
    expect(codes("  ")).toEqual([]);
  });
});

describe("drafts in this browser", () => {
  let store: Record<string, string> = {};
  beforeEach(() => {
    store = {};
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => (store[k] = v) } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps one draft per course and term, newest first, and survives a reload", () => {
    let list = saveDraft([], draft());
    list = saveDraft(list, draft({ s: "MATH", n: "221" }));
    list = saveDraft(list, draft({ hours: 12 }));
    expect(list.map(draftKey)).toEqual(["CS 124|2026-sp", "MATH 221|2026-sp"]);
    expect(list[0].hours).toBe(12);
    expect(readDrafts()).toEqual(list);
  });

  it("deletes a draft", () => {
    const list = saveDraft(saveDraft([], draft()), draft({ term: "2025-fa" }));
    expect(deleteDraft(list, "CS 124|2026-sp").map(draftKey)).toEqual(["CS 124|2025-fa"]);
    expect(readDrafts().map(draftKey)).toEqual(["CS 124|2025-fa"]);
  });

  it("drops stored entries that aren't complete drafts, and survives a broken value", () => {
    store["illini-scheduler:reviews:v1"] = JSON.stringify([draft(), { s: "CS" }, draft({ difficulty: 9 }), "x"]);
    expect(readDrafts()).toEqual([draft()]);
    store["illini-scheduler:reviews:v1"] = "{not json";
    expect(readDrafts()).toEqual([]);
  });
});
