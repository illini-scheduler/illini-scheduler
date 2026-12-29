import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SITE_VERSION = (JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as { version: string }).version;

// The contributors' page (D127), with the API, GitHub and the data branch mocked. The API decides who may see it; the
// header asks GET /v1/team/access whether to show the page's link (D149.2).
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS" };
const EMAIL = "netid2@illinois.edu";
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ email: EMAIL, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
const QUEUED = {
  id: "6f1b8a52-58c4-4a07-9f43-1b0d5b8a2d11",
  subject: "CS",
  number: "124",
  term: "2026-fa",
  professor: null,
  comment: "A comment someone reported.",
  tags: [],
  status: "approved",
  status_reason: null,
  reasons: ["Spam or fake"],
  reports: 1,
  first_reported: "2026-12-05T12:00:00Z",
  last_reported: "2026-12-05T12:00:00Z",
};
const BURST = { ...QUEUED, id: "7a2c9b63-69d5-4b18-8a54-2c1e6c9b3e22", subject: "MATH", number: "221", comment: "Reported three times at once.", reports: 3, last_reported: "2026-12-05T12:20:00Z" };
const DECIDED = { subject: "STAT", number: "107", term: "2026-fa", decision: "approve", reason: "Not spam", moderator: "someone", reports: 1, decided_at: "2026-12-04T12:00:00Z" };
const FACTS = {
  id: "7a1b8a52-58c4-4a07-9f43-1b0d5b8a2d11",
  subject: "CS",
  number: "124",
  term: "2026-fa",
  professor: "challen|geoffrey",
  ta: false,
  syllabus: { weights: [{ part: "Final exam", pct: 40 }, { part: "Homework", pct: 60, drop: 2 }], cutoffs: "curved", link: "https://cs124.org/syllabus" },
  posted_at: "2026-12-05T12:00:00Z",
};
const SHOWN = { ...FACTS, id: "8b2c9c63-69d5-4b18-8a54-2c1e6c9b3e33", number: "225", syllabus: { ...FACTS.syllabus, link: null } };
const ISSUE = { number: 7, title: "The site is down", html_url: "https://github.com/illini-scheduler/illini-scheduler/issues/7", created_at: "2026-12-01T00:00:00Z" };
const PULL = { number: 9, title: "Fix the thing", html_url: "https://github.com/illini-scheduler/illini-scheduler/pull/9", created_at: "2026-12-02T00:00:00Z", draft: false, head: { sha: "abc" } };
const RUNS = { workflow_runs: [{ status: "completed", conclusion: "success", html_url: "https://github.com/x/runs/1", created_at: "2026-12-05T10:00:00Z", event: "schedule" }] };

