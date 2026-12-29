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
  await expect(rules).toContainText("A maintainer checks every reported review, and three reports from different people that it attacks or names someone hide it");
  await expect(rules).not.toContainText("aren't open yet");
  // asking for a review to come down: the address, not a GitHub issue (#394)
  await expect(rules.getByTestId("terms-contact")).toHaveAttribute("href", "mailto:illinischeduler@gmail.com");
  await expect(rules).toContainText("A maintainer answers within 2 days");
  await expect(rules.getByRole("link", { name: "GitHub issue" })).toHaveCount(0);
});

// #283: a private way to ask for a correction or removal, on the privacy, terms and data sources pages.
test("375px: the privacy, terms and data sources pages give the contact address, and the terms say what happens to a request", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  for (const path of ["./privacy/", "./terms/", "./data-sources/"]) {
    await page.goto(path);
    const email = page.locator("main").getByTestId("contact-email");
    await expect(email).toHaveText("illinischeduler@gmail.com");
    await expect(email).toHaveAttribute("href", "mailto:illinischeduler@gmail.com");
    await email.scrollIntoViewIfNeeded();
    await expect(email).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  }
  await page.goto("./terms/#corrections");
  const corrections = page.getByTestId("corrections");
  await expect(corrections).toContainText("A wrong Rate My Professors match");
  await expect(corrections).toContainText("is fixed within a week");
  await expect(corrections).toContainText("Anything not from a public source is removed or hidden");
  await page.goto("./data-sources/");
  await page.getByRole("link", { name: "corrections and removals" }).click();
  await expect(page).toHaveURL(/\/terms\/#corrections$/);
});

test("the privacy and terms pages list their sections, and each link goes to one; the site sets no cookies", async ({ page, context }) => {
  for (const path of ["./privacy/", "./terms/"]) {
    await page.goto(path);
    const links = page.getByRole("navigation", { name: "On this page" }).getByRole("link");
    const sections = page.locator("main section[id]");
    expect(await links.evaluateAll((a) => a.map((x) => x.getAttribute("href")))).toEqual(await sections.evaluateAll((s) => s.map((x) => `#${x.id}`)));
    await links.last().click();
    await expect(page).toHaveURL(/#contact$/);
    await expect(page.getByRole("heading", { name: /^\d+\. Questions$/ })).toBeInViewport();
  }
  expect(await context.cookies()).toEqual([]);
});
