// The contributors' page (/contributors/, DECISIONS D127, D149.2): what GET /v1/team answers. Who is a contributor is
// a function secret in the API (api/src/team.ts), never in this repository or the site's code: the header asks
// GET /v1/team/access whether to show the page's link, and GET /v1/team checks the sign-in itself.
import { API_URL } from "./backend";
import { GITHUB_HOSTS, safeHref } from "./format";
import type { SyllabusFacts } from "./syllabus";

/** What GET /v1/team/access answers for a signed-in Illinois student. */
export type TeamAccess = { contributor: boolean };

/** Whether this sign-in is a contributor's; false when it isn't, or the API can't say. */
export async function teamAccess(token: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetcher(`${API_URL}/v1/team/access`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!res.ok) return false;
    return ((await res.json()) as Partial<TeamAccess>).contributor === true;
  } catch {
    return false;
  }
}

/** A review waiting in the maintainers' queue, as public.reported_reviews answers it: never who wrote or reported it. */
export type QueuedReview = {
  id: string;
  subject: string;
  number: string;
  term: string;
  professor: string | null;
  comment: string;
  tags: string[];
  status: string;
  status_reason: string | null;
  reasons: string[];
  reports: number;
  first_reported: string;
  /** when the last waiting report came (#457) */
  last_reported?: string;
};

/**
 * Who may do what on the contributors' page (#460, D152.3). An owner sees everything, including the Supabase links; a
 * maintainer also decides on reported reviews; a viewer sees the status, the data, the workflows and the review counts,
 * but never a review's text. The API enforces it: a viewer's answer has no queue and no decisions.
 */
const ROLES = ["owner", "maintainer", "viewer"] as const;
export type Role = (typeof ROLES)[number];
/** The role a CONTRIBUTORS entry names; anything else is a viewer, the least. "moderator" is a maintainer. */
export function roleOf(role: unknown): Role {
  const r = typeof role === "string" ? role.trim().toLowerCase() : "";
  if (r === "moderator") return "maintainer";
  return (ROLES as readonly string[]).includes(r) ? (r as Role) : "viewer";
}
/** Whether this role may read reviews' text and decide on them. */
export const canModerate = (role: Role) => role === "owner" || role === "maintainer";

/** A decision on a reported review, as public.recent_decisions answers it: never a comment, a review id or a hash. */
export type Decision = {
  subject: string;
  number: string;
  term: string;
  /** approve_facts and reject_facts are decisions on a review's syllabus facts (#529) */
  decision: "approve" | "hide" | "delete" | "approve_facts" | "reject_facts";
  reason: string;
  moderator: string;
  reports: number;
  decided_at: string;
};
export const DECISIONS = ["approve", "hide", "delete"] as const;

/** A review's syllabus facts waiting for a contributor (#529, D162.3), as public.waiting_syllabus_facts answers it. */
export type WaitingFacts = { id: string; subject: string; number: string; term: string; professor: string | null; ta: boolean; syllabus: SyllabusFacts; posted_at: string };
/** Whether new syllabus facts show at once or wait for a contributor (#563, D185). */
export const FACTS_MODES = ["auto", "manual"] as const;
export type FactsMode = (typeof FACTS_MODES)[number];
export const FACTS_DECISIONS = ["approve", "reject"] as const;
/** What POST /v1/team/reviews/{id}/facts answers. */
export type FactsResult = { result: "approved" | "rejected" };

/** One time the database started a workflow, as public.nightly_starts answers it. */
export type NightlyStart = { started_at: string; repo: string; workflow: string; outcome: "started" | "no_token"; status: number | null };

/** What GET /v1/team answers. */
export type TeamOverview = {
  email: string;
  /** the contributor's handle and role, from the API's list */
  handle: string;
  role: Role;
  /** the API's own version (mcp/package.json) */
  version: string;
  /** a viewer's queue and decisions are empty: the API sends them only to a maintainer or an owner */
  reviews: { approved: number; courses: number; waiting: number; queue: QueuedReview[]; decisions: Decision[]; facts_waiting?: number; facts?: WaitingFacts[]; facts_mode?: FactsMode; facts_shown?: WaitingFacts[] };
  health: { starts: NightlyStart[]; old_sign_ins: number };
};

/** What POST /v1/team/reviews/{id}/decision answers. */
export type DecisionResult = { result: "approved" | "hidden" | "deleted" };

/** A queued review's signals (#457): how long it has waited, and whether 2 or more reports came within an hour. */
export function signals(q: QueuedReview, now = Date.now()): { waitedMs: number; burst: boolean } {
  const first = Date.parse(q.first_reported);
  const last = Date.parse(q.last_reported ?? q.first_reported);
  return { waitedMs: Number.isNaN(first) ? 0 : Math.max(0, now - first), burst: q.reports >= 2 && !Number.isNaN(last) && last - first <= 3_600_000 };
}

