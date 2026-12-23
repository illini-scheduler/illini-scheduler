import { expect, test, type Page, type Request, type Route } from "@playwright/test";
import { pinCS124, pinned } from "./cs124";

// a route handler still reading its response would fail a passed test (cs124.ts)
test.afterEach(({ page }) => page.unrouteAll({ behavior: "wait" }));

// The Reviews page (#128, D84): find reviews (class, then professor, then their reviews) or write one. Posting signs the
// student in with Google (Supabase Auth) and sends the review to POST /v1/reviews with that sign-in (#132, D100); reviews
// are read back from Supabase's course_reviews view. These tests answer all of it from a stub backend, never the real one.

// CS 124 keeps the same two professors whatever the nightly data says (cs124.ts)
test.beforeEach(({ page }) => pinCS124(page));

/** A request that could carry what the student typed: one with a body (not GET or HEAD; Next.js prefetches links with
 * HEAD), or any request to another site. */
const sends = (r: Request, base: string | undefined) => !["GET", "HEAD"].includes(r.method()) || new URL(r.url()).host !== new URL(base!).host;

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS" };
const SUPABASE_HOST = "gdohyixadwipbmeennlt.supabase.co";

/**
 * A stub backend. Google sign-in (Supabase's /authorize) sends the browser straight back with a token after the #, and
 * is on unless `google` is false. POST /v1/reviews answers `status` (201 unless changed) and keeps each body and token;
 * reports are kept too; the course_reviews view answers `reviews`. Any other request that could carry what the student
 * typed is kept in `other`.
 */
// a sign-in token shaped like Supabase's (a JWT), so the page keeps it as the tab's sign-in
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ email: "student@illinois.edu", exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;

async function backend(page: Page, baseURL: string | undefined, reviews: unknown[] = [], google = true, grades: unknown[] = []) {
  const b = { status: 201, posted: [] as Record<string, unknown>[], tokens: [] as (string | null)[], reports: [] as string[], other: [] as string[], deleted: [] as string[] };
  const preflight = (route: Route) => route.request().method() === "OPTIONS" && route.fulfill({ status: 204, headers: CORS });
  await page.route("**/auth/v1/settings", async (route) => (await preflight(route)) || route.fulfill({ json: { external: { google } }, headers: CORS }));
  await page.route("**/auth/v1/authorize?*", (route) => {
    const back = new URL(route.request().url()).searchParams.get("redirect_to")!;
    return route.fulfill({ status: 302, headers: { Location: `${back}#access_token=${TOKEN}&token_type=bearer&expires_in=3600` } });
  });
  await page.route("**/functions/v1/api/v1/reviews", async (route) => {
    if (await preflight(route)) return;
    b.posted.push(route.request().postDataJSON());
    b.tokens.push(route.request().headers()["authorization"] ?? null);
    const body = b.status === 201 ? { status: "posted" } : { error: { status: b.status, message: "The review couldn't be saved right now. Try again later." } };
    await route.fulfill({ status: b.status, json: body, headers: CORS });
  });
  await page.route("**/functions/v1/api/v1/reviews/*/report", async (route) => {
    if (await preflight(route)) return;
    b.reports.push(`${route.request().postDataJSON().reason} ${route.request().headers()["authorization"]}`);
    await route.fulfill({ json: { status: "reported" }, headers: CORS });
  });
  // the student's rows as GET /v1/me gives them: each review posted here, under an id the delete uses
  await page.route("**/functions/v1/api/v1/me", async (route) =>
    (await preflight(route)) ||
    route.fulfill({
      json: { email: "", reviewer: "r", reports: [], deletions: [], columns: { reviews: [], review_reports: [], review_deletions: [] }, reviews: b.posted.map((x, i) => ({ ...x, public_id: `00000000-0000-0000-0000-00000000000${i}` })).filter((x) => !b.deleted.includes(x.public_id)) },
      headers: CORS,
    }),
  );
  await page.route("**/functions/v1/api/v1/me/reviews/*", async (route) => {
    if (await preflight(route)) return;
    b.deleted.push(route.request().url().split("/").pop()!);
    await route.fulfill({ json: { deleted: 1 }, headers: CORS });
  });
  await page.route("**/functions/v1/api/v1/me/saved", async (route) =>
    (await preflight(route)) || route.fulfill({ json: route.request().method() === "PUT" ? { updated_at: "2026-12-10T00:00:00Z" } : { data: null, updated_at: null }, headers: CORS }),
  );
  // these tests are about posting: the notice about what an account keeps was hidden before (your-data.spec.ts shows it)
  await page.addInitScript(() => localStorage.setItem("illini-scheduler:account-notice:v1", "hidden"));
  await page.route("**/rest/v1/course_reviews*", async (route) => (await preflight(route)) || route.fulfill({ json: reviews, headers: CORS }));
  await page.route("**/rest/v1/course_review_grades*", async (route) => (await preflight(route)) || route.fulfill({ json: grades, headers: CORS }));
  page.on("request", (r) => {
    if (sends(r, baseURL) && new URL(r.url()).host !== SUPABASE_HOST) b.other.push(`${r.method()} ${r.url()}`);
  });
  return b;
}

/** My reviews, signed in (it reads the posted reviews from GET /v1/me): its Posted section. */
async function myReviews(page: Page) {
  await page.goto("./reviews/mine/");
  const signIn = page.getByTestId("my-reviews-signin");
  const posted = page.getByTestId("my-posted-reviews");
  await expect(signIn.or(posted)).toBeVisible();
  if (await signIn.isVisible()) await signIn.getByRole("button", { name: "Sign in" }).click();
  await expect(posted).toBeVisible();
  return posted;
}

const approved = (professor: string | null, comment: string) => ({
  id: crypto.randomUUID(),
  subject: "CS",
  number: "124",
  term: null,
  hours: 10,
  major: true,
  attendance: "required",
  difficulty: 3,
  again: true,
  tags: ["Clear lectures"],
  comment,
  professor,
});

// No professor in the fixtures has a Rate My Professors profile, so this one gets one
const RMP = {
  id: "9",
  url: "https://www.ratemyprofessors.com/professor/9",
  rating: 4.4,
  difficulty: 3.1,
  would_take_again: 90,
  num_ratings: 31,
  tags: ["Clear grading"],
  reviews: [
    { course: "CS124", text: "Lectures are great and the MPs teach you a lot.", date: "2026-05-02" },
    { course: "CS 124", text: "A long review cut at 200 characters by the data, so it ends in an ellipsis and…", date: "2026-05-01" },
    { course: "CS 225", text: "A review for another course.", date: "2026-05-03" },
  ],
  fetched_at: "2026-11-20",
};

