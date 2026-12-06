import { describe, expect, it } from "vitest";
import { addressHash, CONTRIBUTOR_HASHES, isContributor, lastRun, WORKFLOWS } from "@/lib/team";
import { PLAN_MENU, NAV } from "@/lib/nav";

// The contributors' page (D127) and the header's Plan menu (D127.1).
describe("contributors", () => {
  it("hashes the trimmed, lower-case address with SHA-256", async () => {
    expect(await addressHash(" A@Illinois.EDU ")).toBe(await addressHash("a@illinois.edu"));
    expect(await addressHash("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("knows a listed address and no other, and lists only hashes, never addresses", async () => {
    const list = [await addressHash("netid@illinois.edu")];
    expect(await isContributor("NetID@illinois.edu", list)).toBe(true);
    expect(await isContributor("other@illinois.edu", list)).toBe(false);
    expect(CONTRIBUTOR_HASHES.length).toBeGreaterThan(0);
    for (const h of CONTRIBUTOR_HASHES) expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(new Set(CONTRIBUTOR_HASHES).size).toBe(CONTRIBUTOR_HASHES.length);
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
