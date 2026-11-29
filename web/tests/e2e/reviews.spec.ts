import { expect, test } from "@playwright/test";

// The Reviews page (#128, D84): a header tab with a form for a course review. Posting needs the review server (#89,
// #132), so a review is saved as a draft in this browser and nothing is sent anywhere.
test("write a review of a course and keep it as a draft that survives a reload", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET") sent.push(r.url());
  });
  await page.goto("./");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Reviews" }).click();
  await expect(page.getByRole("heading", { name: "Reviews", level: 1 })).toBeVisible();

  const form = page.getByRole("form", { name: "Write a review" });
  await form.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByRole("alert")).toHaveText("Type a course code like CS 124.");

  await form.getByLabel("Course").fill("cs124");
  await expect(page.getByTestId("review-course")).toContainText("Introduction to Computer Science I");
  await form.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByRole("alert")).toHaveText("Add the term you took it, hours a week (0 to 40), difficulty, whether you'd take it again.");

  await form.getByLabel("When you took it").selectOption({ label: "Spring 2026" });
  await form.getByLabel("Hours a week outside class").fill("8");
  await form.getByText("4 Hard").click();
  await form.getByText("Yes", { exact: true }).click();
  await form.getByLabel(/Your review/).fill("Weekly quizzes. Start the MPs early.");
  await form.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByRole("status")).toHaveText("Saved your draft for CS 124, Spring 2026.");

  const drafts = page.getByTestId("review-drafts");
  await expect(drafts.getByRole("listitem")).toHaveCount(1);
  await expect(drafts).toContainText("8 hours a week, difficulty 4 of 5, would take it again");
  await expect(drafts).toContainText("Start the MPs early.");

  await page.reload();
  await expect(page.getByTestId("review-drafts").getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Delete the draft for CS 124, Spring 2026" }).click();
  await expect(page.getByTestId("review-drafts")).toContainText("None yet.");
  expect(sent).toEqual([]);
});

test("an unknown course code is caught, and ?course= starts the form on a course", async ({ page }) => {
  await page.goto("./reviews/?course=MATH221");
  const form = page.getByRole("form", { name: "Write a review" });
  await expect(form.getByLabel("Course")).toHaveValue("MATH 221");
  await expect(page.getByTestId("review-course")).toContainText("Calculus I");
  await form.getByLabel("Course").fill("ZZZ 999");
  await expect(page.getByTestId("review-course")).toHaveText("Not in the course data this site has.");
  await form.getByRole("button", { name: "Save draft" }).click();
  await expect(form.getByRole("alert")).toHaveText("ZZZ 999 isn't in the course data this site has. Check the code.");
});
