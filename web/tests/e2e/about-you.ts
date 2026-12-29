import type { Page } from "@playwright/test";

/**
 * A student who has already answered About you, so Generate schedules builds straight away (#610). Undeclared with no
 * minors: the only restrictions that leave a section out are the ones on level and class standing.
 */
export async function answered(page: Page) {
  await page.addInitScript(() => {
    const key = "illini-scheduler:about-you:v1";
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ level: "undergrad", standing: "junior", noMajor: true, noMinors: true }));
  });
}
