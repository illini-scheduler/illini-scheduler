import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { dataSource } from "../../mcp/src/data";
import { createApi } from "../src/index";
import { memoryLimiter } from "../src/limit";
import { checkReview, reviewerHash, serviceKeyFrom, supabaseStore, type ReviewStore, type StoreResult } from "../src/reviews";
import type { ReviewPost } from "../../web/lib/reviews";

// POST /v1/reviews (#132) on the MCP server's test data: CS 124 is taught by challen|geoffrey and lewis|colleen.
const DATA = path.join(import.meta.dirname, "..", "..", "mcp", "test", "fixtures", "data");
const ID = "a".repeat(64);
const KEY = "test-key";
const review = (p: Partial<ReviewPost> = {}): ReviewPost => ({
  subject: "CS",
  number: "124",
  term: "2026-fa",
  professor: "challen|geoffrey",
  hours: 10,
  major: true,
  attendance: "required",
  difficulty: 3,
  again: true,
  tags: ["Clear lectures", "Hard exams"],
  comment: "  Weekly quizzes keep you on track.  ",
  reviewer: ID,
  ...p,
});

function setup(answer: StoreResult | Error = "posted", limit?: (k: string) => boolean) {
  const saved: ReviewPost[] = [];
  const store: ReviewStore = vi.fn(async (row: ReviewPost) => {
    if (answer instanceof Error) throw answer;
    saved.push(row);
    return answer;
  });
  const api = createApi(() => dataSource(DATA), { reviews: { store, hashKey: KEY, limit } });
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    api.fetch(new Request("https://api.test/v1/reviews", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));
  return { saved, store, post };
}
const message = async (res: Response) => ((await res.json()) as { error: { message: string } }).error.message;

describe("POST /v1/reviews", () => {
  it("saves a complete review as pending, with the reviewer ID hashed and the comment trimmed", async () => {
    const { saved, post } = setup();
    const res = await post(review());
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ status: "pending" });
    expect(saved).toHaveLength(1);
    expect(saved[0].reviewer).toBe(await reviewerHash(KEY, ID));
    expect(saved[0].reviewer).not.toBe(ID);
    expect(saved[0].comment).toBe("Weekly quizzes keep you on track.");
    expect(saved[0].professor).toBe("challen|geoffrey");
  });

  it("keeps only the fields the database has", async () => {
    const { saved, post } = setup();
    await post({ ...review(), email: "someone@illinois.edu", status: "approved" });
    expect(Object.keys(saved[0]).sort()).toEqual(["again", "attendance", "comment", "difficulty", "hours", "major", "number", "professor", "reviewer", "subject", "tags", "term"]);
  });

  it("takes a review that names no professor", async () => {
    const { saved, post } = setup();
    expect((await post(review({ professor: null }))).status).toBe(201);
    expect(saved[0].professor).toBeNull();
  });

  it.each([
    [{ hours: 41 }, /hours a week/],
    [{ difficulty: 6 }, /difficulty/],
    [{ attendance: "sometimes" }, /attendance/],
    [{ tags: ["Mean"] }, /listed tags/],
    [{ comment: "x".repeat(1001) }, /comment/],
    [{ term: "fall 2026" }, /term/],
    [{ reviewer: "someone@illinois.edu" }, /reviewer ID/],
    [{ subject: "cs" }, /course/],
  ])("refuses %o", async (bad, why) => {
    const { store, post } = setup();
    const res = await post(review(bad as Partial<ReviewPost>));
    expect(res.status).toBe(400);
    expect(await message(res)).toMatch(why);
    expect(store).not.toHaveBeenCalled();
  });

  it("refuses a course that isn't in the data, or a professor who isn't listed for it", async () => {
    const { store, post } = setup();
    expect(await message(await post(review({ subject: "ZZZ", number: "999", professor: null })))).toMatch(/isn't in the course data/);
    expect(await message(await post(review({ professor: "nobody|here" })))).toMatch(/isn't listed for CS 124/);
    expect(store).not.toHaveBeenCalled();
  });

  it("refuses a body that isn't JSON", async () => {
    const { post } = setup();
    expect((await post("{not json")).status).toBe(400);
  });

  it("says 409 when this browser already reviewed the course for that term", async () => {
    const { post } = setup("duplicate");
    const res = await post(review());
    expect(res.status).toBe(409);
    expect(await message(res)).toMatch(/already posted a review of CS 124/);
  });

  it("says 429 past the database's daily limit and the address's hourly one", async () => {
    expect((await setup("too_many").post(review())).status).toBe(429);
    const { post } = setup("posted", memoryLimiter(1, 3_600_000));
    const at = { "CF-Connecting-IP": "203.0.113.9" };
    expect((await post(review(), at)).status).toBe(201);
    const res = await post(review({ term: "2026-sp" }), at);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("3600");
  });

  it("says 503 when the database can't be reached, and logs nothing about the review", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await setup(new Error("down")).post(review());
    expect(res.status).toBe(503);
    expect(log.mock.calls.flat().join(" ")).not.toMatch(/quizzes|challen|CS|aaaa/);
    log.mockRestore();
  });

  it("says 503 when posting isn't set up", async () => {
    const api = createApi(() => dataSource(DATA));
    const res = await api.fetch(new Request("https://api.test/v1/reviews", { method: "POST", body: JSON.stringify(review()) }));
    expect(res.status).toBe(503);
  });
});

