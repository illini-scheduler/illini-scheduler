import { expect, test } from "@playwright/test";

// Just opened came down with seat tracking (#409, DECISIONS D114). Its address stays, so old links and bookmarks land on
// a page that says why and where to go instead.
test("/opened/ explains that seats aren't tracked and links Course Explorer", async ({ page }) => {
  await page.goto("./opened/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Just opened has been removed");
  await expect(page.getByTestId("opened-retired")).toContainText("Technology Services");
  await expect(page.getByTestId("opened-cis")).toHaveAttribute("href", "https://courses.illinois.edu/");
});

test("no page links to Just opened: not the header, the footer, the home page or a course page", async ({ page }) => {
  for (const path of ["./", "./course/CS/124/", "./schedule/", "./geneds/"]) {
    await page.goto(path);
    await expect(page.locator("h1").first()).toBeVisible();
    await expect(page.locator('a[href*="/opened/"]'), path).toHaveCount(0);
  }
});
