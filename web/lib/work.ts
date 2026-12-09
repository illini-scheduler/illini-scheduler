// The Work card on the contributors' page (#461): what waits on someone, read from GitHub's public API in the
// contributor's browser. Unsigned requests get 60 an hour per address, so each answer is kept in sessionStorage for
// 10 minutes (DECISIONS D154).
import { GITHUB_HOSTS, safeHref } from "./format";
import { lastRun, type LastRun } from "./team";

const API = "https://api.github.com";
export const REPOS = ["illini-scheduler/illini-scheduler", "illini-scheduler/data"] as const;
export const CACHE_MS = 10 * 60 * 1000;
/** One sessionStorage key holds every answer, by address; it's on the privacy page (lib/privacy.ts). */
export const GITHUB_CACHE_KEY = "illini-scheduler:github:v1";

/** Open `priority: critical` and `priority: high` issues in both repositories, oldest first (search API, 10 a minute). */
export const URGENT_URL = `${API}/search/issues?${new URLSearchParams({
  q: `${REPOS.map((r) => `repo:${r}`).join(" ")} is:issue is:open label:"priority: critical","priority: high"`,
  sort: "created",
  order: "asc",
  per_page: "50",
})}`;
export const pullsUrl = (repo: string) => `${API}/repos/${repo}/pulls?state=open&sort=created&direction=asc&per_page=50`;
export const checksUrl = (repo: string, sha: string) => `${API}/repos/${repo}/commits/${sha}/check-runs?per_page=100`;
/** The newest CI run on `main`. */
export const MAIN_URL = `${API}/repos/illini-scheduler/illini-scheduler/actions/workflows/ci.yml/runs?branch=main&per_page=1`;

/** A GitHub answer: its body, or whether GitHub refused (403 or 429, the rate limit) rather than failed. */
export type Got = { ok: true; body: unknown } | { ok: false; refused: boolean };
type Store = Pick<Storage, "getItem" | "setItem">;
type Kept = Record<string, { at: number; body: unknown }>;

/** This tab's sessionStorage, or null where there is none. */
export function tabStorage(): Store | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

const fresh = (at: unknown, now: number) => typeof at === "number" && now - at >= 0 && now - at < CACHE_MS;

function readKept(storage: Store | null): Kept {
  try {
    const kept = JSON.parse(storage?.getItem(GITHUB_CACHE_KEY) ?? "{}") as unknown;
    return kept && typeof kept === "object" && !Array.isArray(kept) ? (kept as Kept) : {};
  } catch {
    return {}; // a broken entry is read again
  }
}

/** GET a GitHub API address, from sessionStorage when it was read in the last 10 minutes. Only answers that worked are kept. */
export async function getCached(url: string, opts: { fetcher?: typeof fetch; storage?: Store | null; now?: number } = {}): Promise<Got> {
  const { fetcher = fetch, storage = null, now = Date.now() } = opts;
  const hit = readKept(storage)[url];
  if (hit && fresh(hit.at, now)) return { ok: true, body: hit.body };
  let res: Response;
  try {
    res = await fetcher(url, { headers: { Accept: "application/vnd.github+json" } });
  } catch {
    return { ok: false, refused: false };
  }
  if (!res.ok) return { ok: false, refused: res.status === 403 || res.status === 429 };
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { ok: false, refused: false };
  }
  try {
    // read again: other requests may have written since; old answers are dropped
    const kept = Object.fromEntries(Object.entries(readKept(storage)).filter(([, v]) => fresh(v?.at, now)));
    storage?.setItem(GITHUB_CACHE_KEY, JSON.stringify({ ...kept, [url]: { at: now, body } }));
  } catch {
    // storage full or off: the answer still shows
  }
  return { ok: true, body };
}

export type UrgentIssue = { repo: string; number: number; title: string; url: string; priority: "critical" | "high"; opened: string };