test("the first view offers both: find reviews and write one", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Reviews" }).click(); // its own tab (D127.1)
  await expect(page.getByRole("heading", { name: "Reviews", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Find reviews" })).toBeInViewport();
  await expect(page.getByRole("combobox", { name: "Class" })).toBeInViewport();
  await expect(page.getByRole("heading", { name: "Write a review" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Write a review" })).toBeInViewport();
});

test("find reviews: search a class, see all its reviews, pick a professor, see their reviews by source", async ({ page, baseURL }) => {
  await backend(page, baseURL);
  await page.route("**/data/course/CS/124.json", async (route) => {
    const res = await route.fetch();
    const course = pinned(await res.json());
    course.instructors["challen|geoffrey"].rmp = RMP;
    // and Lewis gets none, whatever the data has (the full data matches her to a profile)
    for (const [key, prof] of Object.entries(course.instructors) as [string, { rmp?: unknown }][]) {
      if (key.startsWith("lewis|")) delete prof.rmp;
    }
    await route.fulfill({ response: res, json: course });
  });
  await page.goto("./reviews/");
  const box = page.getByRole("combobox", { name: "Class" });
  await box.fill("cs 12");
  await page.getByTestId("course-options").getByRole("option", { name: /CS 124/ }).click();
  const results = page.getByTestId("review-course-results");
  await expect(results.getByRole("heading", { level: 2 })).toHaveText("CS 124 Introduction to Computer Science I");
  const profs = page.getByTestId("review-profs").getByRole("button");
  // newest teaching term first: Lewis teaches Spring 2027, Geoffrey Challen Fall 2026. The fixtures name her C. Lewis,
  // the full data Colleen Lewis
  await expect(profs).toHaveCount(2);
  await expect(profs.nth(0)).toContainText(/^(C\.|Colleen) LewisTeaching Spring 2027/);
  await expect(profs.nth(1)).toContainText("Geoffrey ChallenTeaching Fall 2026");
  await expect(profs.nth(1)).not.toContainText("RMP"); // no Rate My Professors score in the list (D144)
  // All professors comes first and is picked to start: every review of the class (#437)
  const all = page.getByTestId("review-all-profs");
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await expect(results.getByTestId("student-reviews")).toContainText("No reviews of CS 124 yet.");

  await profs.filter({ hasText: "Geoffrey Challen" }).click();
  await expect(page).toHaveURL(/course=CS124&prof=challen%7Cgeoffrey/);
  const panel = page.getByTestId("prof-reviews");
  await expect(panel.getByRole("heading", { level: 3 })).toHaveText("Geoffrey Challen, CS 124");
  // one list: no reviews here yet, so Rate My Professors' written ones, with no meters or scores
  const ours = page.getByTestId("our-reviews");
  await expect(ours.getByTestId("rmp-review").first()).toContainText("Lectures are great and the MPs teach you a lot.");
  await expect(ours).not.toContainText("A review for another course."); // only this course's, when it has some
  await expect(page.getByTestId("rmp-meters")).toHaveCount(0);
  // a review the data cut short links to the rest on Rate My Professors; a whole one doesn't
  await expect(ours.getByTestId("rmp-read-all")).toHaveCount(1);
  await expect(ours.getByTestId("rmp-review").nth(1).getByRole("link", { name: "Read all of it on Rate My Professors" })).toHaveAttribute("href", RMP.url);
  await expect(page.getByTestId("prof-rmp").getByRole("link", { name: "Their Rate My Professors page" })).toHaveAttribute("href", RMP.url);

  // Lewis has no profile; Back returns to the step before
  await profs.filter({ hasText: /(C\.|Colleen) Lewis/ }).click();
  await expect(page.getByTestId("prof-rmp")).toContainText(/No Rate My Professors profile matched to (C\.|Colleen) Lewis\./);
  await page.goBack();
  await expect(panel.getByRole("heading", { level: 3 })).toHaveText("Geoffrey Challen, CS 124");
  // and back to every review
  await all.click();
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await expect(page).not.toHaveURL(/prof=/);
  await expect(results.getByTestId("student-reviews")).toBeVisible();
});

test("a class's All professors view lists every review, filters by professor, and writes one in place (#437)", async ({ page, baseURL }) => {
  await backend(page, baseURL, [approved("challen|geoffrey", "Start the MPs early."), approved("lewis|colleen", "Go to office hours."), approved(null, "Fine class.")]);
  await page.goto("./reviews/?course=CS124");
  const box = page.getByTestId("review-course-results").getByTestId("student-reviews");
  await expect(box.getByTestId("public-review")).toHaveCount(3);
  await expect(box).toContainText("Student reviews (3)");
  await expect(box.getByRole("link", { name: "By professor" })).toHaveCount(0);
  await box.getByTestId("review-prof").selectOption("lewis|colleen");
  await expect(box.getByTestId("public-review")).toHaveCount(1);
  await expect(box).toContainText("Go to office hours.");
  await box.getByRole("button", { name: "Write a review" }).click();
  await expect(page.getByRole("form", { name: "Write a review" }).getByRole("combobox", { name: "Course" })).toHaveValue("CS 124");
});

test("a class with many professors has a box to find one by name", async ({ page }) => {
  await page.route("**/data/course/CS/124.json", async (route) => {
    const res = await route.fetch();
    const course = pinned(await res.json());
    for (let i = 1; i <= 10; i++) course.instructors[`extra${i}|p`] = { ...course.instructors["challen|geoffrey"], name: `Pat Extra${i}`, rmp: null };
    course.instructors["darienzo|a"] = { ...course.instructors["challen|geoffrey"], name: "A. D'Arienzo", rmp: null };
    await route.fulfill({ response: res, json: course });
  });
  await page.goto("./reviews/?course=CS124");
  const profs = page.getByTestId("review-profs").getByRole("button");
  await expect(profs).toHaveCount(13);
  const box = page.getByRole("searchbox", { name: "Find a professor" });
  await box.fill("darienzo");
  await expect(profs).toHaveCount(1);
  await expect(profs.first()).toContainText("A. D'Arienzo");
  await expect(page.getByTestId("prof-search-count")).toHaveText("1 of 13 match");
  await box.fill("nobody");
  await expect(profs).toHaveCount(0);
  await expect(page.getByTestId("prof-search-count")).toHaveText("No professor matches \u201cnobody\u201d.");
  await box.fill("");
  await expect(profs).toHaveCount(13);
});

test("reviews show under their professor, the course's others behind a button, with no Report button (#544)", async ({ page, baseURL }) => {
  await backend(page, baseURL, [
    ...[1, 2, 3, 4, 5].map((i) => approved("challen|geoffrey", `Challen review ${i}`)),
    approved(null, "A review that names no professor shown."),
  ]);
  await page.goto("./reviews/?course=CS124&prof=challen%7Cgeoffrey");
  const ours = page.getByTestId("our-reviews");
  await expect(ours.getByTestId("public-review")).toHaveCount(5);
  await expect(ours).toContainText("Challen review 1");
  // the numbers as bars, each with its value as text (#536)
  await expect(ours.getByRole("meter", { name: "Difficulty" }).first()).toHaveAttribute("aria-valuetext", "3 / 5");
  await expect(ours.getByRole("meter", { name: "Hours a week" }).first()).toHaveAttribute("aria-valuetext", "10 hrs");
  await expect(ours.getByTestId("review-summary").first()).toContainText("Would take it again");
  await ours.getByRole("button", { name: "Show 1 other review of CS 124" }).click();
  await expect(ours.getByTestId("public-review")).toHaveCount(6);
  await expect(ours).toContainText("A review that names no professor shown.");
  await expect(ours.getByRole("button", { name: "Report" })).toHaveCount(0);
});

test("a professor's details on a course page sum up the reviews here that name them, apart from RMP (#155)", async ({ page, baseURL }) => {
  await backend(page, baseURL, [
    approved("lewis|colleen", "One"),
    { ...approved("lewis|colleen", "Two"), again: false, difficulty: 4, hours: 6, tags: ["Clear lectures", "Tough grader"] },
    approved(null, "Names no professor"),
  ]);
  await page.goto("./course/CS/124/");
  // her row is open from the start: the top professor's is (D122.4); open it if she isn't the top one. The nightly data
  // decides where she sits: with only discussion sections in the term she's under "Discussion and lab instructors"
  const lewis = page.getByRole("button", { name: /^(Show|Hide) details for Colleen Lewis$/ });
  await expect(page.getByTestId("prof-row").first().locator('th[scope="row"] button[aria-expanded="true"]')).toBeVisible();
  for (const group of [/^Discussion and lab instructors/, /^Show past professors/]) {
    if (!(await lewis.count())) await page.getByRole("button", { name: group }).click();
  }
  if ((await lewis.getAttribute("aria-expanded")) !== "true") await lewis.click();
  const here = page.getByTestId("prof-here");
  await expect(here).toContainText("Students on this site");
  await expect(here).toContainText("50% would take again, difficulty 3.5 of 5, 8.0 hours a week, from 2 reviews of CS 124.");
  await expect(here.getByRole("listitem")).toHaveText(["Clear lectures", "Tough grader"]);
  await expect(here.getByRole("link", { name: "Read them" })).toHaveAttribute("href", /\/reviews\/\?course=CS124&prof=lewis%7Ccolleen$/);
});

test("the form says curse words will show starred out (#376)", async ({ page, baseURL }) => {
  await backend(page, baseURL);
  await page.goto("./reviews/?write=1");
  const form = page.getByRole("form", { name: "Write a review" });
  const note = form.getByTestId("starred-note");
  await form.getByLabel(/Your review/).fill("Fair exams.");
  await expect(note).toHaveText("");
  await form.getByLabel(/Your review/).fill("The labs were shit.");
  await expect(note).toHaveText("Curse words and slurs will show starred out, like “sh*t”.");
});

test("a professor who teaches only restricted sections says so, quoting Course Explorer (#371)", async ({ page }) => {
  await page.route("**/data/course/CS/124.json", async (route) => {
    const res = await route.fetch();
    const course = pinned(await res.json());
    const lewis = Object.keys(course.instructors).find((k) => k.startsWith("lewis|"))!;
    const sec = (code: string, prof: string, text: string) => ({ code, component: "primary", type: "LEC", instructors: [prof], instructors_raw: [], text, meetings: [] });
    course.terms = { "2026-fa": { ...(course.terms?.["2026-fa"] ?? {}), sections: [sec("EL1", "challen|geoffrey", "Restricted to new freshmen in the College of Engineering. Add three CRNs."), sec("EL2", "challen|geoffrey", "Restricted to new freshmen in the College of Engineering."), sec("AL1", lewis, "")] } };
    await route.fulfill({ response: res, json: course });
  });
  await page.goto("./reviews/?course=CS124");
  const profs = page.getByTestId("review-profs").getByRole("button");
  await expect(profs.filter({ hasText: "Geoffrey Challen" })).toContainText("restricted sections EL1 and EL2");
  await expect(profs.filter({ hasText: /Lewis/ })).not.toContainText("restricted");
  await profs.filter({ hasText: "Geoffrey Challen" }).click();
  const note = page.getByTestId("prof-restricted");
  await expect(note).toContainText("In Fall 2026, Geoffrey Challen teaches only CS 124 EL1 and EL2, which Course Explorer says are:");
  await expect(note.locator("q")).toHaveText(["Restricted to new freshmen in the College of Engineering."]);
  await profs.filter({ hasText: /Lewis/ }).click();
  await expect(page.getByTestId("prof-restricted")).toHaveCount(0);
});

test("a class with few professors has no search box", async ({ page }) => {
  await page.goto("./reviews/?course=CS124");
  await expect(page.getByTestId("review-profs").getByRole("button")).toHaveCount(2);
  await expect(page.getByRole("searchbox", { name: "Find a professor" })).toHaveCount(0);
});

test("post a review of a professor: sign in with Google, come back, and it's posted with no name, and shows as yours", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL);
  await page.goto("./reviews/?course=CS124&prof=challen%7Cgeoffrey");
  await page.getByRole("button", { name: "Review Geoffrey Challen" }).click();
  const form = page.getByRole("form", { name: "Write a review" });
  await expect(form.getByRole("combobox", { name: "Course" })).toHaveValue("CS 124");
  await expect(form.getByLabel(/Professor/)).toHaveValue("challen|geoffrey");
  await form.getByLabel("When you took it").selectOption({ label: "Spring 2026" });
  await form.getByRole("radio", { name: "4, very good" }).check({ force: true });
  await form.getByLabel("Hours a week on this class").fill("9");
  await form.getByText("Major", { exact: true }).click();
  await form.getByRole("group", { name: "Attendance" }).getByText("Required", { exact: true }).click();
  await form.getByRole("radio", { name: "3, average" }).check({ force: true });
  await form.getByText("Yes", { exact: true }).click();
  await form.getByRole("button", { name: "Add Engaging" }).click();
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("status")).toHaveText("Posted your review of CS 124, Spring 2026. It shows on the course page and on My reviews.");
  // the sign-in token is gone from the address, and so is the review to post
  await expect(page).toHaveURL(/course=CS124&prof=challen%7Cgeoffrey/);
  expect(page.url()).not.toMatch(/post=|access_token/);

  // what was sent: the answers and the professor's key, with the sign-in; nothing about who the student is in the body
  expect(b.posted).toHaveLength(1);
  const sent = b.posted[0];
  expect(Object.keys(sent).sort()).toEqual(["again", "attendance", "comment", "course_tags", "difficulty", "final_format", "final_other", "grade", "hours", "major", "midterm_where", "midterms", "number", "platforms", "professor", "quality", "subject", "syllabus", "ta", "tags", "term", "textbook"]);
  expect(sent).toMatchObject({
    subject: "CS",
    number: "124",
    term: "2026-sp",
    professor: "challen|geoffrey",
    hours: 9,
    major: true,
    attendance: "required",
    difficulty: 3,
    again: true,
    quality: 4,
    grade: null,
    course_tags: [],
    syllabus: null,
    final_other: null,
    midterms: null,
    midterm_where: null,
    tags: ["Engaging"],
  });
  expect(b.tokens).toEqual([`Bearer ${TOKEN}`]);
  expect(b.other).toEqual([]);

  // the database has it now, so this browser keeps no copy: My reviews reads it from the database
  await expect(page.getByTestId("review-drafts")).toContainText("None yet.");
  const mine = await myReviews(page);
  await expect(mine.getByTestId("my-posted-review")).toHaveCount(1);
  await expect(mine).toContainText("Geoffrey Challen");
  await expect(mine.getByRole("list", { name: "The professor" })).toHaveText("Engaging");
});

test("a review that couldn't be posted stays here, and posts later after signing in again", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL);
  b.status = 503;
  await page.goto("./reviews/?write=1&course=CS124");
  const form = page.getByRole("form", { name: "Write a review" });
  await form.getByLabel("When you took it").selectOption({ label: "Fall 2025" });
  await form.getByLabel("Professor", { exact: true }).selectOption("lewis|colleen");
  await form.getByRole("radio", { name: "4, very good" }).check({ force: true });
  await form.getByLabel("Hours a week on this class").fill("6");
  await form.getByText("Non-major", { exact: true }).click();
  await form.getByText("Not required", { exact: true }).click();
  await form.getByRole("radio", { name: "2, easy" }).check({ force: true });
  await form.getByText("No", { exact: true }).click();
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("alert")).toContainText("Couldn't post your review of CS 124, Fall 2025: The review couldn't be saved right now.");
  const mine = page.getByTestId("review-drafts");
  await expect(mine.getByTestId("review-status")).toContainText("not posted.");

  b.status = 201;
  await mine.getByRole("button", { name: "Post it" }).click();
  await expect(mine).toContainText("None yet.");
  expect(b.posted).toHaveLength(2);
  expect(b.tokens).toEqual([`Bearer ${TOKEN}`, `Bearer ${TOKEN}`]);
});

