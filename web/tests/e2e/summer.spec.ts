import { expect, test } from "@playwright/test";

// Summer courses everywhere (#121): the gen-ed finder's Summer view (#123), a line on course pages (#122), summer in
// the search, and /summer/ redirecting with its filters (#124). The summer is read from the build's summer.json.
type Summer = { label: string; upcoming: boolean; courses: { s: string; n: string; t: string; page: boolean }[] };

test("the gen-ed finder's Summer view filters by gen-ed, session and online, and keeps them in the link", async ({ page }) => {
  await page.goto("./geneds/?term=summer");
  await expect(page.getByTestId("gened-term").getByRole("button", { name: /^Summer 20\d\d$/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("summer-note")).toContainText("Summer 20");
  const table = page.getByTestId("summer-table");
  await expect(table.locator("tbody tr").first()).toBeVisible();
  // gen-eds only by default
  for (const cell of await table.locator("tbody tr td:nth-child(5)").allTextContents()) expect(cell.trim()).not.toBe("");

  const count = page.getByTestId("summer-count");
  const total = Number((await count.textContent())!.split(" ")[0]);
  await page.getByLabel("Gen-ed", { exact: true }).selectOption({ label: "Quantitative Reasoning I" });
  await expect(count).not.toHaveText(new RegExp(`^${total} `));
  for (const cell of await table.locator("tbody tr td:nth-child(5)").allTextContents()) expect(cell).toContain("Quant Reasoning I");
  await expect(page).toHaveURL(/\?term=summer&gened=QR1/);

  await page.getByLabel("Session", { exact: true }).selectOption("S1");
  for (const cell of await table.locator("tbody tr td:nth-child(2)").allTextContents()) expect(cell).toContain("Session I");
  await page.getByLabel("Session", { exact: true }).selectOption("");
  await page.getByRole("checkbox", { name: "On campus" }).check();
  for (const cell of await table.locator("tbody tr td:nth-child(3)").allTextContents()) expect(cell).not.toBe("Online");
  await expect(page).toHaveURL(/campus=1/);

  // back to next term's gen-eds
  await page.getByTestId("gened-term").locator("button:enabled").filter({ hasText: /^(Spring|Fall) 20\d\d$/ }).click();
  await expect(page.getByTestId("gened-results").locator("tr").first()).toBeVisible();
  await expect(page).not.toHaveURL(/term=summer/);
});

test("old /summer/ links land on the same classes in the gen-ed finder", async ({ page }) => {
  await page.goto("./summer/?q=cs%20124");
  await expect(page).toHaveURL(/\/geneds\/\?term=summer&q=cs\+124&gened=all$/);
  await expect(page.getByLabel("Course or subject")).toHaveValue("cs 124");
  const table = page.getByTestId("summer-table");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(table.locator('[data-course="CS 124"]')).toContainText("Session II");
  await table.getByRole("link", { name: "CS 124" }).click();
  await expect(page).toHaveURL(/course\/CS\/124/);
});

test("a course page says when the course runs in summer", async ({ page }) => {
  await page.goto("./course/CS/124/");
  const line = page.getByTestId("summer-line");
  await expect(line).toContainText(/Summer 20\d\d/);
  await expect(line).toContainText("Session II");
  await page.getByRole("link", { name: "Every summer CS class" }).click();
  await expect(page).toHaveURL(/\/geneds\/\?term=summer&q=CS&gened=all$/);
  await expect(page.getByTestId("summer-table").locator('[data-course="CS 124"]')).toBeVisible();
});

test("the search marks summer courses and finds summer-only ones", async ({ page, request, baseURL }) => {
  const summer = (await (await request.get(new URL("data/summer.json", baseURL).toString())).json()) as Summer;
  await page.goto("./");
  const box = page.getByLabel(/Search courses/);
  await box.fill("cs 124");
  await expect(page.getByRole("listbox").locator("li").first()).toContainText(summer.label);

  // a summer class with no course page: not in the search index
  const index = (await (await request.get(new URL("data/search.json", baseURL).toString())).json()) as { courses: { s: string; n: string }[] };
  const paged = new Set(index.courses.map((c) => `${c.s} ${c.n}`));
  const only = summer.courses.find((r) => !r.page && !paged.has(`${r.s} ${r.n}`))!;
  await box.fill(`${only.s} ${only.n}`);
  const hit = page.getByTestId("summer-hit").first();
  await expect(hit).toContainText(`${only.s} ${only.n}`);
  await expect(hit).toContainText("opens Course Explorer");
  await expect(hit).toHaveAttribute("href", new RegExp(`courses\\.illinois\\.edu/schedule/\\d{4}/summer/${only.s}/${only.n}$`));

  // a course with a page isn't listed a second time as a summer-only class (builds before the pipeline set `page` for
  // courses with only recent grades have some)
  const both = summer.courses.find((r) => !r.page && paged.has(`${r.s} ${r.n}`));
  if (both) {
    await box.fill(`${both.s} ${both.n}`);
    await expect(page.getByRole("listbox").locator("li").first()).toContainText(`${both.s} ${both.n}`);
    await expect(page.getByTestId("summer-hit")).toHaveCount(0);
  }
});

test("the header has Course search, Gen-ed finder, a Plan menu and Reviews, and no Summer courses page", async ({ page }) => {
  await page.goto("./");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link")).toHaveText(["Course search", "Gen-ed finder", "Reviews"]); // D73, D127.1
  await page.getByTestId("nav-plan").click();
  await expect(page.getByTestId("nav-plan-panel").getByRole("link")).toHaveText(["Degree checklist", "Four-year plan", "Schedule builder"]);
  await expect(page.getByTestId("sign-in-link")).toHaveText("Sign in"); // a link, not a menu
  await expect(page.getByRole("link", { name: "Summer courses" })).toHaveCount(0);
});

test("the home page is the search and often-searched courses, with no Just opened panel (#409)", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByLabel(/Search courses/)).toBeVisible();
  await expect(page.getByTestId("home-popular").getByRole("link", { name: "CS 124" })).toBeVisible();
  await expect(page.getByTestId("home-live")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "How it works" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Everything you need before registration" })).toHaveCount(0);
});

test("Top gen-eds moves through 4 pages of 4 courses on its own, and stops on hover or on the pause icon (D123, D125)", async ({ page }) => {
  await page.clock.install(); // fake time: no real 5-second waits
  await page.goto("./");
  const box = page.getByTestId("home-top-geneds");
  const list = box.getByTestId("top-geneds-list");
  await expect(list).toHaveAttribute("data-page", "1");
  await expect(box).not.toContainText("Showing");
  await expect(box.getByRole("button", { name: /number \d pick/ })).toHaveCount(0);
  const pause = box.getByRole("button", { name: "Pause" });
  test.skip(!(await pause.count()), "one page of picks in this build");
  await expect(pause).toHaveText(""); // an icon, not the word
  await page.mouse.move(0, 0);
  await expect(list).toHaveAttribute("data-moving", "true"); // running in the browser
  const first = await list.getByRole("listitem").first().textContent();
  await page.clock.runFor(5000);
  await expect(list).toHaveAttribute("data-page", "2");
  await expect(list.getByRole("listitem").first()).not.toHaveText(first ?? "");
  // the pointer in the box holds it
  await list.hover();
  await expect(list).toHaveAttribute("data-moving", "false");
  await page.clock.runFor(12000);
  await expect(list).toHaveAttribute("data-page", "2");
  // the pause icon keeps it there after the pointer and focus leave
  await pause.click();
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.clock.runFor(12000);
  await expect(list).toHaveAttribute("data-page", "2");
  await box.getByRole("button", { name: "Play" }).click();
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(list).toHaveAttribute("data-moving", "true");
  await page.clock.runFor(10000);
  await expect(list).toHaveAttribute("data-page", "4");
  await page.clock.runFor(5000);
  await expect(list).toHaveAttribute("data-page", "1"); // after page 4 it starts again at 1
});

test("the home page's Top gen-eds box: up to 4 courses a page, just the course, then an All gen-eds button (D117, D125)", async ({ page }) => {
  await page.goto("./");
  const box = page.getByTestId("home-top-geneds");
  await expect(box.getByRole("heading", { name: /^Top gen-eds for / })).toBeVisible();
  await expect(box).not.toContainText("one at a time");
  const rows = box.getByTestId("top-geneds-list").getByRole("listitem");
  expect(await rows.count()).toBeGreaterThan(0);
  expect(await rows.count()).toBeLessThanOrEqual(4);
  await expect(rows.first()).not.toContainText(/#\d|Composition|Cultural Studies|Humanities/); // no category or rank
  await expect(rows.first().getByRole("link")).toHaveAttribute("href", /\/course\/[A-Z]+\/\w+\/?$/);
  await expect(box).not.toContainText(/open seats/i); // seats aren't tracked (D114)
  await box.getByRole("link", { name: "All gen-eds" }).click();
  await expect(page).toHaveURL(/\/geneds\/$/);
});

test("the home page has no popular gen-eds row; the Gen-ed finder tab opens the finder and is lit there (D73)", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByTestId("home-geneds")).toHaveCount(0);
  await expect(page.getByText("Popular gen-eds")).toHaveCount(0);
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: "Gen-ed finder" }).click();
  await expect(page).toHaveURL(/\/geneds\/$/);
  await expect(nav.getByRole("link", { name: "Gen-ed finder" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Course search" })).not.toHaveAttribute("aria-current", "page");
});

test("375px: the Summer view doesn't make the page scroll sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./geneds/?term=summer");
  await expect(page.getByTestId("summer-table")).toBeVisible();
  const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(sw).toBeLessThanOrEqual(iw);
});