type Mock = { status?: 200 | 403; role?: string; version?: string; github?: "ok" | "refused" };
async function mock(page: Page, { status = 200, role = "maintainer", version, github = "ok" }: Mock = {}) {
  const moderate = role !== "viewer";
  const body = {
    email: EMAIL,
    handle: "netid2",
    role,
    version: version ?? SITE_VERSION,
    reviews: { approved: 12, courses: 4, waiting: 2, queue: moderate ? [QUEUED, BURST] : [], decisions: moderate ? [DECIDED] : [], facts: moderate ? [FACTS] : [], facts_waiting: 1, facts_mode: "auto", facts_shown: moderate ? [SHOWN] : [] },
    // the nightly starter got a 204 an hour ago: green; one sign-in the cleanup missed: red
    health: { starts: [{ started_at: new Date(Date.now() - 3_600_000).toISOString(), repo: "illini-scheduler/data", workflow: "nightly.yml", outcome: "started", status: 204 }], old_sign_ins: 1 },
  };
  await page.route("**/functions/v1/api/v1/team", (route) =>
    route.request().method() === "OPTIONS"
      ? route.fulfill({ status: 204, headers: CORS })
      : status === 200
        ? route.fulfill({ json: body, headers: CORS })
        : route.fulfill({ status: 403, json: { error: { status: 403, message: "This page is for Illini Scheduler's contributors." } }, headers: CORS }),
  );
  await page.route("**/functions/v1/api/v1/team/reviews/*/facts", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: CORS }) : route.fulfill({ json: { result: "rejected" }, headers: CORS }),
  );
  await page.route("**/functions/v1/api/v1/team/syllabus-mode", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: CORS }) : route.fulfill({ json: route.request().postDataJSON(), headers: CORS }),
  );
  await page.route("**/functions/v1/api/v1/team/reviews/*/decision", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: CORS }) : route.fulfill({ json: { result: "hidden" }, headers: CORS }),
  );
  await page.route("**/auth/v1/settings", (route) =>
    route.request().method() === "OPTIONS"
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({ json: { external: { google: true, azure: true, email: false, phone: false, anonymous_users: false } }, headers: CORS }),
  );
  // signed in, the page saves to the account (#153): an empty one here
  await page.route("**/functions/v1/api/v1/me/saved", (route) =>
    route.request().method() === "OPTIONS"
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({ json: route.request().method() === "PUT" ? { updated_at: "2026-12-10T00:00:00Z" } : { data: null, updated_at: null }, headers: CORS }),
  );
  await page.route("**/functions/v1/api/v1/team/access", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: CORS }) : route.fulfill({ json: { contributor: status === 200 }, headers: CORS }),
  );
  await page.route("https://api.github.com/**", (route) => {
    const url = route.request().url();
    if (url.includes("/issues?")) {
      if (github === "refused") return route.fulfill({ status: 403, json: { message: "API rate limit exceeded" } });
      return route.fulfill({ json: url.includes("illini-scheduler/illini-scheduler/") && url.includes("critical") ? [ISSUE] : [] });
    }
    if (url.includes("/pulls?")) return route.fulfill({ json: url.includes("illini-scheduler/illini-scheduler/") ? [PULL] : [] });
    if (url.includes("/check-runs")) return route.fulfill({ json: { check_runs: [{ status: "completed", conclusion: "failure" }] } });
    return route.fulfill({ json: RUNS });
  });
  await page.route("https://raw.githubusercontent.com/illini-scheduler/data/site-data/meta.json", (route) => route.fulfill({ status: 404, body: "" }));
  await page.route("https://raw.githubusercontent.com/illini-scheduler/illini-scheduler/main/status/status.json", (route) => route.fulfill({ status: 404, body: "" }));
}
const signIn = (page: Page) =>
  page.addInitScript(([token, email]) => sessionStorage.setItem("illini-scheduler:sign-in:v1", JSON.stringify({ token, email, expires: Date.now() + 3_600_000 })), [TOKEN, EMAIL]);