test("a comment with an email address or phone number isn't posted, and the form says why (#134)", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL);
  await page.goto("./reviews/?course=CS124&write=1");
  const form = page.getByRole("form", { name: "Write a review" });
  await form.getByRole("combobox", { name: "Course" }).fill("CS 124");
  await form.getByLabel("When you took it").selectOption({ label: "Spring 2026" });
  await form.getByLabel("Professor", { exact: true }).selectOption("lewis|colleen");
  await form.getByRole("radio", { name: "4, very good" }).check({ force: true });
  await form.getByLabel("Hours a week on this class").fill("9");
  await form.getByText("Major", { exact: true }).click();
  await form.getByRole("group", { name: "Attendance" }).getByText("Required", { exact: true }).click();
  await form.getByRole("radio", { name: "3, average" }).check({ force: true });
  await form.getByText("Yes", { exact: true }).click();
  await form.getByLabel(/Your review/).fill("Good class. Email me at netid2@illinois.edu or text 217-555-0123.");
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("alert")).toHaveText("Take the email address and phone number out of your comment: reviews can't include contact details.");
  // nothing was sent, the page didn't go to sign in, and the comment is still there to edit
  await expect(page).toHaveURL(/\/reviews\//);
  await expect(form.getByLabel(/Your review/)).toHaveValue(/netid2@illinois\.edu/);
  expect(b.posted).toHaveLength(0);
});

