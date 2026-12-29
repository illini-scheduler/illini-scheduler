import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { dataSource } from "../../mcp/src/data";
import { createApi } from "../src/index";
import { memoryLimiter } from "../src/limit";
import { checkReview, fromIllinoisTenant, ILLINOIS_TENANT, rehash, reportReason, reviewerHash, serviceKeyFrom, SLOTS, studentKeys, supabaseReviews, type MyRows, type Owner, type ReportResult, type ReviewRow, type StoreResult, type Student } from "../src/reviews";
import type { ReviewPost } from "../../web/lib/reviews";
import { rot13 } from "../../web/lib/wordfilter";
import type { QueuedReview } from "../../web/lib/team";
import { contributorFor, contributorHash, parseContributors } from "../src/team";
import { NO_FACTS } from "../../web/lib/syllabus";

// POST /v1/reviews (#132, D100) on the MCP server's test data: CS 124 is taught by challen|geoffrey and lewis|colleen.
const DATA = path.join(import.meta.dirname, "..", "..", "mcp", "test", "fixtures", "data");
const KEY = "test-key";
const ID = "6f1b8a52-58c4-4a07-9f43-1b0d5b8a2d11";
const STUDENT: Student = { id: "user-1", email: "Netid2@Illinois.edu" };
const review = (p: Partial<ReviewPost> = {}): ReviewPost => ({
  subject: "CS",
  number: "124",
  term: "2026-fa",
  professor: "challen|geoffrey",
  ta: false,
  hours: 10,
  major: true,
  attendance: "required",
  difficulty: 3,
  again: true,
  quality: 4,
  grade: "B+",
  course_tags: ["Curved exams"],
  final_format: null,
  platforms: [],
  textbook: null,
  syllabus: null,
  final_other: null,
  midterms: null,
  midterm_where: null,
  tags: ["Clear lectures", "Hard exams"],
  comment: "  Weekly quizzes keep you on track.  ",
  ...p,
});

