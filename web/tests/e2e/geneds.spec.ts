import { expect, test } from "@playwright/test";
import { answered } from "./about-you";

test.beforeEach(({ page }) => answered(page)); // Generate asks About you first (#610)

// a route handler still reading its response would fail a passed test (cs124.ts)
test.afterEach(({ page }) => page.unrouteAll({ behavior: "wait" }));

test("one category + next term + sorted by GPA: rows sorted and all in that category", async ({ page }) => {
  await page.goto("./geneds/");
  await expect(page.getByText(/\d+ courses/)).toBeVisible();
  await page.getByText("Hist & Phil", { exact: true }).first().click();
  await page.getByTestId("more-filters-toggle").click();
  await page.getByLabel(/in Spring 2027/).check();
  await page.getByLabel("Sort by").selectOption("gpa");
  const rows = page.locator('[data-testid="gened-results"] > tr');
  await expect(rows.first()).toBeVisible();
  const n = await rows.count();
  expect(n).toBeGreaterThan(5);
  const gpas: number[] = [];
  for (let i = 0; i < n; i++) {
    const codes = (await rows.nth(i).getAttribute("data-codes")) ?? "";
    expect(codes.split(" ")).toContain("HP");
    const g = await rows.nth(i).getAttribute("data-gpa");
    if (g) gpas.push(Number(g));
    await expect(rows.nth(i)).not.toContainText("Not offered");
  }
  for (let i = 1; i < gpas.length; i++) expect(gpas[i]).toBeLessThanOrEqual(gpas[i - 1]);
  await expect(page.locator("body")).not.toContainText(/NaN|undefined/);
});

test("picking several categories shows only courses that count for all of them, or nothing", async ({ page }) => {
  await page.goto("./geneds/?codes=HP,NW&min=0");
  const rows = page.locator('[data-testid="gened-results"] > tr');
  await expect(rows.first()).toBeVisible();
  for (const codes of await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-codes") ?? ""))) {
    expect(codes.split(" ")).toEqual(expect.arrayContaining(["HP", "NW"]));
  }
  await page.goto("./geneds/?codes=ACP,QR1,LS&min=0");
  await expect(page.getByText(/No course counts for all of Advanced Composition, Quantitative Reasoning I, Life Sciences/)).toBeVisible();
  await expect(page.locator('[data-testid="gened-results"]')).toHaveCount(0);
});

test("375px: the gen-ed table scrolls inside its own box, not the page", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./geneds/?codes=HP,NW");
  await expect(page.locator('[data-testid="gened-results"] > tr').first()).toBeAttached();
  const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(sw).toBeLessThanOrEqual(iw);
});

