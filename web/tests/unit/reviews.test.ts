import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  courseOptions,
  courseProfs,
  matchProfs,
  deleteDraft,
  draftKey,
  loadPublicReviews,
  MAX_COMMENT,
  missing,
  parseCode,
  postProblems,
  postReview,
  readDrafts,
  recentSince,
  recentTerms,
  reviewerId,
  rmpReviewsFor,
  saveDraft,
  sortTags,
  TAGS,
  toPost,
  type ReviewDraft,
} from "@/lib/reviews";
import type { Course, Instructor, Rmp, SearchCourse, SearchIndex } from "@/lib/types";

const draft = (p: Partial<ReviewDraft> = {}): ReviewDraft => ({ s: "CS", n: "124", term: "2026-sp", prof: null, profName: null, hours: 8, major: true, attendance: "optional", difficulty: 3, again: true, tags: [], comment: "", saved: "2026-11-29", ...p });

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

const rmp = (reviews: [string, string][]): Rmp => ({
  id: "1",
  url: "https://www.ratemyprofessors.com/professor/1",
  rating: 4.2,
  difficulty: 3,
  would_take_again: 80,
  num_ratings: 12,
  tags: [],
  reviews: reviews.map(([course, text]) => ({ course, text, date: "2026-05-01" })),
  fetched_at: "2026-11-01",
});
const ins = (name: string, teaching: string[], last: string | null, r: Rmp | null = null): Instructor =>
  ({ name, teaching, gpa: last ? { last_term: last } : null, rmp: r, exam: null, tre: [], in_gpa_dataset: !!last }) as Instructor;
const course = (instructors: Record<string, Instructor>, formerly?: Course["formerly"]) => ({ subject: "CS", number: "124", formerly, instructors }) as Course;

describe("courseProfs", () => {
  it("lists those teaching next first, then by the last term they taught it, then by name", () => {
    const c = course({
      "old|a": ins("Ann Old", [], "2022-fa"),
      "new|b": ins("Bea New", [], "2026-sp"),
      "next|c": ins("Cal Next", ["2027-sp"], "2025-fa"),
      "now|d": ins("Dee Now", ["2026-fa", "2027-sp"], null),
      "same|e": ins("Ada Same", [], "2026-sp"),
    });
    expect(courseProfs(c, "2026-fa").map((p) => p.name)).toEqual(["Cal Next", "Dee Now", "Ada Same", "Bea New"]);
    expect(courseProfs(c, "2026-fa")[1].teaching).toEqual(["2026-fa", "2027-sp"]);
  });
  it("leaves out those who last taught it more than 3 years ago and aren't teaching it now (D96)", () => {
    const c = course({
      "edge|a": ins("Ann Edge", [], "2023-fa"),
      "gone|b": ins("Bo Gone", [], "2023-su"),
      "back|c": ins("Cy Back", ["2027-sp"], "2015-fa"),
      "none|d": ins("Di None", [], null),
    });
    expect(recentSince("2026-fa")).toBe("2023-fa");
    expect(courseProfs(c, "2026-fa").map((p) => p.name)).toEqual(["Cy Back", "Ann Edge"]);
    // a spring current term reaches back to the spring three years before
    expect(courseProfs(c, "2026-sp").map((p) => p.name)).toEqual(["Cy Back", "Ann Edge", "Bo Gone"]);
  });
  it("keeps the professor a link or a draft names, and lists everyone when the current term can't be read", () => {
    const c = course({ "gone|b": ins("Bo Gone", [], "2019-fa"), "now|d": ins("Dee Now", ["2026-fa"], null) });
    expect(courseProfs(c, "2026-fa", "gone|b").map((p) => p.name)).toEqual(["Dee Now", "Bo Gone"]);
    expect(courseProfs(c, "").map((p) => p.name)).toEqual(["Dee Now", "Bo Gone"]);
  });
});

describe("matchProfs", () => {
  const profs = [{ name: "A. D'Arienzo" }, { name: "Zoë Müller" }, { name: "Colleen Lewis" }, { name: "J. Kim" }];
  it("keeps names containing what was typed, ignoring case, accents and punctuation (#360)", () => {
    expect(matchProfs(profs, "darienzo").map((p) => p.name)).toEqual(["A. D'Arienzo"]);
    expect(matchProfs(profs, "  ZOE muller ").map((p) => p.name)).toEqual(["Zoë Müller"]);
    expect(matchProfs(profs, "j. kim").map((p) => p.name)).toEqual(["J. Kim"]);
    expect(matchProfs(profs, "le").map((p) => p.name)).toEqual(["Zoë Müller", "Colleen Lewis"]);
  });
  it("keeps everyone for an empty query and no one for a name that isn't there", () => {
    expect(matchProfs(profs, " ")).toHaveLength(4);
    expect(matchProfs(profs, "smith")).toEqual([]);
  });
});

