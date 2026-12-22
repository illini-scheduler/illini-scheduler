import { gunzipSync } from "node:zlib";
import { expect, test, type Page, type Route } from "@playwright/test";

// Your data (#377, #379), with the review API mocked: sign in, the header says so, the page shows the rows as stored
// beside what everyone sees, deletes one, and Sign out ends it in the header, the tab and the API.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS" };
const EMAIL = "netid2@illinois.edu";
const HASH = "ab".repeat(32);
const ID = "6f1b8a52-58c4-4a07-9f43-1b0d5b8a2d11";
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
/** A token shaped like Supabase's: the page only reads its email and exp; the API checks it. */
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ email: EMAIL, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;

const COLUMNS = {
  reviews: ["id", "public_id", "subject", "number", "term", "professor", "hours", "major", "attendance", "difficulty", "again", "tags", "comment", "reviewer", "status", "status_reason", "created_at", "moderated_at"],
  review_reports: ["id", "review_id", "reason", "created_at", "reporter"],
  review_deletions: ["id", "reviewer", "subject", "number", "term", "was_hidden", "deleted_at"],
};
const STORED_ROW = {
  id: 41, public_id: ID, subject: "CS", number: "124", term: "2026-fa", professor: "challen|geoffrey", hours: 9, major: true, attendance: "required",
  difficulty: 3, again: true, tags: ["Engaging"], comment: "Start the MPs early.", reviewer: HASH, status: "approved", status_reason: null,
  created_at: "2026-12-01T15:00:00+00:00", moderated_at: "2026-12-01T15:00:00+00:00",
};
const PUBLIC_ROW = { id: ID, subject: "CS", number: "124", term: "2026-fa", hours: 9, major: true, attendance: "required", difficulty: 3, again: true, tags: ["Engaging"], comment: "Start the MPs early.", professor: "challen|geoffrey" };

type Backend = {
  reviews: unknown[];
  deleted: string[];
  signedOut: string[];
  authorized: URL[];
  /** the account's saved data (#153): what PUT /v1/me/saved last sent, unpacked, and its size packed (D154.6) */
  saved: { data: Record<string, string>; updated_at: string; bytes: number } | null;
};
/** The mocked API for one page; pass another page's `shared` so two devices use one account. */
async function backend(page: Page, external: Record<string, boolean> = { google: true }, shared?: Backend): Promise<Backend> {
  const b: Backend = shared ?? { reviews: [STORED_ROW], deleted: [], signedOut: [], authorized: [], saved: null };
  const preflight = (route: Route) => route.request().method() === "OPTIONS" && route.fulfill({ status: 204, headers: CORS });
  await page.route("**/auth/v1/settings", (route) => route.fulfill({ json: { external }, headers: CORS }));
  await page.route("**/auth/v1/authorize?*", (route) => {
    b.authorized.push(new URL(route.request().url()));
    const back = new URL(route.request().url()).searchParams.get("redirect_to")!;
    return route.fulfill({ status: 302, headers: { Location: `${back}#access_token=${TOKEN}&token_type=bearer&expires_in=3600` } });
  });
  await page.route("**/functions/v1/api/v1/me", async (route) => {
    if (await preflight(route)) return;
    const auth = route.request().headers()["authorization"];
    if (auth !== `Bearer ${TOKEN}`) return route.fulfill({ status: 401, json: { error: { status: 401, message: "Sign in." } }, headers: CORS });
    if (route.request().method() === "DELETE") {
      b.deleted.push("all");
      b.reviews = [];
      b.saved = null;
      return route.fulfill({ json: { deleted: 2 }, headers: CORS });
    }
    const saved = b.saved && { account: "cd".repeat(32), ...b.saved };
    return route.fulfill({
      json: { email: EMAIL, reviews: b.reviews, reports: [], deletions: [], account: "cd".repeat(32), saved, columns: { ...COLUMNS, saved_data: ["account", "data", "updated_at"] } },
      headers: CORS,
    });
  });
  await page.route("**/functions/v1/api/v1/me/saved", async (route) => {
    if (await preflight(route)) return;
    if (route.request().headers()["authorization"] !== `Bearer ${TOKEN}`) return route.fulfill({ status: 401, json: { error: { status: 401, message: "Sign in." } }, headers: CORS });
    const method = route.request().method();
    if (method === "PUT") {
      // the site sends the values gzip-compressed, as base64
      const packed = Buffer.from(route.request().postDataJSON().packed as string, "base64");
      b.saved = { data: JSON.parse(gunzipSync(packed).toString("utf8")), updated_at: new Date().toISOString(), bytes: packed.length };
      return route.fulfill({ json: { updated_at: b.saved.updated_at }, headers: CORS });
    }
    if (method === "DELETE") {
      const n = b.saved ? 1 : 0;
      b.saved = null;
      return route.fulfill({ json: { deleted: n }, headers: CORS });
    }
    return route.fulfill({ json: b.saved ?? { data: null, updated_at: null }, headers: CORS });
  });
  await page.route("**/functions/v1/api/v1/me/reviews/*", async (route) => {
    if (await preflight(route)) return;
    b.deleted.push(route.request().url().split("/").pop()!);
    b.reviews = [];
    return route.fulfill({ json: { deleted: 1 }, headers: CORS });
  });
  await page.route("**/functions/v1/api/v1/me/signout", async (route) => {
    if (await preflight(route)) return;
    b.signedOut.push(route.request().headers()["authorization"] ?? "");
    return route.fulfill({ json: { status: "signed_out" }, headers: CORS });
  });
  await page.route("**/rest/v1/course_reviews?*", (route) => route.fulfill({ json: b.reviews.length ? [PUBLIC_ROW] : [], headers: CORS }));
  return b;
}

