import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { lastRun, teamAccess, WORKFLOWS } from "@/lib/team";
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
  it("holds the degree checklist and the schedule builder, both main pages", () => {
    expect(PLAN_MENU.hrefs).toEqual(["/degree/", "/schedule/"]);
    for (const h of PLAN_MENU.hrefs) expect(NAV.some((n) => n.href === h)).toBe(true);
  });
});
