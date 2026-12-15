// Accounts: GET, PUT and DELETE /v1/me/saved (#153, #154, DECISIONS D154), and saved data in GET and DELETE /v1/me.
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { dataSource } from "../../mcp/src/data";
import { createApi } from "../src/index";
import { randomBytes } from "node:crypto";
import { accountHash, reviewerHash, type StoredSaved, type Student } from "../src/reviews";
import { fromBase64, MAX_SAVED_BYTES, packSaved, toBase64, unpackSaved, type Snapshot } from "../../web/lib/saved";

const DATA = path.join(import.meta.dirname, "..", "..", "mcp", "test", "fixtures", "data");
const KEY = "test-key";
const STUDENT: Student = { id: "user-1", email: "netid@illinois.edu" };
const PLANS = '{"active":"p1","plans":[{"id":"p1","name":"Plan A","cart":"CS124","prefs":null}]}';

function setup(who: Student | null = STUDENT) {
  // like private.saved_data: the packed bytes as base64, 50,000 bytes at most
  const table = new Map<string, { packed: string; updated_at: string }>();
  let n = 0;
  const saved = {
    read: vi.fn(async (account: string): Promise<StoredSaved> => {
      const row = table.get(account);
      return row ? { data: null, packed: row.packed, updated_at: row.updated_at, bytes: fromBase64(row.packed)!.length } : { data: null, packed: null, updated_at: null, bytes: 0 };
    }),
    save: vi.fn(async (account: string, packed: string) => {
      if (fromBase64(packed)!.length > MAX_SAVED_BYTES) return null;
      const updated_at = `2026-12-11T00:00:0${n++}Z`;
      table.set(account, { packed, updated_at });
      return updated_at;
    }),
    remove: vi.fn(async (account: string) => (table.delete(account) ? 1 : 0)),
  };
  const cfg = {
    store: vi.fn(),
    report: vi.fn(),
    student: vi.fn(async (token: string) => (token === "good" ? who : null)),
    forget: vi.fn(async () => {}),
    mine: vi.fn(async () => ({ reviews: [], reports: [], deletions: [], legacy: [], columns: { reviews: ["reviewer"], review_reports: ["reporter"], review_deletions: ["reviewer"] } })),
    adopt: vi.fn(async () => 0),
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
    expect(await (await call("GET", "/v1/me/saved")).json()).toEqual({ data: null, updated_at: null, bytes: 0 });
    const put = await call("PUT", "/v1/me/saved", { data: { "illini-scheduler:plans:v1": PLANS } });
    expect(put.status).toBe(200);
    expect(put.headers.get("Cache-Control")).toBe("no-store");
    const { updated_at, bytes } = (await put.json()) as { updated_at: string; bytes: number };
    const got = await call("GET", "/v1/me/saved");
    expect(await got.json()).toEqual({ data: { "illini-scheduler:plans:v1": PLANS }, updated_at, bytes });
    const account = await accountHash(KEY, STUDENT.email);
    expect([...table.keys()]).toEqual([account]);
    expect(account).toMatch(/^[0-9a-f]{64}$/);
    expect(account).not.toBe(await reviewerHash(KEY, STUDENT.email));
  });

  it("takes only the keys the site syncs, as strings", async () => {
    const { call, saved } = setup();
    expect((await call("PUT", "/v1/me/saved", { data: { "illini-scheduler:home:v1": "{}" } })).status).toBe(400);
    expect((await call("PUT", "/v1/me/saved", { data: { "illini-score-weights": { easiness: 2 } } })).status).toBe(400);
    expect((await call("PUT", "/v1/me/saved", { plans: PLANS })).status).toBe(400);
    expect((await call("PUT", "/v1/me/saved", "not json")).status).toBe(400);
    // packed, the keys are checked the same way once unpacked: where you live is refused
    const home = toBase64(await packSaved({ "illini-scheduler:home:v1": "{}" } as Snapshot));
    expect((await call("PUT", "/v1/me/saved", { packed: home })).status).toBe(400);
    expect(saved.save).not.toHaveBeenCalled();
  });

  it("stores the site's packed upload as sent, compressed, and reads it back unpacked (D154.6)", async () => {
    const { call, table } = setup();
    const data = { "illini-scheduler:plans:v1": PLANS.repeat(1), "illini-scheduler:cart:v1": "CS124,".repeat(2000) };
    const packed = toBase64(await packSaved(data));
    const put = await call("PUT", "/v1/me/saved", { packed });
    expect(put.status).toBe(200);
    expect([...table.values()][0].packed).toBe(packed);
    const got = (await (await call("GET", "/v1/me/saved")).json()) as { data: Snapshot; bytes: number };
    expect(got.data).toEqual(data);
    // 12 KB of plans take a few hundred bytes
    expect(got.bytes).toBeLessThan(1_000);
  });

  it("packs the old {data} body too, so a tab from before still saves", async () => {
    const { call, table } = setup();
    expect((await call("PUT", "/v1/me/saved", { data: { "illini-scheduler:plans:v1": PLANS } })).status).toBe(200);
    expect(await unpackSaved(fromBase64([...table.values()][0].packed)!)).toBe(JSON.stringify({ "illini-scheduler:plans:v1": PLANS }));
  });

  it("refuses more than 50 KB compressed, a body that unpacks past 500 KB, and what isn't gzip", async () => {
    const { call, saved } = setup();
    // random text doesn't compress: about 60 KB packed
    const noise = randomBytes(60_000).toString("hex");
    expect((await call("PUT", "/v1/me/saved", { packed: toBase64(await packSaved({ "illini-scheduler:cart:v1": noise })) })).status).toBe(413);
    expect((await call("PUT", "/v1/me/saved", { data: { "illini-scheduler:cart:v1": noise } })).status).toBe(413);
    // a "zip bomb": 600 KB of one letter packs to under 1 KB, and is refused once it unpacks past 500 KB
    const bomb = await packSaved({ "illini-scheduler:cart:v1": "x".repeat(600_000) });
    expect(bomb.length).toBeLessThan(MAX_SAVED_BYTES);
    expect((await call("PUT", "/v1/me/saved", { packed: toBase64(bomb) })).status).toBe(400);
    expect((await call("PUT", "/v1/me/saved", { packed: "bm90IGd6aXA=" })).status).toBe(400);
    expect((await call("PUT", "/v1/me/saved", { packed: "not base64!" })).status).toBe(400);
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
    expect(me.columns.saved_data).toEqual(["account", "data", "packed", "updated_at"]);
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

  it("answers 429 when the database counts more than 30 saves a minute for the account (D154.7)", async () => {
    const { call, saved } = setup();
    saved.save.mockResolvedValueOnce("too_many");
    const res = await call("PUT", "/v1/me/saved", { data: { "illini-scheduler:cart:v1": "CS124" } });
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("60");
  });
});
