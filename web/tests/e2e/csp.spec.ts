import { expect, test, type Page } from "@playwright/test";
import { answered } from "./about-you";

test.beforeEach(({ page }) => answered(page)); // Generate asks About you first (#610)

// The Content-Security-Policy every built page carries (#466, DECISIONS D150): each route opens, and a day's map draws,
// without the browser refusing a script, a style, a font, a worker or a request.
const ROUTES = [
  "",
  "course/CS/124/",
  "schedule/?c=RHET105,STAT107",
  "geneds/",
  "degree/",
  "reviews/",
  "summer/",
  "sign-in/",
  "your-data/",
  "contributors/",
  "status/",
  "privacy/",
  "terms/",
  "ai/",
  "data-sources/",
  "versions/",
  "opened/",
  "not-a-page/",
];

async function watch(page: Page) {
  const seen: string[] = [];
  page.on("console", (m) => {
    if (/Content.Security.Policy/i.test(m.text())) seen.push(m.text());
  });
  await page.addInitScript(() =>
    document.addEventListener("securitypolicyviolation", (e) => console.error(`Content-Security-Policy refused ${e.violatedDirective} ${e.blockedURI}`)),
  );
  return seen;
}

test("every page has a policy, and none of them breaks it", async ({ page }) => {
  const seen = await watch(page);
  // nothing leaves the test: GitHub, the API and the tiles answer here
  await page.route(/^https:\/\/(api\.github\.com|raw\.githubusercontent\.com|[a-z]+\.supabase\.co|tiles\.openfreemap\.org)\//, (r) => r.fulfill({ status: 404, body: "" }));
  for (const route of ROUTES) {
    await page.goto(`./${route}`);
    await page.waitForLoadState("networkidle");
    expect(await page.locator('meta[http-equiv="Content-Security-Policy"]').count(), route).toBe(1);
  }
  expect(seen).toEqual([]);
});

test("a day's map draws under the policy", async ({ page }) => {
  const seen = await watch(page);
  const STYLE = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#eeeeee" } }] };
  await page.route("https://tiles.openfreemap.org/**", (r) => r.fulfill({ json: STYLE }));
  await page.route("**/data/transit.json", (r) => r.fulfill({ status: 404, body: "" }));
  await page.goto("./schedule/?c=RHET105,STAT107");
  await page.getByRole("button", { name: "Generate schedules" }).click();
  await page.getByRole("tab", { name: "Getting there" }).click();
  await page.getByRole("button", { name: /^Show \w+'s map$/ }).first().click();
  await expect(page.getByTestId("day-map").locator("canvas")).toBeVisible();
  expect(seen).toEqual([]);
});