test("the finder checks courses against the schedule builder's times and hands the picks back to it (#30)", async ({ page }) => {
  await page.goto("./geneds/");
  await expect(page.getByTestId("gened-times")).toContainText("Set a start time, end time or days off");
  await expect(page.locator('[data-testid="gened-results"] > tr[data-fit]')).toHaveCount(0);

  // must-haves set in the builder: nothing before 10am, Fridays free
  await page.goto("./schedule/");
  // wait until the builder has read its saved rules, which it then writes into the URL: a choice before then is lost
  await expect(page).toHaveURL(/#t=/);
  await page.getByLabel("No classes before").selectOption("600");
  await page.locator('label[title="Keep Friday free"]').click();
  await expect(page.getByLabel("Keep Friday free")).toBeChecked();

  await page.goto("./geneds/");
  const times = page.getByTestId("gened-times");
  await expect(times).toContainText("start 10:00am or later, Fri off");
  const rows = page.locator('[data-testid="gened-results"] > tr');
  await expect(rows.first()).toHaveAttribute("data-fit", /^(fits|times|special|closed)$/);
  const before = await rows.count();
  await page.getByTestId("more-filters-toggle").click();
  await times.getByLabel("Only courses that fit them").check();
  await expect(page).toHaveURL(/fit=1/);
  await expect(rows.first()).toBeVisible();
  for (const v of await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-fit")))) expect(v).toBe("fits");
  expect(await rows.count()).toBeLessThanOrEqual(before);

  // add the top pick and open it in the builder, which keeps the must-haves and finds a schedule with them
  const code = ((await rows.first().locator("th a span").first().textContent()) ?? "").trim();
  await rows.first().getByRole("button", { name: `Add to schedule: ${code}` }).click();
  await page.getByTestId("gened-handoff").getByRole("link", { name: "Plan it in the schedule builder" }).click();
  await expect(page.getByTestId("cart")).toContainText(code);
  await expect(page.getByLabel("No classes before")).toHaveValue("600");
  await expect(page.getByLabel("Keep Friday free")).toBeChecked();
  await page.getByRole("button", { name: "Generate schedules" }).click();
  await expect(page.getByTestId("schedule-result")).toBeVisible();
  const sections = page.getByTestId("schedule-sections").locator("li");
  for (const start of await sections.evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-start"))))) expect(start).toBeGreaterThanOrEqual(600);
  for (const t of await sections.locator("span.tnum").allTextContents()) expect(t).not.toMatch(/(^|; )[MTWR]*F /);
});

test("a fresh visit shows the term, categories, Double-dips only and sort; the rest is under More filters (#244)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./geneds/");
  await expect(page.getByText(/\d+ courses/)).toBeVisible();
  await expect(page.getByTestId("gened-term")).toBeVisible();
  await expect(page.getByText("Hist & Phil", { exact: true }).first()).toBeVisible();
  await expect(page.getByLabel("Double-dips only (2+ categories)")).toBeVisible();
  await expect(page.getByLabel("Sort by")).toBeVisible();
  const toggle = page.getByTestId("more-filters-toggle");
  await expect(toggle).toHaveText("More filters");
  await expect(page.getByTestId("more-filters")).toBeHidden();
  await expect(page.getByRole("button", { name: "Reset filters" })).toHaveCount(0);
  await toggle.click();
  await expect(page.getByLabel("Credit hours")).toBeVisible();
  await expect(page.getByTestId("gened-times")).toBeVisible();
});

test("a link with every filter set opens with them on, and More filters says how many (#244)", async ({ page }) => {
  await page.goto("./geneds/?codes=HP&dd=1&nx=0&min=0&cr=3&rmp=4");
  await expect(page.getByTestId("more-filters-toggle")).toContainText("4 on");
  await expect(page.getByLabel("Double-dips only (2+ categories)")).toBeChecked();
  await expect(page.getByLabel("Humanities: Hist & Phil")).toBeChecked();
  await page.getByTestId("more-filters-toggle").click();
  await expect(page.getByLabel(/Only courses (with an open section|offered) in/)).not.toBeChecked();
  await expect(page.getByLabel("Only GPA from 200+ students")).not.toBeChecked();
  await expect(page.getByLabel("Credit hours")).toHaveValue("3");
  await expect(page.getByLabel("Minimum RMP rating")).toHaveValue("4");
  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(page.getByTestId("more-filters-toggle")).toHaveText("More filters");
  await expect(page).toHaveURL(/\/geneds\/$/);

  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./geneds/?codes=HP&dd=1&cr=3");
  await expect(page.getByRole("button", { name: "Filters, 3 on" })).toBeVisible();
});

test("the gen-ed table hides its scrollbar and scrolls sideways when dragged with the mouse", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 800 });
  await page.goto("./geneds/?codes=HP");
  const box = page.getByTestId("gened-table-scroll");
  await expect(page.locator('[data-testid="gened-results"] > tr').first()).toBeAttached();
  expect(await box.evaluate((el) => getComputedStyle(el).scrollbarWidth)).toBe("none");
  expect(await box.evaluate((el) => el.scrollLeft)).toBe(0);
  const b = (await box.boundingBox())!;
  // start on the table's caption row area, away from links and buttons
  await page.mouse.move(b.x + b.width - 40, b.y + 20);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width - 340, b.y + 20, { steps: 8 });
  await page.mouse.up();
  expect(await box.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
});

