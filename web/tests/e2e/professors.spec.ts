import { expect, test, type Locator } from "@playwright/test";
import { needsFullData } from "./full-data";

// a route handler still reading its response would fail a passed test (cs124.ts)
test.afterEach(({ page }) => page.unrouteAll({ behavior: "wait" }));

/** Opens a professor's row by its name, if it isn't open yet. */
async function openRow(row: Locator) {
  const name = row.locator(NAME);
  if ((await name.getAttribute("aria-expanded")) !== "true") await name.click();
  await expect(name).toHaveAttribute("aria-expanded", "true");
}
const NAME = 'th[scope="row"] button[aria-expanded]';


test("every professor starts closed, after a term switch too (#581); an open row has their sections, grades and reviews", async ({ page }) => {
  needsFullData();
  await page.goto("./course/MATH/221/");
  const row = page.getByTestId("prof-row").first();
  const name = row.locator(NAME);
  const open = page.getByTestId("prof-row").locator(`${NAME}[aria-expanded="true"]`);
  await expect(name).toHaveAttribute("aria-expanded", "false");
  await expect(open).toHaveCount(0);
  const terms = page.getByRole("tablist", { name: "Term" }).first();
  const other = terms.locator('[role="tab"][aria-selected="false"]:not([disabled])').first();
  const picked = await terms.locator('[role="tab"][aria-selected="true"]').textContent();
  await other.click();
  await expect(open).toHaveCount(0);
  await terms.getByRole("tab", { name: picked!.trim() }).click();
  await expect(open).toHaveCount(0);
  await openRow(row);
  const panel = row.locator('[id$="-panel"]');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("heading", { name: /Sections in Fall 2026/ })).toBeVisible();
  await expect(panel.getByRole("button", { name: /^Copy \d{5}$/ }).first()).toBeVisible();
  // at most 4 sections, lectures first, then Show more for the rest
  const listed = panel.getByTestId("prof-sections").locator("> li");
  expect(await listed.count()).toBeLessThanOrEqual(4);
  await expect(panel.getByRole("heading", { name: /^Student reviews/ })).toBeVisible();
  // collapses, and opens again
  await name.click();
  await expect(panel).toBeHidden();
  await name.click();
  await expect(panel).toBeVisible();
});

test("a professor with more than 4 sections shows 4, and Show more lists the rest", async ({ page }) => {
  await page.goto("./course/CS/124/");
  const rows = page.getByTestId("prof-row");
  await expect(rows.first()).toBeVisible();
  let found = false;
  for (const row of await rows.all()) {
    await openRow(row);
    const more = row.getByRole("button", { name: /^Show \d+ more$/ });
    if (await more.count()) {
      const listed = row.getByTestId("prof-sections").locator("> li");
      await expect(listed).toHaveCount(4);
      const n = Number((await more.textContent())!.match(/\d+/)![0]);
      await more.click();
      await expect(listed).toHaveCount(4 + n);
      await expect(row.getByRole("button", { name: "Show fewer" })).toBeVisible();
      found = true;
      break;
    }
    await row.locator(NAME).click();
  }
  test.skip(!found, "no professor with more than 4 sections in this build");
});

test("clicking a section's professor opens and scrolls to that professor's row", async ({ page }) => {
  needsFullData();
  await page.goto("./course/MATH/221/#sections"); // a #sections link opens the Sections tab
  const section = page.getByTestId("section-row").first();
  const prof = section.getByTestId("section-prof").first(); // not the CRN or the notes button before it
  const name = (await prof.textContent())!.trim();
  await prof.click();
  const row = page.getByTestId("prof-row").filter({ has: page.getByRole("button", { name, exact: true }) }).first();
  await expect(row.locator('[id$="-panel"]')).toBeVisible();
  await expect(row).toBeInViewport();
  await expect(row.getByRole("button", { name, exact: true })).toBeFocused();
});

test("compare view sorts professors by a column", async ({ page }) => {
  needsFullData();
  await page.goto("./course/MATH/221/");
  await page.getByRole("button", { name: "Compare" }).click();
  const table = page.getByRole("table", { name: /Professors compared/ });
  await expect(table).toBeVisible();
  await table.getByRole("button", { name: /GPA here/ }).click();
  await expect(table.getByRole("columnheader", { name: /GPA here/ })).toHaveAttribute("aria-sort", "descending");
  const gpas = (await table.locator("tbody tr td:nth-of-type(2)").allTextContents()).map(Number).filter((x) => !Number.isNaN(x));
  for (let i = 1; i < gpas.length; i++) expect(gpas[i]).toBeLessThanOrEqual(gpas[i - 1]);
});

test("375px: an open professor panel doesn't scroll the page sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./course/CS/124/");
  await openRow(page.getByTestId("prof-row").first());
  const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(sw).toBeLessThanOrEqual(iw);
});

test("keyboard: a professor row opens and closes with Enter, and a source popover opens on focus", async ({ page }) => {
  needsFullData();
  await page.goto("./course/MATH/221/");
  const row = page.getByTestId("prof-row").first();
  const name = row.locator(NAME);
  await name.focus();
  await page.keyboard.press("Enter");
  await expect(row.locator('[id$="-panel"]')).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(row.locator('[id$="-panel"]')).toBeHidden();
  const info = page.getByRole("button", { name: /Source for recent course GPA/i });
  await info.focus();
  await expect(info).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(`[id="${await info.getAttribute("aria-describedby")}"]`)).toContainText("Wade Fagen-Ulmschneider's GPA dataset");
  await page.keyboard.press("Escape");
  await expect(info).toHaveAttribute("aria-expanded", "false");
});

test("the score itself opens its breakdown, by hover, keyboard and tap; the header's best pick opens its row (#583)", async ({ page }) => {
  needsFullData();
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./course/MATH/221/");
  const score = page.getByTestId("prof-row").first().getByRole("button", { name: /score is worked out/ });
  const panel = async () => page.locator(`[id="${await score.getAttribute("aria-describedby")}"]`);
  await expect(score).toContainText(/\d+/);
  await score.hover();
  await expect(await panel()).toContainText(/Score \d+ of 100/);
  await expect(score).toHaveAttribute("aria-expanded", "true");
  await page.mouse.move(0, 0);
  await expect(score).toHaveAttribute("aria-expanded", "false");
  await score.focus();
  await expect(score).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(score).toHaveAttribute("aria-expanded", "false");
  await score.click(); // a tap
  await expect(score).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("prof-row").first().locator(NAME)).toHaveAttribute("aria-expanded", "false"); // not a row click

  await page.goto("./course/CS/124/");
  const best = page.locator("header dl > div").nth(2).getByRole("link");
  const name = (await best.textContent())!.trim();
  await best.click();
  await expect(page.getByTestId("prof-row").getByRole("button", { name, exact: true })).toHaveAttribute("aria-expanded", "true");
});

