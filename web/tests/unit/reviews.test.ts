import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  contactProblem,
  isIsbn10,
  courseOptions,
  restrictedTerms,
  courseProfs,
  matchProfs,
  deleteDraft,
  draftKey,
  forgetPublicReviews,
  loadPublicReviews,
  loadStripReviews,
  pickStripReviews,
  STRIP_SHOWN,
  type StripReview,
  REVIEWS_CACHE_MS,
  loadReviewSummaries,
  profSummary,
  MAX_COMMENT,
  missing,
  parseCode,
  postProblems,
  postReview,
  readDrafts,
  recentSince,
  recentTerms,
  backUrl,
  beginSignIn,
  googleSignInOn,
  safeReturn,
  signInPageUrl,
  signInProviders,
  reportReview,
  signInUrl,
  takeSignIn,
  rmpReviewsFor,
  saveDraft,
  sortTags,
  TAGS,
  COURSE_TAGS,
  PROF_GAP,
  TA_FILTER,
  TA_LABEL,
  QUALITY_GAP,
  filterOptions,
  gradeShares,
  loadReviewGrades,
  meanQuality,
  NO_FILTER,
  readFilter,
  sortFilterReviews,
  topCourseTags,
  writeFilter,
  toPost,
  courseDetails,
  courseRunLine,
  courseRunSummary,
  MAX_PLATFORM_TEXT,
  MAX_PLATFORMS,
  reviewContactProblem,
  type GradeCounts,
  type ReviewDraft,
  type PublicReview,
} from "@/lib/reviews";
import type { Course, Instructor, Rmp, SearchCourse, SearchIndex } from "@/lib/types";

const draft = (p: Partial<ReviewDraft> = {}): ReviewDraft => ({ s: "CS", n: "124", term: "2026-sp", prof: null, profName: null, hours: 8, major: true, attendance: "optional", difficulty: 3, again: true, quality: 4, grade: null, courseTags: [], finalFormat: null, platforms: [], textbook: null, tags: [], comment: "", saved: "2026-11-29", ...p });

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
    expect(missing(draft({ s: "", n: "", term: "", hours: null, major: null, attendance: null, difficulty: null, again: null, quality: null }))).toEqual([
      "the course",
      "the term you took it",
      "how good the class was (1 to 5)",
      "hours a week (0 to 40)",
      "whether it's for your major",
      "attendance",
      "difficulty",
      "whether you'd take it again",
    ]);
  });
  it("needs quality from 1 to 5; a grade and course tags are optional but only from the lists (#426)", () => {
    expect(missing(draft({ quality: 0 }))).toEqual([QUALITY_GAP]);
    expect(missing(draft({ quality: 4.5 }))).toEqual([QUALITY_GAP]);
    expect(missing(draft({ grade: "A-", courseTags: ["Curved exams", "Weekly homework"] }))).toEqual([]);
    expect(missing(draft({ grade: "E" as never }))).toEqual(["a grade from the list, or none"]);
    expect(missing(draft({ courseTags: ["Clear lectures"] }))).toEqual(["at most 5 of the listed course tags"]);
    expect(missing(draft({ courseTags: [...COURSE_TAGS.good, ...COURSE_TAGS.bad] }))).toEqual(["at most 5 of the listed course tags"]);
  });
  it("asks nothing more about how the course is run, but takes only listed answers and up to 3 platforms (#456)", () => {
    expect(missing(draft({ finalFormat: "in_person", platforms: ["Canvas", "PrairieLearn", "Smartphysics"], textbook: "none" }))).toEqual([]);
    expect(missing(draft({ finalFormat: "essay" as never }))).toEqual(["the final's format from the list, or none"]);
    expect(missing(draft({ textbook: "maybe" as never }))).toEqual(["whether the textbook was needed, from the list, or none"]);
    const platforms = `at most ${MAX_PLATFORMS} platforms, a typed one up to ${MAX_PLATFORM_TEXT} characters`;
    expect(missing(draft({ platforms: ["Canvas", "Gradescope", "WebAssign", "Blackboard"] }))).toEqual([platforms]);
    expect(missing(draft({ platforms: ["x".repeat(MAX_PLATFORM_TEXT + 1)] }))).toEqual([platforms]);
    expect(missing(draft({ platforms: ["x".repeat(MAX_PLATFORM_TEXT)] }))).toEqual([]);
    expect(missing(draft({ platforms: ["", "Canvas"] }))).toEqual([platforms]);
    expect(missing(draft({ platforms: ["Canvas", "Canvas"] }))).toEqual([platforms]);
  });
  it("needs the professor only when the form lists the course's professors (D134.7)", () => {
    expect(missing(draft({ prof: null }), 2)).toEqual([PROF_GAP]);
    expect(missing(draft({ prof: null, term: "" }), 2)).toEqual(["the term you took it", PROF_GAP]);
    expect(missing(draft({ prof: "challen|geoffrey" }), 2)).toEqual([]);
    expect(missing(draft({ prof: null }), 0)).toEqual([]);
    expect(missing(draft({ prof: null }))).toEqual([]);
    // a teaching assistant counts (D137)
    expect(missing(draft({ prof: null, ta: true }), 2)).toEqual([]);
  });
  it("rejects hours out of range or not whole, and a comment that's too long", () => {
    expect(missing(draft({ hours: 41 }))).toEqual(["hours a week (0 to 40)"]);
    expect(missing(draft({ hours: 2.5 }))).toEqual(["hours a week (0 to 40)"]);
    expect(missing(draft({ comment: "x".repeat(MAX_COMMENT + 1) }))).toEqual([`a comment under ${MAX_COMMENT} characters`]);
  });
});

