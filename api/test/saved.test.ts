// Accounts: GET, PUT and DELETE /v1/me/saved (#153, #154, DECISIONS D154), and saved data in GET and DELETE /v1/me.
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { dataSource } from "../../mcp/src/data";
import { createApi } from "../src/index";
import { accountHash, reviewerHash, type Student } from "../src/reviews";
import { MAX_SAVED_BYTES, type SavedAnswer, type Snapshot } from "../../web/lib/saved";

const DATA = path.join(import.meta.dirname, "..", "..", "mcp", "test", "fixtures", "data");
const KEY = "test-key";
const STUDENT: Student = { id: "user-1", email: "netid@illinois.edu" };
const PLANS = '{"active":"p1","plans":[{"id":"p1","name":"Plan A","cart":"CS124","prefs":null}]}';

function setup(who: Student | null = STUDENT) {
  const table = new Map<string, { data: Snapshot; updated_at: string }>();
  let n = 0;
  const saved = {
    read: vi.fn(async (account: string): Promise<SavedAnswer> => table.get(account) ?? { data: null, updated_at: null }),
    save: vi.fn(async (account: string, data: Snapshot) => {
      const updated_at = `2026-12-11T00:00:0${n++}Z`;
      table.set(account, { data, updated_at });
      return updated_at;
    }),
    remove: vi.fn(async (account: string) => (table.delete(account) ? 1 : 0)),
  };
  const cfg = {
    store: vi.fn(),
    report: vi.fn(),
    student: vi.fn(async (token: string) => (token === "good" ? who : null)),
    forget: vi.fn(async () => {}),
    mine: vi.fn(async () => ({ reviews: [], reports: [], deletions: [], columns: { reviews: ["reviewer"], review_reports: ["reporter"], review_deletions: ["reviewer"] } })),
    deleteMine: vi.fn(async () => 0),
    hashKey: KEY,
    saved,
  };
  const api = createApi(() => dataSource(DATA), { reviews: cfg });
  const call = (method: string, p: string, body?: unknown, token: string | null = "good") =>
    api.fetch(
      new Request(`https://api.test${p}`, {
        method,
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
        body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      }),
    );
  return { call, table, saved };
}

describe("an account's saved data (#153)", () => {
  it("is empty at first, then reads back what was saved, under a hash that isn't the reviewer's", async () => {
    const { call, table } = setup();
    expect(await (await call("GET", "/v1/me/saved")).json()).toEqual({ data: null, updated_at: null });
    const put = await call("PUT", "/v1/me/saved", { data: { "illini-scheduler:plans:v1": PLANS } });
    expect(put.status).toBe(200);
    expect(put.headers.get("Cache-Control")).toBe("no-store");
    const { updated_at } = (await put.json()) as { updated_at: string };
    const got = await call("GET", "/v1/me/saved");
    expect(await got.json()).toEqual({ data: { "illini-scheduler:plans:v1": PLANS }, updated_at });
    const account = await accountHash(KEY, STUDENT.email);
    expect([...table.keys()]).toEqual([account]);
    expect(account).toMatch(/^[0-9a-f]{64}$/);
    expect(account).not.toBe(await reviewerHash(KEY, STUDENT.email));
  });

  it("takes only the keys the site syncs, as strings, up to 100 KB", async () => {
    const { call, saved } = setup();
    expect((await call("PUT", "/v1/me/saved", { data: { "illini-scheduler:home:v1": "{}" } })).status).toBe(400);
    expect((await call("PUT", "/v1/me/saved", { data: { "illini-score-weights": { easiness: 2 } } })).status).toBe(400);
    expect((await call("PUT", "/v1/me/saved", { plans: PLANS })).status).toBe(400);
    expect((await call("PUT", "/v1/me/saved", "not json")).status).toBe(400);
    expect((await call("PUT", "/v1/me/saved", { data: { "illini-scheduler:plans:v1": "x".repeat(MAX_SAVED_BYTES) } })).status).toBe(400);
    expect([413, 400]).toContain((await call("PUT", "/v1/me/saved", { data: { "illini-scheduler:plans:v1": "x".repeat(MAX_SAVED_BYTES * 2) } })).status);
    expect(saved.save).not.toHaveBeenCalled();
  });

  it("needs an Illinois sign-in", async () => {
    const { call, saved } = setup();
    expect((await call("GET", "/v1/me/saved", undefined, null)).status).toBe(401);
    expect((await call("PUT", "/v1/me/saved", { data: {} }, "expired")).status).toBe(401);
    expect((await setup({ id: "u9", email: "x@gmail.com" }).call("GET", "/v1/me/saved")).status).toBe(403);
    expect(saved.read).not.toHaveBeenCalled();
  });

  it("is in Your data, and deleting it, or everything, leaves no row (#154)", async () => {
    const { call, table } = setup();
    await call("PUT", "/v1/me/saved", { data: { "illini-scheduler:plans:v1": PLANS } });
    const me = (await (await call("GET", "/v1/me")).json()) as { saved: { data: Snapshot; account: string } | null; columns: Record<string, string[]> };
    expect(me.saved?.data).toEqual({ "illini-scheduler:plans:v1": PLANS });
    expect(me.columns.saved_data).toEqual(["account", "data", "updated_at"]);
    expect(await (await call("DELETE", "/v1/me/saved")).json()).toEqual({ deleted: 1 });
    expect(table.size).toBe(0);
    await call("PUT", "/v1/me/saved", { data: {} });
    expect(await (await call("DELETE", "/v1/me")).json()).toEqual({ deleted: 1 });
    expect(table.size).toBe(0);
    expect(((await (await call("GET", "/v1/me")).json()) as { saved: unknown }).saved).toBeNull();
  });

  it("answers CORS preflights for PUT", async () => {
    const { call } = setup();
    const res = await call("OPTIONS", "/v1/me/saved", undefined, null);
    expect(res.headers.get("Access-Control-Allow-Methods")).toContain("PUT");
  });
});