describe("the review helpers", () => {
  it("hashes with HMAC-SHA256 in hex, so the same ID and key always give the same reviewer", async () => {
    const h = await reviewerHash(KEY, ID);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await reviewerHash(KEY, ID)).toBe(h);
    expect(await reviewerHash("other-key", ID)).not.toBe(h);
  });

  it("checkReview names everything that's missing", () => {
    const c = checkReview({});
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.message).toMatch(/^Add the course/);
  });

  it("supabaseStore calls post_review with the service key and reads its answer", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify("posted"), { status: 200 }));
    const store = supabaseStore("https://x.supabase.co/", "eyJ.legacy.jwt", fetcher as unknown as typeof fetch);
    expect(await store(review())).toBe("posted");
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://x.supabase.co/rest/v1/rpc/post_review");
    expect(init.headers).toMatchObject({ apikey: "eyJ.legacy.jwt", Authorization: "Bearer eyJ.legacy.jwt" });
    expect(JSON.parse(init.body as string)).toEqual({ review: review() });
  });

  it("supabaseStore sends a new secret key only as apikey, and throws on an error or an odd answer", async () => {
    const ok = vi.fn(async () => new Response(JSON.stringify("duplicate")));
    expect(await supabaseStore("https://x.supabase.co", "sb_secret_abc", ok as unknown as typeof fetch)(review())).toBe("duplicate");
    expect((ok.mock.calls[0] as unknown as [string, RequestInit])[1].headers).not.toHaveProperty("Authorization");
    const down = vi.fn(async () => new Response("{}", { status: 500 }));
    await expect(supabaseStore("https://x.supabase.co", "k", down as unknown as typeof fetch)(review())).rejects.toThrow(/500/);
    const odd = vi.fn(async () => new Response(JSON.stringify("approved")));
    await expect(supabaseStore("https://x.supabase.co", "k", odd as unknown as typeof fetch)(review())).rejects.toThrow(/unexpected/);
  });

  it("serviceKeyFrom prefers the legacy key, else the default secret key", () => {
    expect(serviceKeyFrom("eyJ.a.b", '{"default":"sb_secret_x"}')).toBe("eyJ.a.b");
    expect(serviceKeyFrom(undefined, '{"default":"sb_secret_x"}')).toBe("sb_secret_x");
    expect(serviceKeyFrom(undefined, undefined)).toBeUndefined();
    expect(serviceKeyFrom(undefined, "not json")).toBeUndefined();
  });
});
