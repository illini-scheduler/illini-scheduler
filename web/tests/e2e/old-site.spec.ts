import { expect, test, type Page } from "@playwright/test";

// A link to the old address (#334): kamransingri.github.io's 404 page (tools/old-address.js) sends it here with what
// the student saved there in the fragment. The page asks once, and only fills what's empty in this browser.
const CART = "illini-scheduler:cart:v1";
const MINE = "illini-scheduler:mycourses:v1";
const WATCH = "illini-scheduler:watch:v1";

/** The fragment tools/old-address.js adds: base64url JSON of the link's own fragment and the saved keys. */
const oldSite = (saved: Record<string, string>, own = "") => `#old-site=${Buffer.from(JSON.stringify({ v: 1, h: own, k: saved })).toString("base64url")}`;
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);

test("a link from the old address offers what was saved there, and declining it changes nothing", async ({ page }) => {
  await page.goto(`./${oldSite({ [CART]: "CS124,MATH241", [WATCH]: "2027-sp.CS124.AL1.31152" })}`);
  const offer = page.getByTestId("old-site");
  await expect(offer).toContainText("Bring over what you saved on the old address?");
  expect(await page.evaluate(() => location.hash)).toBe(""); // the saved data leaves the address bar at once

  await offer.getByRole("button", { name: "No thanks" }).click();
  await expect(offer).toBeHidden();
  expect([await stored(page, CART), await stored(page, WATCH)]).toEqual([null, null]);
  await expect(page.getByTestId("cart-count")).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("old-site")).toHaveCount(0); // asked once
});

test("bringing it over fills only what's empty here, shows it without a reload, and keeps the link's own fragment", async ({ page }) => {
  await page.addInitScript(
    ([key]) => {
      if (localStorage.getItem("seeded")) return;
      localStorage.setItem("seeded", "1");
      localStorage.setItem(key, "c=STAT107");
    },
    [MINE],
  );
  await page.goto(`./privacy/${oldSite({ [CART]: "CS124,MATH241", [MINE]: "c=CS124", [WATCH]: "2027-sp.CS124.AL1.31152" }, "#delete-h")}`);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("#delete-h");

  await page.getByTestId("old-site").getByRole("button", { name: "Bring it over" }).click();
  await expect(page.getByTestId("old-site-done")).toContainText("what you saved on the old address is here too");
  expect(await stored(page, CART)).toBe("CS124,MATH241");
  expect(await stored(page, WATCH)).toBeNull(); // the watch list went with Just opened (#409)
  expect(await stored(page, MINE)).toBe("c=STAT107"); // saved here already: kept
  await expect(page.getByTestId("cart-count").first()).toContainText("2");
});

test("nothing is asked when everything the link carries is here already, or it can't be read", async ({ page }) => {
  await page.addInitScript(([key]) => localStorage.setItem(key, "c=STAT107"), [MINE]);
  await page.goto(`./${oldSite({ [MINE]: "c=CS124" })}`);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe(""); // read and put away
  await expect(page.getByTestId("old-site")).toHaveCount(0);

  await page.goto("./privacy/#old-site=not-base64!");
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("");
  await expect(page.getByTestId("old-site")).toHaveCount(0);
});