test("write a review of a course, post it, and keep it in this browser through a reload", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL);
  await page.goto("./reviews/");
  await page.getByRole("button", { name: "Write a review" }).click();
  await expect(page).toHaveURL(/write=1/);

  const form = page.getByRole("form", { name: "Write a review" });
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("alert")).toHaveText("Type a course code like CS 124, or pick one from the list.");

  // a subject lists all its courses; picking one fills in the code and shows its title
  const box = form.getByRole("combobox", { name: "Course" });
  await box.fill("cs");
  const options = page.getByTestId("course-options").getByRole("option");
  await expect(options.first()).toHaveText(/^CS \d{3} /); // CS 100 first with the full data, CS 124 with the fixtures
  // the arrow keys and Enter pick an option, and the list closes
  await box.fill("cs 12");
  await box.press("ArrowDown");
  await box.press("ArrowUp");
  await box.press("Enter");
  await expect(box).toHaveValue(/^CS 12\d$/);
  await expect(page.getByTestId("course-options")).toHaveCount(0);
  // a click picks one too
  await box.fill("cs 12");
  await options.filter({ hasText: "CS 124 Introduction to Computer Science I" }).click();
  await expect(box).toHaveValue("CS 124");
  await expect(page.getByTestId("course-options")).toHaveCount(0);
  await expect(page.getByTestId("review-course")).toContainText("Introduction to Computer Science I");
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("alert")).toHaveText(
    "Add the term you took it, the professor you had, how good the class was (1 to 5), hours a week (0 to 40), whether it's for your major, attendance, difficulty, whether you'd take it again.",
  );

  await form.getByLabel("When you took it").selectOption({ label: "Spring 2026" });
  await form.getByLabel("Professor", { exact: true }).selectOption("lewis|colleen");

  await form.getByRole("radio", { name: "4, very good" }).check({ force: true });
  await form.getByLabel("Hours a week on this class").fill("8");
  await form.getByText("Non-major", { exact: true }).click();
  await form.getByText("Not required", { exact: true }).click();
  await form.getByRole("radio", { name: "4, hard" }).check({ force: true });
  await expect(form.getByText("Difficulty: Hard")).toBeVisible();
  await form.getByText("Yes", { exact: true }).click();
  // tags move to the top of the review when picked, and back when removed
  await form.getByRole("button", { name: "Add Hard exams" }).click();
  await form.getByRole("button", { name: "Add Clear lectures" }).click();
  await form.getByRole("button", { name: "Add Disorganized" }).click();
  await expect(page.getByTestId("picked-tags").getByRole("button")).toHaveText(["Clear lectures", "Hard exams", "Disorganized"]);
  await form.getByRole("button", { name: "Remove Disorganized" }).click();
  await expect(form.getByRole("button", { name: "Add Disorganized" })).toBeVisible();
  await form.getByLabel(/Your review/).fill("Weekly quizzes. Start the MPs early.");
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("status")).toHaveText("Posted your review of CS 124, Spring 2026. It shows on the course page and on My reviews.");
  expect(b.posted[0]).toMatchObject({ professor: "lewis|colleen", tags: ["Clear lectures", "Hard exams"], comment: "Weekly quizzes. Start the MPs early." });

  // posted: gone from this browser, and on My reviews from the database, whatever the browser
  await expect(page.getByTestId("review-drafts")).toContainText("None yet.");
  const mine = await myReviews(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("My reviews");
  await expect(page.locator('a[aria-current="page"]', { hasText: /^Reviews$/ })).toHaveCount(0); // not the Reviews tab
  await expect(page.getByTestId("my-reviews-write")).toHaveAttribute("href", /\/reviews\/\?write=1$/);
  await expect(mine.getByTestId("my-posted-review")).toHaveCount(1);
  await expect(mine.getByRole("list", { name: "The professor" }).getByRole("listitem")).toHaveText(["Clear lectures", "Hard exams"]);
  await expect(mine.getByTestId("review-hours").first()).toContainText("8 hrs");
  await expect(mine.getByTestId("review-difficulty").first()).toContainText("4 / 5");
  await expect(mine.getByTestId("review-summary").first()).toHaveText("Would take it againNot for their majorAttendance not required");
  await expect(mine).toContainText("Start the MPs early.");
  await expect(page.getByRole("button", { name: "Post review" })).toHaveCount(0);
  // deleting it deletes the row in the database (DELETE /v1/me/reviews/{id}), and the list is read again
  await mine.getByRole("button", { name: "Delete from the site" }).click();
  await expect(mine.getByRole("status")).toHaveText("Deleted your review of CS 124 from the site.");
  await expect(mine).toContainText("You have no posted reviews.");
  expect(b.deleted).toEqual(["00000000-0000-0000-0000-000000000000"]);
  expect(b.posted).toHaveLength(1);
  expect(b.other).toEqual([]);
});