test("signed out, the page asks you to sign in and comes back here", async ({ page }) => {
  await mock(page);
  await page.goto("./contributors/");
  const out = page.getByTestId("team-signed-out");
  await expect(out.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", /\/sign-in\/\?back=%2Fcontributors%2F$/);
  await expect(page.getByTestId("team-dashboard")).toHaveCount(0);
});

test("someone who isn't a contributor gets the API's answer, keeps their sign-in, and has no Contributors link", async ({ page }) => {
  await mock(page, { status: 403 });
  await signIn(page);
  await page.goto("./contributors/");
  await expect(page.getByTestId("team-refused")).toContainText("for Illini Scheduler's contributors");
  await expect(page.getByTestId("account-button")).toHaveText("netid2");
  await page.getByTestId("account-button").click();
  await expect(page.getByTestId("account-panel").getByRole("link")).toHaveText(["My reviews", "Your data"]);
  await expect(page.getByTestId("contributors-link")).toHaveCount(0);
});

test("a contributor sees the status, the data, the review queue, the workflows and the links", async ({ page }) => {
  await mock(page);
  await signIn(page);
  await page.goto("./contributors/");
  const dash = page.getByTestId("team-dashboard");
  await expect(dash).toContainText(`Signed in as ${EMAIL}`);
  await expect(dash).toContainText("(netid2, maintainer)");
  await expect(page.getByTestId("team-reviews")).toContainText("12 reviews show, on 4 courses. 2 reviews wait for a check; the oldest has waited");
  await expect(page.getByTestId("queue-item")).toHaveCount(2);
  await expect(page.getByTestId("team-queue")).toContainText("A comment someone reported.");
  await expect(page.getByTestId("team-data")).toContainText("On the site");
  await expect(page.getByTestId("team-data")).toContainText("The site-data branch couldn't be read.");
  await expect(page.getByTestId("team-workflows").getByText("Passed").first()).toBeVisible();
  // the Supabase links are the owner's (#460)
  await expect(dash.getByRole("link", { name: /Supabase project/ })).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(/undefined|NaN/);
  await page.getByTestId("account-button").click();
  await expect(page.getByTestId("contributors-link")).toBeVisible();
});

test("the page shows nothing inside another site's frame (#466)", async ({ page }) => {
  await mock(page);
  await signIn(page);
  await page.goto("./");
  await page.setContent(`<iframe src="${new URL("./contributors/", page.url()).href}" width="800" height="600"></iframe>`);
  const frame = page.frameLocator("iframe");
  await expect(frame.getByTestId("framed")).toContainText("can't open inside another site");
  await expect(frame.getByTestId("team-dashboard")).toHaveCount(0);
});

test("the Plan menu opens with a click, marks the current page, and closes with Escape", async ({ page }) => {
  await page.goto("./schedule/");
  const plan = page.getByTestId("nav-plan");
  await expect(plan).toHaveAttribute("aria-expanded", "false");
  // the header has started once it tells the page its height: a click before then is lost, or the menu it opens is
  // closed again as the header starts
  await expect(page.locator("html")).toHaveAttribute("style", /--site-header/);
  await plan.click();
  const panel = page.getByTestId("nav-plan-panel");
  await expect(panel.getByRole("link", { name: "Schedule builder" })).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(plan).toBeFocused();
  await plan.click();
  await panel.getByRole("link", { name: "Degree checklist" }).click();
  await expect(page).toHaveURL(/\/degree\/$/);
  await expect(panel).toBeHidden();
});

test("a maintainer decides on a reported review from the page, and it moves to the history (#458)", async ({ page }) => {
  await mock(page);
  await signIn(page);
  const sent: unknown[] = [];
  page.on("request", (r) => r.url().endsWith("/decision") && r.method() === "POST" && sent.push(r.postDataJSON()));
  await page.goto("./contributors/");
  const items = page.getByTestId("queue-item");
  await expect(items).toHaveCount(2);
  // the signals: three reports within 20 minutes look like mass reporting
  await expect(items.nth(1).getByTestId("burst")).toContainText("All 3 reports came within an hour");
  await expect(items.nth(0).getByTestId("burst")).toHaveCount(0);
  const first = items.nth(0);
  await expect(first.getByRole("button", { name: "Hide" })).toBeDisabled();
  await first.getByLabel("Reason").fill("Spam");
  await first.getByRole("button", { name: "Hide" }).click();
  await expect(page.getByTestId("decided")).toHaveText("Hidden: CS 124, Fall 2026.");
  await expect(items).toHaveCount(1);
  await expect(page.getByTestId("team-decisions").locator("li").first()).toContainText("Hidden CS 124, Fall 2026 by netid2");
  expect(sent).toEqual([{ decision: "hide", reason: "Spam" }]);
  // delete asks to confirm first, on the page, not in a browser dialog
  const last = items.nth(0);
  await last.getByLabel("Reason").fill("Abuse");
  await last.getByRole("button", { name: "Delete" }).click();
  await expect(last.getByRole("button", { name: "Confirm delete" })).toBeVisible();
  expect(sent).toHaveLength(1);
  await last.getByRole("button", { name: "Confirm delete" }).click();
  await expect(items).toHaveCount(0);
  expect(sent).toEqual([{ decision: "hide", reason: "Spam" }, { decision: "delete", reason: "Abuse" }]);
});

test("a viewer sees the counts but no review text and no moderation buttons (#460)", async ({ page }) => {
  await mock(page, { role: "viewer" });
  await signIn(page);
  await page.goto("./contributors/");
  await expect(page.getByTestId("team-who")).toContainText("(netid2, viewer)");
  await expect(page.getByTestId("team-reviews")).toContainText("2 reviews wait for a check.");
  await expect(page.getByTestId("viewer-note")).toBeVisible();
  await expect(page.getByTestId("queue-item")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Approve|Hide|Delete/ })).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("A comment someone reported.");
});

