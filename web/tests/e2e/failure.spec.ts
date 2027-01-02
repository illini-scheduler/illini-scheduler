import { expect, test, type Locator } from "@playwright/test";
import { needsFullData } from "./full-data";

/** Opens a professor's row by its name, if it isn't open yet. */
async function openRow(row: Locator) {
  const name = row.locator(NAME);
  if ((await name.getAttribute("aria-expanded")) !== "true") await name.click();
  await expect(name).toHaveAttribute("aria-expanded", "true");
}
const NAME = 'th[scope="row"] button[aria-expanded]';


test("course details unreachable: clear message, summary still shown", async ({ page }) => {
  await page.route("**/data/course/**", (r) => r.abort());
  await page.goto("./course/CS/124/");
  await expect(page.getByText(/Couldn't load section and professor details/)).toBeVisible();
  await expect(page.getByText("Before you register")).toBeVisible();
});

test("search index unreachable: clear message", async ({ page }) => {
  await page.route("**/data/search.json", (r) => r.abort());
  await page.goto("./");
  await expect(page.getByText(/Search data couldn't load/)).toBeVisible();
});

test("gen-ed list unreachable: clear message", async ({ page }) => {
  await page.route("**/data/geneds.json", (r) => r.abort());
  await page.goto("./geneds/");
  await expect(page.getByText(/Couldn't load the gen-ed list/)).toBeVisible();
});

test("every professor's details link to a Rate My Professors search for them, and show none of its data (#281)", async ({ page }) => {
  needsFullData();
  await page.goto("./course/MATH/221/");
  const rows = page.getByTestId("prof-row");
  await expect(rows.first()).toBeVisible();
  for (const row of await rows.all()) {
    await openRow(row);
    const link = row.getByTestId("rmp-search");
    await expect(link).toHaveText(/^Look up .+ on Rate My Professors$/);
    await expect(link).toHaveAttribute("href", /^https:\/\/www\.ratemyprofessors\.com\/search\/professors\?q=.+%20University%20of%20Illinois$/);
    await expect(row).not.toContainText(/\bRMP\b/);
  }
});

test("unknown course is a 404, not a blank page", async ({ page }) => {
  const r = await page.goto("./course/ZZZ/999/");
  expect(r?.status()).toBe(404);
  await expect(page.locator("body")).toContainText(/404|could not be found/i);
});
