// The contributors' page (/contributors/, DECISIONS D127, D149.2): what GET /v1/team answers. Who is a contributor is
// a function secret in the API (api/src/team.ts), never in this repository or the site's code: the header asks
// GET /v1/team/access whether to show the page's link, and GET /v1/team checks the sign-in itself.
import { API_URL } from "./backend";
import { GITHUB_HOSTS, safeHref } from "./format";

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
};

/** What GET /v1/team answers. */
export type TeamOverview = {
  email: string;
  /** the contributor's handle and role, from the API's list */
  handle: string;
  role: string;
  /** the API's own version (mcp/package.json) */
  version: string;
  reviews: { approved: number; courses: number; waiting: number; queue: QueuedReview[] };
};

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
