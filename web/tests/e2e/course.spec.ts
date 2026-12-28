import { expect, test } from "@playwright/test";

test("search cs124 lands on CS 124 with a professor row and sections in their own tab, no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(`${m.text()} ${m.location().url}`));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("./");
  await page.getByLabel(/Search courses/).fill("cs124");
  await expect(page.getByRole("listbox")).toContainText("Introduction to Computer Science I");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/course\/CS\/124\/?$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Introduction to Computer Science I");
  await expect(page.getByTestId("prof-row").first()).toBeVisible();
  const sections = page.locator("#sections"); // the open professor's row lists CRNs too
  await expect(sections.getByRole("button", { name: /Copy 71571/ })).toHaveCount(0);
  await page.getByRole("tab", { name: "Sections" }).click();
  await expect(sections.getByRole("button", { name: /Copy 71571/ })).toBeVisible();
  await expect(page.getByTestId("prof-row").first()).toBeHidden();
  await expect(page.getByText("Grades over time")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(/NaN|undefined/);
  expect(errors).toEqual([]);
});

for (const path of ["./course/CS/124/", "./course/MATH/221/", "./course/STAT/107/", "./course/RHET/105/"]) {
  test(`no horizontal scroll at 375px: ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(path);
    await expect(page.getByRole("tab", { name: "Sections" })).toBeVisible();
    const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(sw).toBeLessThanOrEqual(iw);
    await expect(page.locator("body")).not.toContainText(/NaN|undefined/);
  });
}

test("course not offered next term says so and shows the other term", async ({ page }) => {
  await page.goto("./course/MATH/221/");
  await expect(page.getByText("Not offered", { exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Fall 2026" })).toHaveAttribute("aria-selected", "true");
});

test("course with no GPA data says so", async ({ page }) => {
  await page.goto("./course/RHET/105/");
  await expect(page.getByText("No grade data", { exact: true })).toBeVisible();
});

test("the header has Course Explorer as a button before Add to schedule, and no Ask your AI", async ({ page }) => {
  await page.goto("./course/CS/124/");
  const explorer = page.locator("header").getByRole("link", { name: "Course Explorer" });
  await expect(explorer).toHaveAttribute("href", /courses\.illinois\.edu/);
  const add = page.getByRole("button", { name: "Add to schedule" });
  expect((await explorer.boundingBox())!.x).toBeLessThan((await add.boundingBox())!.x);
  await expect(page.getByRole("button", { name: "Ask your AI" })).toHaveCount(0);
});

test("the description is plain text in Before you register, and Took this course? is gone", async ({ page }) => {
  await page.goto("./course/CS/124/");
  await expect(page.getByRole("button", { name: "Course description" })).toHaveCount(0);
  await expect(page.locator("#summary-h").locator("..").getByText("Description", { exact: true })).toBeVisible();
  await expect(page.getByText("Took this course?")).toHaveCount(0);
  await expect(page.locator('a[href*="/issues/new"]')).toHaveCount(0);
});

test("the course page says each thing once (#241)", async ({ page }) => {
  await page.goto("./course/STAT/107/");
  // the in-page nav: Professors and Sections, as tabs that switch the view in place; Grades over time, What changed and
  // Seat changes are no longer sections
  const nav = page.getByRole("navigation", { name: "On this page" }).getByRole("tablist", { name: "View" });
  await expect(nav.getByRole("tab")).toHaveText(["Professors", "Sections"]);
  await expect(page.getByRole("heading", { name: /^Professors in/ })).toBeVisible();
  await nav.getByRole("tab", { name: "Sections" }).click();
  await expect(nav.getByRole("tab", { name: "Sections" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: /^Sections in/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Professors in/ })).toBeHidden();
  await expect(page).toHaveURL(/#sections$/);
  await expect(page.getByRole("heading", { name: "What changed" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Seat changes" })).toHaveCount(0);
  // no best-pick weights on the course page: each score's (i) explains it
  await expect(page.getByRole("button", { name: "How the best pick is scored" })).toHaveCount(0);
  await expect(page.getByRole("slider")).toHaveCount(0);
});

test("Biggest recent change opens every change in place (#241)", async ({ page }) => {
  await page.goto("./course/STAT/107/");
  const all = page.getByRole("button", { name: "All changes" });
  await expect(all).toHaveAttribute("aria-expanded", "false");
  await all.click();
  await expect(page.getByTestId("all-changes").locator("li").first()).toBeVisible();
});

test("a section's seats say only Open, Restricted or Closed, with no date or restricted hedge (D73)", async ({ page }) => {
  // a section that closed recently, with a change in the feed, and a "maybe" restriction
  await page.route("**/data/course/CS/124.json", async (r) => {
    const json = await (await r.fetch()).json();
    const block = Object.values(json.terms)[0] as { sections: { crn: string; status: string; status_since?: string }[] };
    const s = block.sections[0];
    s.status = "Closed";
    s.status_since = new Date(Date.now() - 3 * 86400000).toISOString();
    await r.fulfill({ json });
  });
  await page.goto("./course/CS/124/#sections"); // a #sections link opens the Sections tab
  // wait for the rows: .all() doesn't, and a test that ends first leaves the route above fetching
  await expect(page.getByTestId("section-row").first()).toBeVisible();
  for (const row of await page.getByTestId("section-row").all()) {
    await expect(row).not.toContainText(/\bsince\b|days ago|yesterday|may be restricted/);
  }
  await page.unrouteAll({ behavior: "wait" });
});

test("a renumbered course: the old URL and the old number lead to it, and it says what it was (#29)", async ({ page }) => {
  await page.goto("./course/SPAN/200/");
  await expect(page).toHaveURL(/\/course\/SPAN\/210\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Readings in Hispanic Texts");
  await expect(page.getByTestId("formerly")).toContainText("Formerly SPAN 200");
  await page.goto("./");
  await page.getByLabel(/Search courses/).fill("span 200");
  const first = page.getByRole("listbox").locator("li").first();
  await expect(first).toContainText("SPAN 210");
  await expect(first).toContainText("Formerly SPAN 200");
});

test("the Sections tab is one table, with no Check seats now", async ({ page }) => {
  await page.goto("./course/MATH/221/#sections"); // lectures with discussions, in groups
  const table = page.getByTestId("sections-table");
  await expect(table.getByTestId("section-row").first()).toBeVisible();
  const heads = (await table.getByRole("columnheader").allTextContents()).map((t) => t.trim());
  expect(heads.slice(0, 5)).toEqual(["CRN", "Section", "Time", "Room", "Professor"]);
  await expect(table.getByTestId("section-row").first().getByRole("button", { name: /^Add/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Check seats now|Check again/ })).toHaveCount(0);
});

test("the course page shows students' reviews, with each one's professor", async ({ page }) => {
  const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey" };
  const r = (i: number) => ({ id: `id-${i}`, subject: "CS", number: "124", term: "2026-fa", hours: 9, major: true, attendance: "required", difficulty: 2, again: true, tags: ["Engaging"], comment: `Review ${i}`, professor: i === 1 ? "challen|geoffrey" : null });
  await page.route("**/rest/v1/course_reviews*", (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: CORS }) : route.fulfill({ json: [1, 2, 3, 4, 5].map(r), headers: CORS }),
  );
  await page.goto("./course/CS/124/");
  const box = page.getByTestId("student-reviews");
  await expect(box.getByRole("heading", { name: "Student reviews (5)" })).toBeVisible();
  await expect(box.getByTestId("public-review")).toHaveCount(4);
  await expect(box.getByTestId("public-review").first()).toContainText("Geoffrey Challen");
  await box.getByRole("button", { name: "Show all 5 reviews" }).click();
  await expect(box.getByTestId("public-review")).toHaveCount(5);
  await expect(box.getByRole("link", { name: "Write a review" })).toHaveAttribute("href", /\/reviews\/\?write=1&course=CS124$/);
});

test("the best pick's score sits under the name, level with the other blocks' second lines (#585)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./course/CS/124/");
  const blocks = page.locator("header dl > div");
  const score = blocks.nth(2).getByRole("button", { name: /score is worked out/ });
  test.skip((await score.count()) === 0, "no scored professor in this build");
  const name = (await blocks.nth(2).getByRole("link").boundingBox())!;
  const line = (await score.locator("span").boundingBox())!;
  expect(line.y).toBeGreaterThanOrEqual(name.y + name.height - 1);
  const other = (await blocks.nth(1).locator("dd > span").nth(1).boundingBox())!;
  expect(Math.abs(line.y - other.y)).toBeLessThanOrEqual(2);
});

test("a course page's link: copied on a computer, sent from the phone's share menu on a phone (#582)", async ({ browser, context, page, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("./course/CS/124/");
  await page.getByRole("button", { name: "Copy Copy link" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());

  const phone = await browser.newContext({ baseURL, viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true });
  const small = await phone.newPage();
  await small.addInitScript(() => Object.defineProperty(navigator, "share", { value: async (d: ShareData) => void ((window as { sent?: ShareData }).sent = d) }));
  await small.goto("./course/CS/124/");
  await small.getByRole("button", { name: "Share", exact: true }).click();
  expect(await small.evaluate(() => (window as { sent?: ShareData }).sent?.url)).toBe(small.url());
  await phone.close();
});
