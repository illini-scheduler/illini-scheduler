import { expect, test, type Page, type Route } from "@playwright/test";

// Your data (#377, #379), with the review API mocked: sign in, the header says so, the page shows the rows as stored
// beside what everyone sees, deletes one, and Sign out ends it in the header, the tab and the API.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS" };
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

async function backend(page: Page, external: Record<string, boolean> = { google: true }) {
  const b = { reviews: [STORED_ROW] as unknown[], deleted: [] as string[], signedOut: [] as string[], authorized: [] as URL[] };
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
      return route.fulfill({ json: { deleted: 1 }, headers: CORS });
    }
    return route.fulfill({ json: { email: EMAIL, reviewer: HASH, reviews: b.reviews, reports: [], deletions: [], columns: COLUMNS }, headers: CORS });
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

test("sign in, see your rows as stored beside what everyone sees, delete one, then sign out", async ({ page }) => {
  const b = await backend(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("illini-scheduler:cart:v1", JSON.stringify({ courses: ["CS 124"] }));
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
  // back from Google: the token is gone from the address, and the header says who's signed in
  await expect(page).toHaveURL(/\/your-data\/$/);
  const account = page.getByTestId("account-button");
  await expect(account).toHaveText("netid2");
  await expect(page.getByTestId("sign-in-link")).toHaveCount(0);
  await account.click();
  await expect(page.getByTestId("account-panel")).toContainText(`Signed in as ${EMAIL}`);
  await account.click();

  await expect(page.getByTestId("reviewer-id")).toContainText(HASH);
  await expect(page.getByTestId("reviewer-id-warning")).toContainText("This is your keyed hash. Don't show it to anyone else.");
  await expect(page.getByTestId("delete-for-you").getByRole("link")).toHaveAttribute(
    "href",
    `mailto:illinischeduler@gmail.com?subject=Deletion%20request%3A%20reviewer%20${HASH}`,
  );
  await expect(page.getByTestId("personal-columns")).toHaveText("None of these is a name, an email address, a NetID or an IP address.");
  const review = page.getByTestId("my-review");
  await expect(review.getByRole("heading")).toHaveText("CS 124, Fall 2026");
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
  await expect(cart.locator("pre")).toContainText('"CS 124"');
  await cart.getByRole("button", { name: "Delete" }).click();
  await expect(cart).toContainText("Nothing saved");
  expect(await page.evaluate(() => localStorage.getItem("illini-scheduler:cart:v1"))).toBeNull();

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
  await page.getByTestId("sign-in").getByRole("button", { name: "Sign in with Google" }).click();
  await expect(page).toHaveURL(/\/sign-in\/$/);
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