describe("contactProblem", () => {
  it("finds email addresses and US phone numbers written with separators", () => {
    for (const c of ["Email me: netid2@illinois.edu", "ask jdoe@gmail.com", "(217) 555-0123", "call 217-555-0123", "217.555.0123 anytime", "+1 217 555 0123"]) {
      expect(contactProblem(c), c).not.toBeNull();
    }
    expect(contactProblem("a@b.co or 217-555-0123")).toBe("Take the email address and phone number out of your comment: reviews can't include contact details.");
  });

  it("leaves course talk alone: codes, CRNs, scores, years, ISBNs, @ mentions and times", () => {
    for (const c of [
      "Take CS 124 before CS 128; CRN 31152 filled fast.",
      "Exams out of 100, I got 87, 92 and 78.",
      "Fall 2025 to Spring 2026, 2025-2026.",
      "The book is ISBN 978-0-13-468599-1 or 0134685997.",
      "Post @ the forum, office hours 3:00-4:50.",
      "Room 1404 Siebel, 9-10 am MWF, 60-70 people.",
    ]) {
      expect(contactProblem(c), c).toBeNull();
    }
  });

  it("finds a bare ten-digit US number unless it's a valid ISBN-10 (#376, D106.1)", () => {
    for (const c of ["text 2175550123", "+12175550123 after 5", "call 13125550199"]) expect(contactProblem(c), c).toMatch(/phone number/);
    // valid ISBN-10s, one of them shaped like a US number; and numbers no US phone has (area code 0 or 1)
    for (const c of ["ISBN 0134685997", "the 2nd edition, 2130123457", "ID 1234567890", "0123456789"]) expect(contactProblem(c), c).toBeNull();
    expect(isIsbn10("0134685997")).toBe(true);
    expect(isIsbn10("2130123457")).toBe(true);
    expect(isIsbn10("2175550123")).toBe(false);
    expect(isIsbn10("013468599")).toBe(false);
  });

  it("finds an address written out to get past the @ check (#376)", () => {
    for (const c of [
      "netid2 at illinois dot edu",
      "netid2 [at] illinois [dot] edu",
      "netid2 (at) gmail.com",
      "netid2{at}cs.illinois.edu",
      "netid2 at illinois.edu",
      "jdoe AT gmail DOT com",
      "jdoe at cs dot illinois dot edu",
    ]) {
      expect(contactProblem(c), c).toBe("Take the email address out of your comment: reviews can't include contact details.");
    }
  });

  it("leaves 'at' in ordinary sentences and links alone", () => {
    for (const c of [
      "Look at courses.illinois.edu for the syllabus.",
      "Office hours at Siebel 0216, slides at cs.illinois.edu/cs124.",
      "Labs at 9 dot 30 are early.",
      "Good at math. Bad at essays.",
      "Lectures at the Foellinger dot matrix printer",
    ]) {
      expect(contactProblem(c), c).toBeNull();
    }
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

describe("restrictedTerms", () => {
  const ENG = "Restricted to new freshmen in the College of Engineering and certain other majors. Students registering for this course must add three CRNs.";
  const sec = (code: string, prof: string, text = "", component = "primary") => ({ code, component, instructors: [prof], text }) as Course["terms"][string]["sections"][number];
  const c = (sections: ReturnType<typeof sec>[], term = "2026-fa") => ({ terms: { [term]: { sections } } }) as unknown as Course;
  it("finds a professor whose primary sections are all restricted while others are open, quoting the sentence (#371)", () => {
    const math231 = c([sec("AL1", "bahrein|m", "New freshmen in Grainger must enroll in lecture EL1 or EL2."), sec("EL1", "lanave|g", ENG), sec("EL2", "lanave|g", ENG), sec("ADB", "lanave|g", "", "DIS")]);
    expect(restrictedTerms(math231, "lanave|g")).toEqual([
      { term: "2026-fa", codes: ["EL1", "EL2"], notes: ["Restricted to new freshmen in the College of Engineering and certain other majors."] },
    ]);
    expect(restrictedTerms(math231, "bahrein|m")).toEqual([]);
  });
  it("says nothing when every section is restricted, or the professor also teaches an open one", () => {
    expect(restrictedTerms(c([sec("A", "x|a", "Restricted to Theatre major(s)."), sec("B", "y|b", "Restricted to Theatre major(s).")]), "x|a")).toEqual([]);
    expect(restrictedTerms(c([sec("EL1", "x|a", ENG), sec("AL1", "x|a"), sec("BL1", "y|b")]), "x|a")).toEqual([]);
    expect(restrictedTerms(c([sec("AL1", "y|b")]), "x|a")).toEqual([]);
  });
  it("reads Not intended for too, and lists terms oldest first", () => {
    const course = { terms: { "2027-sp": { sections: [sec("D1", "x|a", "Not intended for Graduate - Urbana-Champaign."), sec("C1", "y|b")] }, "2026-fa": { sections: [sec("E1", "x|a", ENG), sec("A1", "y|b")] } } } as unknown as Course;
    expect(restrictedTerms(course, "x|a").map((r) => [r.term, r.notes[0]])).toEqual([
      ["2026-fa", "Restricted to new freshmen in the College of Engineering and certain other majors."],
      ["2027-sp", "Not intended for Graduate - Urbana-Champaign."],
    ]);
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

  it("keeps a draft saved before #426 with no quality, grade or course tags, and an incomplete one that only lacks quality", () => {
    const old: Partial<ReviewDraft> = draft();
    delete old.quality;
    delete old.grade;
    delete old.courseTags;
    store["illini-scheduler:reviews:v1"] = JSON.stringify([old]);
    expect(readDrafts()).toEqual([draft({ quality: null })]);
    store["illini-scheduler:reviews:v1"] = JSON.stringify([draft({ quality: null, again: null })]);
    expect(readDrafts()).toEqual([]);
  });

  it("drops stored entries that aren't complete drafts, and survives a broken value", () => {
    store["illini-scheduler:reviews:v1"] = JSON.stringify([draft(), { s: "CS" }, draft({ difficulty: 9 }), "x"]);
    expect(readDrafts()).toEqual([draft()]);
    store["illini-scheduler:reviews:v1"] = "{not json";
    expect(readDrafts()).toEqual([]);
  });
});

describe("posting a review (#132, D100)", () => {
  let store: Record<string, string> = {};
  beforeEach(() => {
    store = {};
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => (store[k] = v) } });
  });
  afterEach(() => vi.unstubAllGlobals());

  const body = (p: Record<string, unknown> = {}) => ({ ...toPost(draft({ prof: "challen|geoffrey", tags: ["Hard exams", "Clear lectures"], comment: "  ok  " })), ...p });
  const answer = (status: number, json: unknown) => vi.fn(async () => new Response(JSON.stringify(json), { status }));

  it("sends the answers and the professor's key, and nothing about the student", () => {
    expect(body()).toEqual({
      subject: "CS",
      number: "124",
      term: "2026-sp",
      professor: "challen|geoffrey",
      ta: false,
      hours: 8,
      major: true,
      attendance: "optional",
      difficulty: 3,
      again: true,
      quality: 4,
      grade: null,
      course_tags: [],
      final_format: null,
      platforms: [],
      textbook: null,
      syllabus: null,
      final_other: null,
      midterms: null,
      midterm_where: null,
      tags: ["Clear lectures", "Hard exams"],
      comment: "ok",
    });
    expect(postProblems(body())).toEqual([]);
  });

  it("sends a class taught by a teaching assistant with no professor (D137)", () => {
    const b = toPost(draft({ prof: null, profName: TA_LABEL, ta: true }));
    expect(b).toMatchObject({ professor: null, ta: true });
    expect(postProblems(b)).toEqual([]);
    expect(toPost(draft({ prof: "challen|geoffrey", ta: true })).professor).toBeNull();
    expect(postProblems(body({ ta: true }))).toEqual(["a professor or a teaching assistant, not both"]);
    expect(postProblems(body({ ta: "yes" }))).toEqual(["whether a teaching assistant taught it, as true or false"]);
    // a client that leaves ta out still posts
    const old: Record<string, unknown> = body();
    delete old.ta;
    expect(postProblems(old)).toEqual([]);
  });

  it("sends quality, the grade and course tags in the lists' order (#426)", () => {
    const b = toPost(draft({ quality: 5, grade: "B+", courseTags: ["Weekly homework", "Curved exams"] }));
    expect(b).toMatchObject({ quality: 5, grade: "B+", course_tags: ["Curved exams", "Weekly homework"] });
    expect(postProblems(b)).toEqual([]);
  });

  it("names what's wrong with a body", () => {
    expect(postProblems(null)).toEqual(["the review, as a JSON object"]);
    expect(postProblems(body({ professor: "no key" }))).toEqual(["the professor's key from the course file, or null"]);
    expect(postProblems(body({ professor: null }))).toEqual([]);
    expect(postProblems(body({ difficulty: 2.5 }))).toEqual(["difficulty"]);
    expect(postProblems(body({ hours: 41 }))).toEqual(["hours a week (0 to 40)"]);
    expect(postProblems(body({ tags: ["Mean"] }))).toEqual(["at most 5 of the listed tags"]);
    expect(postProblems(body({ quality: undefined }))).toEqual([QUALITY_GAP]);
    expect(postProblems(body({ quality: 6 }))).toEqual([QUALITY_GAP]);
    expect(postProblems(body({ grade: 3 }))).toEqual(["a grade from the list, or none"]);
    expect(postProblems(body({ grade: "Z" }))).toEqual(["a grade from the list, or none"]);
    expect(postProblems(body({ course_tags: "Projects" }))).toEqual(["course tags, as a list"]);
    expect(postProblems(body({ course_tags: ["Mean"] }))).toEqual(["at most 5 of the listed course tags"]);
    // a body without course tags or a grade, like one from before #426 plus quality, is fine
    expect(postProblems(body({ course_tags: undefined, grade: undefined }))).toEqual([]);
  });

  it("signs in with Google and comes back to post the review named in the address", () => {
    const here = { origin: "https://site.test", pathname: "/reviews/", search: "?course=CS124" } as Location;
    const back = backUrl(here, { s: "CS", n: "124", term: "2026-sp" });
    expect(back).toBe("https://site.test/reviews/?course=CS124&write=1&post=CS+124%7C2026-sp");
    const url = new URL(signInUrl(back, "c1"));
    expect(url.origin + url.pathname).toBe("https://gdohyixadwipbmeennlt.supabase.co/auth/v1/authorize");
    expect(url.searchParams.get("provider")).toBe("google");
    // the way back carries this tab's one-time check (#379)
    expect(url.searchParams.get("redirect_to")).toBe(`${back}&signin=c1`);
  });

  it("takeSignIn reads the token or the error and removes it from the address", () => {
    const replaced: string[] = [];
    const history = { replaceState: (_: unknown, __: string, u: string) => replaced.push(u) } as unknown as History;
    const at = (search: string, hash: string) => ({ pathname: "/reviews/", search, hash }) as Location;
    const mine = (c: string | null) => c === "c1";
    expect(takeSignIn(at("?write=1&post=x&signin=c1", "#access_token=abc&expires_in=3600"), history, mine)).toEqual({ token: "abc" });
    expect(replaced.pop()).toBe("/reviews/?write=1&post=x");
    // a token in a link someone sent, without this tab's check, isn't used
    expect(takeSignIn(at("?write=1&post=x", "#access_token=theirs"), history, mine)).toEqual({ error: expect.stringMatching(/wasn't started from this tab/) });
    expect(takeSignIn(at("?signin=guess", "#access_token=theirs"), history, mine)).toEqual({ error: expect.stringMatching(/wasn't started from this tab/) });
    expect(replaced.pop()).toBe("/reviews/");
    expect(takeSignIn(at("?write=1&error=access_denied&error_description=Signups+not+allowed", ""), history)).toEqual({ error: "Signups not allowed" });
    expect(replaced.pop()).toBe("/reviews/?write=1");
    expect(takeSignIn(at("?write=1", ""), history)).toBeNull();
  });

  it("googleSignInOn reads Supabase Auth's public settings", async () => {
    expect(await googleSignInOn(answer(200, { external: { google: true } }) as unknown as typeof fetch)).toBe(true);
    expect(await googleSignInOn(answer(200, { external: { google: false } }) as unknown as typeof fetch)).toBe(false);
    expect(await googleSignInOn(answer(500, {}) as unknown as typeof fetch)).toBeNull();
  });

  it("signInProviders lists the providers that are on, Google first; Microsoft is Supabase's azure (#390)", async () => {
    const f = (external: unknown) => answer(200, { external }) as unknown as typeof fetch;
    expect(await signInProviders(f({ azure: true, google: true, github: true }))).toEqual(["google", "azure"]);
    expect(await signInProviders(f({ google: false }))).toEqual([]);
    expect(await signInProviders(answer(500, {}) as unknown as typeof fetch)).toBeNull();
    expect(await googleSignInOn(f({ azure: true }))).toBe(true);
  });

  it("signInUrl asks Microsoft for the email scope", () => {
    const url = new URL(signInUrl("https://site.test/reviews/", "c1", "azure"));
    expect(url.searchParams.get("provider")).toBe("azure");
    expect(url.searchParams.get("scopes")).toBe("email");
    expect(new URL(signInUrl("https://site.test/reviews/", "c1")).searchParams.get("scopes")).toBeNull();
  });

  it("beginSignIn goes straight to the one provider that's on once the account notice is hidden, or to the sign-in page (D108, D154.2)", async () => {
    const f = (external: unknown) => answer(200, { external }) as unknown as typeof fetch;
    const went: string[] = [];
    const go = (u: string) => void went.push(u);
    const back = "https://site.test/reviews/?write=1";
    const store: Record<string, string> = {};
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => (store[k] = v) } });
    // the notice hasn't been hidden: the sign-in page shows it first
    expect(await beginSignIn(back, go, f({ google: true }))).toBe("left");
    expect(went.pop()).toBe(signInPageUrl("https://site.test", back));
    store["illini-scheduler:account-notice:v1"] = "hidden";
    expect(await beginSignIn(back, go, f({ google: true }))).toBe("left");
    expect(new URL(went.pop()!).searchParams.get("provider")).toBe("google");
    expect(await beginSignIn(back, go, f({ google: true, azure: true }))).toBe("left");
    expect(went.pop()).toBe(signInPageUrl("https://site.test", back));
    expect(signInPageUrl("https://site.test", back)).toBe("https://site.test/sign-in/?next=https%3A%2F%2Fsite.test%2Freviews%2F%3Fwrite%3D1");
    expect(await beginSignIn(back, go, f({}))).toBe("off");
    expect(await beginSignIn(back, go, answer(500, {}) as unknown as typeof fetch)).toBe("failed");
    expect(went).toEqual([]);
  });

  it("safeReturn only lets the sign-in page come back to this site", () => {
    const o = "https://site.test";
    expect(safeReturn("/geneds/", o)).toBe("/geneds/");
    expect(safeReturn("https://site.test/reviews/?write=1", o)).toBe("https://site.test/reviews/?write=1");
    for (const bad of ["//evil.test/", "/\\evil.test/", "/\\/evil.test", "/\tevil", "/.//evil.test", "/a/..//evil.test", "/%2e//evil.test", "https://evil.test/", "https://site.test.evil.test/", "javascript:alert(1)", "", null])
      expect(safeReturn(bad, o), String(bad)).toBeNull();
    // a path comes back as the path it resolves to, never with a host
    expect(safeReturn("/a/../geneds/?x=1#y", o)).toBe("/geneds/?x=1#y");
  });

  it("postReview sends the token: 201 is posted, 409 already posted, 401 and 403 ask to sign in", async () => {
    const ok = answer(201, { status: "posted" });
    expect(await postReview(draft(), "tok", ok as unknown as typeof fetch)).toEqual({ ok: true, duplicate: false });
    const [url, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api/v1/reviews");
    expect(init.headers).toMatchObject({ Authorization: "Bearer tok" });
    expect(await postReview(draft(), "tok", answer(409, {}) as unknown as typeof fetch)).toEqual({ ok: true, duplicate: true });
    expect(await postReview(draft(), "tok", answer(403, { error: { message: "Only @illinois.edu accounts can post." } }) as unknown as typeof fetch)).toEqual({
      ok: false,
      message: "Only @illinois.edu accounts can post.",
      signIn: true,
    });
    const down = vi.fn(async () => {
      throw new TypeError("offline");
    });
    expect(await postReview(draft(), "tok", down as unknown as typeof fetch)).toEqual({ ok: false, message: "The review server couldn't be reached." });
  });

  it("reportReview posts a reason for a review id, with the sign-in", async () => {
    const ok = answer(200, { status: "reported" });
    expect(await reportReview("6f1b8a52-58c4-4a07-9f43-1b0d5b8a2d11", "Spam or fake", "tok", ok as unknown as typeof fetch)).toBe(true);
    const [url, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).toMatchObject({ Authorization: "Bearer tok" });
    expect(url).toBe("https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api/v1/reviews/6f1b8a52-58c4-4a07-9f43-1b0d5b8a2d11/report");
    expect(JSON.parse(init.body as string)).toEqual({ reason: "Spam or fake" });
    expect(await reportReview("x", "Spam or fake", "tok", answer(404, {}) as unknown as typeof fetch)).toBe(false);
  });

  it("loadPublicReviews reads the course's reviews with the publishable key, and retries after a failure", async () => {
    const fail = vi.fn(async () => new Response("", { status: 500 }));
    expect(await loadPublicReviews("STAT", "107", fail as unknown as typeof fetch)).toBeNull();
    const ok = vi.fn(async () => new Response(JSON.stringify([{ id: "x" }])));
    expect(await loadPublicReviews("STAT", "107", ok as unknown as typeof fetch)).toEqual([{ id: "x" }]);
    const [url, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://gdohyixadwipbmeennlt.supabase.co/rest/v1/course_reviews?subject=eq.STAT&number=eq.107&select=*");
    expect(init.headers).toEqual({ apikey: expect.stringMatching(/^sb_publishable_/) });
  });

  it("a review deleted or posted shows at once: forgetPublicReviews makes the next read ask again, and a read is reused for no more than a minute", async () => {
    forgetPublicReviews();
    const rows = [[{ id: "a" }, { id: "b" }], [{ id: "a" }]];
    const f = vi.fn(async () => new Response(JSON.stringify(rows[Math.min(f.mock.calls.length - 1, 1)])));
    const fetcher = f as unknown as typeof fetch;
    expect(await loadPublicReviews("CS", "124", fetcher)).toHaveLength(2);
    expect(await loadPublicReviews("CS", "124", fetcher)).toHaveLength(2); // reused
    expect(f).toHaveBeenCalledTimes(1);
    const t = Date.now();
    forgetPublicReviews(); // what Your data does after a delete
    expect(await loadPublicReviews("CS", "124", fetcher)).toHaveLength(1); // the deleted one is gone
    expect(f).toHaveBeenCalledTimes(2);
    // another tab deletes one: this page shows it after a minute at most
    const later = vi.spyOn(Date, "now").mockReturnValue(t + REVIEWS_CACHE_MS - 1000);
    await loadPublicReviews("CS", "124", fetcher);
    expect(f).toHaveBeenCalledTimes(2);
    later.mockReturnValue(t + REVIEWS_CACHE_MS + 1000);
    await loadPublicReviews("CS", "124", fetcher);
    expect(f).toHaveBeenCalledTimes(3);
    later.mockRestore();
    // the browser's own cache never answers for it either
    expect((f.mock.calls[0] as unknown as [string, RequestInit])[1].cache).toBe("no-store");
    forgetPublicReviews();
  });

  it("loadReviewSummaries reads every course's averages in one request, keyed by code, and retries after a failure (#133)", async () => {
    const fail = vi.fn(async () => new Response("", { status: 500 }));
    expect(await loadReviewSummaries(fail as unknown as typeof fetch)).toBeNull();
    const row = { subject: "CMN", number: "101", reviews: 3, hours: 4.5, difficulty: 2.3, again_percent: 67 };
    const ok = vi.fn(async () => new Response(JSON.stringify([row])));
    const m = await loadReviewSummaries(ok as unknown as typeof fetch);
    expect(m?.get("CMN 101")).toEqual(row);
    const [url, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://gdohyixadwipbmeennlt.supabase.co/rest/v1/course_review_summaries?select=subject%2Cnumber%2Creviews%2Chours%2Cdifficulty%2Cagain_percent");
    expect(init.headers).toEqual({ apikey: expect.stringMatching(/^sb_publishable_/) });
    // read once per page
    expect(await loadReviewSummaries(ok as unknown as typeof fetch)).toBe(m);
    expect(ok).toHaveBeenCalledTimes(1);
  });

  it("profSummary averages only the reviews that name the professor, with the tags picked most (#155)", () => {
    const r = (professor: string | null, again: boolean, difficulty: number, hours: number, tags: string[]) =>
      ({ id: "x", subject: "CS", number: "124", term: null, major: true, attendance: "required", comment: "", professor, again, difficulty, hours, tags }) as PublicReview;
    const list = [r("a|b", true, 3, 10, ["Tough grader", "Clear lectures"]), r("a|b", false, 4, 5, ["Tough grader"]), r("a|b", true, 2, 6, []), r(null, false, 5, 30, ["Tough grader"])];
    expect(profSummary(list, "a|b")).toEqual({ reviews: 3, againPercent: 67, difficulty: 3, hours: 7, tags: ["Tough grader", "Clear lectures"], quality: null });
    list[0].quality = 5;
    list[1].quality = 2;
    expect(profSummary(list, "a|b")?.quality).toBe(3.5);
    expect(profSummary(list, "c|d")).toBeNull();
  });

  it("a posted copy kept by an older version is dropped: posted reviews are the database's (D169)", () => {
    const open = draft({ s: "STAT", n: "107" });
    saveDraft(saveDraft([], draft({ posted: "2026-12-01" })), open);
    expect(readDrafts()).toEqual([open]);
    expect(readDrafts()).toEqual([open]); // and it stays gone
  });
});

describe("sorting and filtering reviews (#426)", () => {
  const r = (id: string, p: Partial<PublicReview>) =>
    ({ id, subject: "CS", number: "124", term: "2026-fa", hours: 5, major: true, attendance: "optional", difficulty: 3, again: true, tags: [], comment: "", professor: null, quality: 3, course_tags: [], ...p }) as PublicReview;
  const list = [
    r("a", { term: "2025-fa", quality: 5, difficulty: 2, professor: "x|y", course_tags: ["Curved exams"] }),
    r("b", { term: "2026-sp", quality: 1, difficulty: 5, tags: ["Hard exams"] }),
    r("c", { term: "2026-fa", quality: null, difficulty: 4, professor: "x|y" }),
    r("d", { term: "2026-sp", quality: 4, difficulty: 1, course_tags: ["Weekly homework", "Curved exams"] }),
    r("t", { term: "2024-sp", ta: true }),
  ];
  const ids = (f: Partial<typeof NO_FILTER>) => sortFilterReviews(list, { ...NO_FILTER, ...f }).map((x) => x.id);

  it("sorts by term, quality (unrated last) and difficulty, ties in the view's order", () => {
    expect(ids({})).toEqual(["c", "b", "d", "a", "t"]);
    expect(ids({ sort: "old" })).toEqual(["t", "a", "b", "d", "c"]);
    expect(ids({ sort: "best" })).toEqual(["a", "d", "t", "b", "c"]);
    expect(ids({ sort: "worst" })).toEqual(["b", "t", "d", "a", "c"]);
    expect(ids({ sort: "hard" })).toEqual(["b", "c", "t", "a", "d"]);
    expect(ids({ sort: "easy" })).toEqual(["d", "a", "t", "c", "b"]);
  });

  it("filters by term, fewest stars, a course or professor tag, and the professor", () => {
    expect(ids({ term: "2026-sp" })).toEqual(["b", "d"]);
    expect(ids({ stars: 4 })).toEqual(["d", "a"]);
    expect(ids({ tag: "Curved exams" })).toEqual(["d", "a"]);
    expect(ids({ tag: "Hard exams" })).toEqual(["b"]);
    expect(ids({ prof: "x|y", sort: "old" })).toEqual(["a", "c"]);
    expect(ids({ prof: TA_FILTER })).toEqual(["t"]);
    expect(ids({ term: "2024-fa" })).toEqual([]);
  });

  it("offers only the terms, tags and professors the reviews have", () => {
    expect(filterOptions(list)).toEqual({ terms: ["2026-fa", "2026-sp", "2025-fa", "2024-sp"], tags: ["Curved exams", "Weekly homework", "Hard exams"], profs: ["x|y", TA_FILTER] });
    expect(topCourseTags(list)).toEqual(["Curved exams", "Weekly homework"]);
    expect(meanQuality(list)).toEqual({ mean: 3.3, n: 4 });
    expect(meanQuality([r("e", { quality: null })])).toBeNull();
  });

  it("keeps the sort and filters in the link, next to its other parameters", () => {
    const f = { sort: "best", term: "2026-sp", stars: 4, tag: "Curved exams", prof: "x|y" } as const;
    const q = writeFilter(new URLSearchParams("course=CS124"), f);
    expect(q.toString()).toBe("course=CS124&sort=best&term=2026-sp&stars=4&tag=Curved+exams&by=x%7Cy");
    expect(readFilter(q)).toEqual(f);
    expect(writeFilter(q, NO_FILTER).toString()).toBe("course=CS124");
    expect(readFilter(new URLSearchParams("sort=loud&term=fall&stars=9&tag=Mean"))).toEqual(NO_FILTER);
  });
});

describe("grades reviewers gave (#426, D134)", () => {
  const row: GradeCounts = { subject: "CS", number: "124", professor: null, graded: 12, a: 7, b: 3, c: 1, d: 0, f: 0, pass: 0, withdrew: 1 };

  it("shows shares by letter, leaving out letters nobody gave", () => {
    expect(gradeShares(row)).toEqual([
      ["A", 58],
      ["B", 25],
      ["C", 8],
      ["W", 8],
    ]);
    expect(gradeShares({ ...row, graded: 0 })).toEqual([]);
  });

  it("reads a course's rows from course_review_grades with the publishable key, once per page", async () => {
    const ok = vi.fn(async () => new Response(JSON.stringify([row]), { status: 200 }));
    expect(await loadReviewGrades("CS", "124", ok as unknown as typeof fetch)).toEqual([row]);
    const [url, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://gdohyixadwipbmeennlt.supabase.co/rest/v1/course_review_grades?subject=eq.CS&number=eq.124&select=*");
    expect(init.headers).toEqual({ apikey: expect.stringMatching(/^sb_publishable_/) });
    await loadReviewGrades("CS", "124", ok as unknown as typeof fetch);
    expect(ok).toHaveBeenCalledTimes(1);
  });
});

describe("how the course is run (#456)", () => {
  it("postProblems takes the three answers, all optional, and refuses wrong ones", () => {
    const body = toPost(draft({ finalFormat: "project", platforms: ["Smartphysics", "Canvas"], textbook: "optional" }));
    expect(body).toMatchObject({ final_format: "project", platforms: ["Canvas", "Smartphysics"], textbook: "optional" });
    expect(postProblems(body)).toEqual([]);
    const old = Object.fromEntries(Object.entries(body).filter(([k]) => !["final_format", "platforms", "textbook"].includes(k)));
    expect(postProblems(old)).toEqual([]);
    expect(postProblems({ ...body, final_format: 3 })).toEqual(["the final's format from the list, or none"]);
    expect(postProblems({ ...body, platforms: "Canvas" })).toEqual(["platforms, as a list"]);
    expect(postProblems({ ...body, platforms: ["Canvas", "Gradescope", "WebAssign", "Blackboard"] })).toEqual([`at most ${MAX_PLATFORMS} platforms, a typed one up to ${MAX_PLATFORM_TEXT} characters`]);
  });
  it("refuses contact details in a typed platform, as in the comment", () => {
    expect(reviewContactProblem({ comment: "", platforms: ["Canvas", "Ask 217-555-0123"] })).toBe(
      "Take the phone number out of the platform you typed: reviews can't include contact details.",
    );
    expect(reviewContactProblem({ comment: "a@b.co", platforms: ["Canvas"] })).toMatch(/out of your comment/);
    expect(reviewContactProblem({ comment: "", platforms: ["Smartphysics"] })).toBeNull();
  });
  it("lists every course answer for the Details view, a hyphen when unanswered (#537, #544)", () => {
    const base = { hours: 1, major: true, attendance: "required" as const, again: false };
    expect(courseDetails({ ...base, final_format: "other", final_other: "Group poster", midterms: 4, platforms: ["Canvas"], textbook: "none" })).toEqual([
      ["The final", "Group poster"],
      ["Midterms", "4 or more midterms"],
      ["Assignment platform", "Canvas"],
      ["The textbook", "None used"],
      ["Hours a week", "1 hour"],
      ["For their major", "Yes"],
      ["Attendance", "Required"],
      ["Would take it again", "No"],
    ]);
    expect(courseDetails({ ...base }).slice(0, 4).map(([, v]) => v)).toEqual(["-", "-", "-", "-"]);
  });

  it("says the final's typed Other and the midterms (#535)", () => {
    expect(courseRunLine({ final_format: "other", final_other: "Group poster", midterms: 2, midterm_where: "cbtf" })).toBe("Final: Group poster. 2 midterms, at the CBTF.");
    expect(courseRunLine({ midterms: 0 })).toBe("No midterms.");
    expect(courseRunLine({ midterms: 4 })).toBe("4 or more midterms.");
    expect(courseRunSummary([{ midterms: 2 }, { midterms: 2 }, { midterms: 1 }])).toEqual(["2 midterms, 2 of 3 who answered"]);
  });

  it("says a review's answers in one line, only those given", () => {
    expect(courseRunLine({ final_format: "in_person", platforms: ["PrairieLearn", "Canvas"], textbook: "required" })).toBe(
      "Final: in-person exam. Assignment platform: Canvas and PrairieLearn. Textbook required.",
    );
    expect(courseRunLine({ platforms: ["Smartphysics", "Canvas", "Gradescope"] })).toBe("Assignment platform: Canvas, Gradescope and Smartphysics.");
    expect(courseRunLine({ final_format: "none", textbook: "none" })).toBe("No final. No textbook used.");
    expect(courseRunLine({ final_format: null, platforms: [], textbook: null })).toBe("");
    expect(courseRunLine({})).toBe("");
  });
  it("sums up a course once 3 reviews answer a question, counting only those who answered", () => {
    const r = (final_format: string | null, platforms: string[] = [], textbook: string | null = null) =>
      ({ final_format, platforms, textbook }) as Parameters<typeof courseRunSummary>[0][number];
    // 2 answers: not yet
    expect(courseRunSummary([r("in_person"), r("in_person"), r(null)])).toEqual([]);
    expect(
      courseRunSummary([
        r("in_person", ["Canvas", "PrairieLearn"], "required"),
        r("in_person", ["PrairieLearn"], "required"),
        r("online", ["Canvas"], "optional"),
        r(null, ["PrairieLearn"]),
        r("in_person"),
      ]),
    ).toEqual(["Final: in-person exam, 3 of 4 who answered", "Assignment platform: PrairieLearn, 3 of 4 who answered", "Textbook required, 2 of 3 who answered"]);
    // a tie goes to the earlier answer in the form's list
    expect(courseRunSummary([r("online"), r("in_person"), r("project"), r("none")])).toEqual(["Final: in-person exam, 1 of 4 who answered"]);
  });
});

describe("the home page's review strip (D161)", () => {
  const long = "Lectures were clear and the homework matched the exams well.";
  const row = (subject: string, number: string, i: number, comment = long): StripReview => ({ id: `${subject}${number}-${i}`, subject, number, professor: null, ta: false, quality: 4, comment }) as StripReview;
  it("shows reviews with something to say, at most 2 per course, STRIP_SHOWN in all", () => {
    const rows = [...Array.from({ length: 5 }, (_, i) => row("CS", "124", i)), row("MATH", "231", 0, "Good."), ...Array.from({ length: 20 }, (_, i) => row("STAT", String(100 + i), 0))];
    const out = pickStripReviews(rows, () => 0.5);
    expect(out).toHaveLength(STRIP_SHOWN);
    expect(out.filter((r) => r.subject === "CS").length).toBeLessThanOrEqual(2);
    expect(out.some((r) => r.subject === "MATH")).toBe(false);
    expect(pickStripReviews([], Math.random)).toEqual([]);
  });
  it("reads the whole public view row for the shared card (#544), and gives null when it can't", async () => {
    forgetPublicReviews();
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify([row("CS", "124", 0)]), { status: 200 }));
    expect(await loadStripReviews(fetcher as unknown as typeof fetch)).toHaveLength(1);
    const url = String(fetcher.mock.calls[0][0]);
    expect(url).toContain("/rest/v1/course_reviews?");
    expect(decodeURIComponent(url)).toContain("select=*");
    forgetPublicReviews();
    expect(await loadStripReviews((async () => new Response("", { status: 500 })) as unknown as typeof fetch)).toBeNull();
  });
});
