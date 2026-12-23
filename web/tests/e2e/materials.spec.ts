import { expect, test, type Page } from "@playwright/test";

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