// On the server sits above In this browser at every width, never beside it (#565)
async function expectStacked(page: Page) {
  const server = await page.getByTestId("server-data").boundingBox();
  const browser = await page.getByTestId("browser-data").boundingBox();
  expect(server && browser && browser.y >= server.y + server.height).toBe(true);
}

test("sign in, see your rows as stored beside what everyone sees, delete one, then sign out", async ({ page }) => {
  const b = await backend(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("illini-scheduler:cart:v1", "CS124");
  });
  await page.goto("./");
  await expect(page.getByTestId("account-button")).toHaveCount(0);
  // signed out: the header offers Sign in, to the sign-in page and back here (#384, #390)
  const signIn = page.getByTestId("sign-in-link");
  await expect(signIn).toHaveText("Sign in");
  await expect(signIn).toHaveAttribute("href", /\/sign-in\/\?back=%2F$/);
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Your data" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your data");

  const server = page.getByTestId("server-data");
  await server.getByRole("button", { name: "Sign in with your Illinois account" }).click();
  // the notice says what an account keeps, where, and that it's never sold (D154.2); hidden for good once ticked
  const notice = page.getByTestId("account-notice");
  await expect(notice).toContainText("Signing in saves these to your account");
  await expect(notice).toContainText("What we never do: sell it");
  await notice.getByTestId("notice-hide").check();
  await notice.getByTestId("notice-agree").click();
  await page.getByTestId("sign-in").getByRole("button", { name: "Sign in with Google" }).click();
  expect(await page.evaluate(() => localStorage.getItem("illini-scheduler:account-notice:v1"))).toBe("hidden");
  // back from Google: the token is gone from the address, and the header says who's signed in
  await expect(page).toHaveURL(/\/your-data\/$/);
  const account = page.getByTestId("account-button");
  await expect(account).toHaveText("netid2");
  await expect(page.getByTestId("sign-in-link")).toHaveCount(0);
  await account.click();
  await expect(page.getByTestId("account-panel")).toContainText(`Signed in as ${EMAIL}`);
  await account.click();

  // a deletion request by email carries each review's own key (#531), never its public id, which everyone can see
  await expect(page.getByTestId("review-ids")).toContainText(HASH);
  await expect(page.getByTestId("review-keys-warning")).toContainText("Don't show these to anyone else.");
  await expect(page.getByTestId("delete-for-you").getByRole("link")).toHaveAttribute(
    "href",
    `mailto:illinischeduler@gmail.com?subject=Deletion%20request%3A%20reviews%20${HASH}`,
  );
  expect(await page.getByTestId("delete-for-you").getByRole("link").getAttribute("href")).not.toContain(ID);
  await expect(page.getByTestId("personal-columns")).toHaveText("None of these is a name, an email address, a NetID or an IP address.");
  // one row per review (#533); Show opens the row as stored beside what everyone sees
  const review = page.getByTestId("my-review");
  await expect(review.getByRole("heading", { level: 4 })).toHaveText("CS 124, Fall 2026");
  await expect(review.getByTestId("stored-row")).toHaveCount(0);
  await review.getByRole("button", { name: /^Show/ }).click();
  await expect(review.getByTestId("stored-row")).toContainText(HASH);
  await expect(review.getByTestId("stored-row")).toContainText("Start the MPs early.");
  await expect(review.getByTestId("public-row")).not.toContainText(HASH);
  await expect(review.getByTestId("not-public")).toContainText("reviewer, status, status_reason, created_at, moderated_at");

  await review.getByRole("button", { name: "Delete this review" }).click();
  await review.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByTestId("your-data-msg")).toHaveText("Deleted your review of CS 124.");
  expect(b.deleted).toEqual([ID]);
  await expect(page.getByTestId("my-review")).toHaveCount(0);

  // in this browser: the cart, shown and deleted
  const cart = page.locator('[data-key="illini-scheduler:cart:v1"]');
  await cart.getByText(/Show what's saved/).click();
  await expect(cart.locator("pre")).toContainText("CS124");
  await cart.getByRole("button", { name: "Delete" }).click();
  await expect(cart).toContainText("Nothing saved");
  expect(await page.evaluate(() => localStorage.getItem("illini-scheduler:cart:v1"))).toBeNull();

  await expectStacked(page); // at 1280px

  // sign out: the API deletes the sign-in, and the tab and header forget it
  await account.click();
  await page.getByTestId("account-panel").getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByTestId("account-button")).toHaveCount(0);
  await expect(page.getByTestId("sign-in-link")).toBeVisible();
  expect(b.signedOut).toEqual([`Bearer ${TOKEN}`]);
  expect(await page.evaluate(() => sessionStorage.getItem("illini-scheduler:sign-in:v1"))).toBeNull();
  await expect(server.getByRole("button", { name: "Sign in with your Illinois account" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/undefined|NaN/);
});

