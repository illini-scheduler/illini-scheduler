import { expect, test, type Page } from "@playwright/test";
import { answered } from "./about-you";

test.beforeEach(({ page }) => answered(page)); // Generate asks About you first (#610)

// "What you'll need to buy" at the top of the Sections tab (#62). Each test gives every term of STAT 107 the same
// materials, so it doesn't depend on what tonight's export found.
type Block = { sections: { crn: string; code: string }[]; materials?: unknown[] };

async function withMaterials(page: Page, make: (b: Block) => unknown[] | undefined) {
  await page.route("**/data/course/STAT/107.json", async (route) => {
    const course = await (await route.fetch()).json();
    for (const b of Object.values(course.terms) as Block[]) {
      const m = make(b);
      if (m) b.materials = m;
      else delete b.materials;
    }
    await route.fulfill({ json: course });
  });
}

const box = (page: Page) => page.locator("#sections").getByTestId("materials");

test("a course with a list: each item's need, price and read date, its sections, and where it was found", async ({ page }) => {
  await withMaterials(page, (b) => [
    { kind: "day1access", title: "Day1Access course materials", source: "Course Explorer section text", quote: "Day1Access course materials cost $55.36.", price: "$55.36", url: "https://go.illinois.edu/Day1Access", read_on: "2026-12-22", crns: [b.sections[0].crn] },
    { kind: "calculator", title: "Calculator", need: "required", source: "Course page", quote: "A calculator with trigonometric functions.", url: "https://courses.grainger.illinois.edu/PHYS211/fa2026/required-materials.html", read_on: "2026-12-22" },
  ]);
  await page.goto("./course/STAT/107/#sections");
  const m = box(page);
  await expect(m.getByRole("heading", { name: "What you'll need to buy" })).toBeVisible();
  const items = m.getByTestId("material");
  await expect(items).toHaveCount(2);
  // for every section first, then the one for a section
  await expect(items.nth(0)).toContainText("Calculator");
  await expect(items.nth(0)).toContainText("Required");
  await expect(items.nth(0).getByRole("link", { name: "Course page" })).toHaveAttribute("href", /courses\.grainger\.illinois\.edu/);
  await expect(items.nth(1)).toContainText("$55.36, as of Dec 22, 2026");
  await expect(items.nth(1)).toContainText(/For section \S+/);
  await expect(items.nth(1)).toContainText("“Day1Access course materials cost $55.36.” Course Explorer section text.");
  // the link is the program's page, named as such, not the source
  await expect(items.nth(1).getByRole("link", { name: "About Day1Access" })).toHaveAttribute("href", "https://go.illinois.edu/Day1Access");
  // the bookstore's own price list, only on the Day1Access item
  await expect(m.getByRole("link", { name: "compare its list" })).toHaveCount(1);
  await expect(items.nth(1).getByRole("link", { name: "compare its list" })).toHaveAttribute("href", "https://bookstore.illinois.edu/site_Day1Courses.asp");
  await expect(m).toContainText("Some items are for some sections only.");
  await expect(m.getByRole("link", { name: /Illini Union Bookstore/ })).toHaveAttribute("href", "https://bookstore.illinois.edu/buy_textbooks.asp");
  await expect(m).toContainText("Check your syllabus");
});

test("a course with only an iClicker requirement says which option, with the campus rules a keypress away", async ({ page }) => {
  await withMaterials(page, () => [
    { kind: "iclicker-remote", title: "iClicker remote", need: "required", source: "Course page", quote: "You must use an iClicker remote.", read_on: "2026-12-22" },
  ]);
  await page.goto("./course/STAT/107/#sections");
  const m = box(page);
  await expect(m.getByTestId("material")).toHaveCount(1);
  await expect(m.getByTestId("materials-iclicker")).toContainText("iClicker: The iClicker remote.");
  const rules = m.getByRole("button", { name: "The campus iClicker rules" });
  await rules.focus();
  await page.keyboard.press("Enter");
  await expect(rules).toHaveAttribute("aria-expanded", "true");
  await expect(m.getByRole("tooltip").filter({ hasText: "If you buy a new remote" })).toBeVisible();
});

test("a course with nothing known says no list was found, not that there's nothing to buy", async ({ page }) => {
  await withMaterials(page, () => undefined);
  await page.goto("./course/STAT/107/#sections");
  const m = box(page);
  await expect(m.getByTestId("materials-none")).toHaveText(/^No materials list found for /);
  await expect(m).not.toContainText(/nothing to buy/i);
  await expect(m.getByRole("link", { name: /Illini Union Bookstore/ })).toBeVisible();
});