type FakeRow = { reviewer: string; owner: string | null; public_id: string; comment: string; subject?: string; number?: string; term?: string };
function setup({ rows = [] as FakeRow[], answer = "posted" as StoreResult | Error, who = STUDENT as Student | null, limit = undefined as ((k: string) => boolean) | undefined, reported = "reported" as ReportResult } = {}) {
  const saved: ReviewRow[] = [];
  const forgot: string[] = [];
  const reports: [string, string, Owner & { reporter: string; today: string }][] = [];
  const table = [...rows];
  const cfg = {
    store: vi.fn(async (row: ReviewRow) => {
      if (answer instanceof Error) throw answer;
      saved.push(row);
      return answer;
    }),
    report: vi.fn(async (id: string, reason: string, who: Owner & { reporter: string; today: string }) => {
      reports.push([id, reason, who]);
      return reported;
    }),
    student: vi.fn(async (token: string) => (token === "good" ? who : null)),
    forget: vi.fn(async (id: string) => void forgot.push(id)),
    // Your data (#378, #531): a table of rows found by slot, or by the old per-student hash before they're rehashed
    mine: vi.fn(async (who: Owner): Promise<MyRows> => {
      const theirs = table.filter((r) => (r.owner !== null && who.owners.includes(r.owner)) || (r.owner === null && r.reviewer === who.legacy));
      return {
        reviews: theirs,
        reports: [],
        deletions: [],
        legacy: theirs.filter((r) => r.owner === null).map((r) => ({ kind: "review" as const, id: r.public_id, subject: r.subject!, number: r.number!, term: r.term! })),
        columns: { reviews: ["id", "public_id", "comment", "reviewer", "owner"], review_reports: ["id", "review_id", "reason", "reporter", "owner"], review_deletions: ["id", "reviewer", "owner"] },
      };
    }),
    adopt: vi.fn(async (who: Owner & { today: string }, done: { kind: string; id: string | number; hash: string }[]) => {
      let n = 0;
      for (const d of done) {
        const r = table.find((x) => x.public_id === d.id && x.owner === null && x.reviewer === who.legacy);
        const slot = who.owners.find((o) => !table.some((x) => x.owner === o));
        if (r && slot) [r.reviewer, r.owner, n] = [d.hash, slot, n + 1];
      }
      return n;
    }),
    deleteMine: vi.fn(async (who: Owner, id: string | null) => {
      const gone = table.filter((r) => ((r.owner !== null && who.owners.includes(r.owner)) || (r.owner === null && r.reviewer === who.legacy)) && (id === null || r.public_id === id));
      table.splice(0, table.length, ...table.filter((r) => !gone.includes(r)));
      return gone.length;
    }),
    hashKey: KEY,
    limit,
  };
  const api = createApi(() => dataSource(DATA), { reviews: cfg });
  const send = (p: string, body: unknown, headers: Record<string, string> = {}) =>
    api.fetch(new Request(`https://api.test${p}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));
  const post = (body: unknown, token: string | null = "good", headers: Record<string, string> = {}) => send("/v1/reviews", body, token ? { Authorization: `Bearer ${token}`, ...headers } : headers);
  const report = (id: string, body: unknown, token: string | null = "good") => send(`/v1/reviews/${id}/report`, body, token ? { Authorization: `Bearer ${token}` } : {});
  const call = (method: string, p: string, token: string | null = "good") =>
    api.fetch(new Request(`https://api.test${p}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} }));
  return { saved, forgot, reports, cfg, post, send, report, call, table };
}
const message = async (res: Response) => ((await res.json()) as { error: { message: string } }).error.message;

describe("POST /v1/reviews", () => {
  it("saves a signed-in Illinois student's review with only a keyed hash of their address, and keeps the sign-in (D105)", async () => {
    const { saved, forgot, post } = setup();
    const res = await post(review());
    expect(res.status).toBe(201);
    expect(saved).toHaveLength(1);
    const k = await studentKeys(KEY, "netid2@illinois.edu");
    // one hash for this review, the student's slots and today's hash, and the old per-student hash to find old rows
    expect(saved[0].reviewer).toBe(await k.review(saved[0].subject, saved[0].number, saved[0].term));
    expect(saved[0].reviewer).not.toBe(k.legacy);
    expect(saved[0]).toMatchObject({ today: k.today, owners: k.owners, legacy: k.legacy });
    expect(JSON.stringify(saved[0])).not.toMatch(/illinois\.edu|netid2/i);
    expect(saved[0].comment).toBe("Weekly quizzes keep you on track.");
    expect(forgot).toEqual([]);
  });

  it("stores syllabus facts, filters a typed grade part and refuses weights that don't add up to 100 (#529)", async () => {
    const { saved, post } = setup();
    const syllabus = { ...NO_FACTS, weights: [{ part: "Final exam", pct: 40 }, { part: "Homework", pct: 60, drop: 2 }], attendance: "required" as const };
    expect((await post(review({ syllabus }))).status).toBe(201);
    expect(saved[0].syllabus).toMatchObject({ weights: syllabus.weights, attendance: "required" });
    const bad = await post(review({ syllabus: { ...syllabus, weights: [{ part: "Final exam", pct: 40 }] } }));
    expect(bad.status).toBe(400);
    expect(await message(bad)).toMatch(/100/);
    const canvas = await post(review({ syllabus: { ...syllabus, link: "https://canvas.illinois.edu/courses/1/assignments/syllabus" } }));
    expect(canvas.status).toBe(400);
  });

  it("keeps the final's typed Other, starred, and the midterms; refuses Other text without Other (#535)", async () => {
    const { saved, post } = setup();
    expect((await post(review({ final_format: "other", final_other: "Group poster", midterms: 2, midterm_where: "cbtf" }))).status).toBe(201);
    expect(saved[0]).toMatchObject({ final_other: "Group poster", midterms: 2, midterm_where: "cbtf" });
    expect((await post(review({ final_format: "in_person", final_other: "Group poster" }))).status).toBe(400);
    expect((await post(review({ midterms: 0, midterm_where: "cbtf" }))).status).toBe(400);
    const contact = await post(review({ final_format: "other", final_other: "ask me at 217-555-0123" }));
    expect(contact.status).toBe(400);
  });

  it("keeps only the fields the database has", async () => {
    const { saved, post } = setup();
    await post({ ...review(), email: "someone@illinois.edu", status: "hidden", reviewer: "f".repeat(64), flagged: true });
    expect(Object.keys(saved[0]).sort()).toEqual([
      "again",
      "attendance",
      "comment",
      "course_tags",
      "difficulty",
      "final_format",
      "final_other",
      "flagged",
      "grade",
      "hours",
      "legacy",
      "major",
      "midterm_where",
      "midterms",
      "number",
      "owners",
      "platforms",
      "professor",
      "quality",
      "reviewer",
      "subject",
      "syllabus",
      "ta",
      "tags",
      "term",
      "textbook",
      "today",
    ]);
    expect(saved[0].reviewer).not.toBe("f".repeat(64));
    // only the filter sets flagged, never the client
    expect(saved[0].flagged).toBe(false);
  });

  it("needs a sign-in, and a valid one", async () => {
    const { cfg, post } = setup();
    expect((await post(review(), null)).status).toBe(401);
    const res = await post(review(), "expired");
    expect(res.status).toBe(401);
    expect(await message(res)).toMatch(/Sign in again/);
    expect(cfg.store).not.toHaveBeenCalled();
  });

  it("refuses an address that isn't @illinois.edu, and deletes that sign-in", async () => {
    for (const email of ["someone@gmail.com", "x@illinois.edu.evil.com", "x@uillinois.edu"]) {
      const { cfg, forgot, post } = setup({ who: { id: "u9", email } });
      expect((await post(review())).status).toBe(403);
      expect(forgot).toEqual(["u9"]);
      expect(cfg.store).not.toHaveBeenCalled();
    }
  });

  it.each([
    [{ hours: 41 }, /hours a week/],
    [{ difficulty: 6 }, /difficulty/],
    [{ attendance: "sometimes" }, /attendance/],
    [{ tags: ["Mean"] }, /listed tags/],
    [{ quality: undefined }, /how good the class was/],
    [{ quality: 0 }, /how good the class was/],
    [{ grade: "A++" }, /grade from the list/],
    [{ course_tags: ["Clear lectures"] }, /listed course tags/],
    [{ final_format: "essay" }, /final's format/],
    [{ textbook: "maybe" }, /textbook/],
    [{ platforms: ["Canvas", "Gradescope", "WebAssign", "Blackboard"] }, /at most 3 platforms/],
    [{ platforms: ["x".repeat(41)] }, /at most 3 platforms/],
    [{ platforms: ["Our site, netid@illinois.edu"] }, /email address out of the platform you typed/],
    [{ comment: "x".repeat(1001) }, /comment/],
    [{ term: "fall 2026" }, /term/],
    [{ subject: "cs" }, /course/],
  ])("refuses %o", async (bad, why) => {
    const { cfg, post } = setup();
    const res = await post(review(bad as Partial<ReviewPost>));
    expect(res.status).toBe(400);
    expect(await message(res)).toMatch(why);
    expect(cfg.store).not.toHaveBeenCalled();
  });

  it("saves quality, the grade and course tags, and no grade or course tags as null and [] (#426)", async () => {
    const { saved, post } = setup();
    await post(review());
    expect(saved[0]).toMatchObject({ quality: 4, grade: "B+", course_tags: ["Curved exams"] });
    const { saved: plain, post: post2 } = setup();
    const { grade: _g, course_tags: _t, ...old } = review();
    expect((await post2(old)).status).toBe(201);
    expect(plain[0]).toMatchObject({ grade: null, course_tags: [] });
  });

  it("saves how the course is run, starring a typed platform, and leaves it empty when not answered (#456)", async () => {
    const { saved, post } = setup();
    const res = await post(review({ final_format: "in_person", platforms: ["Smartphysics", "Canvas"], textbook: "required" }));
    expect(res.status).toBe(201);
    expect(saved[0]).toMatchObject({ final_format: "in_person", platforms: ["Canvas", "Smartphysics"], textbook: "required" });
    const { saved: starred, post: post2 } = setup();
    await post2(review({ platforms: ["shit site"] }));
    expect(starred[0].platforms).toEqual(["sh*t site"]);
    const { saved: plain, post: post3 } = setup();
    const { final_format: _f, platforms: _p, textbook: _t, ...old } = review();
    expect((await post3(old)).status).toBe(201);
    expect(plain[0]).toMatchObject({ final_format: null, platforms: [], textbook: null });
  });

  it("refuses a course that isn't in the data, or a professor who isn't listed for it", async () => {
    const { cfg, post } = setup();
    expect(await message(await post(review({ subject: "ZZZ", number: "999", professor: null })))).toMatch(/isn't in the course data/);
    expect(await message(await post(review({ professor: "nobody|here" })))).toMatch(/isn't listed for CS 124/);
    expect(cfg.store).not.toHaveBeenCalled();
  });

  it("refuses a review with no professor when the Reviews page lists the course's (D134.7)", async () => {
    const { cfg, post } = setup();
    const res = await post(review({ professor: null }));
    expect(res.status).toBe(400);
    expect(await message(res)).toBe("Pick the professor you had for CS 124.");
    expect(cfg.store).not.toHaveBeenCalled();
  });

  it("takes a class taught by a teaching assistant, with no professor, but not both (D137)", async () => {
    const { saved, post } = setup();
    expect((await post(review({ professor: null, ta: true }))).status).toBe(201);
    expect(saved[0]).toMatchObject({ professor: null, ta: true });
    expect(await message(await post(review({ ta: true })))).toMatch(/a professor or a teaching assistant, not both/);
    expect(saved).toHaveLength(1);
  });

  it("refuses a comment with an email address or a phone number (#134)", async () => {
    const { cfg, post } = setup();
    const email = await post(review({ comment: "Email me at netid2@illinois.edu for notes." }));
    expect(email.status).toBe(400);
    expect(await message(email)).toBe("Take the email address out of your comment: reviews can't include contact details.");
    expect(await message(await post(review({ comment: "Text (217) 555-0123 for the study group." })))).toMatch(/Take the phone number out/);
    expect(await message(await post(review({ comment: "Text 2175550123 for the study group." })))).toMatch(/Take the phone number out/);
    expect(await message(await post(review({ comment: "Mail netid2 at illinois dot edu." })))).toMatch(/Take the email address out/);
    expect(cfg.store).not.toHaveBeenCalled();
  });

  it("stars out curse words before saving, so the database never holds them (#376)", async () => {
    const { saved, post } = setup();
    expect((await post(review({ comment: "The exams were shit, but fucking fair." }))).status).toBe(201);
    expect(saved[0].comment).toBe("The exams were sh*t, but fu****g fair.");
    expect(saved[0].flagged).toBe(false);
  });

  it("flags a review whose comment had a slur starred out, so it's queued for a maintainer (#383)", async () => {
    const { saved, post } = setup();
    const word = rot13("snttbg"); // written ROT13 so the test doesn't spell it out
    expect((await post(review({ comment: `The TA called someone a ${word}.` }))).status).toBe(201);
    expect(saved[0].comment).toBe(`The TA called someone a ${word[0]}${"*".repeat(word.length - 1)}.`);
    expect(saved[0].flagged).toBe(true);
  });

  it("says 409 when the student already reviewed the course for that term", async () => {
    const res = await setup({ answer: "duplicate" }).post(review());
    expect(res.status).toBe(409);
  });

  it("says 429 past the database's daily limit and the address's hourly one", async () => {
    expect((await setup({ answer: "too_many" }).post(review())).status).toBe(429);
    // every one of the student's slots taken (#531)
    expect((await setup({ answer: "full" }).post(review())).status).toBe(409);
    const { post } = setup({ limit: memoryLimiter(1, 3_600_000) });
    const at = { "CF-Connecting-IP": "203.0.113.9" };
    expect((await post(review(), "good", at)).status).toBe(201);
    expect((await post(review({ term: "2026-sp" }), "good", at)).status).toBe(429);
  });

  it("says 503 when the database can't be reached, and logs nothing about the review or the student", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await setup({ answer: new Error("down") }).post(review());
    expect(res.status).toBe(503);
    expect(log.mock.calls.flat().join(" ")).not.toMatch(/quizzes|challen|illinois|netid/i);
    log.mockRestore();
  });

  it("says 503 when posting isn't set up", async () => {
    const api = createApi(() => dataSource(DATA));
    expect((await api.fetch(new Request("https://api.test/v1/reviews", { method: "POST", body: "{}" }))).status).toBe(503);
  });
});

describe("POST /v1/reviews/{id}/report", () => {
  it("records a signed-in student's report with a reason and the keyed hash of who reported, and keeps the sign-in", async () => {
    const { reports, forgot, report } = setup();
    const res = await report(ID, { reason: "Personal attack" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "reported" });
    const k = await studentKeys(KEY, "netid2@illinois.edu");
    expect(reports).toEqual([[ID, "Personal attack", { reporter: await k.report(ID), today: k.today, owners: k.owners, legacy: k.legacy }]]);
    // a report's hash is this student and this review: not their reviews', nor their report of another review
    expect(await k.report(ID)).not.toBe(await k.report("0a1b2c3d-0000-4000-8000-000000000009"));
    expect(await k.report(ID)).not.toBe(k.legacy);
    expect(forgot).toEqual([]);
  });

  it("needs an Illinois sign-in, so one person can't hide a review alone", async () => {
    const { cfg, report } = setup();
    expect((await report(ID, { reason: "Spam or fake" }, null)).status).toBe(401);
    expect((await report(ID, { reason: "Spam or fake" }, "expired")).status).toBe(401);
    expect((await setup({ who: { id: "u9", email: "x@gmail.com" } }).report(ID, { reason: "Spam or fake" })).status).toBe(403);
    expect(cfg.report).not.toHaveBeenCalled();
  });

  it("says when the report hid it, and 404 for a review that isn't shown", async () => {
    expect(await (await setup({ reported: "hidden" }).report(ID, { reason: "Spam or fake" })).json()).toEqual({ status: "hidden" });
    expect((await setup({ reported: "not_found" }).report(ID, { reason: "Spam or fake" })).status).toBe(404);
    // the database's 10 reports a day per student (#468, D149.4)
    const capped = await setup({ reported: "too_many" }).report(ID, { reason: "Spam or fake" });
    expect(capped.status).toBe(429);
    expect(capped.headers.get("Retry-After")).toBe("86400");
  });

  it("refuses another reason, and an id that isn't a uuid", async () => {
    const { cfg, report } = setup();
    expect((await report(ID, { reason: "I disagree" })).status).toBe(400);
    expect((await report("12", { reason: "Spam or fake" })).status).toBe(404);
    // the same uuid spelled another way would make another reporter hash, so only the one written form is taken (#531)
    for (const other of [ID.replace(/-/g, ""), `${ID.slice(0, 8)}${ID.slice(9, 13)}-${ID.slice(8, 9)}${ID.slice(13)}`, ID.toUpperCase()])
      expect((await report(other, { reason: "Personal attack" })).status).toBe(404);
    expect(cfg.report).not.toHaveBeenCalled();
  });
});

describe("Your data: /v1/me (#378)", () => {
  // one review posted since #531 (its own hash, in a slot), one from before (the old per-student hash, no slot yet),
  // and another student's
  const rowsFor = async () => {
    const k = await studentKeys(KEY, STUDENT.email);
    return {
      k,
      rows: [
        { reviewer: await k.review("CS", "124", "2026-fa"), owner: k.owners[0], public_id: ID, comment: "Mine.", subject: "CS", number: "124", term: "2026-fa" },
        { reviewer: k.legacy, owner: null, public_id: "0a1b2c3d-0000-4000-8000-000000000001", comment: "Also mine.", subject: "CS", number: "128", term: "2026-sp" },
        { reviewer: "e".repeat(64), owner: "d".repeat(64), public_id: "0a1b2c3d-0000-4000-8000-000000000002", comment: "Someone else's.", subject: "CS", number: "124", term: "2026-fa" },
      ] as FakeRow[],
    };
  };

  it("shows a signed-in student their rows as stored and the column names, and keeps the sign-in", async () => {
    const { k, rows } = await rowsFor();
    const { call, forgot, cfg } = setup({ rows });
    const res = await call("GET", "/v1/me");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = (await res.json()) as { email: string; reviewer?: string; reviews: FakeRow[]; columns: MyRows["columns"] };
    expect(body.email).toBe(STUDENT.email);
    expect(body.reviewer).toBeUndefined();
    expect(body.reviews.map((r) => r.comment)).toEqual(["Mine.", "Also mine."]);
    expect(body.columns.reviews).not.toContain("email");
    expect(cfg.mine).toHaveBeenCalledWith(expect.objectContaining({ owners: k.owners, legacy: k.legacy }));
    expect(forgot).toEqual([]);
  });

  it("rehashes a review from before #531 the first time, so no two of the student's rows share a value (D171)", async () => {
    const { k, rows } = await rowsFor();
    const { call, table, cfg } = setup({ rows });
    const body = (await (await call("GET", "/v1/me")).json()) as { reviews: FakeRow[] };
    expect(cfg.adopt).toHaveBeenCalledTimes(1);
    expect(body.reviews.map((r) => r.comment)).toEqual(["Mine.", "Also mine."]);
    const old = table.find((r) => r.comment === "Also mine.")!;
    expect(old.reviewer).toBe(await k.review("CS", "128", "2026-sp"));
    expect(old.owner).toBe(k.owners[1]);
    expect(new Set(body.reviews.map((r) => r.reviewer)).size).toBe(2);
    expect(new Set(body.reviews.map((r) => r.owner)).size).toBe(2);
    // the next look finds nothing left to rehash, and still lists both
    const again = (await (await call("GET", "/v1/me")).json()) as { reviews: FakeRow[] };
    expect(cfg.adopt).toHaveBeenCalledTimes(1);
    expect(again.reviews.map((r) => r.comment)).toEqual(["Mine.", "Also mine."]);
  });

  it("still lists a review from before #531 when rehashing fails, and logs nothing about the student", async () => {
    const { rows } = await rowsFor();
    const { call, cfg } = setup({ rows });
    cfg.adopt.mockRejectedValueOnce(new Error("down"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await call("GET", "/v1/me");
    expect(res.status).toBe(200);
    expect(((await res.json()) as { reviews: FakeRow[] }).reviews.map((r) => r.comment)).toEqual(["Mine.", "Also mine."]);
    expect(JSON.stringify(logged.mock.calls)).not.toMatch(/illinois|netid|[0-9a-f]{64}/i);
    logged.mockRestore();
  });

  it("rehash makes each old row's new hash, and skips a report whose review is gone", async () => {
    const k = await studentKeys(KEY, STUDENT.email);
    expect(
      await rehash(k, [
        { kind: "review", id: "r1", subject: "CS", number: "124", term: "2026-fa" },
        { kind: "deletion", id: 7, subject: "CS", number: "128", term: "2026-sp" },
        { kind: "report", id: 3, review: ID },
        { kind: "report", id: 4, review: null },
      ]),
    ).toEqual([
      { kind: "review", id: "r1", hash: await k.review("CS", "124", "2026-fa") },
      { kind: "deletion", id: 7, hash: await k.review("CS", "128", "2026-sp") },
      { kind: "report", id: 3, hash: await k.report(ID) },
    ]);
  });

  it("studentKeys: every hash differs, the same address gives the same ones, and the day's hash changes daily", async () => {
    const a = await studentKeys(KEY, "a@illinois.edu", new Date("2026-12-15T23:59:00Z"));
    const b = await studentKeys(KEY, " A@Illinois.EDU ", new Date("2026-12-15T00:00:00Z"));
    const tomorrow = await studentKeys(KEY, "a@illinois.edu", new Date("2026-12-16T00:00:00Z"));
    expect(a.owners).toHaveLength(SLOTS);
    expect(a.owners).toEqual(b.owners);
    expect(a.today).toBe(b.today);
    expect(tomorrow.today).not.toBe(a.today);
    expect(a.legacy).toBe(await reviewerHash(KEY, "a@illinois.edu"));
    const all = [...a.owners, a.today, a.legacy, await a.review("CS", "124", "2026-fa"), await a.review("CS", "124", "2026-sp"), await a.report(ID)];
    expect(new Set(all).size).toBe(all.length);
    expect(all.every((h) => /^[0-9a-f]{64}$/.test(h))).toBe(true);
    expect((await studentKeys(KEY, "b@illinois.edu")).owners[0]).not.toBe(a.owners[0]);
  });

  it("needs an Illinois sign-in", async () => {
    expect((await setup().call("GET", "/v1/me", null)).status).toBe(401);
    expect((await setup({ who: null }).call("GET", "/v1/me")).status).toBe(401);
    const other = setup({ who: { id: "user-9", email: "someone@gmail.com" } });
    expect((await other.call("GET", "/v1/me")).status).toBe(403);
    expect(other.forgot).toEqual(["user-9"]);
    expect(other.cfg.mine).not.toHaveBeenCalled();
  });

  it("deletes one of the student's reviews, never another student's, then all of theirs", async () => {
    const { rows } = await rowsFor();
    const { call, table } = setup({ rows });
    expect((await call("DELETE", "/v1/me/reviews/0a1b2c3d-0000-4000-8000-000000000002")).status).toBe(404);
    const one = await call("DELETE", `/v1/me/reviews/${ID}`);
    expect(one.status).toBe(200);
    expect(await one.json()).toEqual({ deleted: 1 });
    // the review from before #531, still under the old hash, goes with Delete all
    expect(await (await call("DELETE", "/v1/me")).json()).toEqual({ deleted: 1 });
    expect(table.map((r) => r.comment)).toEqual(["Someone else's."]);
  });

  it("signs out by deleting the sign-in, and says signed out even when it's already gone", async () => {
    const { call, forgot } = setup();
    expect(await (await call("POST", "/v1/me/signout")).json()).toEqual({ status: "signed_out" });
    expect(forgot).toEqual(["user-1"]);
    expect((await setup({ who: null }).call("POST", "/v1/me/signout")).status).toBe(200);
  });

  it("says 503 when the database can't be reached, and logs nothing about the student", async () => {
    const { rows } = await rowsFor();
    const { call, cfg } = setup({ rows });
    cfg.mine.mockRejectedValueOnce(new Error("down"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await call("GET", "/v1/me");
    expect(res.status).toBe(503);
    expect(JSON.stringify(logged.mock.calls)).not.toMatch(/illinois|netid|[0-9a-f]{64}/i);
    logged.mockRestore();
  });
});

describe("the contributors' page: GET /v1/team (D127)", () => {
  const QUEUED: QueuedReview = {
    id: ID,
    subject: "CS",
    number: "124",
    term: "2026-fa",
    professor: null,
    comment: "A comment someone reported.",
    tags: [],
    status: "approved",
    status_reason: null,
    reasons: ["Spam or fake"],
    reports: 1,
    first_reported: "2026-12-05T12:00:00Z",
  };
  const DECIDED = { subject: "CS", number: "124", term: "2026-fa", decision: "hide", reason: "Spam", moderator: "netid2", reports: 2, decided_at: "2026-12-06T12:00:00Z" };
  const FACTS = { id: ID, subject: "CS", number: "124", term: "2026-fa", professor: "challen|geoffrey", ta: false, syllabus: { weights: [{ part: "Final exam", pct: 100 }] }, posted_at: "2026-12-05T12:00:00Z" };
  const START = { started_at: "2026-12-07T09:05:00Z", repo: "illini-scheduler/data", workflow: "nightly.yml", outcome: "started", status: 204 };
  async function team({ who = STUDENT as Student | null, fails = false, on = true, list = true, role = "maintainer" } = {}) {
    const cfg = {
      store: vi.fn(),
      report: vi.fn(),
      student: vi.fn(async (token: string) => (token === "good" ? who : null)),
      forget: vi.fn(),
      mine: vi.fn(),
      adopt: vi.fn(),
      deleteMine: vi.fn(),
      hashKey: KEY,
      contributors: list ? { key: "contributor-key", list: [{ hash: await contributorHash("contributor-key", "netid2@illinois.edu"), handle: "netid2", role }] } : undefined,
      team: on
        ? vi.fn(async (moderate: boolean) => {
            if (fails) throw new Error("down");
            return { approved: 12, courses: 4, waiting: 1, queue: moderate ? [QUEUED] : [], decisions: moderate ? [DECIDED] : [], starts: [START], old_sign_ins: 0, facts: moderate ? [FACTS] : [], facts_waiting: 1, facts_mode: "auto", facts_shown: moderate ? [FACTS] : [] };
          })
        : undefined,
      decide: vi.fn(async (id: string) => (id === ID ? ("hidden" as const) : ("not_found" as const))),
      decideFacts: vi.fn(async (id: string) => (id === ID ? ("approved" as const) : ("not_found" as const))),
      setFactsMode: vi.fn(async (mode: string) => mode),
      decideLimit: vi.fn(() => true),
    };
    const api = createApi(() => dataSource(DATA), { reviews: cfg as never });
    const get = (token: string | null = "good", p = "/v1/team") => api.fetch(new Request(`https://api.test${p}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }));
    const decide = (body: unknown, token: string | null = "good", id = ID) =>
      api.fetch(
        new Request(`https://api.test/v1/team/reviews/${id}/decision`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify(body),
        }),
      );
    const facts = (body: unknown, token: string | null = "good", id = ID) =>
      api.fetch(
        new Request(`https://api.test/v1/team/reviews/${id}/facts`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify(body),
        }),
      );
    const mode = (body: unknown, token: string | null = "good") =>
      api.fetch(
        new Request("https://api.test/v1/team/syllabus-mode", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify(body),
        }),
      );
    return { cfg, get, decide, facts, mode };
  }

  it("answers a contributor's sign-in with the counts and the queue, and keeps the sign-in", async () => {
    const { cfg, get } = await team();
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({
      email: STUDENT.email,
      handle: "netid2",
      role: "maintainer",
      reviews: { approved: 12, courses: 4, waiting: 1, queue: [QUEUED], decisions: [DECIDED], facts: [FACTS], facts_waiting: 1, facts_mode: "auto", facts_shown: [FACTS] },
      health: { starts: [START], old_sign_ins: 0 },
    });
    expect(cfg.team).toHaveBeenCalledWith(true);
    expect(typeof body.version).toBe("string");
    expect(cfg.forget).not.toHaveBeenCalled();
  });

  it("gives a viewer the counts and health but no queue, no review text and no decisions (#460)", async () => {
    const { cfg, get } = await team({ role: "viewer" });
    const body = await (await get()).json();
    expect(body).toMatchObject({ role: "viewer", reviews: { waiting: 1, queue: [], decisions: [], facts: [], facts_waiting: 1, facts_mode: "auto", facts_shown: [] }, health: { starts: [START] } });
    expect(JSON.stringify(body)).not.toContain("comment");
    expect(JSON.stringify(body)).not.toContain("weights");
    expect(cfg.team).toHaveBeenCalledWith(false);
    // an unknown role is a viewer, and "moderator" is a maintainer
    expect((await (await (await team({ role: "admin" })).get()).json()).role).toBe("viewer");
    expect((await (await (await team({ role: "Moderator" })).get()).json()).role).toBe("maintainer");
    expect((await (await (await team({ role: "owner" })).get()).json()).reviews.queue).toEqual([QUEUED]);
  });

  it("POST /v1/team/reviews/{id}/decision decides with the contributor's handle as the moderator (#458)", async () => {
    const { cfg, decide } = await team();
    const res = await decide({ decision: "hide", reason: "  Spam  " });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ result: "hidden" });
    expect(cfg.decide).toHaveBeenCalledWith(ID, "hide", "Spam", "netid2");
    expect(cfg.forget).not.toHaveBeenCalled();
    expect((await decide({ decision: "approve", reason: "Fine" }, "good", "00000000-0000-4000-8000-000000000000")).status).toBe(404);
  });

  it("the decision route refuses no sign-in, a non-contributor, a viewer, a bad decision or reason, and too many", async () => {
    const t = await team();
    expect((await t.decide({ decision: "hide", reason: "x" }, null)).status).toBe(401);
    expect((await t.decide({ decision: "hide", reason: "x" }, "bad")).status).toBe(401);
    expect((await t.decide({ decision: "ban", reason: "x" })).status).toBe(400);
    expect((await t.decide({ decision: "hide", reason: "   " })).status).toBe(400);
    expect((await t.decide({ decision: "hide" })).status).toBe(400);
    expect((await t.decide({ decision: "hide", reason: "x".repeat(501) })).status).toBe(400);
    expect(t.cfg.decide).not.toHaveBeenCalled();
    const other = await team({ who: { id: "u2", email: "someone@illinois.edu" } });
    expect((await other.decide({ decision: "hide", reason: "x" })).status).toBe(403);
    const viewer = await team({ role: "viewer" });
    const v = await viewer.decide({ decision: "hide", reason: "x" });
    expect(v.status).toBe(403);
    expect(await message(v)).toMatch(/viewer/);
    expect(other.cfg.decide).not.toHaveBeenCalled();
    expect(viewer.cfg.decide).not.toHaveBeenCalled();
    const busy = await team();
    busy.cfg.decideLimit.mockReturnValue(false);
    const r = await busy.decide({ decision: "hide", reason: "x" });
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("3600");
    expect(busy.cfg.decide).not.toHaveBeenCalled();
  });

  it("POST /v1/team/reviews/{id}/facts decides on syllabus facts with the contributor's handle (#529)", async () => {
    const { cfg, facts } = await team();
    const res = await facts({ decision: "approve", reason: "  Matches the posted syllabus  " });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ result: "approved" });
    expect(cfg.decideFacts).toHaveBeenCalledWith(ID, "approve", "Matches the posted syllabus", "netid2");
    expect((await facts({ decision: "reject", reason: "x" }, "good", "00000000-0000-4000-8000-000000000000")).status).toBe(404);
  });

  it("POST /v1/team/syllabus-mode sets how new facts are approved, for a maintainer or an owner only (#563)", async () => {
    const t = await team();
    const res = await t.mode({ mode: "manual" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ mode: "manual" });
    expect(t.cfg.setFactsMode).toHaveBeenCalledExactlyOnceWith("manual", "netid2");
    expect((await t.mode({ mode: "manual" }, null)).status).toBe(401);
    expect((await t.mode({ mode: "off" })).status).toBe(400);
    const viewer = await team({ role: "viewer" });
    expect((await viewer.mode({ mode: "auto" })).status).toBe(403);
    expect(viewer.cfg.setFactsMode).not.toHaveBeenCalled();
    t.cfg.decideLimit.mockReturnValue(false);
    expect((await t.mode({ mode: "auto" })).status).toBe(429);
    expect(t.cfg.setFactsMode).toHaveBeenCalledTimes(1);
  });

  it("the facts route refuses no sign-in, a viewer, a bad decision or reason, and too many", async () => {
    const t = await team();
    expect((await t.facts({ decision: "approve", reason: "x" }, null)).status).toBe(401);
    expect((await t.facts({ decision: "hide", reason: "x" })).status).toBe(400);
    expect((await t.facts({ decision: "reject", reason: " " })).status).toBe(400);
    expect(t.cfg.decideFacts).not.toHaveBeenCalled();
    const viewer = await team({ role: "viewer" });
    expect((await viewer.facts({ decision: "approve", reason: "x" })).status).toBe(403);
    expect(viewer.cfg.decideFacts).not.toHaveBeenCalled();
    const busy = await team();
    busy.cfg.decideLimit.mockReturnValue(false);
    expect((await busy.facts({ decision: "approve", reason: "x" })).status).toBe(429);
    expect(busy.cfg.decideFacts).not.toHaveBeenCalled();
  });

  it("refuses no sign-in, an expired one and anyone who isn't a contributor, without reading the database", async () => {
    const t = await team();
    expect((await t.get(null)).status).toBe(401);
    expect((await t.get("bad")).status).toBe(401);
    const other = await team({ who: { id: "u2", email: "someone@illinois.edu" } });
    const res = await other.get();
    expect(res.status).toBe(403);
    expect(await message(res)).toMatch(/contributors/);
    expect(other.cfg.team).not.toHaveBeenCalled();
    expect(other.cfg.forget).not.toHaveBeenCalled();
  });

  it("answers 503 when the database can't be read or the page isn't set up", async () => {
    expect((await (await team({ fails: true })).get()).status).toBe(503);
    expect((await (await team({ on: false })).get()).status).toBe(503);
    expect((await (await team({ list: false })).get()).status).toBe(503);
  });

  it("GET /v1/team/access says whether the sign-in is a contributor's, without reading the database (#464)", async () => {
    const t = await team();
    expect((await t.get(null, "/v1/team/access")).status).toBe(401);
    expect((await t.get("bad", "/v1/team/access")).status).toBe(401);
    const yes = await t.get("good", "/v1/team/access");
    expect(yes.status).toBe(200);
    expect(yes.headers.get("Cache-Control")).toBe("no-store");
    expect(await yes.json()).toEqual({ contributor: true });
    const other = await team({ who: { id: "u2", email: "someone@illinois.edu" } });
    expect(await (await other.get("good", "/v1/team/access")).json()).toEqual({ contributor: false });
    const none = await team({ list: false });
    expect(await (await none.get("good", "/v1/team/access")).json()).toEqual({ contributor: false });
    const gmail = await team({ who: { id: "u3", email: "someone@gmail.com" } });
    expect((await gmail.get("good", "/v1/team/access")).status).toBe(403);
    expect(gmail.cfg.forget).toHaveBeenCalledWith("u3");
    expect(t.cfg.team).not.toHaveBeenCalled();
  });

  it("contributorFor compares the keyed HMAC of the trimmed, lower-case address with the list (D149.2)", async () => {
    const h = await contributorHash("k", "a@illinois.edu");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    // keyed: the plain SHA-256 a guesser could compute isn't it, and another key gives another hash
    expect(h).not.toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(await contributorHash("other", "a@illinois.edu")).not.toBe(h);
    const c = { key: "k", list: [{ hash: h, handle: "a", role: "maintainer" }] };
    expect(await contributorFor(c, " A@Illinois.edu ")).toEqual(c.list[0]);
    expect(await contributorFor(c, "b@illinois.edu")).toBeNull();
    expect(await contributorFor(undefined, "a@illinois.edu")).toBeNull();
    expect(await contributorFor({ key: "", list: c.list }, "a@illinois.edu")).toBeNull();
  });

  it("parseContributors reads the CONTRIBUTORS secret, and nothing that isn't the right shape", () => {
    const one = { hash: "a".repeat(64), handle: "x", role: "maintainer" };
    expect(parseContributors(JSON.stringify([one]))).toEqual([one]);
    for (const bad of [undefined, "", "nope", "{}", JSON.stringify([{ ...one, hash: "abc" }]), JSON.stringify([{ hash: one.hash }])]) expect(parseContributors(bad)).toBeNull();
  });

  it("supabaseReviews.team: the queue, decisions and health for a maintainer; only counts and health for a viewer", async () => {
    const calls: string[] = [];
    const bodies: Record<string, unknown> = {};
    const fetcher = vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push(`${init.method ?? "GET"} ${url.replace("https://x.supabase.co/rest/v1/", "")}`);
      const fn = url.split("/rpc/")[1];
      if (fn) bodies[fn] = JSON.parse(String(init.body));
      if (fn === "reported_reviews") return new Response(JSON.stringify([QUEUED]));
      if (fn === "recent_decisions") return new Response(JSON.stringify([DECIDED]));
      if (fn === "unchecked_report_count") return new Response("4");
      if (fn === "nightly_starts") return new Response(JSON.stringify([START]));
      if (fn === "old_sign_in_count") return new Response("1");
      if (fn === "waiting_syllabus_facts") return new Response(JSON.stringify([FACTS]));
      if (fn === "waiting_syllabus_count") return new Response("2");
      if (fn === "syllabus_auto") return new Response("false");
      if (fn === "shown_syllabus_facts") return new Response(JSON.stringify([FACTS]));
      return new Response(JSON.stringify([{ reviews: 3 }, { reviews: 2 }]));
    });
    const s = supabaseReviews("https://x.supabase.co", "k", fetcher as unknown as typeof fetch);
    expect(await s.team(true)).toEqual({ approved: 5, courses: 2, waiting: 1, queue: [QUEUED], decisions: [DECIDED], starts: [START], old_sign_ins: 1, facts: [FACTS], facts_waiting: 2, facts_mode: "manual", facts_shown: [FACTS] });
    expect(calls.sort()).toEqual([
      "GET course_review_summaries?select=reviews",
      "POST rpc/nightly_starts",
      "POST rpc/old_sign_in_count",
      "POST rpc/recent_decisions",
      "POST rpc/reported_reviews",
      "POST rpc/shown_syllabus_facts",
      "POST rpc/syllabus_auto",
      "POST rpc/waiting_syllabus_count",
      "POST rpc/waiting_syllabus_facts",
    ]);
    expect(bodies.recent_decisions).toEqual({ n: 50 });
    calls.length = 0;
    expect(await s.team(false)).toEqual({ approved: 5, courses: 2, waiting: 4, queue: [], decisions: [], starts: [START], old_sign_ins: 1, facts: [], facts_waiting: 2, facts_mode: "manual", facts_shown: [] });
    // a viewer's answer never reads the queue, which holds the reviews' text
    expect(calls).not.toContain("POST rpc/reported_reviews");
    expect(calls).not.toContain("POST rpc/recent_decisions");
    expect(calls).not.toContain("POST rpc/waiting_syllabus_facts");
    expect(calls).not.toContain("POST rpc/shown_syllabus_facts");
  });

  it("supabaseReviews.decideFacts calls decide_syllabus and accepts only its answers (#529)", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify("rejected")));
    const s = supabaseReviews("https://x.supabase.co", "k", fetcher as unknown as typeof fetch);
    expect(await s.decideFacts(ID, "reject", "Made up", "netid2")).toBe("rejected");
    expect(fetcher).toHaveBeenCalledWith("https://x.supabase.co/rest/v1/rpc/decide_syllabus", expect.objectContaining({ body: JSON.stringify({ review_id: ID, decision: "reject", reason: "Made up", moderator: "netid2" }) }));
    const odd = supabaseReviews("https://x.supabase.co", "k", (async () => new Response(JSON.stringify("hidden"))) as unknown as typeof fetch);
    await expect(odd.decideFacts(ID, "reject", "x", "netid2")).rejects.toThrow();
  });

  it("supabaseReviews.setFactsMode calls set_syllabus_auto (#563)", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify("manual")));
    const s = supabaseReviews("https://x.supabase.co", "k", fetcher as unknown as typeof fetch);
    expect(await s.setFactsMode("manual", "netid2")).toBe("manual");
    expect(fetcher).toHaveBeenCalledWith("https://x.supabase.co/rest/v1/rpc/set_syllabus_auto", expect.objectContaining({ body: JSON.stringify({ auto: false, moderator: "netid2" }) }));
  });

  it("supabaseReviews.decide calls decide_review and accepts only its answers", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify("hidden")));
    const s = supabaseReviews("https://x.supabase.co", "k", fetcher as unknown as typeof fetch);
    expect(await s.decide(ID, "hide", "Spam", "netid2")).toBe("hidden");
    expect(fetcher).toHaveBeenCalledWith("https://x.supabase.co/rest/v1/rpc/decide_review", expect.objectContaining({ body: JSON.stringify({ review_id: ID, decision: "hide", reason: "Spam", moderator: "netid2" }) }));
    const odd = supabaseReviews("https://x.supabase.co", "k", (async () => new Response(JSON.stringify("maybe"))) as unknown as typeof fetch);
    await expect(odd.decide(ID, "hide", "Spam", "netid2")).rejects.toThrow();
  });
});

