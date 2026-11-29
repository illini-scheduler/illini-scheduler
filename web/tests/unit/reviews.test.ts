import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteDraft, draftKey, MAX_COMMENT, missing, parseCode, readDrafts, recentTerms, saveDraft, type ReviewDraft } from "@/lib/reviews";

const draft = (p: Partial<ReviewDraft> = {}): ReviewDraft => ({ s: "CS", n: "124", term: "2026-sp", hours: 8, difficulty: 3, again: true, comment: "", saved: "2026-11-29", ...p });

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
    expect(missing(draft({ s: "", n: "", term: "", hours: null, difficulty: null, again: null }))).toEqual([
      "the course",
      "the term you took it",
      "hours a week (0 to 40)",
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
