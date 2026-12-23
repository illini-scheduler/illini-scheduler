import type { Page } from "@playwright/test";

type Prof = { name: string; teaching?: string[]; rmp?: unknown; tre?: unknown[]; in_gpa_dataset?: boolean };
type CS124 = { instructors: Record<string, Prof>; terms?: Record<string, { sections: { instructors: string[] }[] }> };

/**
 * The reviews tests use CS 124 as Course Explorer listed it on 2026-12-16: Geoffrey Challen teaching Fall 2026 and
 * Colleen Lewis teaching Spring 2027. The nightly data changes who teaches it (on 2026-12-17 Lewis left Spring 2027
 * and 15 tests stopped every deploy), so this puts that staffing back over whatever the data has.
 */
export function pinned<T>(course: T): T {
  const c = course as unknown as CS124;
  const challen = c.instructors["challen|geoffrey"];
  if (challen) challen.teaching = ["2026-fa"];
  if (!Object.keys(c.instructors).some((k) => k.startsWith("lewis|"))) {
    c.instructors["lewis|colleen"] = { ...challen, name: "Colleen Lewis", rmp: null, tre: [], in_gpa_dataset: false };
  }
  const lewis = Object.keys(c.instructors).find((k) => k.startsWith("lewis|"))!;
  c.instructors[lewis].teaching = ["2027-sp"];
  for (const s of c.terms?.["2027-sp"]?.sections ?? []) s.instructors = s.instructors.map((k) => (k === "challen|geoffrey" ? lewis : k));
  return course;
}

/**
 * Answers data/course/CS/124.json with the pinned staffing. A test that changes the file more calls pinned() itself.
 *
 * A spec that rewrites a response (route.fetch) also needs `page.unrouteAll({ behavior: "wait" })` after each test: the
 * page can close while the handler is still reading, and Playwright fails the test with "Response has been disposed".
 */
export const pinCS124 = (page: Page) =>
  page.route("**/data/course/CS/124.json", async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: pinned(await res.json()) });
  });