test("before Google sign-in is turned on, Post review keeps the review and says so", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL, [], false);
  await page.goto("./reviews/?write=1&course=CS124");
  const form = page.getByRole("form", { name: "Write a review" });
  await expect(form).toContainText("Posting opens once sign-in is set up.");
  await form.getByLabel("When you took it").selectOption({ label: "Fall 2025" });
  await form.getByLabel("Professor", { exact: true }).selectOption("lewis|colleen");
  await form.getByRole("radio", { name: "4, very good" }).check({ force: true });
  await form.getByLabel("Hours a week on this class").fill("6");
  await form.getByText("Non-major", { exact: true }).click();
  await form.getByText("Not required", { exact: true }).click();
  await form.getByRole("radio", { name: "2, easy" }).check({ force: true });
  await form.getByText("No", { exact: true }).click();
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("alert")).toHaveText("Posting opens once sign-in is set up. Your review of CS 124, Fall 2025 is saved under Your reviews.");
  await expect(page.getByTestId("review-drafts").getByTestId("review-status")).toContainText("not posted.");
  expect(b.posted).toEqual([]);
});

test("an unknown course code is caught, and a link can start the form on a course", async ({ page }) => {
  await page.goto("./reviews/?write=1&course=MATH221");
  const form = page.getByRole("form", { name: "Write a review" });
  await expect(form.getByRole("combobox", { name: "Course" })).toHaveValue("MATH 221");
  await expect(page.getByTestId("review-course")).toContainText("Calculus I");
  await form.getByRole("combobox", { name: "Course" }).fill("ZZZ 999");
  await expect(page.getByTestId("review-course")).toHaveText("Not in the course data this site has.");
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("alert")).toHaveText("ZZZ 999 isn't in the course data this site has. Check the code.");
});

test("1280px: the whole form fits on the first screen, without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./reviews/?write=1");
  const save = page.getByRole("button", { name: "Post review" });
  await expect(save).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Add Clear lectures" }).click();
  await page.getByRole("button", { name: "Add Curved exams" }).click();
  await expect(save).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("no-edit-note")).toBeInViewport();
  // the folded step about how the course is run, at the bottom of the left column (#456, D148.3)
  await expect(page.getByRole("button", { name: /How the course is run/ })).toBeInViewport({ ratio: 1 });
});

test("quality, an optional grade and course tags are asked and posted; the form says a posted review can't be changed (#426)", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL);
  await page.goto("./reviews/?write=1&course=CS124");
  const form = page.getByRole("form", { name: "Write a review" });
  await expect(page.getByTestId("no-edit-note")).toHaveText("You can't change a review once it's posted. To fix one, delete it on Your data and post it again.");
  await expect(page.getByTestId("no-edit-note").getByRole("link", { name: "Your data" })).toHaveAttribute("href", /\/your-data\/$/);
  // the grade starts on "Rather not say", and says it's never shown on the review
  const grade = form.getByLabel(/Your grade/);
  await expect(grade).toHaveValue("");
  await expect(grade.locator("option").first()).toHaveText("Rather not say");
  await expect(grade).toHaveAccessibleDescription("Your grade is never shown on your review, only in totals once 5 students give one.");
  // course tags: green and red, apart from the professor's
  await expect(page.getByTestId("course-tag-options").getByRole("button")).toHaveText(["Curved exams", "Participation", "Projects", "Lots of reading", "Lots of quizzes", "Weekly homework"]);

  await form.getByLabel("When you took it").selectOption({ label: "Spring 2026" });
  await form.getByLabel("Professor", { exact: true }).selectOption("lewis|colleen");
  await form.getByRole("radio", { name: "5, excellent" }).check({ force: true });
  await expect(form.getByText("Overall quality: Excellent")).toBeVisible();
  await grade.selectOption("A-");
  await form.getByLabel("Hours a week on this class").fill("7");
  await form.getByText("Major", { exact: true }).click();
  await form.getByRole("group", { name: "Attendance" }).getByText("Required", { exact: true }).click();
  await form.getByRole("radio", { name: "2, easy" }).check({ force: true });
  await form.getByText("Yes", { exact: true }).click();
  await form.getByRole("button", { name: "Add Weekly homework" }).click();
  await form.getByRole("button", { name: "Add Curved exams" }).click();
  await form.getByRole("button", { name: "Add Engaging" }).click();
  await expect(page.getByTestId("picked-tags").getByRole("button")).toHaveText(["Curved exams", "Weekly homework", "Engaging"]);
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("status")).toHaveText("Posted your review of CS 124, Spring 2026. It shows on the course page and on My reviews.");
  expect(b.posted[0]).toMatchObject({ quality: 5, grade: "A-", course_tags: ["Curved exams", "Weekly homework"], tags: ["Engaging"] });

  // your own review, read from the database, shows the grade to you, and says it's only shown in totals
  const mine = await myReviews(page);
  await expect(mine.getByRole("meter", { name: "Quality" })).toHaveAttribute("aria-valuetext", "5 / 5");
  await expect(mine.getByRole("list", { name: "The course" }).getByRole("listitem")).toHaveText(["Curved exams", "Weekly homework"]);
  // the grade is in Details, marked as only theirs (#544)
  await mine.getByRole("button", { name: "Details" }).click();
  await expect(page.getByRole("dialog")).toContainText("Your gradeA- (only you see this)");
  await page.keyboard.press("Escape");
});

