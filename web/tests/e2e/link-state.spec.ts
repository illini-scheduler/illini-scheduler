import { expect, test, type Page } from "@playwright/test";

// What a student enters stays after `#`, which no request carries (#475).
function watch(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (r) => urls.push(r.url()));
  page.on("framenavigated", (f) => urls.push(f.url().split("#")[0]));
  return urls;
}

test("the checklist's courses and scores never go into a request, and an old ? link moves behind #", async ({ page }) => {
  const urls = watch(page);
  await page.goto("./degree/?p=finance-data-science&m=STAT107&a=CALCAB-5");
  await expect(page).toHaveURL(/\/degree\/#.*m=STAT107/);
  expect(new URL(page.url()).search).toBe("");
  await expect(page.getByTestId("my-courses")).toContainText("STAT 107");
  await page.getByLabel("Course code").fill("rhet 105");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page).toHaveURL(/m=[^&]*RHET105/);
  await page.reload();
  await expect(page.getByTestId("my-courses")).toContainText("RHET 105");
  // only the old link itself carried the list, before it moved behind #
  const old = (u: string) => u.includes("?p=finance-data-science&m=STAT107&a=CALCAB-5");
  expect(urls.filter((u) => /STAT107|RHET105|CALCAB/.test(u) && !old(u))).toEqual([]);
});

test("the schedule builder's courses and CRNs never go into a request", async ({ page }) => {
  const urls = watch(page);
  await page.goto("./schedule/#c=STAT107&t=2027-sp");
  await expect(page.getByText("STAT 107").first()).toBeVisible();
  await expect(page).toHaveURL(/\/schedule\/#t=2027-sp&c=STAT107/);
  expect(urls.filter((u) => /STAT107/.test(u))).toEqual([]);
});
