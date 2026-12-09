import { describe, expect, it } from "vitest";
import { CACHE_MS, checksState, getCached, GITHUB_CACHE_KEY, loadWork, MAIN_URL, pullsUrl, URGENT_URL, urgentIssues, waitingPrs } from "@/lib/work";

// The Work card on the contributors' page (#461, D154).
const SHA = "a".repeat(40);
const issue = (n: number, label: string, created: string, extra: Record<string, unknown> = {}) => ({
  number: n,
  title: `Issue ${n}`,
  html_url: `https://github.com/illini-scheduler/illini-scheduler/issues/${n}`,
  repository_url: "https://api.github.com/repos/illini-scheduler/illini-scheduler",
  labels: [{ name: "maintenance" }, { name: label }],
  created_at: created,
  ...extra,
});
const pr = (n: number, created: string, extra: Record<string, unknown> = {}) => ({
  number: n,
  title: `PR ${n}`,
  html_url: `https://github.com/illini-scheduler/data/pull/${n}`,
  draft: false,
  user: { login: "someone" },
  head: { sha: SHA },
  created_at: created,
  ...extra,
});
const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe("urgentIssues", () => {
  it("puts critical first, then the oldest, with the repository from the API address", () => {
    const got = urgentIssues({
      items: [
        issue(3, "priority: high", "2026-12-03T00:00:00Z"),
        issue(1, "priority: high", "2026-12-01T00:00:00Z", { repository_url: "https://api.github.com/repos/illini-scheduler/data", html_url: "https://github.com/illini-scheduler/data/issues/1" }),
        issue(9, "priority: critical", "2026-12-09T00:00:00Z"),
      ],
    });
    expect(got?.map((i) => `${i.repo} ${i.number} ${i.priority}`)).toEqual([
      "illini-scheduler/illini-scheduler 9 critical",
      "illini-scheduler/data 1 high",
      "illini-scheduler/illini-scheduler 3 high",
    ]);
  });
  it("leaves out pull requests, other priorities and links off github.com", () => {
    const got = urgentIssues({
      items: [
        issue(1, "priority: high", "2026-12-01T00:00:00Z", { pull_request: {} }),
        issue(2, "priority: low", "2026-12-01T00:00:00Z"),
        issue(3, "priority: high", "2026-12-01T00:00:00Z", { html_url: "javascript:alert(1)" }),
        issue(4, "priority: high", "2026-12-01T00:00:00Z", { html_url: "https://evil.example/issues/4" }),
      ],
    });
    expect(got).toEqual([]);
  });
  it("is null for an answer it doesn't know", () => {
    expect(urgentIssues({ message: "API rate limit exceeded" })).toBeNull();
    expect(urgentIssues(null)).toBeNull();
  });
});

describe("waitingPrs and checksState", () => {
  it("keeps open pull requests that aren't drafts, oldest first", () => {
    const got = waitingPrs("illini-scheduler/data", [pr(5, "2026-12-05T00:00:00Z"), pr(2, "2026-12-02T00:00:00Z"), pr(7, "2026-12-01T00:00:00Z", { draft: true }), pr(8, "2026-12-01T00:00:00Z", { head: { sha: "../x" } })]);
    expect(got?.map((p) => p.number)).toEqual([2, 5]);
    expect(got?.[0]).toMatchObject({ repo: "illini-scheduler/data", author: "someone", sha: SHA });
    expect(waitingPrs("illini-scheduler/data", { message: "Not Found" })).toBeNull();
  });
  it("reads a commit's check runs as one state", () => {
    const c = (...runs: [string, string | null][]) => ({ check_runs: runs.map(([status, conclusion]) => ({ status, conclusion })) });
    expect(checksState(c(["completed", "success"], ["completed", "skipped"]))).toBe("passed");
    expect(checksState(c(["completed", "success"], ["completed", "failure"]))).toBe("failed");
    expect(checksState(c(["in_progress", null], ["completed", "success"]))).toBe("running");
    expect(checksState(c(["in_progress", null], ["completed", "timed_out"]))).toBe("failed");
    expect(checksState(c())).toBe("none");
    expect(checksState(undefined)).toBeNull();
  });
});