test("how the course is run: the final, platforms and the textbook are optional, posted and shown (#456)", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL);
  await page.goto("./reviews/?write=1&course=CS124");
  const form = page.getByRole("form", { name: "Write a review" });
  // folded to start, so the form fits one screen (D148.3)
  const step3 = form.getByRole("button", { name: /How the course is run/ });
  await expect(step3).toHaveAttribute("aria-expanded", "false");
  await expect(form.getByRole("group", { name: /The final/ })).toHaveCount(0);
  // the comment no longer asks about the exams
  await expect(form.getByLabel(/Your review/)).not.toHaveAttribute("placeholder", /exams/);
  await form.getByLabel("When you took it").selectOption({ label: "Spring 2026" });
  await form.getByLabel("Professor", { exact: true }).selectOption("lewis|colleen");
  await form.getByRole("radio", { name: "4, very good" }).check({ force: true });
  await form.getByLabel("Hours a week on this class").fill("9");
  await form.getByText("Major", { exact: true }).click();
  await form.getByRole("group", { name: "Attendance" }).getByText("Required", { exact: true }).click();
  await form.getByRole("radio", { name: "3, average" }).check({ force: true });
  await form.getByText("Yes", { exact: true }).click();
  // optional: the progress counts only the required answers
  await expect(page.getByTestId("review-progress")).toHaveText("Ready to post");

  await step3.click();
  await expect(step3).toHaveAttribute("aria-expanded", "true");
  const final = form.getByRole("group", { name: /The final/ });
  await final.getByText("Final project", { exact: true }).click();
  await final.getByText("Final project", { exact: true }).click(); // tapped again: cleared
  await expect(final.getByRole("radio", { checked: true })).toHaveCount(0);
  // Other opens a box for what it was (#535)
  await final.getByText("Other", { exact: true }).click();
  await final.getByRole("textbox", { name: "The final, as you'd describe it" }).fill("Group poster");
  const mids = form.getByRole("group", { name: /^Midterms/ });
  await mids.getByText("2", { exact: true }).click();
  await form.getByRole("group", { name: "Where they were" }).getByText("CBTF", { exact: true }).click();
  // None hides where
  await mids.getByText("None", { exact: true }).click();
  await expect(form.getByRole("group", { name: "Where they were" })).toHaveCount(0);
  await mids.getByText("2", { exact: true }).click();
  await form.getByRole("group", { name: "Where they were" }).getByText("CBTF", { exact: true }).click();
  const platforms = form.getByRole("group", { name: /Assignment platform/ });
  await platforms.getByText("Canvas", { exact: true }).click();
  await platforms.getByText("PrairieLearn", { exact: true }).click();
  await platforms.getByText("Other platform", { exact: true }).click();
  // 3 picked: the rest can't be added
  await expect(platforms.getByRole("checkbox", { name: "Gradescope" })).toBeDisabled();
  await platforms.getByRole("textbox", { name: "The platform's name" }).fill("Smartphysics");
  await form.getByRole("group", { name: /The textbook/ }).getByText("Required", { exact: true }).click();
  await expect(form.getByRole("region", { name: "Step 3: How the course is run" }).getByRole("heading")).toContainText("(done)");

  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("status")).toHaveText("Posted your review of CS 124, Spring 2026. It shows on the course page and on My reviews.");
  expect(b.posted[0]).toMatchObject({ final_format: "other", final_other: "Group poster", midterms: 2, midterm_where: "cbtf", platforms: ["Canvas", "PrairieLearn", "Smartphysics"], textbook: "required" });
  // the card keeps it short; Details has how the course is run (#544)
  await (await myReviews(page)).getByRole("button", { name: "Details" }).click();
  const grid = page.getByRole("dialog").getByTestId("review-details-grid");
  await expect(grid).toContainText("The finalGroup poster");
  await expect(grid).toContainText("Midterms2 midterms, at the CBTF");
  await expect(grid).toContainText("Assignment platformCanvas, PrairieLearn and Smartphysics");
  await expect(grid).toContainText("The textbookRequired");
  await page.keyboard.press("Escape");
});

test("a typed platform with contact details isn't posted (#456)", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL);
  await page.goto("./reviews/?write=1&course=CS124");
  const form = page.getByRole("form", { name: "Write a review" });
  await form.getByLabel("When you took it").selectOption({ label: "Spring 2026" });
  await form.getByLabel("Professor", { exact: true }).selectOption("lewis|colleen");
  await form.getByRole("radio", { name: "4, very good" }).check({ force: true });
  await form.getByLabel("Hours a week on this class").fill("9");
  await form.getByText("Major", { exact: true }).click();
  await form.getByRole("group", { name: "Attendance" }).getByText("Required", { exact: true }).click();
  await form.getByRole("radio", { name: "3, average" }).check({ force: true });
  await form.getByText("Yes", { exact: true }).click();
  await form.getByRole("button", { name: /How the course is run/ }).click();
  const platforms = form.getByRole("group", { name: /Assignment platform/ });
  await platforms.getByText("Other platform", { exact: true }).click();
  await platforms.getByRole("textbox", { name: "The platform's name" }).fill("text 217-555-0123");
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("alert")).toHaveText("Take the phone number out of the platform you typed: reviews can't include contact details.");
  expect(b.posted).toHaveLength(0);
});

test("the class sums up how the course is run once 3 answer (#456)", async ({ page, baseURL }) => {
  const run = (final_format: string | null, platforms: string[], textbook: string | null, term: string) => ({ ...approved("challen|geoffrey", ""), final_format, platforms, textbook, term });
  await backend(page, baseURL, [
    run("in_person", ["Canvas", "PrairieLearn"], "required", "2026-sp"),
    run("in_person", ["PrairieLearn"], "required", "2026-sp"),
    run("online", ["PrairieLearn"], null, "2025-fa"),
    run(null, [], null, "2025-fa"),
  ]);
  await page.goto("./reviews/?course=CS124");
  const box = page.getByTestId("review-course-results").getByTestId("student-reviews");
  await expect(box.getByTestId("course-run-summary")).toHaveText("Final: in-person exam, 2 of 3 who answered. Assignment platform: PrairieLearn, 3 of 3 who answered.");
  // with the term filter, Spring 2026 has only 2 answers: no summary
  await box.getByTestId("review-term").selectOption("2026-sp");
  await expect(box.getByTestId("course-run-summary")).toHaveCount(0);
});

test("a draft saved before quality was asked keeps, and Post it asks for quality first (#426)", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL);
  await page.addInitScript(() => {
    const old = { s: "CS", n: "124", term: "2026-sp", prof: null, profName: null, hours: 8, major: true, attendance: "optional", difficulty: 3, again: true, tags: [], comment: "", saved: "2026-11-29" };
    if (!localStorage.getItem("illini-scheduler:reviews:v1")) localStorage.setItem("illini-scheduler:reviews:v1", JSON.stringify([old]));
  });
  await page.goto("./reviews/?write=1");
  const mine = page.getByTestId("review-drafts");
  await expect(mine.getByTestId("review-status")).toContainText("not posted.");
  await mine.getByRole("button", { name: "Post it" }).click();
  const form = page.getByRole("form", { name: "Write a review" });
  await expect(form.getByRole("alert")).toHaveText("Add how good the class was (1 to 5), then post it.");
  await expect(form.getByRole("combobox", { name: "Course" })).toHaveValue("CS 124");
  expect(b.posted).toHaveLength(0);
  await form.getByRole("radio", { name: "3, good" }).check({ force: true });
  // it named no professor, and CS 124 lists some: the form asks for one (D134.7)
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("alert")).toHaveText("Add the professor you had.");
  expect(b.posted).toHaveLength(0);
  await form.getByLabel("Professor", { exact: true }).selectOption("challen|geoffrey");
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("status")).toHaveText("Posted your review of CS 124, Spring 2026. It shows on the course page and on My reviews.");
  expect(b.posted[0]).toMatchObject({ quality: 3, hours: 8, professor: "challen|geoffrey" });
});

test("a class taught by a teaching assistant: pick it in the Professor list, and it's posted with no professor (D137)", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL);
  await page.goto("./reviews/?write=1&course=CS124");
  const form = page.getByRole("form", { name: "Write a review" });
  await form.getByLabel("When you took it").selectOption({ label: "Spring 2026" });
  await form.getByLabel("Professor", { exact: true }).selectOption({ label: "A teaching assistant (TA)" });
  await form.getByRole("radio", { name: "4, very good" }).check({ force: true });
  await form.getByLabel("Hours a week on this class").fill("6");
  await form.getByText("Major", { exact: true }).click();
  await form.getByRole("group", { name: "Attendance" }).getByText("Required", { exact: true }).click();
  await form.getByRole("radio", { name: "3, average" }).check({ force: true });
  await form.getByText("Yes", { exact: true }).click();
  await expect(form.getByText("Ready to post")).toBeVisible();
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("status")).toHaveText("Posted your review of CS 124, Spring 2026. It shows on the course page and on My reviews.");
  expect(b.posted[0]).toMatchObject({ professor: null, ta: true });
  await expect(await myReviews(page)).toContainText("A teaching assistant");
});

