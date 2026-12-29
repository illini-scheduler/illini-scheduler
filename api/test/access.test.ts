import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { dataSource } from "../../mcp/src/data";
import { createApi, ROUTE_ACCESS, type Access } from "../src/index";
import { contributorHash } from "../src/team";
import type { Student } from "../src/reviews";

// Who each route answers (#469, D149.5). Every route says its access in api/src/index.ts; this checks that every route
// that isn't public refuses no sign-in, an expired sign-in and another domain, and that /v1/team refuses a student who
// isn't a contributor. A new route fails here until it's in SAMPLES, so nobody adds one without deciding who it's for.
const DATA = path.join(import.meta.dirname, "..", "..", "mcp", "test", "fixtures", "data");
const ID = "6f1b8a52-58c4-4a07-9f43-1b0d5b8a2d11";
const REVIEW = {
  subject: "CS",
  number: "124",
  term: "2026-fa",
  professor: "challen|geoffrey",
  hours: 10,
  major: true,
  attendance: "required",
  difficulty: 3,
  again: true,
  quality: 4,
  tags: [],
  comment: "",
};

/** A request for each route, by its path's pattern: the path, and a body that passes every check before the sign-in's. */
const SAMPLES: Record<string, { path: string; body?: unknown; access: Access }> = {
  "GET ^\\/$": { path: "/", access: "public" },
  "GET ^\\/health$": { path: "/health", access: "public" },
  "GET ^\\/v1\\/openapi\\.json$": { path: "/v1/openapi.json", access: "public" },
  "GET ^\\/v1\\/terms$": { path: "/v1/terms", access: "public" },
  "GET ^\\/v1\\/courses$": { path: "/v1/courses?q=cs", access: "public" },
  "GET ^\\/v1\\/courses\\/([^/]+)\\/([^/]+)$": { path: "/v1/courses/CS/124", access: "public" },
  "GET ^\\/v1\\/geneds$": { path: "/v1/geneds?gened=HUM", access: "public" },
  "GET ^\\/v1\\/seats\\/([^/]+)\\/([^/]+)\\/([^/]+)$": { path: "/v1/seats/2026-fa/CS/124", access: "public" },
  "GET ^\\/v1\\/buildings$": { path: "/v1/buildings", access: "public" },
  "GET ^\\/v1\\/stops$": { path: "/v1/stops", access: "public" },
  "POST ^\\/v1\\/schedules$": { path: "/v1/schedules", body: { courses: ["CS 124"] }, access: "public" },
  "GET ^\\/v1\\/reviews\\/waiting$": { path: "/v1/reviews/waiting", access: "public" },
  "POST ^\\/v1\\/reviews$": { path: "/v1/reviews", body: REVIEW, access: "student" },
  "POST ^\\/v1\\/reviews\\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\\/report$": { path: `/v1/reviews/${ID}/report`, body: { reason: "Spam or fake" }, access: "student" },
  "GET ^\\/v1\\/me$": { path: "/v1/me", access: "student" },
  "DELETE ^\\/v1\\/me$": { path: "/v1/me", access: "student" },
  "DELETE ^\\/v1\\/me\\/reviews\\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$": { path: `/v1/me/reviews/${ID}`, access: "student" },
  "GET ^\\/v1\\/me\\/saved$": { path: "/v1/me/saved", access: "student" },
  "PUT ^\\/v1\\/me\\/saved$": { path: "/v1/me/saved", body: { data: {} }, access: "student" },
  "DELETE ^\\/v1\\/me\\/saved$": { path: "/v1/me/saved", access: "student" },
  "POST ^\\/v1\\/me\\/signout$": { path: "/v1/me/signout", access: "public" },
  "GET ^\\/v1\\/team\\/access$": { path: "/v1/team/access", access: "student" },
  "GET ^\\/v1\\/team$": { path: "/v1/team", access: "contributor" },
  "POST ^\\/v1\\/team\\/reviews\\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\\/decision$": { path: `/v1/team/reviews/${ID}/decision`, body: { decision: "approve", reason: "Fine" }, access: "contributor" },
  "POST ^\\/v1\\/team\\/reviews\\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\\/facts$": { path: `/v1/team/reviews/${ID}/facts`, body: { decision: "approve", reason: "Fine" }, access: "contributor" },
  "POST ^\\/v1\\/team\\/syllabus-mode$": { path: "/v1/team/syllabus-mode", body: { mode: "manual" }, access: "contributor" },
  "POST ^\\/mcp$": { path: "/mcp", body: { jsonrpc: "2.0", id: 1, method: "tools/list" }, access: "public" },
};

