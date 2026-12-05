import { expect, test, type Page, type Request, type Route } from "@playwright/test";

// The Reviews page (#128, D84): find reviews (class, then professor, then their reviews) or write one. Posting signs the
// student in with Google (Supabase Auth) and sends the review to POST /v1/reviews with that sign-in (#132, D100); reviews
// are read back from Supabase's course_reviews view. These tests answer all of it from a stub backend, never the real one.

/** A request that could carry what the student typed: one with a body (not GET or HEAD; Next.js prefetches links with
 * HEAD), or any request to another site. */
const sends = (r: Request, base: string | undefined) => !["GET", "HEAD"].includes(r.method()) || new URL(r.url()).host !== new URL(base!).host;

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const SUPABASE_HOST = "gdohyixadwipbmeennlt.supabase.co";

/**
 * A stub backend. Google sign-in (Supabase's /authorize) sends the browser straight back with a token after the #, and
 * is on unless `google` is false. POST /v1/reviews answers `status` (201 unless changed) and keeps each body and token;
 * reports are kept too; the course_reviews view answers `reviews`. Any other request that could carry what the student
 * typed is kept in `other`.
 */
async function backend(page: Page, baseURL: string | undefined, reviews: unknown[] = [], google = true) {
  const b = { status: 201, posted: [] as Record<string, unknown>[], tokens: [] as (string | null)[], reports: [] as string[], other: [] as string[] };
  const preflight = (route: Route) => route.request().method() === "OPTIONS" && route.fulfill({ status: 204, headers: CORS });
  await page.route("**/auth/v1/settings", async (route) => (await preflight(route)) || route.fulfill({ json: { external: { google } }, headers: CORS }));
  await page.route("**/auth/v1/authorize?*", (route) => {
    const back = new URL(route.request().url()).searchParams.get("redirect_to")!;
    return route.fulfill({ status: 302, headers: { Location: `${back}#access_token=test-token&token_type=bearer&expires_in=3600` } });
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
  await page.route("**/rest/v1/course_reviews*", async (route) => (await preflight(route)) || route.fulfill({ json: reviews, headers: CORS }));
  page.on("request", (r) => {
    if (sends(r, baseURL) && new URL(r.url()).host !== SUPABASE_HOST) b.other.push(`${r.method()} ${r.url()}`);
  });
  return b;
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
    { course: "CS 225", text: "A review for another course.", date: "2026-05-03" },
  ],
  fetched_at: "2026-11-20",
};

test("the first view offers both: find reviews and write one", async ({ page }) => {
  await page.goto("./");
  await page.getByTestId("sign-in-menu").click();
  await page.getByTestId("account-panel").getByRole("link", { name: "Reviews" }).click();
  await expect(page.getByRole("heading", { name: "Reviews", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Find reviews" })).toBeInViewport();
  await expect(page.getByRole("combobox", { name: "Class" })).toBeInViewport();
  await expect(page.getByRole("heading", { name: "Write a review" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Write a review" })).toBeInViewport();
});

test("find reviews: search a class, pick a professor, see their reviews by source", async ({ page, baseURL }) => {
  await backend(page, baseURL);
  await page.route("**/data/course/CS/124.json", async (route) => {
    const res = await route.fetch();
    const course = await res.json();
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
  await expect(profs.nth(1)).toContainText("Geoffrey ChallenTeaching Fall 2026, RMP 4.4 from 31");
  await expect(results).toContainText("Pick a professor to see their reviews.");

  await profs.filter({ hasText: "Geoffrey Challen" }).click();
  await expect(page).toHaveURL(/course=CS124&prof=challen%7Cgeoffrey/);
  const panel = page.getByTestId("prof-reviews");
  await expect(panel.getByRole("heading", { level: 3 })).toHaveText("Geoffrey Challen, CS 124");
  await expect(page.getByTestId("our-reviews")).toContainText("No reviews of CS 124 yet.");
  const rmp = page.getByTestId("prof-rmp");
  await expect(rmp).toContainText("31 ratings (all courses)");
  await expect(rmp.getByRole("link", { name: "Their Rate My Professors page" })).toHaveAttribute("href", RMP.url);
  await expect(rmp).toContainText("Lectures are great and the MPs teach you a lot.");
  await expect(rmp).not.toContainText("A review for another course."); // only this course's, when it has some

  // Lewis has no profile; Back returns to the step before
  await profs.filter({ hasText: /(C\.|Colleen) Lewis/ }).click();
  await expect(page.getByTestId("prof-rmp")).toContainText(/No Rate My Professors profile matched to (C\.|Colleen) Lewis\./);
  await page.goBack();
  await expect(panel.getByRole("heading", { level: 3 })).toHaveText("Geoffrey Challen, CS 124");
});

test("a class with many professors has a box to find one by name", async ({ page }) => {
  await page.route("**/data/course/CS/124.json", async (route) => {
    const res = await route.fetch();
    const course = await res.json();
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

test("reviews show under their professor, the course's others behind a button, and each can be reported", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL, [
    ...[1, 2, 3, 4, 5].map((i) => approved("challen|geoffrey", `Challen review ${i}`)),
    approved(null, "A review that names no professor shown."),
  ]);
  await page.goto("./reviews/?course=CS124&prof=challen%7Cgeoffrey");
  const ours = page.getByTestId("our-reviews");
  await expect(ours.getByTestId("public-review")).toHaveCount(5);
  await expect(ours).toContainText("Challen review 1");
  await expect(ours).toContainText("10 hours a week, difficulty 3 of 5, would take it again.");
  await ours.getByRole("button", { name: "Show 1 other review of CS 124" }).click();
  await expect(ours.getByTestId("public-review")).toHaveCount(6);
  await expect(ours).toContainText("A review that names no professor shown.");
  // a reader can report one, with a reason
  const first = ours.getByTestId("public-review").first();
  await first.getByRole("button", { name: "Report" }).click();
  await first.getByRole("button", { name: "Spam or fake" }).click();
  // it signs in with Google, comes back, asks to confirm, and sends the report
  const confirm = page.getByTestId("review-confirm");
  await expect(confirm).toContainText("Report this review as \u201cSpam or fake\u201d?");
  expect(b.reports).toEqual([]);
  await confirm.getByRole("button", { name: "Report it" }).click();
  await expect(page.getByTestId("review-notice")).toHaveText("Reported. Thanks.");
  expect(b.reports).toEqual(["Spam or fake Bearer test-token"]);
  expect(page.url()).not.toMatch(/report=|access_token/);
});

test("a review on a course page can be reported, and signing in comes back to that course page (#383)", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL, [1, 2, 3, 4, 5].map((i) => approved(null, `Course page review ${i}`)));
  await page.goto("./course/CS/124/");
  const box = page.getByTestId("student-reviews");
  const first = box.getByTestId("public-review").first();
  await first.getByRole("button", { name: "Report" }).click();
  await first.getByRole("button", { name: "Personal attack" }).click();
  const confirm = page.getByTestId("review-confirm");
  await expect(confirm).toContainText("Report this review as “Personal attack”?");
  await expect(page).toHaveURL(/\/course\/CS\/124\/$/);
  expect(b.reports).toEqual([]);
  await confirm.getByRole("button", { name: "Report it" }).click();
  await expect(box.getByTestId("review-notice")).toHaveText("Reported. Thanks.");
  expect(b.reports).toEqual(["Personal attack Bearer test-token"]);
  expect(page.url()).not.toMatch(/report=|access_token|signin=/);
  expect(b.other).toEqual([]);
});

test("a professor's details on a course page sum up the reviews here that name them, apart from RMP (#155)", async ({ page, baseURL }) => {
  await backend(page, baseURL, [
    approved("lewis|colleen", "One"),
    { ...approved("lewis|colleen", "Two"), again: false, difficulty: 4, hours: 6, tags: ["Clear lectures", "Tough grader"] },
    approved(null, "Names no professor"),
  ]);
  await page.goto("./course/CS/124/");
  // her row is open from the start: the top professor's is (D122.4); open it if she isn't the top one
  const lewis = page.getByRole("button", { name: /^(Show|Hide) details for Colleen Lewis$/ });
  await expect(page.getByTestId("prof-row").first().locator('th[scope="row"] button[aria-expanded="true"]')).toBeVisible();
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
    const course = await res.json();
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
  await form.getByLabel("Hours a week on this class").fill("9");
  await form.getByText("Major", { exact: true }).click();
  await form.getByText("Required", { exact: true }).click();
  await form.getByRole("radio", { name: "3, average" }).check({ force: true });
  await form.getByText("Yes", { exact: true }).click();
  await form.getByRole("button", { name: "Add Engaging" }).click();
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("status")).toHaveText("Posted your review of CS 124, Spring 2026. It shows on the course page and here.");
  // the sign-in token is gone from the address, and so is the review to post
  await expect(page).toHaveURL(/course=CS124&prof=challen%7Cgeoffrey/);
  expect(page.url()).not.toMatch(/post=|access_token/);

  // what was sent: the answers and the professor's key, with the sign-in; nothing about who the student is in the body
  expect(b.posted).toHaveLength(1);
  const sent = b.posted[0];
  expect(Object.keys(sent).sort()).toEqual(["again", "attendance", "comment", "difficulty", "hours", "major", "number", "professor", "subject", "tags", "term"]);
  expect(sent).toMatchObject({ subject: "CS", number: "124", term: "2026-sp", professor: "challen|geoffrey", hours: 9, major: true, attendance: "required", difficulty: 3, again: true, tags: ["Engaging"] });
  expect(b.tokens).toEqual(["Bearer test-token"]);
  expect(b.other).toEqual([]);

  await page.getByRole("button", { name: "Back to reviews" }).click();
  await expect(page.getByTestId("review-profs").getByRole("button", { name: /Geoffrey Challen/ })).toContainText("1 of yours");
  const mine = page.getByTestId("prof-drafts");
  await expect(mine).toContainText("Geoffrey Challen");
  await expect(mine.getByTestId("draft-tags")).toHaveText("Engaging");
  await expect(mine.getByTestId("review-status")).toContainText("Posted");
});

test("a review that couldn't be posted stays here, and posts later after signing in again", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL);
  b.status = 503;
  await page.goto("./reviews/?write=1&course=CS124");
  const form = page.getByRole("form", { name: "Write a review" });
  await form.getByLabel("When you took it").selectOption({ label: "Fall 2025" });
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
  await expect(mine.getByTestId("review-status")).toContainText("Posted");
  expect(b.posted).toHaveLength(2);
  expect(b.tokens).toEqual(["Bearer test-token", "Bearer test-token"]);
  // a second review of the same course and term isn't offered
  await form.getByLabel("When you took it").selectOption({ label: "Fall 2025" });
  await form.getByLabel("Hours a week on this class").fill("6");
  await form.getByText("Non-major", { exact: true }).click();
  await form.getByText("Not required", { exact: true }).click();
  await form.getByRole("radio", { name: "2, easy" }).check({ force: true });
  await form.getByText("No", { exact: true }).click();
  await form.getByRole("combobox", { name: "Course" }).fill("CS 124");
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form.getByRole("alert")).toHaveText("You already posted a review of CS 124 for Fall 2025. Pick another term.");
  expect(b.posted).toHaveLength(2);
});

test("a comment with an email address or phone number isn't posted, and the form says why (#134)", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL);
  await page.goto("./reviews/?course=CS124&write=1");
  const form = page.getByRole("form", { name: "Write a review" });
  await form.getByRole("combobox", { name: "Course" }).fill("CS 124");
  await form.getByLabel("When you took it").selectOption({ label: "Spring 2026" });
  await form.getByLabel("Hours a week on this class").fill("9");
  await form.getByText("Major", { exact: true }).click();
  await form.getByText("Required", { exact: true }).click();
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
    "Add the term you took it, hours a week (0 to 40), whether it's for your major, attendance, difficulty, whether you'd take it again.",
  );

  await form.getByLabel("When you took it").selectOption({ label: "Spring 2026" });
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
  await expect(form.getByRole("status")).toHaveText("Posted your review of CS 124, Spring 2026. It shows on the course page and here.");
  expect(b.posted[0]).toMatchObject({ professor: null, tags: ["Clear lectures", "Hard exams"], comment: "Weekly quizzes. Start the MPs early." });

  const drafts = page.getByTestId("review-drafts");
  await expect(drafts.locator(":scope > ul > li")).toHaveCount(1);
  await expect(drafts.getByTestId("draft-tags").getByRole("listitem")).toHaveText(["Clear lectures", "Hard exams"]);
  await expect(drafts).toContainText("8 hours a week, difficulty 4 of 5, would take it again. Not for their major, attendance not required.");
  await expect(drafts).toContainText("Start the MPs early.");

  await page.reload();
  await expect(page.getByTestId("review-drafts").locator(":scope > ul > li")).toHaveCount(1);
  await page.getByRole("button", { name: "Remove your review of CS 124, Spring 2026, from this browser" }).click();
  await expect(page.getByTestId("review-drafts")).toContainText("None yet.");
  expect(b.posted).toHaveLength(1);
  expect(b.other).toEqual([]);
});

test("before Google sign-in is turned on, Post review keeps the review and says so", async ({ page, baseURL }) => {
  const b = await backend(page, baseURL, [], false);
  await page.goto("./reviews/?write=1&course=CS124");
  const form = page.getByRole("form", { name: "Write a review" });
  await expect(form).toContainText("Posting opens once sign-in is set up.");
  await form.getByLabel("When you took it").selectOption({ label: "Fall 2025" });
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
  await expect(save).toBeInViewport({ ratio: 1 });
});

test("375px, signed out: every review has an Ask for removal email with its id, on the Reviews page and a course page (#394)", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const reviews = [approved("challen|geoffrey", "Removal link review")];
  await backend(page, baseURL, reviews);
  const id = reviews[0].id;
  const check = async (card: import("@playwright/test").Locator) => {
    const link = card.getByTestId("removal-email");
    await expect(link).toHaveText("Ask for removal");
    await expect(link).toHaveAttribute("href", `mailto:illinischeduler@gmail.com?subject=${encodeURIComponent(`Removal request: review ${id}`)}`);
    await expect(card).toContainText("illinischeduler@gmail.com"); // readable without an email app
  };
  await page.goto("./reviews/?course=CS124&prof=challen%7Cgeoffrey");
  await check(page.getByTestId("our-reviews").getByTestId("public-review").first());
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.goto("./course/CS/124/");
  await check(page.getByTestId("student-reviews").getByTestId("public-review").first());
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