/** The search API's answer as urgent issues, critical first, then oldest first; null for an answer it doesn't know. */
export function urgentIssues(body: unknown): UrgentIssue[] | null {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return null;
  const out: UrgentIssue[] = [];
  for (const i of items as Record<string, unknown>[]) {
    if (i.pull_request || typeof i.html_url !== "string" || !safeHref(i.html_url, GITHUB_HOSTS)) continue;
    const labels = Array.isArray(i.labels) ? (i.labels as { name?: unknown }[]).map((l) => l?.name) : [];
    const priority = labels.includes("priority: critical") ? "critical" : labels.includes("priority: high") ? "high" : null;
    const repo = /\/repos\/([^/]+\/[^/]+)$/.exec(String(i.repository_url ?? ""))?.[1];
    if (!priority || !repo || typeof i.number !== "number") continue;
    out.push({ repo, number: i.number, title: String(i.title ?? ""), url: i.html_url, priority, opened: String(i.created_at ?? "") });
  }
  return out.sort((a, b) => (a.priority === b.priority ? a.opened.localeCompare(b.opened) : a.priority === "critical" ? -1 : 1));
}

export type WaitingPr = { repo: string; number: number; title: string; url: string; opened: string; author: string; sha: string };

/** A repository's open pull requests that aren't drafts, oldest first; null for an answer it doesn't know. */
export function waitingPrs(repo: string, body: unknown): WaitingPr[] | null {
  if (!Array.isArray(body)) return null;
  const out: WaitingPr[] = [];
  for (const p of body as Record<string, unknown>[]) {
    const sha = (p.head as { sha?: unknown } | undefined)?.sha;
    if (p.draft || typeof p.html_url !== "string" || !safeHref(p.html_url, GITHUB_HOSTS) || typeof p.number !== "number") continue;
    if (typeof sha !== "string" || !/^[0-9a-f]{40}$/.test(sha)) continue;
    const author = (p.user as { login?: unknown } | undefined)?.login;
    out.push({ repo, number: p.number, title: String(p.title ?? ""), url: p.html_url, opened: String(p.created_at ?? ""), author: typeof author === "string" ? author : "", sha });
  }
  return out.sort((a, b) => a.opened.localeCompare(b.opened));
}

export type Checks = "passed" | "failed" | "running" | "none";
const FAILED = new Set(["failure", "timed_out", "action_required", "startup_failure"]);

/** A commit's check runs as one state: failed if any failed, running if any hasn't finished, none with no checks. */
export function checksState(body: unknown): Checks | null {
  const runs = (body as { check_runs?: unknown } | null)?.check_runs;
  if (!Array.isArray(runs)) return null;
  if (runs.length === 0) return "none";
  const r = runs as { status?: unknown; conclusion?: unknown }[];
  if (r.some((c) => FAILED.has(String(c.conclusion)))) return "failed";
  if (r.some((c) => c.status !== "completed")) return "running";
  return "passed";
}

/** What the Work card shows. Each part is null when GitHub couldn't be read. */
export type Work = { urgent: UrgentIssue[] | null; prs: (WaitingPr & { checks: Checks | null })[] | null; main: LastRun | undefined; refused: boolean };

/** Everything the Work card shows: one search, one list per repository, one check list per pull request and CI on `main`. */
export async function loadWork(opts: { fetcher?: typeof fetch; storage?: Store | null; now?: number } = {}): Promise<Work> {
  opts = { storage: tabStorage(), ...opts };
  let refused = false;
  const get = async (url: string) => {
    const g = await getCached(url, opts);
    if (!g.ok && g.refused) refused = true;
    return g.ok ? g.body : undefined;
  };
  const [urgentBody, mainBody, ...pullBodies] = await Promise.all([get(URGENT_URL), get(MAIN_URL), ...REPOS.map((r) => get(pullsUrl(r)))]);
  const lists = REPOS.map((r, i) => (pullBodies[i] === undefined ? null : waitingPrs(r, pullBodies[i])));
  let prs: Work["prs"] = null;
  if (lists.some((l) => l !== null)) {
    const open = lists.flatMap((l) => l ?? []).sort((a, b) => a.opened.localeCompare(b.opened));
    prs = await Promise.all(open.map(async (p) => ({ ...p, checks: checksState(await get(checksUrl(p.repo, p.sha))) })));
  }
  return {
    urgent: urgentBody === undefined ? null : urgentIssues(urgentBody),
    prs,
    main: mainBody === undefined ? undefined : lastRun(mainBody),
    refused,
  };
}