describe("getCached", () => {
  const counting = (status: number, body: unknown = {}) => {
    const calls: string[] = [];
    const fetcher = (async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
    return { calls, fetcher };
  };
  it("keeps an answer for 10 minutes, then asks again", async () => {
    const storage = memory();
    const { calls, fetcher } = counting(200, { n: 1 });
    expect(await getCached("https://api.github.com/x", { fetcher, storage, now: 0 })).toEqual({ ok: true, body: { n: 1 } });
    expect(await getCached("https://api.github.com/x", { fetcher, storage, now: CACHE_MS - 1 })).toEqual({ ok: true, body: { n: 1 } });
    expect(calls).toHaveLength(1);
    await getCached("https://api.github.com/x", { fetcher, storage, now: CACHE_MS });
    expect(calls).toHaveLength(2);
  });
  it("keeps every address under one key and drops old answers when it writes", async () => {
    const storage = memory();
    const { fetcher } = counting(200, { n: 1 });
    await getCached("https://api.github.com/a", { fetcher, storage, now: 0 });
    await getCached("https://api.github.com/b", { fetcher, storage, now: 1 });
    expect([...storage.m.keys()]).toEqual([GITHUB_CACHE_KEY]);
    expect(Object.keys(JSON.parse(storage.getItem(GITHUB_CACHE_KEY)!))).toEqual(["https://api.github.com/a", "https://api.github.com/b"]);
    await getCached("https://api.github.com/c", { fetcher, storage, now: CACHE_MS + 0.5 });
    expect(Object.keys(JSON.parse(storage.getItem(GITHUB_CACHE_KEY)!))).toEqual(["https://api.github.com/b", "https://api.github.com/c"]);
  });
  it("says GitHub refused for 403 and 429, keeps nothing, and asks again next time", async () => {
    const storage = memory();
    for (const status of [403, 429]) {
      const { calls, fetcher } = counting(status, { message: "API rate limit exceeded" });
      expect(await getCached("https://api.github.com/y", { fetcher, storage, now: 0 })).toEqual({ ok: false, refused: true });
      expect(await getCached("https://api.github.com/y", { fetcher, storage, now: 1 })).toEqual({ ok: false, refused: true });
      expect(calls).toHaveLength(2);
    }
    expect(storage.m.size).toBe(0);
  });
  it("tells a failure from a refusal, and reads past a broken entry", async () => {
    expect(await getCached("https://api.github.com/z", { fetcher: counting(500).fetcher })).toEqual({ ok: false, refused: false });
    expect(await getCached("https://api.github.com/z", { fetcher: (async () => Promise.reject(new Error("offline"))) as unknown as typeof fetch })).toEqual({ ok: false, refused: false });
    const storage = memory();
    storage.setItem(GITHUB_CACHE_KEY, "{not json");
    expect(await getCached("https://api.github.com/z", { fetcher: counting(200, [1]).fetcher, storage })).toEqual({ ok: true, body: [1] });
  });
});

describe("loadWork", () => {
  it("joins the search, both repositories' pull requests, their checks and CI on main", async () => {
    const answers: Record<string, unknown> = {
      [URGENT_URL]: { items: [issue(462, "priority: high", "2026-12-08T00:00:00Z")] },
      [MAIN_URL]: { workflow_runs: [{ status: "completed", conclusion: "failure", html_url: "https://github.com/x/runs/1", created_at: "2026-12-09T00:00:00Z", event: "push" }] },
      [pullsUrl("illini-scheduler/illini-scheduler")]: [pr(10, "2026-12-07T00:00:00Z", { html_url: "https://github.com/illini-scheduler/illini-scheduler/pull/10" })],
    };
    const fetcher = (async (url: string) => {
      if (url.includes("/check-runs")) return new Response(JSON.stringify({ check_runs: [{ status: "completed", conclusion: "success" }] }));
      if (url === pullsUrl("illini-scheduler/data")) return new Response("{}", { status: 403 });
      return new Response(JSON.stringify(answers[url] ?? {}), { status: answers[url] ? 200 : 404 });
    }) as unknown as typeof fetch;
    const w = await loadWork({ fetcher });
    expect(w.urgent?.map((i) => i.number)).toEqual([462]);
    expect(w.main?.state).toBe("failed");
    expect(w.prs?.map((p) => `${p.number} ${p.checks}`)).toEqual(["10 passed"]);
    expect(w.refused).toBe(true);
  });
  it("says what it couldn't read", async () => {
    const w = await loadWork({ fetcher: (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch });
    expect(w).toEqual({ urgent: null, prs: null, main: undefined, refused: false });
  });
});