test("an owner gets the Supabase links", async ({ page }) => {
  await mock(page, { role: "owner" });
  await signIn(page);
  await page.goto("./contributors/");
  await expect(page.getByTestId("team-dashboard").getByRole("link", { name: /Supabase project/ })).toHaveAttribute("href", /supabase\.com\/dashboard\/project\//);
});

test("the Health card shows red for what's wrong and green for what works (#459)", async ({ page }) => {
  await mock(page, { version: "0.0.1" });
  await signIn(page);
  await page.goto("./contributors/");
  const health = page.getByTestId("team-health");
  await expect(health.locator("li")).toHaveCount(4);
  await expect(health.locator('li[data-state="ok"]').filter({ hasText: "Nightly starter" })).toBeVisible();
  await expect(health.locator('li[data-state="bad"]').filter({ hasText: "1 sign-in is older than 2 hours" })).toBeVisible();
  await expect(health.locator('li[data-state="ok"]').filter({ hasText: "Only Google and Microsoft sign-in are on" })).toBeVisible();
  await expect(health.locator('li[data-state="bad"]').filter({ hasText: "The API is 0.0.1" })).toBeVisible();
});

test("the Work card shows urgent issues, waiting pull requests and main, and says when GitHub refuses (#461)", async ({ page }) => {
  await mock(page);
  await signIn(page);
  await page.goto("./contributors/");
  const work = page.getByTestId("team-work");
  await expect(work.getByTestId("work-issues")).toContainText("illini-scheduler#7 The site is down");
  await expect(work.getByTestId("work-issues")).toContainText("critical");
  await expect(work.getByTestId("work-pulls")).toContainText("illini-scheduler#9 Fix the thing");
  await expect(work.getByTestId("work-pulls")).toContainText("checks failed");
  await expect(work.getByTestId("work-main")).toContainText("CI passed");
  await expect(work.getByTestId("work-refused")).toHaveCount(0);
});

test("the Work card says GitHub refused when it does", async ({ page }) => {
  await mock(page, { github: "refused" });
  await signIn(page);
  await page.goto("./contributors/");
  await expect(page.getByTestId("work-refused")).toContainText("60 an hour");
  await expect(page.getByTestId("team-work")).toContainText("No open critical or high priority issues.");
});

test("a maintainer checks syllabus facts, and a viewer sees only how many wait (#529)", async ({ page }) => {
  await mock(page);
  await signIn(page);
  const sent: unknown[] = [];
  page.on("request", (r) => r.url().endsWith("/facts") && r.method() === "POST" && sent.push(r.postDataJSON()));
  await page.goto("./contributors/");
  const item = page.getByTestId("facts-item");
  await expect(item).toContainText("Final exam 40%, Homework 60% (lowest 2 dropped) (100%)");
  await expect(item).toContainText("Curved");
  await expect(item.getByRole("link", { name: "https://cs124.org/syllabus" })).toHaveAttribute("rel", /nofollow/);
  await expect(item.getByRole("button", { name: "Reject" })).toBeDisabled();
  await item.getByLabel("Reason").fill("Weights made up");
  await item.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByTestId("facts-decided")).toHaveText("Rejected: the syllabus facts on CS 124, Fall 2026.");
  await expect(item).toHaveCount(0);
  expect(sent).toEqual([{ decision: "reject", reason: "Weights made up" }]);
});

test("a maintainer switches syllabus facts to manual and removes one that shows (#563)", async ({ page }) => {
  await mock(page);
  await signIn(page);
  await page.goto("./contributors/");
  const mode = page.getByTestId("facts-mode");
  await expect(mode.getByRole("button", { name: "Automatic" })).toHaveAttribute("aria-pressed", "true");
  await mode.getByRole("button", { name: "Manual" }).click();
  await expect(mode.getByRole("button", { name: "Manual" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("facts-decided")).toHaveText("New syllabus facts now wait for a check.");
  await page.getByText("Showing now (1)").click();
  const item = page.getByTestId("facts-shown-item");
  await expect(item.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await item.getByLabel("Reason").fill("Made up");
  await item.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByTestId("facts-decided")).toHaveText("Removed: the syllabus facts on CS 225, Fall 2026.");
  await expect(item).toHaveCount(0);
});

test("a viewer sees how many syllabus facts wait, but not the answers (#529)", async ({ page }) => {
  await mock(page, { role: "viewer" });
  await signIn(page);
  await page.goto("./contributors/");
  await expect(page.getByTestId("team-syllabus")).toContainText("1 set of syllabus facts waits for a check.");
  await expect(page.getByTestId("facts-mode")).toHaveCount(0);
  await expect(page.getByTestId("facts-item")).toHaveCount(0);
});
