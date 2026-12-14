import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  apiCheck,
  authCheck,
  canModerate,
  checksOf,
  GITHUB_CACHE_KEY,
  GITHUB_CACHE_MS,
  githubJson,
  lastRun,
  nightlyCheck,
  roleOf,
  signals,
  signInCheck,
  span,
  teamAccess,
  urgentIssues,
  waitingPulls,
  WORKFLOWS,
  type NightlyStart,
  type QueuedReview,
} from "@/lib/team";
import { PLAN_MENU, NAV } from "@/lib/nav";

// The contributors' page (D127) and the header's Plan menu (D127.1).
describe("contributors (D149.2)", () => {
  it("asks the API whether the sign-in is a contributor's, and says no when it can't tell", async () => {
    const asked: string[] = [];
    const answer = (status: number, body: unknown) => (async (url: string, init: RequestInit) => {
      asked.push(`${url} ${(init.headers as Record<string, string>).Authorization}`);
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
    expect(await teamAccess("t1", answer(200, { contributor: true }))).toBe(true);
    expect(asked[0]).toMatch(/\/v1\/team\/access Bearer t1$/);
    expect(await teamAccess("t1", answer(200, { contributor: false }))).toBe(false);
    expect(await teamAccess("t1", answer(401, { error: {} }))).toBe(false);
    expect(await teamAccess("t1", (async () => Promise.reject(new Error("offline"))) as unknown as typeof fetch)).toBe(false);
  });

  it("keeps no list of contributors in the site's code (#464)", () => {
    const src = readFileSync(path.join(import.meta.dirname, "..", "..", "lib", "team.ts"), "utf8");
    expect(src).not.toMatch(/[0-9a-f]{64}/);
  });
});

describe("lastRun", () => {
  const run = (r: Record<string, unknown>) => ({ workflow_runs: [{ html_url: "https://github.com/x/runs/1", created_at: "2026-12-05T10:00:00Z", event: "schedule", ...r }] });
  it("reads GitHub's newest run as passed, failed, running or other", () => {
    expect(lastRun(run({ status: "completed", conclusion: "success" }))).toEqual({ state: "passed", at: "2026-12-05T10:00:00Z", url: "https://github.com/x/runs/1", event: "schedule" });
    expect(lastRun(run({ status: "completed", conclusion: "failure" }))?.state).toBe("failed");
    expect(lastRun(run({ status: "in_progress", conclusion: null }))?.state).toBe("running");
    expect(lastRun(run({ status: "completed", conclusion: "cancelled" }))?.state).toBe("other");
    expect(lastRun(run({ status: "completed", conclusion: "success", run_started_at: "2026-12-05T10:05:00Z" }))?.at).toBe("2026-12-05T10:05:00Z");
  });
  it("is null with no runs or an answer it doesn't know", () => {
    expect(lastRun({ workflow_runs: [] })).toBeNull();
    expect(lastRun(null)).toBeNull();
    expect(lastRun({ message: "API rate limit exceeded" })).toBeNull();
  });
  it("names each workflow once", () => {
    expect(new Set(WORKFLOWS.map((w) => `${w.repo}/${w.file}`)).size).toBe(WORKFLOWS.length);
  });
});

describe("the Plan menu", () => {
  it("holds the degree checklist, the four-year plan (#526) and the schedule builder, all main pages", () => {
    expect(PLAN_MENU.hrefs).toEqual(["/degree/", "/plan/", "/schedule/"]);
    for (const h of PLAN_MENU.hrefs) expect(NAV.some((n) => n.href === h)).toBe(true);
  });
});

describe("contributors' page: roles, signals and health (#458, #459, #460)", () => {
  const H = 3_600_000;
  const NOW = Date.parse("2026-12-08T12:00:00Z");
  const q = (first: string, last: string, reports: number): QueuedReview => ({
    id: "x", subject: "CS", number: "124", term: "2026-fa", professor: null, comment: "", tags: [], status: "approved",
    status_reason: null, reasons: [], reports, first_reported: first, last_reported: last,
  });
  const start = (hoursAgo: number, status: number | null, outcome: NightlyStart["outcome"] = "started"): NightlyStart => ({
    started_at: new Date(NOW - hoursAgo * H).toISOString(), repo: "illini-scheduler/data", workflow: "nightly.yml", outcome, status,
  });

  it("roles: owner, maintainer and viewer; moderator is a maintainer; anything else is a viewer", () => {
    expect(roleOf("owner")).toBe("owner");
    expect(roleOf(" Maintainer ")).toBe("maintainer");
    expect(roleOf("moderator")).toBe("maintainer");
    expect(roleOf("admin")).toBe("viewer");
    expect(roleOf(undefined)).toBe("viewer");
    expect(canModerate("owner") && canModerate("maintainer") && !canModerate("viewer")).toBe(true);
  });

  it("signals: how long a review waited, and 2 or more reports within an hour", () => {
    expect(signals(q("2026-12-08T09:00:00Z", "2026-12-08T09:40:00Z", 3), NOW)).toEqual({ waitedMs: 3 * H, burst: true });
    expect(signals(q("2026-12-08T09:00:00Z", "2026-12-08T10:01:00Z", 3), NOW).burst).toBe(false);
    expect(signals(q("2026-12-08T09:00:00Z", "2026-12-08T09:00:00Z", 1), NOW).burst).toBe(false);
    expect(span(12 * 60_000)).toBe("12 minutes");
    expect(span(60_000)).toBe("1 minute");
    expect(span(5 * H)).toBe("5 hours");
    expect(span(72 * H)).toBe("3 days");
  });

  it("the nightly starter is green only with a 204 in the last 26 hours", () => {
    expect(nightlyCheck([start(25, 204)], NOW).state).toBe("ok");
    expect(nightlyCheck([start(27, 204)], NOW).state).toBe("bad");
    expect(nightlyCheck([start(1, 401), start(20, 204)], NOW).state).toBe("ok");
    expect(nightlyCheck([start(1, 401)], NOW).text).toMatch(/401/);
    expect(nightlyCheck([start(1, null, "no_token")], NOW).text).toMatch(/github_actions_token/);
    expect(nightlyCheck([start(1, 0)], NOW).text).toMatch(/the request failed/);
    expect(nightlyCheck([], NOW).state).toBe("bad");
  });

  it("sign-in cleanup is green at 0 old sign-ins; Auth is red when email, phone or anonymous sign-in is on", () => {
    expect(signInCheck(0).state).toBe("ok");
    expect(signInCheck(2)).toEqual({ state: "bad", text: "2 sign-ins are older than 2 hours" });
    expect(authCheck({ external: { google: true, azure: true, email: false, phone: false, anonymous_users: false } }).state).toBe("ok");
    expect(authCheck({ external: { email: true } })).toEqual({ state: "bad", text: "email sign-in is on" });
    expect(authCheck({ external: { phone: true } }).state).toBe("bad");
    expect(authCheck({ external: { anonymous_users: true, email: true } }).text).toBe("email, anonymous sign-in are on");
    expect(authCheck(null).state).toBe("unknown");
    expect(apiCheck("0.25.1", "0.25.1").state).toBe("ok");
    expect(apiCheck("0.25.0", "0.25.1")).toEqual({ state: "bad", text: "The API is 0.25.0, the site is 0.25.1" });
  });
});

describe("contributors' page: the Work card (#461)", () => {
  it("parses issues (no pull requests), pull requests (no drafts, oldest first) and check runs", () => {
    const issues = [
      { number: 1, title: "Down", html_url: "https://github.com/illini-scheduler/data/issues/1", created_at: "2026-12-01T00:00:00Z" },
      { number: 2, title: "A PR", html_url: "https://github.com/illini-scheduler/data/pull/2", pull_request: {} },
      { number: 3, title: "Bad link", html_url: "javascript:alert(1)" },
    ];
    expect(urgentIssues("illini-scheduler/data", "priority: high", issues)).toEqual([
      { repo: "illini-scheduler/data", number: 1, title: "Down", url: "https://github.com/illini-scheduler/data/issues/1", created_at: "2026-12-01T00:00:00Z", priority: "priority: high" },
    ]);
    expect(urgentIssues("r", "p", { message: "rate limited" })).toEqual([]);
    const pulls = [
      { number: 5, title: "New", html_url: "https://github.com/a/b/pull/5", created_at: "2026-12-05T00:00:00Z", draft: false, head: { sha: "s5" } },
      { number: 4, title: "Old", html_url: "https://github.com/a/b/pull/4", created_at: "2026-12-04T00:00:00Z", draft: false, head: { sha: "s4" } },
      { number: 6, title: "Draft", html_url: "https://github.com/a/b/pull/6", created_at: "2026-12-01T00:00:00Z", draft: true },
    ];
    expect(waitingPulls("a/b", pulls).map((p) => [p.number, p.sha])).toEqual([[4, "s4"], [5, "s5"]]);
    expect(checksOf({ check_runs: [{ status: "completed", conclusion: "success" }, { status: "completed", conclusion: "failure" }] })).toBe("failed");
    expect(checksOf({ check_runs: [{ status: "completed", conclusion: "success" }, { status: "in_progress", conclusion: null }] })).toBe("running");
    expect(checksOf({ check_runs: [{ status: "completed", conclusion: "skipped" }, { status: "completed", conclusion: "success" }] })).toBe("passed");
    expect(checksOf({ check_runs: [] })).toBe("none");
  });

  it("keeps each GitHub answer 10 minutes in sessionStorage, and doesn't keep a refusal", async () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    let calls = 0;
    const ok = (async () => {
      calls++;
      return new Response(JSON.stringify([1]));
    }) as unknown as typeof fetch;
    expect(await githubJson("https://api.github.com/x", ok, store, 0)).toEqual({ ok: true, body: [1] });
    expect(await githubJson("https://api.github.com/x", ok, store, GITHUB_CACHE_MS - 1)).toEqual({ ok: true, body: [1] });
    expect(calls).toBe(1);
    await githubJson("https://api.github.com/x", ok, store, GITHUB_CACHE_MS);
    expect(calls).toBe(2);
    const refused = (async () => new Response("{}", { status: 403 })) as unknown as typeof fetch;
    expect(await githubJson("https://api.github.com/y", refused, store, 0)).toEqual({ ok: false, refused: true });
    expect(Object.keys(JSON.parse(kept.get(GITHUB_CACHE_KEY)!))).toEqual(["https://api.github.com/x"]);
    const down = (async () => new Response("", { status: 500 })) as unknown as typeof fetch;
    expect(await githubJson("https://api.github.com/z", down, store, 0)).toEqual({ ok: false, refused: false });
  });
});