test("a draft with quality but no professor opens in the form, which asks for the professor (D134.7)", async ({ page }) => {
  await page.addInitScript(() => {
    const d = { s: "CS", n: "124", term: "2026-sp", prof: null, profName: null, hours: 8, major: true, attendance: "optional", difficulty: 3, again: true, quality: 4, grade: null, courseTags: [], tags: [], comment: "", saved: "2026-12-01" };
    if (!localStorage.getItem("illini-scheduler:reviews:v1")) localStorage.setItem("illini-scheduler:reviews:v1", JSON.stringify([d]));
  });
  await page.goto("./reviews/?write=1");
  await page.getByTestId("review-drafts").getByRole("button", { name: "Post it" }).click();
  const form = page.getByRole("form", { name: "Write a review" });
  await expect(form.getByRole("alert")).toHaveText("Pick the professor you had, then post it.");
  await expect(form.getByTestId("review-todo")).toContainText("the professor you had");
  await expect(form.getByLabel("Professor", { exact: true })).toHaveValue("");
});

/** Reviews of CS 124 to sort and filter: terms, quality, tags and professors differ. */
const varied = () => [
  { ...approved("challen|geoffrey", "Old and great"), term: "2025-fa", quality: 5, difficulty: 2, course_tags: ["Curved exams"] },
  { ...approved(null, "Hard and poor"), term: "2026-sp", quality: 1, difficulty: 5, tags: ["Hard exams"], course_tags: ["Weekly homework"] },
  { ...approved("lewis|colleen", "From before stars"), term: "2026-fa", quality: null, difficulty: 4, course_tags: [] },
  { ...approved("challen|geoffrey", "Good with homework"), term: "2026-sp", quality: 4, difficulty: 1, course_tags: ["Weekly homework", "Curved exams"] },
  { ...approved(null, "Fine"), term: "2025-fa", quality: 3, difficulty: 3, course_tags: [] },
];
const comments = (box: import("@playwright/test").Locator) => box.getByTestId("public-review").locator("p.whitespace-pre-line").allTextContents();

test("a course page's reviews sort and filter, the choices stay in the link, and grades show only as totals (#426)", async ({ page, baseURL }) => {
  const grades = [{ subject: "CS", number: "124", professor: null, graded: 12, a: 7, b: 3, c: 1, d: 0, f: 0, pass: 0, withdrew: 1 }];
  await backend(page, baseURL, varied(), true, grades);
  await page.goto("./course/CS/124/");
  const box = page.getByTestId("student-reviews");
  await expect(box.getByRole("heading", { name: "Student reviews (5)" })).toBeVisible();
  await expect(box.getByTestId("review-overview")).toContainText("Quality 3.3 of 5 from 4 reviews");
  await expect(box.getByRole("list", { name: "Course tags picked most" }).getByRole("listitem")).toHaveText(["Curved exams", "Weekly homework"]);
  await expect(box.getByTestId("review-grades")).toHaveText("Grades reviewers got (from 12, as they told us): A 58%, B 25%, C 8%, W 8%");
  await box.getByRole("button", { name: "Show all 5 reviews" }).click();
  // newest term first by default
  expect(await comments(box)).toEqual(["From before stars", "Hard and poor", "Good with homework", "Old and great", "Fine"]);
  // from before stars: the Quality bar is empty with a hyphen (#544)
  await expect(box.getByTestId("public-review").first().getByTestId("review-quality")).toContainText("-");
  await expect(box.getByTestId("public-review").first().getByRole("meter", { name: "Quality" })).toHaveCount(0);
  await expect(box.getByTestId("public-review").nth(1).getByRole("meter", { name: "Quality" })).toHaveAttribute("aria-valuetext", "1 / 5");
  // no review shows a grade
  for (const card of await box.getByTestId("public-review").all()) await expect(card).not.toContainText(/grade/i);

  await box.getByTestId("review-sort").selectOption({ label: "Highest quality" });
  expect(await comments(box)).toEqual(["Old and great", "Good with homework", "Fine", "Hard and poor", "From before stars"]);
  await box.getByTestId("review-tag").selectOption("Weekly homework");
  expect(await comments(box)).toEqual(["Good with homework", "Hard and poor"]);
  await expect(box.getByTestId("review-filter-count")).toContainText("2 of 5 reviews");
  await box.getByTestId("review-prof").selectOption({ label: "Geoffrey Challen" });
  expect(await comments(box)).toEqual(["Good with homework"]);
  await expect(page).toHaveURL(/\?sort=best&tag=Weekly\+homework&by=challen%7Cgeoffrey$/);

  // a link keeps them
  await page.reload();
  await expect(box.getByTestId("review-sort")).toHaveValue("best");
  await expect(box.getByTestId("public-review")).toHaveCount(1);
  await box.getByRole("button", { name: "Clear filters" }).click();
  await expect(box.getByTestId("public-review")).toHaveCount(4);
  await expect(page).toHaveURL(/\?sort=best$/);
  await box.getByTestId("review-stars").selectOption({ label: "4 stars and up" });
  await box.getByTestId("review-term").selectOption({ label: "Fall 2025" });
  expect(await comments(box)).toEqual(["Old and great"]);
  await box.getByTestId("review-term").selectOption({ label: "Fall 2026" });
  await expect(box).toContainText("No reviews match these filters.");
});

test("on the Reviews page, a professor's reviews sort and filter, with their grades once there are enough (#426)", async ({ page, baseURL }) => {
  const grades = [{ subject: "CS", number: "124", professor: "challen|geoffrey", graded: 5, a: 3, b: 1, c: 0, d: 0, f: 0, pass: 1, withdrew: 0 }];
  await backend(page, baseURL, varied(), true, grades);
  await page.goto("./reviews/?course=CS124&prof=challen%7Cgeoffrey");
  const ours = page.getByTestId("our-reviews");
  await expect(ours.getByTestId("review-grades")).toContainText("A 60%, B 20%, Pass 20%");
  expect(await comments(ours)).toEqual(["Good with homework", "Old and great"]);
  // no professor filter here: the list is one professor's
  await expect(ours.getByTestId("review-prof")).toHaveCount(0);
  await ours.getByTestId("review-sort").selectOption({ label: "Oldest term" });
  expect(await comments(ours)).toEqual(["Old and great", "Good with homework"]);
  await expect(page).toHaveURL(/course=CS124&prof=challen%7Cgeoffrey&sort=old$/);
  // picking another professor starts their list unfiltered
  await page.getByTestId("review-profs").getByRole("button", { name: /Colleen Lewis/ }).click();
  await expect(page).toHaveURL(/prof=lewis%7Ccolleen$/);
  await expect(ours.getByTestId("review-grades")).toHaveCount(0);
});

