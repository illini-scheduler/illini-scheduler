import { expect, test } from "@playwright/test";
import pkg from "../../package.json";

// The footer names the live version only; all of them are on the Versions page (CHANGELOG.md).
test("the footer shows the version and links to the Versions page", async ({ page }) => {
  await page.goto("./");
  const version = page.getByTestId("site-version");
  await expect(version).toContainText(`Version ${pkg.version}`);
  await expect(page.getByRole("contentinfo")).not.toContainText("Earlier");
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "What's new" }).click();
  await expect(page).toHaveURL(/\/versions\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Versions");
  const current = page.locator(`[id="v${pkg.version}"]`);
  await expect(current.getByRole("heading", { level: 2 })).toHaveText(`Version ${pkg.version}`);
  await expect(current).toContainText("This site");
  await expect(current.locator("li").first()).toBeVisible();
  expect(await page.getByTestId("release").count()).toBeGreaterThan(5);
  await expect(page.locator("body")).not.toContainText(/undefined|NaN|\*\*|\]\(/);
});

test("the footer thanks every contributor with their avatar, a hover card and a link to their profile", async ({ page }) => {
  await page.goto("./");
  const box = page.getByTestId("contributors");
  await expect(box).toContainText("Thanks to our contributors");
  const items = box.locator("li");
  await expect(items).toHaveCount(7);
  const first = items.first();
  await expect(first.getByRole("link")).toHaveAttribute("href", "https://github.com/ishaanmanoor");
  // every avatar is served by the site itself, and loads
  for (const img of await box.locator("img").all()) {
    expect(await img.getAttribute("src")).toMatch(/\/contributors\/[a-z0-9-]+\.png$/);
    await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBe(96);
  }
  await expect(first.getByRole("tooltip")).toBeHidden();
  await first.hover();
  await expect(first.getByRole("tooltip")).toHaveText(/Ishaan M\.\s*@ishaanmanoor/);
});
