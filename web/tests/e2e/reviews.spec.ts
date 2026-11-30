import { expect, test, type Request } from "@playwright/test";

// The Reviews page (#128, D84): find reviews (class, then professor, then their reviews) or write one. Posting needs the
// review server (#89, #132), so a review is saved as a draft in this browser and nothing is sent anywhere.

/** A request that could carry what the student typed: one with a body (not GET or HEAD; Next.js prefetches links with
 * HEAD), or any request to another site. */
const sends = (r: Request, base: string | undefined) => !["GET", "HEAD"].includes(r.method()) || new URL(r.url()).host !== new URL(base!).host;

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
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Reviews" }).click();
  await expect(page.getByRole("heading", { name: "Reviews", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Find reviews" })).toBeInViewport();
  await expect(page.getByRole("combobox", { name: "Class" })).toBeInViewport();
  await expect(page.getByRole("heading", { name: "Write a review" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Write a review" })).toBeInViewport();
});

test("find reviews: search a class, pick a professor, see their reviews by source", async ({ page }) => {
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
  await expect(page.getByTestId("our-reviews")).toContainText("None yet.");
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

test("a class with few professors has no search box", async ({ page }) => {
  await page.goto("./reviews/?course=CS124");
  await expect(page.getByTestId("review-profs").getByRole("button")).toHaveCount(2);
  await expect(page.getByRole("searchbox", { name: "Find a professor" })).toHaveCount(0);
});

test("write a review of a professor from their reviews, and find it there as a draft", async ({ page, baseURL }) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    if (sends(r, baseURL)) sent.push(`${r.method()} ${r.url()}`);
  });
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
  await form.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByRole("status")).toHaveText("Saved your draft for CS 124, Spring 2026.");

  await page.getByRole("button", { name: "Back to reviews" }).click();
  await expect(page.getByTestId("review-profs").getByRole("button", { name: /Geoffrey Challen/ })).toContainText("1 draft");
  const mine = page.getByTestId("prof-drafts");
  await expect(mine).toContainText("Geoffrey Challen");
  await expect(mine.getByTestId("draft-tags")).toHaveText("Engaging");
  expect(sent).toEqual([]);
});

test("write a review of a course and keep it as a draft that survives a reload", async ({ page, baseURL }) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    if (sends(r, baseURL)) sent.push(`${r.method()} ${r.url()}`);
  });
  await page.goto("./reviews/");
  await page.getByRole("button", { name: "Write a review" }).click();
  await expect(page).toHaveURL(/write=1/);

  const form = page.getByRole("form", { name: "Write a review" });
  await form.getByRole("button", { name: "Save draft" }).click();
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
  await form.getByRole("button", { name: "Save draft" }).click();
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
  await form.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByRole("status")).toHaveText("Saved your draft for CS 124, Spring 2026.");

  const drafts = page.getByTestId("review-drafts");
  await expect(drafts.locator(":scope > ul > li")).toHaveCount(1);
  await expect(drafts.getByTestId("draft-tags").getByRole("listitem")).toHaveText(["Clear lectures", "Hard exams"]);
  await expect(drafts).toContainText("8 hours a week, difficulty 4 of 5, would take it again. Not for their major, attendance not required.");
  await expect(drafts).toContainText("Start the MPs early.");

  await page.reload();
  await expect(page.getByTestId("review-drafts").locator(":scope > ul > li")).toHaveCount(1);
  await page.getByRole("button", { name: "Delete the draft for CS 124, Spring 2026" }).click();
  await expect(page.getByTestId("review-drafts")).toContainText("None yet.");
  expect(sent).toEqual([]);
});

test("an unknown course code is caught, and a link can start the form on a course", async ({ page }) => {
  await page.goto("./reviews/?write=1&course=MATH221");
  const form = page.getByRole("form", { name: "Write a review" });
  await expect(form.getByRole("combobox", { name: "Course" })).toHaveValue("MATH 221");
  await expect(page.getByTestId("review-course")).toContainText("Calculus I");
  await form.getByRole("combobox", { name: "Course" }).fill("ZZZ 999");
  await expect(page.getByTestId("review-course")).toHaveText("Not in the course data this site has.");
  await form.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByRole("alert")).toHaveText("ZZZ 999 isn't in the course data this site has. Check the code.");
});

test("1280px: the whole form fits on the first screen, without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./reviews/?write=1");
  const save = page.getByRole("button", { name: "Save draft" });
  await expect(save).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Add Clear lectures" }).click();
  await expect(save).toBeInViewport({ ratio: 1 });
});
