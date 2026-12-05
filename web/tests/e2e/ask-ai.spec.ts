import { expect, test } from "@playwright/test";

// "Ask your AI" (#103): the button copies exactly the text the preview shows, on a schedule. Course pages no longer have it.
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("a schedule copies its sections and must-haves", async ({ page }) => {
  await page.goto("./schedule/?c=STAT107&t=2027-sp&e=540");
  await page.getByRole("button", { name: "Generate schedules" }).click();
  await expect(page.getByTestId("schedule-result")).toBeVisible();
  await page.getByRole("button", { name: "Save or share" }).click(); // Ask your AI is in the Save or share menu (#239)
  await page.getByTestId("schedule-result").getByRole("button", { name: "Ask your AI" }).click();
  const preview = page.getByTestId("ask-ai-text");
  await expect(preview).toContainText("My Spring 2027 schedule");
  await expect(preview).toContainText(/STAT 107 \S+ LEC \(CRN \d{5}\)/);
  await expect(preview).toContainText("My must-haves: start 9:00am or later.");
  await page.getByRole("button", { name: "Copy summary" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await preview.textContent());
});