const key = (r: (typeof ROUTE_ACCESS)[number]) => `${r.method} ${r.path.source}`;

async function setup(who: Student | null) {
  const cfg = {
    store: vi.fn(async () => "posted" as const),
    report: vi.fn(async () => "reported" as const),
    student: vi.fn(async (token: string) => (token === "good" ? who : null)),
    forget: vi.fn(async () => {}),
    mine: vi.fn(async () => ({ reviews: [], reports: [], deletions: [], legacy: [], columns: { reviews: [], review_reports: [], review_deletions: [] } })),
    adopt: vi.fn(async () => 0),
    deleteMine: vi.fn(async () => 0),
    saved: { read: vi.fn(async () => ({ data: null, packed: null, updated_at: null, bytes: 0 })), save: vi.fn(async () => "2026-12-11T00:00:00Z"), remove: vi.fn(async () => 0) },
    team: vi.fn(async () => ({ approved: 0, courses: 0, waiting: 0, queue: [], decisions: [], starts: [], old_sign_ins: 0, facts: [], facts_waiting: 0, facts_mode: "auto" as const, facts_shown: [] })),
    decide: vi.fn(async () => "approved" as const),
    decideFacts: vi.fn(async () => "approved" as const),
    setFactsMode: vi.fn(async () => "manual" as const),
    hashKey: "k",
    contributors: { key: "ck", list: [{ hash: await contributorHash("ck", "boss@illinois.edu"), handle: "boss", role: "maintainer" }] },
  };
  const api = createApi(() => dataSource(DATA), { reviews: cfg });
  const call = (r: (typeof ROUTE_ACCESS)[number], token: string | null) => {
    const s = SAMPLES[key(r)];
    const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
    if (token) headers.Authorization = `Bearer ${token}`;
    return api.fetch(new Request(`https://api.test${s.path}`, { method: r.method, headers, body: s.body === undefined ? undefined : JSON.stringify(s.body) }));
  };
  return { cfg, call };
}

describe("who each route answers (#469)", () => {
  it("every route is listed here, with the access it says it has", () => {
    for (const r of ROUTE_ACCESS) {
      expect(SAMPLES[key(r)], `${key(r)} needs a sample request in access.test.ts`).toBeDefined();
      expect(r.access, key(r)).toBe(SAMPLES[key(r)].access);
    }
    expect(ROUTE_ACCESS.length).toBe(Object.keys(SAMPLES).length);
  });

  const guarded = ROUTE_ACCESS.filter((r) => r.access !== "public");
  it.each(guarded.map((r) => [key(r), r] as const))("%s refuses no sign-in, an expired one and another domain", async (_, r) => {
    const student = await setup({ id: "u1", email: "netid@illinois.edu" });
    expect((await student.call(r, null)).status).toBe(401);
    expect((await student.call(r, "expired")).status).toBe(401);
    const other = await setup({ id: "u2", email: "someone@gmail.com" });
    expect((await other.call(r, "good")).status).toBe(403);
    expect(other.cfg.store).not.toHaveBeenCalled();
    expect(other.cfg.report).not.toHaveBeenCalled();
    expect(other.cfg.mine).not.toHaveBeenCalled();
    expect(other.cfg.deleteMine).not.toHaveBeenCalled();
    expect(other.cfg.saved.read).not.toHaveBeenCalled();
    expect(other.cfg.saved.save).not.toHaveBeenCalled();
    expect(other.cfg.saved.remove).not.toHaveBeenCalled();
    expect(other.cfg.team).not.toHaveBeenCalled();
    expect(other.cfg.decide).not.toHaveBeenCalled();
  });

  it.each(ROUTE_ACCESS.filter((r) => r.access === "contributor").map((r) => [key(r), r] as const))("%s refuses a student who isn't a contributor, and answers one who is", async (_, r) => {
    const student = await setup({ id: "u1", email: "netid@illinois.edu" });
    expect((await student.call(r, "good")).status).toBe(403);
    expect(student.cfg.team).not.toHaveBeenCalled();
    expect(student.cfg.decide).not.toHaveBeenCalled();
    expect(student.cfg.setFactsMode).not.toHaveBeenCalled();
    const boss = await setup({ id: "u3", email: "Boss@illinois.edu" });
    expect((await boss.call(r, "good")).status).toBe(200);
  });
});
