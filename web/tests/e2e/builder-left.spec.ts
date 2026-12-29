import { expect, test } from "@playwright/test";

// The schedule builder's left column: About you first (#610), three must-haves in view with the rest under "More
// options" (#238), one choice of what matters, and the lock dropdowns behind "Pick sections".

const generate = "Generate schedules";

test("a new visitor answers About you before their first schedules, and isn't asked again", async ({ page }) => {
  await page.goto("./schedule/?c=STAT107&t=2027-sp");
  await expect(page.getByTestId("cart").locator("li")).toHaveCount(1);
  const about = page.getByTestId("about-you");
  await page.getByRole("button", { name: generate }).click();
  await expect(about.getByText("Answer these first")).toBeVisible();
  await expect(page.getByTestId("schedule-result")).toHaveCount(0);
  await about.getByLabel("Student level").selectOption("undergrad");
  await about.getByLabel("Class standing").selectOption("freshman");
  await expect(about.getByLabel("Major", { exact: true })).toBeVisible();
  await expect(about.getByLabel("Minor or certificate", { exact: true })).toBeVisible();
  await about.getByLabel("Undeclared or not listed").check();
  await page.getByRole("button", { name: generate }).click(); // minors are still open
  await expect(page.getByTestId("schedule-result")).toHaveCount(0);
  await about.getByLabel("No minors").check();
  await page.getByRole("button", { name: generate }).click();
  await expect(page.getByTestId("schedule-result")).toBeVisible();
  await expect(page).not.toHaveURL(/freshman|undergrad/); // never in the share link

  await page.reload();
  await expect(about.getByTestId("about-summary")).toContainText("Freshman");
  await expect(about.getByLabel("Student level")).toHaveCount(0);
  await page.getByRole("button", { name: generate }).click();
  await expect(page.getByTestId("schedule-result")).toBeVisible();
  await about.getByRole("button", { name: "Change About you" }).click();
  await expect(about.getByLabel("Undeclared or not listed")).toBeChecked();
});

test("a major and minor picked here are the degree checklist's, and the other way round", async ({ page }) => {
  await page.goto("./schedule/?c=STAT107&t=2027-sp");
  const about = page.getByTestId("about-you");
  await about.getByLabel("Student level").selectOption("undergrad");
  await about.getByLabel("Class standing").selectOption("junior");
  const major = about.getByLabel("Major", { exact: true });
  await major.click();
  await major.fill("finance + data");
  await major.press("Enter");
  await expect(major).toHaveValue(/Finance \+ Data Science, BS/);
  await about.getByLabel("No minors").check();
  await about.getByRole("button", { name: "Done" }).click();
  await expect(about.getByTestId("about-summary")).toContainText("Finance + Data Science, BS");
  await page.goto("./degree/");
  await expect(page.getByText("Finance + Data Science, BS").first()).toBeVisible();
});

test("an old link with a lunch break, no rushed walks and custom weights opens its schedules without questions", async ({ page }) => {
  await page.goto("./schedule/?c=STAT107&t=2027-sp&e=540&lu=1&lf=690&lt=810&lm=60&nw=1&se=540&sl=960&w=312312312");
  await expect(page.getByTestId("schedule-result")).toBeVisible();
  await expect(page.getByLabel("No classes before")).toHaveValue("540");
  await expect(page.getByRole("button", { name: "Balanced" })).toHaveAttribute("aria-pressed", "true");
  await expect(page).not.toHaveURL(/[#&](lu|lf|lt|lm|nw|se|sl|w)=/);
  // the four features #610 removed
  await page.getByTestId("more-options-toggle").click();
  await expect(page.getByText("Keep a lunch break")).toHaveCount(0);
  await expect(page.getByText("No rushed walks")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Customize" })).toHaveCount(0);
  await expect(page.getByRole("slider")).toHaveCount(0);
  await expect(page.getByText("Compare the top")).toHaveCount(0);
  await page.getByRole("button", { name: "Save or share" }).click();
  await expect(page.getByRole("button", { name: "Download .ics" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask your AI" })).toHaveCount(0);
});

for (const width of [1280, 375])
  test(`Where you live and Drop a pin fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("./schedule/?c=STAT107&t=2027-sp&e=540");
    await expect(page.getByTestId("schedule-result")).toBeVisible();
    await page.getByRole("tab", { name: "Getting there" }).click();
    const select = (await page.getByLabel("Where you live").boundingBox())!;
    const pin = (await page.getByRole("button", { name: "Drop a pin" }).boundingBox())!;
    if (width === 1280) {
      expect(Math.abs(select.y - pin.y)).toBeLessThan(2);
      expect(Math.abs(select.height - pin.height)).toBeLessThan(2);
    }
    expect(pin.x + pin.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

test("a section is picked before generating, and the course row says what's locked", async ({ page }) => {
  await page.goto("./schedule/?c=STAT107&t=2027-sp");
  const row = page.getByTestId("cart").locator("li", { hasText: "STAT 107" });
  await expect(row.getByLabel("Lock Lecture for STAT 107")).toBeHidden();
  await row.getByText("Pick sections").click();
  const lecture = row.getByLabel("Lock Lecture for STAT 107");
  await lecture.selectOption((await lecture.locator("option", { hasText: /^L1 LEC/ }).getAttribute("value"))!);
  await expect(row.getByTestId("cart-locked")).toContainText("Locked: L1");
  await row.getByRole("button", { name: "Unlock every section of STAT 107" }).click();
  await expect(row.getByTestId("cart-locked")).toHaveCount(0);
});
