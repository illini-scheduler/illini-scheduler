// The contributors' page (/contributors/, DECISIONS D127): who may open it, and what GET /v1/team answers. The site
// shows the page's link to these addresses only, and the API answers GET /v1/team for them only, after checking the
// sign-in itself, so the check in the browser only decides whether to show a link. The list holds the SHA-256 of each
// lower-case address rather than the address, so the repository doesn't publish them. To add a contributor:
//   printf %s "netid@illinois.edu" | sha256sum
// and add the 64 characters below (docs/BACKEND.md, Contributors' page).
export const CONTRIBUTOR_HASHES: readonly string[] = [
  "ab57b9c61af0d496a40a5008f4b958d73da58268d74098c46170565c7c0b45c6",
  "0de9e6f9126b5250b9fc58c564a27bd61d7e1eadc7bf62d543c2ae11ea2f615c",
  "9bbb8c8a56c17dc9aab28b7a469efb746e546302fabd2d23bdcf7333a3665c80",
  "f4d5ba44687a63b8d488a3ff8a260d1475295c0fbe727f803200046ebef0901b",
  "d0f1ae55c1dcf02898ce696cd37291d300fa4fd08086601fd902daabcc7d2318",
];

/** The SHA-256 of an address, trimmed and in lower case, in hex. */
export async function addressHash(email: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email.trim().toLowerCase()));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Whether this address is a contributor's. */
export async function isContributor(email: string, hashes: readonly string[] = CONTRIBUTOR_HASHES): Promise<boolean> {
  return hashes.includes(await addressHash(email));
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
  if (!r || typeof r.html_url !== "string") return null;
  const state = r.status !== "completed" ? "running" : r.conclusion === "success" ? "passed" : r.conclusion === "failure" ? "failed" : "other";
  return { state, at: String(r.run_started_at ?? r.created_at ?? ""), url: r.html_url, event: String(r.event ?? "") };
}

/** The data repository's latest export, before the site deploys it. */
export const SITE_DATA_META = "https://raw.githubusercontent.com/illini-scheduler/data/site-data/meta.json";