test("375px: the block wraps with no sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await withMaterials(page, (b) => [
    { kind: "platform", title: "WebAssign", need: "choose-one", source: "Course Explorer section text", quote: "Students must purchase WebAssign access for the homework, which is due every week of the semester and counts toward the final grade.", price: "$89.40", read_on: "2026-12-22", crns: b.sections.slice(0, 3).map((s) => s.crn) },
  ]);
  await page.goto("./course/STAT/107/#sections");
  await expect(box(page).getByTestId("material")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

// The estimated cost in the schedule builder (#63): each section of STAT 107 costs its own price, the last two digits
// of its CRN plus $1, so the number shown must follow the section shown.
const priceOf = (crn: string) => `$${Number(crn.slice(-2)) + 1}.00`;

test("the builder's materials estimate follows the chosen section, with its parts a keypress away", async ({ page }) => {
  await withMaterials(page, (b) =>
    b.sections.map((s) => ({ kind: "access-code", title: "Access code", need: "required", source: "Course Explorer section text", quote: "q", price: priceOf(s.crn), read_on: "2026-12-22", crns: [s.crn] })),
  );
  await page.goto("./schedule/?c=STAT107&t=2027-sp");
  await expect(page.getByTestId("cart").locator("li")).toHaveCount(1);
  await page.getByRole("button", { name: "Generate schedules" }).click();
  const stat = page.getByTestId("schedule-stats").locator("div").filter({ hasText: "Est. materials" });
  const rows = page.getByTestId("schedule-row");
  await expect(rows.first()).toBeVisible();
  const seen = new Set<string>();
  for (let i = 0; i < 6; i++) {
    const crns = await rows.getByRole("button", { name: /^Copy \d{5}$/ }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!.slice(5)));
    const sum = crns.reduce((n, c) => n + Number(priceOf(c).slice(1)), 0);
    await expect(stat.locator("dd")).toHaveText(`$${sum.toFixed(2)}`);
    seen.add(String(sum));
    const next = page.getByRole("button", { name: "Next schedule" });
    if (await next.isDisabled()) break;
    await next.click();
  }
  expect(seen.size).toBeGreaterThan(1);
  await stat.getByRole("button", { name: "What the materials estimate adds up" }).focus();
  await expect(stat.getByRole("tooltip")).toContainText(/STAT 107: Access code, \$\d+\.00 as of Dec 22, 2026/);
});

test("the builder's estimate never says $0: unpriced items and courses with no list are named", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await withMaterials(page, () => [{ kind: "lab-kit", title: "IOLab device", need: "required", source: "Course page", quote: "q", read_on: "2026-12-22" }]);
  await page.goto("./schedule/?c=STAT107,CS124&t=2027-sp");
  await expect(page.getByTestId("cart").locator("li")).toHaveCount(2);
  await page.getByRole("button", { name: "Generate schedules" }).click();
  const stat = page.getByTestId("schedule-stats").locator("div").filter({ hasText: "Est. materials" });
  await expect(stat.locator("dd")).toHaveText("Not listed");
  await stat.getByRole("button", { name: "What the materials estimate adds up" }).click();
  await expect(stat.getByRole("tooltip")).toContainText("STAT 107: IOLab device, price not listed");
  await expect(stat.getByRole("tooltip")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test("the builder's estimate links the bookstore's Day1Access list, whose price can differ", async ({ page }) => {
  await withMaterials(page, () => [{ kind: "day1access", title: "Day1Access course materials", source: "Course Explorer section text", quote: "q", price: "$45.88", read_on: "2026-12-22" }]);
  await page.goto("./schedule/?c=STAT107&t=2027-sp");
  await expect(page.getByTestId("cart").locator("li")).toHaveCount(1);
  await page.getByRole("button", { name: "Generate schedules" }).click();
  const stat = page.getByTestId("schedule-stats").locator("div").filter({ hasText: "Est. materials" });
  await expect(stat.locator("dd")).toHaveText("$45.88");
  await stat.getByRole("button", { name: "What the materials estimate adds up" }).click();
  await expect(stat.getByRole("link", { name: "compare its list" })).toHaveAttribute("href", "https://bookstore.illinois.edu/site_Day1Courses.asp");
});

test("a course the two Day1Access lists disagree on shows both prices", async ({ page }) => {
  await page.route("**/data/course/SE/101.json", async (route) => {
    const course = await (await route.fetch()).json();
    const b: Block = course.terms["2027-sp"];
    b.materials = [{ kind: "day1access", title: "Day1Access course materials", source: "Course Explorer section text", quote: "q", price: "$29.41", read_on: "2026-12-22", crns: b.sections.filter((s) => s.code === "AL" || s.code === "BL").map((s) => s.crn) }];
    await route.fulfill({ json: course });
  });
  await page.goto("./schedule/?c=SE101&t=2027-sp");
  await expect(page.getByTestId("cart").locator("li")).toHaveCount(1);
  await page.getByRole("button", { name: "Generate schedules" }).click();
  const stat = page.getByTestId("schedule-stats").locator("div").filter({ hasText: "Est. materials" });
  await stat.getByRole("button", { name: "What the materials estimate adds up" }).click();
  await expect(stat).toContainText("SE 101: Course Explorer says $29.41. The bookstore's list says $47.06 for sections AL and BL.");
});

test("a Day1Access price both lists have says it's confirmed, on the course page and in the builder", async ({ page }) => {
  await page.route("**/data/course/RHET/105.json", async (route) => {
    const course = await (await route.fetch()).json();
    course.terms["2027-sp"].materials = [{ kind: "day1access", title: "Day1Access course materials", source: "Course Explorer section text", quote: "q", price: "$23.88", read_on: "2026-12-22" }];
    await route.fulfill({ json: course });
  });
  await page.goto("./course/RHET/105/?t=2027-sp#sections");
  await expect(box(page).getByTestId("day1-confirmed")).toHaveText(/^Confirmed price of Day1Access course materials, based on 2 sources: Course Explorer and the bookstore's list \(copied Dec 28, 2026\)\.$/);
  await expect(box(page).getByTestId("day1-mismatch")).toHaveCount(0);

  await page.goto("./schedule/?c=RHET105&t=2027-sp");
  await expect(page.getByTestId("cart").locator("li")).toHaveCount(1);
  await page.getByRole("button", { name: "Generate schedules" }).click();
  const stat = page.getByTestId("schedule-stats").locator("div").filter({ hasText: "Est. materials" });
  await stat.getByRole("button", { name: "What the materials estimate adds up" }).click();
  await expect(stat).toContainText("Confirmed price, based on 2 sources: Course Explorer and the bookstore's list");
  await expect(stat.getByRole("link", { name: "compare its list" })).toHaveCount(0);
});
