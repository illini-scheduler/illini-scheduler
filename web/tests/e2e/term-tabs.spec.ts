import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { termLabel } from "../../lib/format";

// a route handler still reading its response would fail a passed test (cs124.ts)
test.afterEach(({ page }) => page.unrouteAll({ behavior: "wait" }));

// Term tabs (#140). STAT 107 is served with Spring 2027 sections only, so it's a spring-only course whatever the
// build's data. This term is Fall 2026; Summer 2027 and Fall 2027 aren't published in the test data.
async function springOnly(page: Page, path: string) {
  await page.route(`**/data/course/${path}.json`, async (route) => {
    const course = await (await route.fetch()).json();
    for (const t of Object.keys(course.terms)) if (t !== "2027-sp") delete course.terms[t];
    await route.fulfill({ json: course });
  });
}
/** The open winter's tab label, if the build has one (meta.json open_terms, #502): every course page shows it. */
async function openWinter(request: APIRequestContext, baseURL: string | undefined): Promise<string[]> {
  const meta = await (await request.get(new URL("data/meta.json", baseURL).toString())).json();
  return ((meta.open_terms ?? []) as string[]).filter((t) => t.endsWith("-wi")).map((t) => termLabel(t));
}
const tab = (page: Page, name: string) => page.getByRole("tablist", { name: "Term" }).locator("visible=true").getByRole("tab", { name, exact: true });

test("a course offered only in spring shows four tabs, with Fall 2027 disabled and Fall 2026 not offered", async ({ page, request, baseURL }) => {
  await springOnly(page, "STAT/107");
  await page.goto("./course/STAT/107/");
  const tabs = page.getByRole("tablist", { name: "Term" }).locator("visible=true").getByRole("tab");
  await expect(tabs).toHaveText(["Fall 2026", ...(await openWinter(request, baseURL)), "Spring 2027", "Summer 2027", "Fall 2027"]);
  await expect(tab(page, "Spring 2027")).toHaveAttribute("aria-selected", "true");
  await expect(tab(page, "Fall 2027")).toHaveAttribute("aria-disabled", "true");
  await expect(tab(page, "Fall 2026")).toHaveAttribute("data-state", "none");
  await expect(page.getByText(/usually posts them/)).toHaveCount(0); // no note about when sections come out

  await tab(page, "Fall 2027").click({ force: true });
  await expect(tab(page, "Spring 2027")).toHaveAttribute("aria-selected", "true"); // disabled: nothing happens
  await tab(page, "Fall 2026").click();
  await page.getByRole("tab", { name: "Sections" }).click();
  await expect(page.getByRole("heading", { name: "Sections in Fall 2026" })).toBeVisible();
  await expect(page.locator("#sections")).toContainText("Not offered in Fall 2026");
});

test("arrow keys move between the tabs that can be opened, and the summer tab shows the summer line", async ({ page }) => {
  await springOnly(page, "CS/124");
  await page.goto("./course/CS/124/");
  await tab(page, "Spring 2027").focus();
  await page.keyboard.press("ArrowRight");
  await expect(tab(page, "Summer 2027")).toHaveAttribute("aria-selected", "true");
  await expect(tab(page, "Summer 2027")).toBeFocused();
  const summer = await tab(page, "Summer 2027").getAttribute("data-state");
  if (summer === "summer") await expect(page.getByTestId("summer-tab")).toHaveText(await page.getByTestId("summer-line").innerText());
  else await expect(page.locator("#sections")).toContainText("Not offered in Summer 2027");
  await page.keyboard.press("ArrowRight"); // Fall 2027 isn't published: skipped, wrapping round to Fall 2026
  await expect(tab(page, "Fall 2026")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(tab(page, "Summer 2027")).toHaveAttribute("aria-selected", "true");
});

test("a course that runs in winter has a winter tab: its sections once the winter is open, or else the winter line", async ({ page }) => {
  await page.goto("./course/BADM/275/");
  await expect(page.getByRole("tablist", { name: "Term" }).locator("visible=true").getByRole("tab").first()).toBeVisible();
  test.skip(!(await page.getByTestId("winter-line").count()), "no winter.json in this build's data");
  const winter = page.getByRole("tablist", { name: "Term" }).locator("visible=true").locator('[data-term$="-wi"]');
  const state = await winter.getAttribute("data-state");
  expect(["open", "winter"]).toContain(state);
  await winter.click();
  if (state === "winter") await expect(page.getByTestId("winter-tab")).toHaveText(await page.getByTestId("winter-line").innerText());
  else {
    await page.getByRole("tab", { name: "Sections" }).click();
    await expect(page.getByRole("heading", { name: /^Sections in Winter \d{4}$/ })).toBeVisible();
  }
});

test("375px: the tabs scroll inside their bar, not the page", async ({ page, request, baseURL }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./course/STAT/107/");
  await expect(page.getByRole("tablist", { name: "Term" }).locator("visible=true").getByRole("tab")).toHaveCount(4 + (await openWinter(request, baseURL)).length);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
