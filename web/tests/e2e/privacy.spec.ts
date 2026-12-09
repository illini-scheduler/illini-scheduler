import { expect, test } from "@playwright/test";

// The privacy page (#142): linked from the footer, lists what's stored, and deletes it on request.
test("the footer links to the privacy page, which lists what's stored and deletes it all", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("illini-scheduler:cart:v1", "CS124");
    localStorage.setItem("illini-scheduler:watch:v1", "2027-sp.CS124.AL1.31152");
    localStorage.setItem("someone-else", "kept");
  });
  await page.goto("./");
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy");
  const table = page.getByTestId("stored-keys");
  await expect(table.locator("tbody tr")).toHaveCount(12);
  await expect(table).toContainText("illini-scheduler:github-cache:v1"); // the contributors page's GitHub answers, this tab only (#461)
  await expect(table).toContainText("illini-scheduler:banner-hidden:v1"); // the banners you hid (D129)
  // the watch list went with Just opened (#409): listed as no longer saved, and already deleted on the first page
  await expect(page.getByTestId("retired-keys")).toContainText("illini-scheduler:watch:v1");
  expect(await page.evaluate(() => localStorage.getItem("illini-scheduler:watch:v1"))).toBeNull();
  await expect(table).toContainText("illini-scheduler:sign-in:v1"); // the sign-in, this tab only (#379)
  await expect(table).toContainText("illini-scheduler:mycourses:v1");
  await expect(table).toContainText("illini-scheduler:reviews:v1"); // your reviews (#128)
  await expect(page.getByTestId("shared-origin")).toContainText("illini-scheduler.github.io"); // #276

  await page.getByRole("button", { name: "Delete everything this site saved in this browser" }).click();
  await page.getByRole("button", { name: "Keep it" }).click(); // one press isn't enough
  expect(await page.evaluate(() => localStorage.getItem("illini-scheduler:cart:v1"))).toBe("CS124");
  await page.getByRole("button", { name: "Delete everything this site saved in this browser" }).click();
  await page.getByRole("button", { name: "Yes, delete it all" }).click();
  await expect(page.getByTestId("cleared")).toContainText("1 saved item deleted");
  expect(await page.evaluate(() => [localStorage.getItem("illini-scheduler:cart:v1"), localStorage.getItem("illini-scheduler:watch:v1"), localStorage.getItem("someone-else")])).toEqual([null, null, "kept"]);
  await expect(page.locator("body")).not.toContainText(/undefined|NaN/);
});