test("375px, signed out: every review has Ask for removal with its id beside Details, on the Reviews page and a course page (#394)", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const reviews = [approved("challen|geoffrey", "Removal link review")];
  await backend(page, baseURL, reviews);
  const id = reviews[0].id;
  const check = async (card: import("@playwright/test").Locator) => {
    const link = card.getByTestId("removal-email");
    await expect(link).toHaveText("Ask for removal");
    await expect(link).toHaveAttribute("href", `mailto:illinischeduler@gmail.com?subject=${encodeURIComponent(`Removal request: review ${id}`)}`);
    // just the link, on one row with Details (#544)
    await expect(card).not.toContainText("illinischeduler@gmail.com");
    const [a, d] = [await link.boundingBox(), await card.getByRole("button", { name: "Details" }).boundingBox()];
    expect(Math.abs(a!.y + a!.height - (d!.y + d!.height))).toBeLessThan(4);
  };
  await page.goto("./reviews/?course=CS124&prof=challen%7Cgeoffrey");
  await check(page.getByTestId("our-reviews").getByTestId("public-review").first());
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.goto("./course/CS/124/");
  await check(page.getByTestId("student-reviews").getByTestId("public-review").first());
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("syllabus facts: the grade split must reach 100%, points convert, and no file is taken (#529)", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL);
  await page.goto("./reviews/?write=1&course=CS124");
  const form = page.getByRole("form", { name: "Write a review" });
  const step = form.getByRole("button", { name: /From the syllabus/ });
  // folded to start, like how the course is run (D148.3)
  await expect(step).toHaveAttribute("aria-expanded", "false");
  await form.getByLabel("When you took it").selectOption({ label: "Spring 2026" });
  await form.getByLabel("Professor", { exact: true }).selectOption("lewis|colleen");
  await form.getByRole("radio", { name: "4, very good" }).check({ force: true });
  await form.getByLabel("Hours a week on this class").fill("9");
  await form.getByText("Major", { exact: true }).click();
  await form.getByRole("group", { name: "Attendance", exact: true }).getByText("Required", { exact: true }).click();
  await form.getByRole("radio", { name: "3, average" }).check({ force: true });
  await form.getByText("Yes", { exact: true }).click();

  await step.click();
  await expect(form.locator('input[type="file"]')).toHaveCount(0);
  const weights = form.getByTestId("syllabus-weights");
  await weights.getByRole("button", { name: "Add a part" }).click();
  await weights.getByLabel("Part 1 of the grade").fill("Final exam");
  await weights.getByLabel("Final exam: percent").fill("40");
  await weights.getByRole("button", { name: "Add a part" }).click();
  await weights.getByLabel("Part 2 of the grade").fill("Homework");
  await weights.getByLabel("Homework: percent").fill("50");
  await expect(form.getByTestId("syllabus-total")).toHaveText("Total 90%, needs to be 100%");
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("alert")).toContainText("100");
  expect(b.posted).toHaveLength(0);

  // in points: 300 and 450 of 750 are 40% and 60%
  await weights.getByText("Graded in points").click();
  await weights.getByLabel("Final exam: points").fill("300");
  await weights.getByLabel("Homework: points").fill("450");
  await weights.getByLabel("Homework: how many of the lowest scores are dropped (0 to 10)").fill("2");
  await expect(form.getByTestId("syllabus-total")).toHaveText("Total 100%");
  await form.getByRole("group", { name: "Letter grades" }).getByText("Curved", { exact: true }).click();
  const link = form.getByLabel(/Public syllabus link/);
  await link.fill("https://canvas.illinois.edu/courses/1/assignments/syllabus");
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("alert")).toContainText("Canvas");
  expect(b.posted).toHaveLength(0);
  await link.fill("");
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("status")).toHaveText("Posted your review of CS 124, Spring 2026. It shows on the course page and on My reviews.");
  expect(b.posted[0].syllabus).toMatchObject({
    weights: [
      { part: "Final exam", pct: 40 },
      { part: "Homework", pct: 60, drop: 2 },
    ],
    cutoffs: "curved",
    link: null,
  });
});

test("approved syllabus facts show by professor, the split most students gave (#529)", async ({ page, baseURL }) => {
  const facts = (pct: number) => ({ ...approved("challen|geoffrey", ""), term: "2026-sp", syllabus: { weights: [{ part: "Final exam", pct }, { part: "Homework", pct: 100 - pct }], cutoffs: "curved", a_cutoff: null, attendance: null, late: null, late_n: null, extra_credit: null, group_work: null, link: null } });
  await backend(page, baseURL, [facts(40), facts(40), facts(30), approved("challen|geoffrey", "")]);
  await page.goto("./reviews/?course=CS124&prof=challen|geoffrey");
  const box = page.getByTestId("prof-syllabus");
  await expect(box).toContainText("Final exam 40%");
  await expect(box).toContainText("Curved");
  await expect(box).toContainText("From 3 students, Spring 2026; 2 gave this split.");
});

test("a review's Details view shows every answer, and opens and closes by keyboard (#537)", async ({ page, baseURL }) => {
  const r = { ...approved("challen|geoffrey", "Start the MPs early."), term: "2026-fa", final_format: "other", final_other: "Group poster", midterms: 2, midterm_where: "cbtf", platforms: ["PrairieLearn"], textbook: "optional" };
  await backend(page, baseURL, [r]);
  await page.goto("./reviews/?course=CS124&prof=challen%7Cgeoffrey");
  const card = page.getByTestId("our-reviews").getByTestId("public-review");
  const open = card.getByRole("button", { name: "Details" });
  await open.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { level: 2 })).toHaveText("CS 124, Fall 2026");
  const grid = dialog.getByTestId("review-details-grid");
  await expect(grid).toContainText("The finalGroup poster");
  await expect(grid).toContainText("Midterms2 midterms, at the CBTF");
  await expect(grid).toContainText("Assignment platformPrairieLearn");
  await expect(grid).toContainText("The textbookOptional");
  await expect(dialog).toContainText("Start the MPs early.");
  await expect(dialog.getByTestId("removal-email")).toBeVisible();
  // never a grade on another student's review
  await expect(dialog).not.toContainText(/grade/i);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
});

test("a review the server already holds is not shown as posted, and says how to replace it", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL);
  b.status = 409;
  await page.goto("./reviews/?course=CS124&prof=challen%7Cgeoffrey");
  await page.getByRole("button", { name: "Review Geoffrey Challen" }).click();
  const form = page.getByRole("form", { name: "Write a review" });
  await form.getByLabel("When you took it").selectOption({ label: "Spring 2026" });
  await form.getByRole("radio", { name: "4, very good" }).check({ force: true });
  await form.getByLabel("Hours a week on this class").fill("9");
  await form.getByText("Major", { exact: true }).click();
  await form.getByRole("group", { name: "Attendance" }).getByText("Required", { exact: true }).click();
  await form.getByRole("radio", { name: "3, average" }).check({ force: true });
  await form.getByText("Yes", { exact: true }).click();
  await form.getByRole("button", { name: "Add Engaging" }).click();
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("status")).toHaveCount(0);
  await expect(form.getByRole("alert")).toContainText("Your earlier review of CS 124, Spring 2026 is still on the site, so this one wasn't added. To replace it, delete the earlier one on My reviews");
});

test("My reviews asks a signed-out student to sign in, and shows nothing until then", async ({ page, baseURL }) => {
  await backend(page, baseURL);
  await page.goto("./reviews/mine/");
  await expect(page.getByTestId("my-reviews-signin")).toContainText("Sign in with your Illinois account to see your reviews.");
  await expect(page.getByTestId("my-posted-reviews")).toHaveCount(0);
  await expect(page.getByTestId("review-drafts")).toHaveCount(0);
});
