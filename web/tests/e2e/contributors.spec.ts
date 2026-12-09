import { expect, test, type Page } from "@playwright/test";

// The contributors' page (D127), with the API, GitHub and the data branch mocked. The API decides who may see it; the
// header asks GET /v1/team/access whether to show the page's link (D149.2).
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "GET, OPTIONS" };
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
};

const RUNS = { workflow_runs: [{ status: "completed", conclusion: "success", html_url: "https://github.com/x/runs/1", created_at: "2026-12-05T10:00:00Z", event: "schedule" }] };
const URGENT = {
  items: [
    {
      number: 462,
      title: "Security: fix what the December 2026 review found",
      html_url: "https://github.com/illini-scheduler/illini-scheduler/issues/462",
      repository_url: "https://api.github.com/repos/illini-scheduler/illini-scheduler",
      labels: [{ name: "priority: high" }],
      created_at: "2026-12-08T00:00:00Z",
    },
  ],
};
const PULL = { number: 12, title: "Rollover for Fall 2027", html_url: "https://github.com/illini-scheduler/data/pull/12", draft: false, user: { login: "someone" }, head: { sha: "b".repeat(40) }, created_at: "2026-12-07T00:00:00Z" };

/** GitHub's public API: the search, the pull request lists and their checks for the Work card (#461), runs for the rest. */
async function mockGitHub(page: Page, refuse = false) {
  await page.route("https://api.github.com/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/search/issues") return refuse ? route.fulfill({ status: 403, json: { message: "API rate limit exceeded" } }) : route.fulfill({ json: URGENT });
    if (url.pathname === "/repos/illini-scheduler/data/pulls") return route.fulfill({ json: [PULL] });
    if (url.pathname.endsWith("/pulls")) return route.fulfill({ json: [] });
    if (url.pathname.endsWith("/check-runs")) return route.fulfill({ json: { check_runs: [{ status: "completed", conclusion: "failure" }] } });
    return route.fulfill({ json: RUNS });
  });
}

async function mock(page: Page, status: 200 | 403) {
  await page.route("**/functions/v1/api/v1/team", (route) =>
    route.request().method() === "OPTIONS"
      ? route.fulfill({ status: 204, headers: CORS })
      : status === 200
        ? route.fulfill({ json: { email: EMAIL, version: "0.0.0", reviews: { approved: 12, courses: 4, waiting: 1, queue: [QUEUED] } }, headers: CORS })
        : route.fulfill({ status: 403, json: { error: { status: 403, message: "This page is for Illini Scheduler's contributors." } }, headers: CORS }),
  );
  await page.route("**/functions/v1/api/v1/team/access", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: CORS }) : route.fulfill({ json: { contributor: status === 200 }, headers: CORS }),
  );
  await mockGitHub(page);
  await page.route("https://raw.githubusercontent.com/illini-scheduler/data/site-data/meta.json", (route) => route.fulfill({ status: 404, body: "" }));
  await page.route("https://raw.githubusercontent.com/illini-scheduler/illini-scheduler/main/status/status.json", (route) => route.fulfill({ status: 404, body: "" }));
}
const signIn = (page: Page) =>
  page.addInitScript(([token, email]) => sessionStorage.setItem("illini-scheduler:sign-in:v1", JSON.stringify({ token, email, expires: Date.now() + 3_600_000 })), [TOKEN, EMAIL]);

test("signed out, the page asks you to sign in and comes back here", async ({ page }) => {
  await mock(page, 200);
  await page.goto("./contributors/");
  const out = page.getByTestId("team-signed-out");
  await expect(out.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", /\/sign-in\/\?back=%2Fcontributors%2F$/);
  await expect(page.getByTestId("team-dashboard")).toHaveCount(0);
});

test("someone who isn't a contributor gets the API's answer, keeps their sign-in, and has no Contributors link", async ({ page }) => {
  await mock(page, 403);
  await signIn(page);
  await page.goto("./contributors/");
  await expect(page.getByTestId("team-refused")).toContainText("for Illini Scheduler's contributors");
  await expect(page.getByTestId("account-button")).toHaveText("netid2");
  await page.getByTestId("account-button").click();
  await expect(page.getByTestId("account-panel").getByRole("link")).toHaveText(["My reviews", "Your data"]);
  await expect(page.getByTestId("contributors-link")).toHaveCount(0);
});

test("a contributor sees the status, the data, the review queue, the workflows and the links", async ({ page }) => {
  await mock(page, 200);
  await signIn(page);
  await page.goto("./contributors/");
  const dash = page.getByTestId("team-dashboard");
  await expect(dash).toContainText(`Signed in as ${EMAIL}`);
  await expect(page.getByTestId("team-reviews")).toContainText("12 reviews show, on 4 courses. 1 review waits for a check.");
  await expect(page.getByTestId("team-queue").locator("li")).toHaveCount(1);
  await expect(page.getByTestId("team-queue")).toContainText("A comment someone reported.");
  await expect(page.getByTestId("team-data")).toContainText("On the site");
  await expect(page.getByTestId("team-data")).toContainText("The site-data branch couldn't be read.");
  await expect(page.getByTestId("team-workflows").getByText("Passed").first()).toBeVisible();
  await expect(dash.getByRole("link", { name: /Supabase project/ })).toHaveAttribute("href", /supabase\.com\/dashboard\/project\//);
  await expect(page.locator("body")).not.toContainText(/undefined|NaN/);
  await page.getByTestId("account-button").click();
  await expect(page.getByTestId("contributors-link")).toBeVisible();
});

test("the Work card shows urgent issues, waiting pull requests with their checks and CI on main (#461)", async ({ page }) => {
  await mock(page, 200);
  await signIn(page);
  await page.goto("./contributors/");
  const work = page.getByTestId("team-work");
  await expect(work.getByTestId("team-work-main")).toContainText(/CI on main:\s*Passed/);
  await expect(work.getByTestId("team-work-urgent").getByRole("link")).toHaveText("#462 Security: fix what the December 2026 review found");
  await expect(work.getByTestId("team-work-prs")).toContainText("Checks fail");
  await expect(work.getByTestId("team-work-prs").getByRole("link")).toHaveText("data#12 Rollover for Fall 2027");
  await expect(work.getByTestId("team-work-refused")).toHaveCount(0);
});

test("the Work card says when GitHub refuses, and keeps answers for 10 minutes (#461)", async ({ page }) => {
  await mock(page, 200);
  await mockGitHub(page, true);
  await signIn(page);
  await page.goto("./contributors/");
  const work = page.getByTestId("team-work");
  await expect(work.getByTestId("team-work-refused")).toContainText("60 an hour");
  await expect(work).toContainText("Couldn't read the issues.");
  await expect(work.getByTestId("team-work-prs")).toContainText("data#12");
  const asked: string[] = [];
  page.on("request", (r) => r.url().includes("/pulls") && asked.push(r.url()));
  await page.reload();
  await expect(work.getByTestId("team-work-prs")).toContainText("data#12");
  expect(asked).toEqual([]);
});

test("the page shows nothing inside another site's frame (#466)", async ({ page }) => {
  await mock(page, 200);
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