/** "3 days", "5 hours", "12 minutes" */
export function span(ms: number): string {
  const m = Math.floor(ms / 60_000);
  const [n, unit] = m >= 2880 ? [Math.floor(m / 1440), "day"] : m >= 120 ? [Math.floor(m / 60), "hour"] : [m, "minute"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

/** One line of the Health card: red or green (or unknown while it can't be read), and what to say. */
export type Check = { state: "ok" | "bad" | "unknown"; text: string; at?: string };

/** The nightly starter worked if GitHub answered 204 to a start in the last 26 hours (#459). */
export function nightlyCheck(starts: NightlyStart[], now = Date.now()): Check {
  const ok = starts.find((s) => s.status === 204 && now - Date.parse(s.started_at) <= 26 * 3_600_000);
  if (ok) return { state: "ok", text: `GitHub started ${ok.workflow}`, at: ok.started_at };
  const last = starts[0];
  if (!last) return { state: "bad", text: "The database hasn't started a workflow in the last 26 hours" };
  if (last.outcome === "no_token") return { state: "bad", text: "Vault has no github_actions_token, so nothing was started" };
  if (last.status === null) return { state: "bad", text: `No 204 in the last 26 hours; GitHub's answer to ${last.workflow} isn't known yet` };
  return { state: "bad", text: `No 204 in the last 26 hours; GitHub answered ${last.status || "nothing (the request failed)"} to ${last.workflow}` };
}

/** The hourly cleanup works when no sign-in is older than 2 hours. */
export const signInCheck = (old: number): Check =>
  old === 0 ? { state: "ok", text: "No sign-in is older than 2 hours" } : { state: "bad", text: `${old} ${old === 1 ? "sign-in is" : "sign-ins are"} older than 2 hours` };

/** Supabase Auth's public settings (GET /auth/v1/settings): only Google and Microsoft sign-in may be on (#463). */
export function authCheck(settings: unknown): Check {
  const ext = (settings as { external?: Record<string, unknown> } | null)?.external;
  if (!ext || typeof ext !== "object") return { state: "unknown", text: "Auth settings couldn't be read" };
  const on = (["email", "phone", "anonymous_users"] as const).filter((k) => ext[k] === true);
  return on.length
    ? { state: "bad", text: `${on.map((k) => (k === "anonymous_users" ? "anonymous" : k)).join(", ")} sign-in ${on.length === 1 ? "is" : "are"} on` }
    : { state: "ok", text: "Only Google and Microsoft sign-in are on" };
}

/** The API answers, and runs the version the site was built with. */
export const apiCheck = (api: string, site: string): Check =>
  api === site ? { state: "ok", text: `The API and the site are both ${site}` } : { state: "bad", text: `The API is ${api}, the site is ${site}` };

/** The workflows the page shows the last run of, read from GitHub's public API in the contributor's browser. */
export const WORKFLOWS: { repo: string; file: string; name: string; about: string }[] = [
  { repo: "illini-scheduler/data", file: "nightly.yml", name: "Nightly data", about: "Reads Course Explorer and the other sources, then publishes site-data" },
  { repo: "illini-scheduler/illini-scheduler", file: "pages.yml", name: "Deploy", about: "Builds the site with the latest data and deploys it" },
  { repo: "illini-scheduler/illini-scheduler", file: "ci.yml", name: "CI", about: "Tests on every push and pull request" },
  { repo: "illini-scheduler/illini-scheduler", file: "api.yml", name: "API", about: "Tests the API and deploys it to Supabase" },
  { repo: "illini-scheduler/illini-scheduler", file: "database.yml", name: "Database", about: "Applies migrations to Supabase" },
  { repo: "illini-scheduler/illini-scheduler", file: "status.yml", name: "Status", about: "Checks the site every 30 minutes and writes status.json" },
  { repo: "illini-scheduler/illini-scheduler", file: "review-checks.yml", name: "Review checks", about: "Counts reviews waiting in the queue" },
];

/** A workflow's last run, as the page shows it. */
export type LastRun = { state: "passed" | "failed" | "running" | "other"; at: string; url: string; event: string } | null;

/** GitHub's newest run of a workflow (GET /repos/{repo}/actions/workflows/{file}/runs?per_page=1) as a LastRun. */
export function lastRun(body: unknown): LastRun {
  const r = (body as { workflow_runs?: Record<string, unknown>[] } | null)?.workflow_runs?.[0];
  if (!r || typeof r.html_url !== "string" || !safeHref(r.html_url, GITHUB_HOSTS)) return null;
  const state = r.status !== "completed" ? "running" : r.conclusion === "success" ? "passed" : r.conclusion === "failure" ? "failed" : "other";
  return { state, at: String(r.run_started_at ?? r.created_at ?? ""), url: r.html_url, event: String(r.event ?? "") };
}

/** The data repository's latest export, before the site deploys it. */
export const SITE_DATA_META = "https://raw.githubusercontent.com/illini-scheduler/data/site-data/meta.json";

// The Work card (#461): what waits on someone, from GitHub's public API in the contributor's browser. Unsigned
// requests get 60 an hour per address, so each answer is kept in sessionStorage for 10 minutes.
export const REPOS = ["illini-scheduler/illini-scheduler", "illini-scheduler/data"] as const;
export const URGENT = ["priority: critical", "priority: high"] as const;
export const GITHUB_CACHE_MS = 600_000;
/** Where the answers are kept, all under one key, for this tab only (the privacy page lists it). */
export const GITHUB_CACHE_KEY = "illini-scheduler:github-cache:v1";
/** The tab's sessionStorage, or null where there is none. */
export const tabStore = (): Pick<Storage, "getItem" | "setItem"> | null => (typeof sessionStorage === "undefined" ? null : sessionStorage);

export type UrgentIssue = { repo: string; number: number; title: string; url: string; created_at: string; priority: string };
export type WaitingPull = { repo: string; number: number; title: string; url: string; created_at: string; sha: string };
export type Checks = "passed" | "failed" | "running" | "none";

/** GET /repos/{repo}/issues?labels=... as issues (pull requests left out), with their priority label. */
export function urgentIssues(repo: string, priority: string, body: unknown): UrgentIssue[] {
  if (!Array.isArray(body)) return [];
  return body
    .filter((i) => i && typeof i === "object" && !("pull_request" in i) && typeof i.number === "number" && typeof i.html_url === "string" && safeHref(i.html_url, GITHUB_HOSTS))
    .map((i) => ({ repo, number: i.number, title: String(i.title ?? ""), url: i.html_url, created_at: String(i.created_at ?? ""), priority }));
}

/** GET /repos/{repo}/pulls?state=open as the pull requests that aren't drafts, oldest first. */
export function waitingPulls(repo: string, body: unknown): WaitingPull[] {
  if (!Array.isArray(body)) return [];
  return body
    .filter((p) => p && typeof p === "object" && !p.draft && typeof p.number === "number" && typeof p.html_url === "string" && safeHref(p.html_url, GITHUB_HOSTS))
    .map((p) => ({ repo, number: p.number, title: String(p.title ?? ""), url: p.html_url, created_at: String(p.created_at ?? ""), sha: String(p.head?.sha ?? "") }))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** GET /repos/{repo}/commits/{sha}/check-runs as one state: failed if any failed, running if any runs, else passed. */
export function checksOf(body: unknown): Checks {
  const runs = (body as { check_runs?: { status?: string; conclusion?: string | null }[] } | null)?.check_runs;
  if (!Array.isArray(runs) || !runs.length) return "none";
  if (runs.some((r) => r.status === "completed" && ["failure", "timed_out", "cancelled", "action_required"].includes(String(r.conclusion)))) return "failed";
  if (runs.some((r) => r.status !== "completed")) return "running";
  return "passed";
}

/** A GitHub answer, or why there isn't one: `refused` when GitHub said no (most often the 60 an hour limit). */
export type GitHubAnswer = { ok: true; body: unknown } | { ok: false; refused: boolean };

type GitHubCache = Record<string, { at: number; body: unknown }>;
function readCache(store: Pick<Storage, "getItem"> | null): GitHubCache {
  try {
    const v = JSON.parse(store?.getItem(GITHUB_CACHE_KEY) ?? "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as GitHubCache) : {};
  } catch {
    return {};
  }
}

/** GET a GitHub API address, kept in `store` (the tab's sessionStorage) for 10 minutes. Refusals aren't kept. */
export async function githubJson(url: string, fetcher: typeof fetch = fetch, store: Pick<Storage, "getItem" | "setItem"> | null = null, now = Date.now()): Promise<GitHubAnswer> {
  const hit = readCache(store)[url];
  if (hit && now - hit.at < GITHUB_CACHE_MS) return { ok: true, body: hit.body };
  try {
    const res = await fetcher(url, { headers: { Accept: "application/vnd.github+json" } });
    if (!res.ok) return { ok: false, refused: res.status === 403 || res.status === 429 };
    const body = (await res.json()) as unknown;
    try {
      // read again, since other requests may have finished meanwhile; old answers are dropped
      const all = readCache(store);
      for (const k of Object.keys(all)) if (now - all[k].at >= GITHUB_CACHE_MS) delete all[k];
      all[url] = { at: now, body };
      store?.setItem(GITHUB_CACHE_KEY, JSON.stringify(all));
    } catch {
      // storage full: the answer is still used
    }
    return { ok: true, body };
  } catch {
    return { ok: false, refused: false };
  }
}