test("Online, under Category, keeps only courses with an online section next term", async ({ page }) => {
  // mark one row online, as builds with the onl field do (docs/API.md)
  await page.route("**/data/geneds.json", async (route) => {
    type Row = { onl?: 1; nSec: number; nOpen: number | null; statusKnown: boolean; gpaN: number };
    const rows = (await (await route.fetch()).json()) as Row[];
    // one that passes the default filters: offered and open next term, GPA from 200+ students
    const pick = rows.find((r) => r.gpaN >= 200 && (r.statusKnown ? (r.nOpen ?? 0) > 0 : r.nSec > 0))!;
    for (const r of rows) delete r.onl; // the real data marks many; keep exactly one
    pick.onl = 1;
    await route.fulfill({ json: rows });
  });
  await page.goto("./geneds/");
  const chip = page.getByTestId("gened-online");
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(page).toHaveURL(/onl=1/);
  await expect(page.locator('[data-testid="gened-results"] > tr')).toHaveCount(1);
});

test("students' reviews posted here show as hours a week and difficulty, with their count (#133)", async ({ page }) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey" };
  let code = "";
  await page.route("**/rest/v1/course_review_summaries*", (route) =>
    route.request().method() === "OPTIONS"
      ? route.fulfill({ status: 204, headers: cors })
      : route.fulfill({ json: code ? [{ subject: code.split(" ")[0], number: code.split(" ")[1], reviews: 1, hours: 4.5, difficulty: 2, again_percent: 100 }] : [], headers: cors }),
  );
  // the first course in the list gets a review; the stub answers once the page asks
  await page.goto("./geneds/?codes=HP");
  const rows = page.locator('[data-testid="gened-results"] > tr');
  await expect(rows.first()).toBeVisible();
  await expect(page.getByRole("columnheader", { name: /Student reviews/ })).toBeVisible();
  await expect(rows.first().getByTestId("gened-reviews")).toHaveText("–");
  code = ((await rows.first().locator("th a span").first().textContent()) ?? "").trim();
  await page.reload();
  await expect(rows.first().getByTestId("gened-reviews")).toContainText("4.5 h a week");
  await expect(rows.first().getByTestId("gened-reviews")).toContainText("Difficulty 2.0 of 5");
  await expect(rows.first().getByTestId("gened-reviews")).toContainText("from 1 review");
  await expect(rows.nth(1).getByTestId("gened-reviews")).toHaveText("–");
});

test("only courses offered in a picked term, with a warning for a term with no schedule yet (#566)", async ({ page }) => {
  await page.goto("./geneds/?min=0");
  const rows = page.locator('[data-testid="gened-results"] > tr');
  await expect(rows.first()).toBeVisible();
  const count = page.getByText(/^\d+ courses?$/);
  const spring = await count.innerText();
  await page.getByTestId("more-filters-toggle").click();
  const term = page.getByLabel("Term offered");
  await term.selectOption({ label: "Winter 2027" });
  await expect(page).toHaveURL(/of=2027-wi/);
  await expect(count).not.toHaveText(spring);
  await expect(page.getByTestId("term-unconfirmed")).toHaveCount(0);
  await term.selectOption({ label: "Fall 2027" });
  await expect(page.getByTestId("term-unconfirmed")).toContainText("Fall 2027");
});

test("the course table has a pan cursor only when it scrolls sideways (#560)", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto("./geneds/");
  const table = page.getByTestId("gened-table-scroll");
  await expect(table).toHaveCSS("cursor", "grab");
  await page.setViewportSize({ width: 1800, height: 800 });
  await table.evaluate((el) => el.querySelector("table")!.style.setProperty("zoom", "0.5")); // small enough to fit
  await expect(table).not.toHaveCSS("cursor", "grab");
});
