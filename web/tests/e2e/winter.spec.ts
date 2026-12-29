import { expect, test, type APIRequestContext } from "@playwright/test";
import { answered } from "./about-you";

test.beforeEach(({ page }) => answered(page)); // Generate asks About you first (#610)

// Winter session (#270): the gen-ed finder's Winter view, a line on course pages and winter in the search, all read from
// the build's winter.json (pipeline/summer.py). A build without a coming winter has none of them, so these tests skip.
type Winter = { term: string; label: string; upcoming: boolean; recent: string[]; courses: { s: string; n: string; t: string; page: boolean; codes: string[] }[] };

/** A winter course with a built page (a PAGES_LIMIT build has only some). */
async function winterPage(request: APIRequestContext, baseURL: string | undefined, w: Winter) {
  for (const c of w.courses.filter((r) => r.page)) if ((await request.get(new URL(`course/${c.s}/${c.n}/`, baseURL).toString())).ok()) return c;
  return null;
}

async function comingWinter(request: APIRequestContext, baseURL: string | undefined): Promise<Winter | null> {
  const r = await request.get(new URL("data/winter.json", baseURL).toString());
  if (!r.ok()) return null;
  const w = (await r.json()) as Winter;
  return w.upcoming ? w : null;
}

test("the gen-ed finder's Winter view lists winter classes, with no session filter", async ({ page, request, baseURL }) => {
  const w = await comingWinter(request, baseURL);
  test.skip(!w, "no coming winter in this build");
  await page.goto("./geneds/");
  const row = page.getByTestId("gened-term");
  // Winter comes right before the spring after it
  const labels = (await row.getByRole("button").allTextContents()).map((t) => t.split(",")[0]);
  const at = labels.indexOf(w!.label);
  expect(at).toBeGreaterThanOrEqual(0);
  expect(labels[at + 1]).toBe(`Spring ${w!.term.slice(0, 4)}`);

  await row.getByRole("button", { name: w!.label }).click();
  await expect(row.getByRole("button", { name: w!.label })).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/\?term=winter/);
  await expect(page.getByTestId("summer-note")).toContainText(w!.label);
  await expect(page.getByLabel("Session", { exact: true })).toHaveCount(0);
  const table = page.getByTestId("summer-table");
  await expect(table.getByRole("columnheader", { name: "Winters" })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "Session" })).toHaveCount(0);
  // gen-eds only by default
  const genedCount = w!.courses.filter((r) => r.codes.length && Number(r.n) < 500).length;
  await expect(page.getByTestId("summer-count")).toHaveText(`${genedCount} of ${w!.courses.length} classes`);
  await page.getByLabel("Gen-ed", { exact: true }).selectOption("all");
  await expect(page).toHaveURL(/\?term=winter&gened=all/);

  // a reload keeps the Winter view
  await page.reload();
  await expect(row.getByRole("button", { name: w!.label })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Gen-ed", { exact: true })).toHaveValue("all");
});

test("a course page says when the course runs in winter", async ({ page, request, baseURL }) => {
  const w = await comingWinter(request, baseURL);
  test.skip(!w, "no coming winter in this build");
  const c = await winterPage(request, baseURL, w!);
  test.skip(!c, "no winter course page in this build");
  await page.goto(`./course/${c!.s}/${c!.n}/`);
  await expect(page.getByTestId("winter-line")).toContainText(`${w!.label}: Winter session`);
  await page.getByRole("link", { name: `Every winter ${c!.s} class` }).click();
  await expect(page).toHaveURL(new RegExp(`/geneds/\\?term=winter&q=${c!.s}&gened=all$`));
  await expect(page.getByTestId("summer-table").locator(`[data-course="${c!.s} ${c!.n}"]`)).toBeVisible();
});

test("the search marks courses that run in winter", async ({ page, request, baseURL }) => {
  const w = await comingWinter(request, baseURL);
  test.skip(!w, "no coming winter in this build");
  const c = w!.courses.find((r) => r.page)!;
  await page.goto("./");
  await page.getByLabel(/Search courses/).fill(`${c.s} ${c.n}`);
  await expect(page.getByRole("listbox").locator("li").first()).toContainText(w!.label);
});

test("375px: the Winter view doesn't make the page scroll sideways", async ({ page, request, baseURL }) => {
  const w = await comingWinter(request, baseURL);
  test.skip(!w, "no coming winter in this build");
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./geneds/?term=winter");
  await expect(page.getByTestId("summer-table")).toBeVisible();
  const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(sw).toBeLessThanOrEqual(iw);
});

/** Two winter courses whose course files have Winter sections (data#32: every open term's sections). */
async function winterSections(request: APIRequestContext, baseURL: string | undefined, w: Winter, n: number) {
  const out: { s: string; n: string }[] = [];
  for (const c of w.courses) {
    const r = await request.get(new URL(`data/course/${c.s}/${c.n}.json`, baseURL).toString());
    if (r.ok() && (await r.json()).terms?.[w.term]?.sections?.length) out.push(c);
    if (out.length === n) break;
  }
  return out;
}

async function openWinter(request: APIRequestContext, baseURL: string | undefined, w: Winter | null) {
  const meta = await (await request.get(new URL("data/meta.json", baseURL).toString())).json();
  return w && (meta.open_terms ?? []).includes(w.term) ? w : null;
}

for (const width of [1280, 375]) {
  test(`${width}px: the builder plans the coming winter (#502)`, async ({ page, request, baseURL }) => {
    const w = await openWinter(request, baseURL, await comingWinter(request, baseURL));
    test.skip(!w, "no open winter in this build");
    const two = await winterSections(request, baseURL, w!, 2);
    test.skip(two.length < 2, "no winter sections in this build");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`./schedule/?c=${two.map((c) => c.s + c.n).join(",")}`);
    await expect(page.getByTestId("cart").locator("li")).toHaveCount(2);
    await page.getByLabel("Term", { exact: true }).selectOption(w!.term);
    await expect(page.getByLabel("Term", { exact: true })).toHaveValue(w!.term);
    await page.getByRole("button", { name: "Generate schedules" }).click();
    await expect(page.getByTestId("schedule-result")).toBeVisible();
    await expect(page.getByTestId("missing")).toHaveCount(0);
    for (const c of two) await expect(page.getByTestId("schedule-result")).toContainText(`${c.s} ${c.n}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("375px: a course page has a winter tab with its sections (#504)", async ({ page, request, baseURL }) => {
  const w = await openWinter(request, baseURL, await comingWinter(request, baseURL));
  test.skip(!w, "no open winter in this build");
  let c: { s: string; n: string } | null = null;
  for (const x of await winterSections(request, baseURL, w!, 10))
    if ((await request.get(new URL(`course/${x.s}/${x.n}/`, baseURL).toString())).ok()) { c = x; break; }
  test.skip(!c, "no winter course page in this build");
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`./course/${c!.s}/${c!.n}/`);
  const winterTab = page.getByRole("tablist", { name: "Term" }).locator("visible=true").getByRole("tab", { name: w!.label, exact: true });
  await winterTab.click();
  await expect(winterTab).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Sections" }).click();
  await expect(page.getByRole("heading", { name: `Sections in ${w!.label}` })).toBeVisible();
  await expect(page.locator("#sections")).not.toContainText(`Not offered in ${w!.label}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