describe("GET /v1/reviews/waiting (#476)", () => {
  const api = (waiting?: () => Promise<number>) =>
    createApi(() => dataSource(DATA), { reviews: { store: vi.fn(), report: vi.fn(), student: vi.fn(), forget: vi.fn(), mine: vi.fn(), adopt: vi.fn(), deleteMine: vi.fn(), hashKey: KEY, waiting } });
  const get = (a: ReturnType<typeof api>) => a.fetch(new Request("https://api.test/v1/reviews/waiting"));

  it("answers only the number, with no sign-in", async () => {
    const res = await get(api(async () => 2));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ waiting: 2 });
  });

  it("answers 503 when the database can't be reached or reviews aren't set up", async () => {
    expect((await get(api(async () => Promise.reject(new Error("down"))))).status).toBe(503);
    expect((await get(api())).status).toBe(503);
  });

  it("supabaseReviews.waiting calls unchecked_report_count with the service key", async () => {
    const calls: string[] = [];
    const fetcher = vi.fn(async (url: string, init: RequestInit = {}) => (calls.push(`${init.method} ${url}`), new Response("3")));
    expect(await supabaseReviews("https://x.supabase.co", "k", fetcher as unknown as typeof fetch).waiting()).toBe(3);
    expect(calls).toEqual(["POST https://x.supabase.co/rest/v1/rpc/unchecked_report_count"]);
    const bad = vi.fn(async () => new Response('"x"'));
    await expect(supabaseReviews("https://x.supabase.co", "k", bad as unknown as typeof fetch).waiting()).rejects.toThrow();
  });
});