describe("rmpReviewsFor", () => {
  it("keeps this course's reviews, counting its old numbers", () => {
    const r = rmp([["CS124", "great"], ["CS 225", "other"], ["CS 125", "old number"]]);
    const got = rmpReviewsFor(r, course({}, [{ code: "CS 125", until: "2022-sp", source: "" }]));
    expect(got.others).toBe(false);
    expect(got.reviews.map((x) => x.text)).toEqual(["great", "old number"]);
  });
  it("falls back to their other courses' reviews, marked, and handles no profile", () => {
    const got = rmpReviewsFor(rmp([["CS 225", "other"]]), course({}));
    expect(got).toMatchObject({ others: true, reviews: [{ text: "other", code: "CS 225", mine: false }] });
    expect(rmpReviewsFor(null, course({}))).toEqual({ reviews: [], others: false });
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

  it("reads a draft saved before the professor question as having no professor", () => {
    const old: Partial<ReviewDraft> = draft();
    delete old.prof;
    delete old.profName;
    store["illini-scheduler:reviews:v1"] = JSON.stringify([old]);
    expect(readDrafts()).toEqual([draft()]);
  });

  it("drops stored entries that aren't complete drafts, and survives a broken value", () => {
    store["illini-scheduler:reviews:v1"] = JSON.stringify([draft(), { s: "CS" }, draft({ difficulty: 9 }), "x"]);
    expect(readDrafts()).toEqual([draft()]);
    store["illini-scheduler:reviews:v1"] = "{not json";
    expect(readDrafts()).toEqual([]);
  });
});

describe("posting a review (#132)", () => {
  let store: Record<string, string> = {};
  beforeEach(() => {
    store = {};
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => (store[k] = v) } });
  });
  afterEach(() => vi.unstubAllGlobals());

  const ID = "b".repeat(64);
  const body = (p: Record<string, unknown> = {}) => ({ ...toPost(draft({ prof: "challen|geoffrey", tags: ["Hard exams", "Clear lectures"], comment: "  ok  " }), ID), ...p });

  it("sends the answers, the professor's key and the browser ID, and nothing else", () => {
    expect(body()).toEqual({
      subject: "CS",
      number: "124",
      term: "2026-sp",
      professor: "challen|geoffrey",
      hours: 8,
      major: true,
      attendance: "optional",
      difficulty: 3,
      again: true,
      tags: ["Clear lectures", "Hard exams"],
      comment: "ok",
      reviewer: ID,
    });
    expect(postProblems(body())).toEqual([]);
  });

  it("names what's wrong with a body", () => {
    expect(postProblems(null)).toEqual(["the review, as a JSON object"]);
    expect(postProblems(body({ reviewer: "someone@illinois.edu" }))).toEqual(["the reviewer ID, 64 hex characters"]);
    expect(postProblems(body({ professor: "no key" }))).toEqual(["the professor's key from the course file, or null"]);
    expect(postProblems(body({ professor: null }))).toEqual([]);
    expect(postProblems(body({ difficulty: 2.5 }))).toEqual(["difficulty"]);
    expect(postProblems(body({ hours: 41 }))).toEqual(["hours a week (0 to 40)"]);
    expect(postProblems(body({ tags: ["Mean"] }))).toEqual(["at most 5 of the listed tags"]);
  });

  it("makes one random reviewer ID per browser and keeps it", () => {
    const a = reviewerId();
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(reviewerId()).toBe(a);
    store = {};
    expect(reviewerId()).not.toBe(a);
  });

  it("postReview: 201 is posted, 409 is already posted, anything else says why", async () => {
    const answer = (status: number, json: unknown) => vi.fn(async () => new Response(JSON.stringify(json), { status }));
    const ok = answer(201, { status: "pending" });
    expect(await postReview(draft(), ok as unknown as typeof fetch)).toEqual({ ok: true, duplicate: false });
    const [url, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api/v1/reviews");
    expect(JSON.parse(init.body as string).reviewer).toBe(reviewerId());
    expect(await postReview(draft(), answer(409, {}) as unknown as typeof fetch)).toEqual({ ok: true, duplicate: true });
    expect(await postReview(draft(), answer(400, { error: { message: "Add difficulty." } }) as unknown as typeof fetch)).toEqual({ ok: false, message: "Add difficulty." });
    const down = vi.fn(async () => {
      throw new TypeError("offline");
    });
    expect(await postReview(draft(), down as unknown as typeof fetch)).toEqual({ ok: false, message: "The review server couldn't be reached." });
  });

  it("loadPublicReviews reads the course's approved reviews with the publishable key, and retries after a failure", async () => {
    const fail = vi.fn(async () => new Response("", { status: 500 }));
    expect(await loadPublicReviews("STAT", "107", fail as unknown as typeof fetch)).toBeNull();
    const ok = vi.fn(async () => new Response(JSON.stringify([{ id: "x" }])));
    expect(await loadPublicReviews("STAT", "107", ok as unknown as typeof fetch)).toEqual([{ id: "x" }]);
    const [url, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://gdohyixadwipbmeennlt.supabase.co/rest/v1/course_reviews?subject=eq.STAT&number=eq.107&select=*");
    expect(init.headers).toEqual({ apikey: expect.stringMatching(/^sb_publishable_/) });
  });

  it("a posted review is still a valid saved review", () => {
    const list = saveDraft([], draft({ posted: "2026-12-01" }));
    expect(readDrafts()).toEqual(list);
  });
});
