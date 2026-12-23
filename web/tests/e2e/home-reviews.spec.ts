import { expect, test } from "@playwright/test";
import { pinCS124 } from "./cs124";

// a route handler still reading its response would fail a passed test (cs124.ts)
test.afterEach(({ page }) => page.unrouteAll({ behavior: "wait" }));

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
  await pinCS124(page); // Colleen Lewis must teach CS 124 for her name to show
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
  // paused, it holds where it is, mid-card too, with a pan cursor, and drags (#564)
  const scroller = strip.getByTestId("strip-scroll");
  const at = () => scroller.evaluate((el) => el.scrollLeft);
  const held = await at();
  await page.waitForTimeout(500);
  expect(await at()).toBe(held);
  await expect(scroller).toHaveCSS("cursor", "grab");
  await scroller.scrollIntoViewIfNeeded();
  const area = (await scroller.boundingBox())!;
  await page.mouse.move(area.x + area.width - 40, area.y + 12);
  await page.mouse.down();
  await page.mouse.move(area.x + area.width - 240, area.y + 12, { steps: 8 });
  await page.mouse.up();
  const dragged = await at();
  expect(dragged - held).toBeGreaterThan(150);
  // and carries on from where it was left
  await strip.getByRole("button", { name: "Play" }).click();
  await page.mouse.move(0, 0);
  await strip.getByRole("button", { name: "Pause" }).blur();
  await page.waitForTimeout(500);
  const set = await scroller.evaluate((el) => el.scrollWidth / 2); // four cards, twice: it wraps by one set
  const moved = (((dragged - (await at())) % set) + set) % set;
  expect(moved).toBeGreaterThan(0);
  expect(moved).toBeLessThan(60);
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

test("a card's tags are one line you can drag sideways with the mouse, and the card's link still works", async ({ page }) => {
  const tags = ["Clear lectures", "Fair grading", "Good feedback", "Engaging", "Organized", "Responds quickly", "Weekly homework", "Disorganized"];
  await page.route("**/rest/v1/course_reviews*", (route) =>
    route.request().method() === "OPTIONS"
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({ json: [{ ...row(1, "CS", "124", null), tags }, row(2, "STAT", "107", null), row(3, "MATH", "231", null)], headers: CORS }),
  );
  await page.goto("./");
  const strip = page.getByTestId("home-reviews");
  await strip.getByRole("button", { name: "Pause" }).click();
  const card = strip.getByTestId("strip-review").filter({ hasText: "CS 124" }).first();
  const row1 = card.getByTestId("tag-row");
  await expect(card.getByText("Disorganized").first()).toBeAttached(); // every tag is there, not the first three
  await row1.scrollIntoViewIfNeeded(); // a pause holds the strip where it is, so this card may be off to the side
  const box = (await row1.boundingBox())!;
  expect(await row1.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await row1.evaluate((el) => el.getBoundingClientRect().height)).toBeLessThan(40); // one line
  // the chips sit in the middle of the row: as much room under them as above (it sat on the row's top before)
  const gap = await row1.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const c = el.querySelector("li")!.getBoundingClientRect();
    return { above: c.top - r.top, below: r.bottom - c.bottom };
  });
  expect(Math.abs(gap.above - gap.below)).toBeLessThanOrEqual(1);
  await page.mouse.move(box.x + box.width - 20, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + 20, box.y + 12, { steps: 8 });
  await page.mouse.up();
  expect(await row1.evaluate((el) => el.scrollLeft)).toBeGreaterThan(40);
  // a card with no tags keeps the same row, so the cards line up
  const other = strip.getByTestId("strip-review").filter({ hasText: "STAT 107" }).first().getByTestId("tag-row");
  expect((await other.boundingBox())!.height).toBeCloseTo(box.height, 0);
  await expect(card.getByRole("link", { name: "CS 124, Spring 2026" })).toHaveAttribute("href", /\/course\/CS\/124\/$/);
});

test("the Reviews page shows the same strip below Find reviews and Write a review, until a class is picked (#562)", async ({ page }) => {
  await page.route("**/rest/v1/course_reviews*", (route) =>
    route.request().method() === "OPTIONS"
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({ json: [row(1, "CS", "124", null), row(2, "STAT", "107", null), row(3, "MATH", "231", null)], headers: CORS }),
  );
  await page.goto("./reviews/");
  const strip = page.getByTestId("home-reviews");
  await expect(strip.getByTestId("strip-review")).toHaveCount(3);
  await expect(strip).toHaveAttribute("data-moving", "true");
  await expect(strip.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect(strip.getByRole("link", { name: "All reviews" })).toHaveCount(0); // no link to the page it's on
  const write = await page.getByRole("button", { name: "Write a review", exact: true }).boundingBox();
  const box = await strip.boundingBox();
  expect(box!.y).toBeGreaterThan(write!.y + write!.height);
  const footer = await page.locator("footer").last().boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(footer!.y);
  // a class's own reviews take its place
  await page.goto("./reviews/?course=CS124");
  await expect(page.getByTestId("review-course-results")).toBeVisible();
  await expect(page.getByTestId("home-reviews")).toHaveCount(0);
});
