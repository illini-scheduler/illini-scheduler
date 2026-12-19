import { expect, test, type Page } from "@playwright/test";

// Four-year plan 2 (#115): drag a course from the checklist's options into a term and between terms, the same moves
// with a "Move to" menu (keyboard and screen readers), and the layout at 375px.
const PLAN = "./plan/?p=finance-data-science&g=2028-fa&pl=2027-fa.MATH257_2028-sp.IS467";
const term = (page: Page, t: string) => page.locator(`[data-testid="plan-term"][data-term="${t}"]`);
const course = (page: Page, t: string, code: string) => term(page, t).locator(`[data-testid="plan-course"][data-code="${code}"]`);
const finish = (page: Page, name: string) => page.getByTestId("plan-requirement").filter({ hasText: name });

test("drag a course between terms", async ({ page }) => {
  await page.goto(PLAN);
  await expect(finish(page, "Linear algebra")).toContainText("Finished in Fall 2027");

  // between terms
  await course(page, "2027-fa", "MATH 257").dragTo(term(page, "2028-fa"));
  await expect(course(page, "2028-fa", "MATH 257")).toBeVisible();
  await expect(course(page, "2027-fa", "MATH 257")).toHaveCount(0);
  await expect(finish(page, "Linear algebra")).toContainText("Finished in Fall 2028");
  await expect(page.getByTestId("plan-said")).toHaveText("Moved MATH 257 from Fall 2027 to Fall 2028.");
  await expect(page).toHaveURL(/pl=2028-sp\.IS467_2028-fa\.MATH257/);
});

test("the same move with the keyboard, using a course's Move to menu", async ({ page }) => {
  await page.goto(PLAN);
  const menu = page.getByLabel("Move IS 467 to another term");
  await menu.focus();
  await menu.selectOption({ label: "Spring 2027" }); // what pressing a key on a focused select does
  await expect(course(page, "2027-sp", "IS 467")).toBeVisible();
  await expect(course(page, "2028-sp", "IS 467")).toHaveCount(0);
  await expect(page.getByTestId("plan-said")).toHaveText("Moved IS 467 from Spring 2028 to Spring 2027.");
  // the menu offers every other term, and the course page link isn't a drag handle
  await expect(page.getByLabel("Move MATH 257 to another term").locator("option")).toHaveText(["Move to…", "Spring 2027", "Spring 2028", "Fall 2028"]);
  await expect(course(page, "2027-fa", "MATH 257").getByRole("link", { name: "MATH 257" })).toHaveAttribute("draggable", "false");
});

test("375px: terms stack, the Move to menu works, nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(PLAN);
  await expect(page.getByTestId("plan-term")).toHaveCount(4);
  const boxes = await page.getByTestId("plan-term").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left));
  expect(new Set(boxes).size).toBe(1); // one column
  await page.getByLabel("Move MATH 257 to another term").selectOption({ label: "Spring 2028" });
  await expect(course(page, "2028-sp", "MATH 257")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("a move or a typed code works before the course data has loaded", async ({ page }) => {
  // hold the search index and the degree file back: moving a planned course mustn't need them (it once said
  // "isn't in the course data" until they arrived, which the pull request check's busy runner caught), and neither
  // must a typed code, which is checked only once they have
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route(/\/data\/(search\.json|degrees\/finance-data-science\.json)$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(PLAN);
  await page.getByLabel("Move IS 467 to another term").selectOption({ label: "Spring 2027" });
  await expect(course(page, "2027-sp", "IS 467")).toBeVisible();
  const box = page.getByLabel("Add a course to Fall 2028");
  await box.fill("stat 107");
  await box.press("Enter");
  await expect(course(page, "2028-fa", "STAT 107")).toBeVisible();
  await expect(page.getByTestId("plan-term").getByRole("alert")).toHaveCount(0);
  release();
  // once the data is in, a code it doesn't have is refused
  await expect(course(page, "2028-fa", "STAT 107").locator("a + span")).toHaveText(/\S/); // its title, from the data
  await box.fill("ZZZ 999");
  await box.press("Enter");
  await expect(term(page, "2028-fa").getByRole("alert")).toHaveText("ZZZ 999 isn't in the course data this site has. Check the code.");
});