test("the gen-ed finder's term row: terms in order with years, greyed out without data, across the page (D64)", async ({ page, request, baseURL }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./geneds/");
  const row = page.getByTestId("gened-term");
  const labels = (await row.getByRole("button").allTextContents()).map((t) => t.split(",")[0]);
  expect(labels.length).toBeGreaterThanOrEqual(6);
  for (const l of labels) expect(l).toMatch(/^(Winter|Spring|Summer|Fall) 20\d\d$/);
  // the coming winter sits between fall and spring (#270); the regular terms follow each other
  const seasons = labels.map((l) => l.split(" ")[0]).filter((x) => x !== "Winter");
  for (let i = 1; i < seasons.length; i++) expect(seasons[i]).toBe({ Spring: "Summer", Summer: "Fall", Fall: "Spring" }[seasons[i - 1]]);
  const w = await request.get(new URL("data/winter.json", baseURL).toString());
  const winter = w.ok() && ((await w.json()) as { upcoming: boolean }).upcoming;
  // next term (picked), the summer and the coming winter have data; the rest are greyed out and can't be picked
  await expect(row.locator("button:enabled")).toHaveCount(winter ? 3 : 2);
  await expect(row.locator('button[aria-pressed="true"]')).toHaveText(/^(Spring|Fall) 20\d\d$/);
  await expect(row.locator("button:enabled").filter({ hasText: /^Summer 20\d\d$/ })).toHaveCount(1);
  // it runs from the page's left margin to its right edge
  const [r, h] = [(await row.boundingBox())!, (await page.locator("h1").boundingBox())!];
  expect(Math.round(r.x)).toBe(Math.round(h.x));
  const results = (await page.getByRole("region", { name: "Results" }).boundingBox())!;
  expect(Math.round(r.x + r.width)).toBe(Math.round(results.x + results.width));

  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await expect(row.locator('button[aria-pressed="true"]')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
