import { expect, test } from "@playwright/test";

// The Reviews page (#128, D84): a header tab with a form for a course review. Posting needs the review server (#89,
// #132), so a review is saved as a draft in this browser and nothing is sent anywhere.
test("write a review of a course and keep it as a draft that survives a reload", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    // GET and HEAD carry no body; Next 16 prefetches links with HEAD
    if (r.method() !== "GET" && r.method() !== "HEAD") sent.push(`${r.method()} ${r.url()}`);
  });
  await page.goto("./");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Reviews" }).click();
  await expect(page.getByRole("heading", { name: "Reviews", level: 1 })).toBeVisible();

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

test("an unknown course code is caught, and ?course= starts the form on a course", async ({ page }) => {
  await page.goto("./reviews/?course=MATH221");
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
  await page.goto("./reviews/");
  const save = page.getByRole("button", { name: "Save draft" });
  await expect(save).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Add Clear lectures" }).click();
  await expect(save).toBeInViewport({ ratio: 1 });
});