describe("the review helpers", () => {
  it("hashes the address in lower case with HMAC-SHA256", async () => {
    const h = await reviewerHash(KEY, "a@illinois.edu");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await reviewerHash(KEY, " A@Illinois.EDU ")).toBe(h);
    expect(await reviewerHash("other", "a@illinois.edu")).not.toBe(h);
  });

  it("fromIllinoisTenant: only Microsoft sign-ins from the university's directory count; Google ones always pass", () => {
    const azure = (identity_data: unknown) => ({ identities: [{ provider: "azure", identity_data }] });
    expect(fromIllinoisTenant(azure({ custom_claims: { tid: ILLINOIS_TENANT } }))).toBe(true);
    expect(fromIllinoisTenant(azure({ iss: `https://login.microsoftonline.com/${ILLINOIS_TENANT}/v2.0` }))).toBe(true);
    expect(fromIllinoisTenant(azure({ iss: "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0" }))).toBe(false);
    expect(fromIllinoisTenant(azure({ iss: `https://login.microsoftonline.com/${ILLINOIS_TENANT}x/v2.0` }))).toBe(false);
    expect(fromIllinoisTenant(azure({}))).toBe(false);
    expect(fromIllinoisTenant({ identities: [{ provider: "google", identity_data: {} }] })).toBe(true);
    expect(fromIllinoisTenant({})).toBe(true);
  });

  it("checkReview and reportReason", () => {
    const c = checkReview({});
    expect(c.ok).toBe(false);
    expect(reportReason({ reason: "Names a student or TA" })).toBe("Names a student or TA");
    expect(reportReason({ reason: "x" })).toBeNull();
    expect(reportReason(null)).toBeNull();
  });

  it("supabaseReviews reads, rehashes and deletes a student's rows through mine, adopt_mine and delete_mine", async () => {
    const bodies: [string, unknown][] = [];
    const fetcher = vi.fn(async (url: string, init: RequestInit = {}) => {
      bodies.push([url.replace(/^.*\/rpc\//, ""), JSON.parse(String(init.body))]);
      if (url.endsWith("/rpc/mine")) return new Response(JSON.stringify({ reviews: [], reports: [], deletions: [], legacy: [], columns: { reviews: ["id"], review_reports: ["id"], review_deletions: ["id"] } }));
      return new Response("2");
    });
    const s = supabaseReviews("https://x.supabase.co", "sb_secret_x", fetcher as unknown as typeof fetch);
    const who = { owners: ["a".repeat(64)], legacy: "c".repeat(64) };
    expect((await s.mine(who)).columns.reviews).toEqual(["id"]);
    expect(await s.adopt({ ...who, today: "d".repeat(64) }, [{ kind: "review", id: ID, hash: "e".repeat(64) }])).toBe(2);
    expect(await s.deleteMine(who, null)).toBe(2);
    expect(bodies).toEqual([
      ["mine", who],
      ["adopt_mine", { today: "d".repeat(64), ...who, items: [{ kind: "review", id: ID, hash: "e".repeat(64) }] }],
      ["delete_mine", { ...who, one: null }],
    ]);
  });

  it("supabaseReviews calls the RPCs and the Auth API with the service key", async () => {
    const calls: [string, RequestInit][] = [];
    const fetcher = vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push([url, init]);
      if (url.endsWith("/rpc/post_review")) return new Response(JSON.stringify("posted"));
      if (url.endsWith("/rpc/report_review_by")) return new Response(JSON.stringify("hidden"));
      if (url.endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: "u1", email: "a@illinois.edu", email_confirmed_at: "2026-12-01" }));
      return new Response("{}", { status: 200 });
    });
    const s = supabaseReviews("https://x.supabase.co/", "eyJ.legacy.jwt", fetcher as unknown as typeof fetch);
    const keys = { today: "d".repeat(64), owners: ["e".repeat(64)], legacy: "f".repeat(64) };
    expect(await s.store({ ...review(), reviewer: "a".repeat(64), ...keys })).toBe("posted");
    expect(await s.report(ID, "Spam or fake", { reporter: "b".repeat(64), ...keys })).toBe("hidden");
    expect(await s.student("tok")).toEqual({ id: "u1", email: "a@illinois.edu" });
    await s.forget("u1");
    expect(calls.map(([u, i]) => `${i.method ?? "GET"} ${u}`)).toEqual([
      "POST https://x.supabase.co/rest/v1/rpc/post_review",
      "POST https://x.supabase.co/rest/v1/rpc/report_review_by",
      "GET https://x.supabase.co/auth/v1/user",
      "DELETE https://x.supabase.co/auth/v1/admin/users/u1",
    ]);
    expect(calls[0][1].headers).toMatchObject({ apikey: "eyJ.legacy.jwt", Authorization: "Bearer eyJ.legacy.jwt" });
    expect(calls[2][1].headers).toMatchObject({ Authorization: "Bearer tok" });
    expect(JSON.parse(calls[1][1].body as string)).toEqual({ review_id: ID, reason: "Spam or fake", reporter: "b".repeat(64), ...keys });
  });

  it("supabaseReviews: a bad token is no student, an unconfirmed address isn't either, and errors throw", async () => {
    const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
    expect(await supabaseReviews("https://x", "k", answer(401, {})).student("t")).toBeNull();
    // a Microsoft sign-in from another directory, even with an @illinois.edu address, isn't a student (#390, D108.4)
    const azure = (identity_data: unknown) => ({ id: "u", email: "a@illinois.edu", email_confirmed_at: "2026-12-01", identities: [{ provider: "azure", identity_data }] });
    expect(await supabaseReviews("https://x", "k", answer(200, azure({ custom_claims: { tid: "11111111-1111-1111-1111-111111111111" } }))).student("t")).toBeNull();
    expect(await supabaseReviews("https://x", "k", answer(200, azure({ custom_claims: { tid: ILLINOIS_TENANT } }))).student("t")).toEqual({ id: "u", email: "a@illinois.edu" });
    expect(await supabaseReviews("https://x", "k", answer(200, { id: "u", email: "a@illinois.edu" })).student("t")).toBeNull();
    await expect(supabaseReviews("https://x", "k", answer(500, {})).store({ ...review(), reviewer: "a".repeat(64), today: "d".repeat(64), owners: [], legacy: "f".repeat(64) })).rejects.toThrow(/500/);
    await expect(supabaseReviews("https://x", "k", answer(200, "approved")).store({ ...review(), reviewer: "a".repeat(64), today: "d".repeat(64), owners: [], legacy: "f".repeat(64) })).rejects.toThrow(/unexpected/);
  });

  it("serviceKeyFrom prefers the legacy key, else the default secret key", () => {
    expect(serviceKeyFrom("eyJ.a.b", '{"default":"sb_secret_x"}')).toBe("eyJ.a.b");
    expect(serviceKeyFrom(undefined, '{"default":"sb_secret_x"}')).toBe("sb_secret_x");
    expect(serviceKeyFrom(undefined, "not json")).toBeUndefined();
  });
});
