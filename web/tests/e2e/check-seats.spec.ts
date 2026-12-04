import { expect, test } from "@playwright/test";

// "Check seats now" (#410): one read of a course's Course Explorer page through GET /v1/seats, mocked here so the test
// never reaches the API or Course Explorer.
const SEATS = "**/functions/v1/api/v1/seats/**";

test("Check seats now asks once for this course and shows each section's seats", async ({ page }) => {
  const asked: string[] = [];
  await page.route(SEATS, async (r) => {
    asked.push(new URL(r.request().url()).pathname);
    await r.fulfill({
      json: {
        term: "2027-sp",
        course: "CS 124",
        read_at: "2026-12-04T21:04:00Z",
        course_explorer: "https://courses.illinois.edu/schedule/2027/spring/CS/124",
        sections: [
          { crn: "71571", code: "AL1", availability: "Open" },
          { crn: "71572", code: "AL2", availability: "Closed" },
        ],
        note: "",
      },
    });
  });
  await page.goto("./course/CS/124/#sections");
  const rows = page.getByTestId("section-row");
  await expect(rows.first()).toBeVisible();
  // nothing is read until the student asks
  await expect(page.getByTestId("checked-seat")).toHaveCount(0);
  expect(asked).toEqual([]);

  await page.getByTestId("check-seats").click();
  await expect(page.getByTestId("check-seats-status")).toHaveText("Checked in Course Explorer at 3:04 PM");
  expect(asked).toEqual(["/functions/v1/api/v1/seats/2027-sp/CS/124"]);
  await expect(page.locator("#crn-71571").getByTestId("checked-seat")).toHaveText("Open");
  await expect(page.locator("#crn-71572").getByTestId("checked-seat")).toHaveText("Closed");
  // the button rests for 2 minutes, as the API's cache would answer the same anyway
  await expect(page.getByTestId("check-seats")).toBeDisabled();
  await expect(page.getByTestId("check-seats")).toHaveText("Check again");
});

test("a busy Course Explorer says to try again in a minute", async ({ page }) => {
  await page.route(SEATS, (r) =>
    r.fulfill({ status: 503, headers: { "Retry-After": "60" }, json: { error: { status: 503, message: "Course Explorer is busy, try again in a minute." } } }),
  );
  await page.goto("./course/CS/124/#sections");
  await page.getByTestId("check-seats").click();
  await expect(page.getByTestId("check-seats-status")).toHaveText("Course Explorer is busy, try again in a minute.");
  await expect(page.getByTestId("checked-seat")).toHaveCount(0);
  await expect(page.getByTestId("check-seats")).toBeEnabled();
});
