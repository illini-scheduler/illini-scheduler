import { expect, test } from "@playwright/test";

// The home page's student reviews (D161): under the search and Top gen-eds, each card with its class and professor,
// sliding left to right until paused. The reviews come from a stub of the course_reviews view, never the real one.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey" };
const row = (i: number, subject: string, number: string, professor: string | null, ta = false) => ({
  id: `id-${i}`,
  subject,
  number,
  professor,
  ta,
  quality: 4,
  term: "2026-sp",
  hours: 6,
  difficulty: 3,
  again: true,
  major: true,
  attendance: "required",
  tags: [],
  course_tags: [],
  platforms: [],
  comment: `Review ${i}: the lectures were clear and the homework matched the exams.`,
});

test("the home page slides students' reviews with their class and professor, and stops when paused", async ({ page }) => {
  await page.route("**/rest/v1/course_reviews*", (route) =>
    route.request().method() === "OPTIONS"
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({ json: [row(1, "CS", "124", "lewis|colleen"), row(2, "MATH", "231", null, true), row(3, "STAT", "107", null), row(4, "CS", "124", null)], headers: CORS }),
  );
  await page.goto("./");
  const strip = page.getByTestId("home-reviews");
  await expect(strip.getByRole("heading", { name: "What students say" })).toBeVisible();
  await expect(strip.getByTestId("strip-review")).toHaveCount(4);
  const cs = strip.getByTestId("strip-review").filter({ hasText: "Colleen Lewis" });
  // the same card as the course pages (#544)
  await expect(cs.getByRole("heading", { level: 3 })).toHaveText("CS 124, Spring 2026");
  await expect(cs.getByRole("meter", { name: "Quality" })).toHaveAttribute("aria-valuetext", "4 / 5");
  await expect(cs.getByRole("button", { name: "Details" })).toBeVisible();
  await expect(strip.getByTestId("strip-review").filter({ hasText: "MATH 231" })).toContainText("A teaching assistant");
  await expect(strip).toHaveAttribute("data-moving", "true");
  await strip.getByRole("button", { name: "Pause" }).click();
  await expect(strip).toHaveAttribute("data-moving", "false");
  await expect(cs.getByRole("link", { name: "CS 124, Spring 2026" })).toHaveAttribute("href", /\/course\/CS\/124\/$/);
  // it sits under the search and Top gen-eds
  const top = await page.getByTestId("home-top-geneds").boundingBox();
  const box = await strip.boundingBox();
  expect(box!.y).toBeGreaterThan(top!.y + top!.height);
});

test("no reviews, no strip", async ({ page }) => {
  await page.route("**/rest/v1/course_reviews*", (route) => route.fulfill({ status: 500, headers: CORS }));
  await page.goto("./");
  await expect(page.getByTestId("home-top-geneds")).toBeVisible();
  await expect(page.getByTestId("home-reviews")).toHaveCount(0);
});
