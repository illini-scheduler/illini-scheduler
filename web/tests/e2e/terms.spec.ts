import { expect, test } from "@playwright/test";

// Terms of use (#143) and the AI use policy (#144): both linked from every page's footer.
test("the footer links to the terms of use and the AI use policy", async ({ page }) => {
  await page.goto("./");
  const footer = page.getByRole("navigation", { name: "Footer" });
  await expect(footer.getByRole("link", { name: "AI use policy" })).toHaveAttribute("href", /\/blob\/main\/docs\/AI-USE\.md$/);

  await footer.getByRole("link", { name: "Terms of use" }).click();
  await expect(page).toHaveURL(/\/terms\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Terms of use");
  await expect(page.locator("main")).toContainText("isn't affiliated with, endorsed by or run by the University of Illinois");
  await expect(page.locator("main")).toContainText("Nothing here registers you for anything");
  await expect(page.locator("main").getByRole("link", { name: "privacy page" })).toHaveAttribute("href", /\/privacy\/$/);
  await expect(page.locator("body")).not.toContainText(/undefined|NaN/);
});

// #131: the rules for posting a review, linked from the review form.
test("the review form links to the rules for posting a review", async ({ page }) => {
  await page.goto("./reviews/?write=1");
  await page.getByRole("link", { name: "Rules for reviews" }).click();
  await expect(page).toHaveURL(/\/terms\/#reviews$/);
  const rules = page.getByTestId("review-rules");
  await expect(rules).toContainText("One review per course and term");
  await expect(rules).toContainText("email addresses, phone numbers or other contact details");
  await expect(rules).toContainText("A maintainer checks every reported review, and reports from three different people hide it");
  await expect(rules).not.toContainText("aren't open yet");
  // asking for a review to come down: the address, not a GitHub issue (#394)
  await expect(rules.getByTestId("terms-contact")).toHaveAttribute("href", "mailto:illinischeduler@gmail.com");
  await expect(rules).toContainText("A maintainer answers within 2 days");
  await expect(rules.getByRole("link", { name: "GitHub issue" })).toHaveCount(0);
});
