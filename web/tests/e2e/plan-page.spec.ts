import { expect, test } from "@playwright/test";

// The four-year plan page (#526): opens from the Plan menu, shows terms by academic year with winter terms when asked,
// and holds what Add to plan put in from a course page and the degree checklist.
test("the plan page: Plan menu, winter terms, and Add to plan from a course page and the checklist", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./");
  await page.getByRole("button", { name: "Plan" }).click();
  await page.getByRole("link", { name: "Four-year plan" }).first().click();
  await expect(page).toHaveURL(/\/plan\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "Four-year plan" })).toBeVisible();

  // what the student has taken is added here, and is the checklist's My courses
  const taken = page.getByTestId("plan-taken");
  await taken.getByLabel("Course code").fill("STAT 107");
  await taken.getByRole("button", { name: "Add" }).click();
  await expect(taken.getByTestId("my-courses")).toContainText("STAT 107");
  await page.goto("./degree/");
  await expect(page.getByTestId("my-courses")).toContainText("STAT 107");
  await page.goto("./plan/");

  const plan = page.getByTestId("plan");
  await plan.getByLabel("Expected graduation").selectOption({ label: "Spring 2029" });
  await expect(plan.getByTestId("plan-year").first().getByTestId("plan-term")).not.toHaveCount(0);
  const before = await plan.getByTestId("plan-term").count();
  await plan.getByLabel("Winter terms").check();
  await expect(plan.locator('[data-testid="plan-term"][data-term$="-wi"]').first()).toBeVisible();
  expect(await plan.getByTestId("plan-term").count()).toBeGreaterThan(before);

  // a course page's Add to plan puts the course into the term picked
  await page.goto("./course/MATH/231/");
  const add = page.getByTestId("add-to-plan");
  await add.locator("select").selectOption({ label: "Fall 2027" });
  await expect(add).toHaveAttribute("data-term", "2027-fa");
  await expect(add).toContainText("In plan: Fall 2027");
  await page.getByTestId("open-plan").click();
  await expect(page.locator('[data-testid="plan-term"][data-term="2027-fa"] [data-testid="plan-course"][data-code="MATH 231"]')).toBeVisible();

  // the degree checklist sees the same plan, and its options have Add to plan too
  await page.goto("./degree/?p=finance-data-science");
  await page.getByRole("button", { name: "Use this list" }).click(); // a link opens as shared; keep it as our own
  const menu = page.getByLabel(/^Add .+ to your four-year plan$/).first();
  const code = (await menu.getAttribute("aria-label"))!.replace(/^Add (.+) to your four-year plan$/, "$1");
  await menu.selectOption({ label: "Spring 2028" });
  await expect(page.getByLabel(`${code} is planned for Spring 2028: move it to another term`).first()).toBeAttached();
  await page.goto("./plan/");
  await expect(page.locator(`[data-testid="plan-term"][data-term="2028-sp"] [data-testid="plan-course"][data-code="${code}"]`)).toBeVisible();
  await expect(page.getByTestId("plan-requirement").first()).toBeVisible(); // the program's requirements, with their finish terms
});

test("the schedule builder adds its courses to the plan's term", async ({ page }) => {
  await page.goto("./course/MATH/231/");
  await page.getByRole("button", { name: "Add to schedule" }).first().click();
  await page.goto("./schedule/");
  await page.getByTestId("plan-from-cart").click();
  await expect(page.getByTestId("plan-from-cart-said")).toContainText("Added MATH 231 to");
  await page.getByTestId("plan-from-cart").click(); // a second press adds nothing twice
  await expect(page.getByTestId("plan-from-cart-said")).toContainText("Nothing new to add");
  await page.getByTestId("plan-from-cart-said").getByRole("link", { name: "Open four-year plan" }).click();
  await expect(page.locator('[data-testid="plan-course"][data-code="MATH 231"]')).toHaveCount(1);
});

test("375px: the plan page doesn't scroll sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./plan/?g=2029-sp&gw=1&pl=2027-fa.MATH231_2028-wi.STAT107");
  await expect(page.locator('[data-testid="plan-term"][data-term="2028-wi"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