test("375px: signed in, the menu shows the address, Your data and Sign out, with no sideways scroll", async ({ page }) => {
  await backend(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.addInitScript(
    ([token, email]) => sessionStorage.setItem("illini-scheduler:sign-in:v1", JSON.stringify({ token, email, expires: Date.now() + 3_600_000 })),
    [TOKEN, EMAIL],
  );
  await page.goto("./your-data/");
  await page.getByRole("button", { name: "Menu" }).click();
  const row = page.getByTestId("account-mobile");
  await expect(row).toContainText(`Signed in as ${EMAIL}`);
  await expect(row.getByRole("link", { name: "My reviews" })).toHaveAttribute("href", /\/reviews\/mine\/$/);
  await expect(row.getByRole("link", { name: "Your data" })).toBeVisible();
  await expect(row.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(page.getByTestId("my-review")).toHaveCount(1);
  await expectStacked(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("375px: signed out, the menu ends with Sign in; the sign-in page signs you in and comes back (#390)", async ({ page }) => {
  await backend(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./geneds/");
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.getByTestId("account-mobile")).toHaveCount(0);
  const link = page.getByTestId("sign-in-mobile");
  await expect(link).toHaveText("Sign in");
  await link.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
  await expect(page.getByTestId("account-notice")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByTestId("notice-agree").click();
  const box = page.getByTestId("sign-in");
  // Google now; Microsoft shows as coming soon until it's turned on
  await expect(box.getByRole("button")).toHaveText(["Sign in with Google", "Sign in with Microsoft Coming soon"]);
  await expect(box.getByRole("button", { name: /Microsoft/ })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await box.getByRole("button", { name: "Sign in with Google" }).click();
  // back from Google to the sign-in page, which keeps the sign-in and returns to the gen-ed finder
  await expect(page).toHaveURL(/\/geneds\/$/);
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.getByTestId("account-mobile")).toContainText(`Signed in as ${EMAIL}`);
  // the sign-in page itself says you're signed in
  await page.goto("./sign-in/");
  await expect(page.getByTestId("signed-in")).toContainText(`Signed in as ${EMAIL}`);
});

test("with Microsoft on too, the sign-in page offers both, and Your data goes through it (#390)", async ({ page }) => {
  const b = await backend(page, { google: true, azure: true });
  await page.goto("./your-data/");
  await page.getByTestId("server-data").getByRole("button", { name: "Sign in with your Illinois account" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
  await page.getByTestId("notice-agree").click();
  const box = page.getByTestId("sign-in");
  await expect(box.getByRole("button")).toHaveText(["Sign in with Google", "Sign in with Microsoft"]);
  await box.getByRole("button", { name: "Sign in with Microsoft" }).click();
  // Microsoft (Supabase's azure) asks for the address, and comes straight back to Your data
  expect(b.authorized[0].searchParams.get("provider")).toBe("azure");
  expect(b.authorized[0].searchParams.get("scopes")).toBe("email");
  expect(new URL(b.authorized[0].searchParams.get("redirect_to")!).pathname).toMatch(/\/your-data\/$/);
  await expect(page).toHaveURL(/\/your-data\/$/);
  await expect(page.getByTestId("account-button")).toHaveText("netid2");
  await expect(page.getByTestId("my-review")).toHaveCount(1);
});

test("the sign-in page won't send you to another site", async ({ page }) => {
  await backend(page);
  await page.goto("./sign-in/?next=https%3A%2F%2Fevil.test%2F");
  await page.getByTestId("notice-agree").click();
  await page.getByTestId("sign-in").getByRole("button", { name: "Sign in with Google" }).click();
  // the bad address is dropped, so it's as if the page was opened on its own: home, signed in
  await expect(page).toHaveURL(/\/illini-scheduler\/$|:\d+\/$/);
  await expect(page.getByTestId("account-button")).toHaveText("netid2");
});

test("signing in from the sign-in page itself lands on the home page, signed in (#532)", async ({ page }) => {
  await backend(page);
  await page.goto("./geneds/");
  await page.goto("./sign-in/");
  await page.getByTestId("notice-agree").click();
  await page.getByTestId("sign-in").getByRole("button", { name: "Sign in with Google" }).click();
  await expect(page).toHaveURL(/\/illini-scheduler\/$|:\d+\/$/);
  await expect(page.getByTestId("account-button")).toHaveText("netid2");
  // Back goes to the sign-in page as it was opened, which now says you're signed in, not to the provider's return
  await page.goBack();
  await expect(page.getByTestId("signed-in")).toContainText(`Signed in as ${EMAIL}`);
});

test("an expired sign-in isn't shown as signed in", async ({ page }) => {
  await backend(page);
  await page.addInitScript(
    ([token, email]) => sessionStorage.setItem("illini-scheduler:sign-in:v1", JSON.stringify({ token, email, expires: Date.now() - 1000 })),
    [TOKEN, EMAIL],
  );
  await page.goto("./your-data/");
  await expect(page.getByTestId("server-data").getByRole("button", { name: "Sign in with your Illinois account" })).toBeVisible();
  await expect(page.getByTestId("account-button")).toHaveCount(0);
  await expect(page.getByTestId("sign-in-link")).toBeVisible();
});

test("a link carrying someone else's sign-in isn't used: only a sign-in this tab started counts", async ({ page }) => {
  await backend(page);
  await page.goto(`./your-data/#access_token=${TOKEN}&token_type=bearer`);
  await expect(page.getByTestId("server-data").getByRole("alert")).toContainText("wasn't started from this tab");
  await expect(page.getByTestId("account-button")).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("illini-scheduler:sign-in:v1"))).toBeNull();
  expect(page.url()).not.toContain("access_token");
});

test("a review deleted on Your data is gone from the course page opened next, without a reload", async ({ page }) => {
  const b = await backend(page);
  // sign in from the course page and come back to it, so the page stays open from here on
  await page.goto("./sign-in/?back=%2Fcourse%2FCS%2F124%2F");
  await page.getByTestId("notice-agree").click();
  await page.getByTestId("sign-in").getByRole("button", { name: "Sign in with Google" }).click();
  await expect(page).toHaveURL(/\/course\/CS\/124\/$/);
  const reviews = page.getByTestId("student-reviews").getByTestId("public-review");
  await expect(reviews).toHaveCount(1);
  await expect(reviews.first()).toContainText("Start the MPs early.");
  // to Your data inside the same page (no reload), and delete it
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Your data" }).click();
  const review = page.getByTestId("my-review");
  await review.getByRole("button", { name: "Delete this review" }).click();
  await review.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByTestId("your-data-msg")).toHaveText("Deleted your review of CS 124.");
  expect(b.deleted).toEqual([ID]);
  // back to the course page the way a student goes, by history and not a reload: the review must not come back
  await page.goBack();
  await expect(page).toHaveURL(/\/course\/CS\/124\/$/);
  await expect(page.getByTestId("student-reviews")).toBeVisible();
  await expect(page.getByTestId("student-reviews").getByTestId("public-review")).toHaveCount(0);
  await expect(page.getByTestId("student-reviews")).not.toContainText("Start the MPs early.");
});

test("two devices signed in to one account see each other's plans after a reload, then Delete everything (#153, #154)", async ({ browser, baseURL }) => {
  const one = await browser.newContext({ baseURL });
  const two = await browser.newContext({ baseURL });
  const a = await one.newPage();
  const b = await two.newPage();
  const state = await backend(a);
  await backend(b, undefined, state);
  for (const p of [a, b])
    await p.addInitScript(
      ([token, email]) => sessionStorage.setItem("illini-scheduler:sign-in:v1", JSON.stringify({ token, email, expires: Date.now() + 3_600_000 })),
      [TOKEN, EMAIL],
    );
  await a.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("illini-scheduler:cart:v1", "CS124");
    // where you live is never saved to the account
    localStorage.setItem("illini-scheduler:home:v1", JSON.stringify({ name: "Busey-Evans" }));
  });
  const cartOf = (p: Page) => p.evaluate(() => localStorage.getItem("illini-scheduler:cart:v1"));

  await a.goto("./your-data/");
  await expect.poll(() => state.saved?.data["illini-scheduler:cart:v1"]).toBe("CS124");
  expect(Object.keys(state.saved!.data)).not.toContain("illini-scheduler:home:v1");
  await b.goto("./your-data/");
  await expect.poll(() => cartOf(b)).toBe("CS124");
  await expect(b.getByTestId("saved-data")).toContainText("illini-scheduler:cart:v1");
  // stored compressed: a few hundred bytes of the 50 KB
  await expect(b.getByTestId("saved-bytes")).toHaveText(/^0\.\d KB of 50 KB$/);

  // a change on the second device is saved a few seconds later, and the first has it after a reload
  await b.evaluate(() => localStorage.setItem("illini-scheduler:cart:v1", "CS124,MATH231"));
  await expect.poll(() => state.saved?.data["illini-scheduler:cart:v1"], { timeout: 15_000 }).toBe("CS124,MATH231");
  await a.reload();
  await expect.poll(() => cartOf(a)).toBe("CS124,MATH231");

  // Delete everything: type delete, then the server's copy, the reviews and the sign-in go; this browser keeps its copy
  await a.reload();
  const del = a.getByTestId("delete-all");
  await expect(del.getByTestId("delete-all-button")).toBeDisabled();
  await del.getByTestId("delete-all-input").fill("delete");
  await del.getByTestId("delete-all-button").click();
  await expect(a.getByTestId("server-data").getByRole("alert")).toContainText("Deleted everything");
  expect(state.saved).toBeNull();
  expect(state.signedOut).toEqual([`Bearer ${TOKEN}`]);
  await expect(a.getByTestId("account-button")).toHaveCount(0);
  expect(await cartOf(a)).toBe("CS124,MATH231");
  await one.close();
  await two.close();
});

test("your reviews are one row that scrolls sideways, with what's below kept right under it (#561)", async ({ page }) => {
  await backend(page, { google: true }, { reviews: [1, 2, 3, 4, 5, 6].map((i) => ({ ...STORED_ROW, id: i, public_id: `${ID.slice(0, -1)}${i}` })), deleted: [], signedOut: [], authorized: [], saved: null });
  const session = { token: TOKEN, email: EMAIL, expires: Date.now() + 3_600_000 };
  await page.addInitScript((s) => sessionStorage.setItem("illini-scheduler:sign-in:v1", JSON.stringify(s)), session);
  await page.goto("./your-data/");
  const row = page.getByTestId("my-reviews-row");
  await expect(row.getByTestId("my-review")).toHaveCount(6);
  const tops = await row.getByTestId("my-review").evaluateAll((els) => new Set(els.map((e) => e.getBoundingClientRect().top)).size);
  expect(tops).toBe(1);
  await expect(row).toHaveCSS("cursor", "grab");
  await row.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBe(0);
});
