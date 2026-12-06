import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { STATUS_URL, type Status } from "../../lib/status";
import { needsFullData } from "./full-data";

const FILE: Status = JSON.parse(fs.readFileSync(path.join(process.cwd(), "..", "status", "status.json"), "utf8"));

/** A live status file, as GitHub would serve it, and a browser that isn't flagged as automated (useLiveStatus). */
async function live(page: import("@playwright/test").Page, s: Partial<Status>) {
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  await page.route(STATUS_URL, (r) => r.fulfill({ json: { ...FILE, incidents: [], maintenance: [], banner: null, ...s } }));
}

test("the status page lists each part of the site and the incidents in status/status.json (D124)", async ({ page }) => {
  await page.goto("./status/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Status");
  await expect(page.getByTestId("status-component")).toHaveCount(FILE.components.length);
  for (const c of FILE.components) await expect(page.getByTestId("status-component").filter({ hasText: c.name })).toBeVisible();
  // an open incident is on today's bar of each part it touches (D130); a quiet one colours no bar
  for (const i of FILE.incidents.filter((i) => !i.resolved_at && !i.quiet))
    for (const c of i.components) {
      const name = FILE.components.find((x) => x.id === c)!.name;
      const today = page.getByTestId("status-component").filter({ hasText: name }).getByTestId("status-bars").locator("[data-state]").last();
      expect(await today.getAttribute("aria-label")).toContain(i.title);
    }
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Status" })).toHaveAttribute("href", /\/status\/$/);
});

test("the banner shows the live status file's message on every page, and Hide keeps it closed around the site", async ({ page }) => {
  await live(page, { banner: { level: "maintenance", text: "The site is down for 10 minutes at 9pm.", until: null } });
  await page.goto("./");
  const banner = page.getByTestId("status-banner");
  await expect(banner).toContainText("Maintenance: The site is down for 10 minutes at 9pm.");
  await expect(banner).toHaveAttribute("data-level", "maintenance");
  await banner.getByRole("button", { name: "Hide" }).click();
  await expect(banner).toBeHidden();
  await page.getByRole("contentinfo").getByRole("link", { name: "Gen-ed finder" }).click(); // moving around the site
  await expect(page).toHaveURL(/\/geneds\/$/);
  await expect(page.getByTestId("status-banner")).toHaveCount(0);
  await page.reload(); // and through a reload (D129)
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("status-banner")).toHaveCount(0);
});

const incident = (id: string, impact: "minor" | "major", over: object = {}) => ({
  id,
  title: `Incident ${id}`,
  impact,
  components: ["data"],
  started_at: "2026-12-05T20:00:00Z",
  resolved_at: null,
  updates: [{ at: "2026-12-05T20:00:00Z", status: "identified" as const, text: "Looking into it." }],
  ...over,
});

test("Hide lasts through new updates and reloads; another incident shows the banner again (D129)", async ({ page }) => {
  let file: Partial<Status> = { incidents: [incident("a", "minor")] };
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  await page.route(STATUS_URL, (r) => r.fulfill({ json: { ...FILE, maintenance: [], banner: null, ...file } }));
  await page.goto("./geneds/");
  const banner = page.getByTestId("status-banner");
  await expect(banner).toHaveAttribute("data-level", "warning");
  await banner.getByRole("button", { name: "Hide" }).click();
  await expect(banner).toBeHidden();
  // a new update on the same incident: still hidden
  file = { incidents: [incident("a", "minor", { updates: [{ at: "2026-12-05T21:00:00Z", status: "monitoring", text: "Better." }, ...incident("a", "minor").updates] })] };
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("status-banner")).toHaveCount(0);
  // a different incident: shown, and red when it's an outage
  file = { incidents: [incident("b", "major")] };
  await page.reload();
  await expect(banner).toContainText("Outage: Incident b.");
  await expect(banner).toHaveAttribute("data-level", "outage");
  expect(await page.evaluate(() => localStorage.getItem("illini-scheduler:banner-hidden:v1"))).toContain("incident:a:minor");
});

test("a resolved incident shows a green Fixed banner with what works again (D129)", async ({ page }) => {
  needsFullData(); // with backup data, the yellow data notice comes first
  const at = new Date(Date.now() - 3600000).toISOString();
  await live(page, { incidents: [incident("c", "minor", { resolved_at: at, updates: [{ at, status: "resolved", text: "Both terms come from Course Explorer again." }] })] });
  await page.goto("./");
  const banner = page.getByTestId("status-banner");
  await expect(banner).toContainText("Fixed: Both terms come from Course Explorer again.");
  await expect(banner).toHaveAttribute("data-level", "operational");
});

test("an open incident is the banner, and the status page shows its timeline from the live file", async ({ page }) => {
  await live(page, {
    incidents: [
      {
        id: "x",
        title: "Search is down",
        impact: "major",
        components: ["site"],
        started_at: "2026-12-05T20:00:00Z",
        resolved_at: null,
        updates: [
          { at: "2026-12-05T20:30:00Z", status: "identified", text: "A bad deploy broke search." },
          { at: "2026-12-05T20:00:00Z", status: "investigating", text: "Looking into it." },
        ],
      },
    ],
  });
  await page.goto("./status/");
  await expect(page.getByTestId("status-banner")).toContainText("Outage: Search is down.");
  await expect(page.getByTestId("status-overall")).toHaveText("Part of the site is down.");
  await expect(page.getByTestId("status-component").filter({ hasText: "Website" })).toContainText("Down");
  // 90 bars a part of the site, today last: the open outage makes Website's today red, Course data's stays green
  const site = page.getByTestId("status-component").filter({ hasText: "Website" }).getByTestId("status-bars");
  await expect(site.locator("[data-state]")).toHaveCount(90);
  const today = site.locator("[data-state]").last();
  await expect(today).toHaveAttribute("data-state", "outage");
  await expect(today).toHaveAttribute("aria-label", /: Down\. Search is down$/);
  await expect(site).toHaveAttribute("aria-label", /^Website, the last 90 days: \d+ days? with problems$/);
  const data = page.getByTestId("status-component").filter({ hasText: "Course data" }).getByTestId("status-bars");
  await expect(data.locator("[data-state]").last()).toHaveAttribute("data-state", "operational");
  // no Now list: hovering today's bar shows the incident with every update (D130)
  await expect(page.getByRole("heading", { name: "Now" })).toHaveCount(0);
  await today.hover();
  const card = page.getByTestId("status-day");
  await expect(card).toContainText("Search is down");
  await expect(card.locator("ol > li")).toHaveText([/^Cause found Dec 5, 2:30 PM CT\s*A bad deploy broke search\.$/, /^Investigating Dec 5, 2:00 PM CT\s*Looking into it\.$/]);
  await expect(page.getByRole("main")).not.toContainText(/Claude|Status check/); // updates say what's wrong, not who wrote them (D126.1)
  await page.mouse.move(0, 0);
  await expect(card).toHaveCount(0);
  // a tap (or Enter) keeps it open; Escape closes it
  await today.click();
  await page.mouse.move(0, 0);
  await expect(page.getByTestId("status-day")).toContainText("Search is down");
  await expect(today).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("status-day")).toHaveCount(0);
  // a day with nothing wrong says so on hover, and isn't a button
  await data.locator("[data-state]").last().hover();
  await expect(page.getByTestId("status-day")).toContainText("No incidents.");
  await expect(data.getByRole("button")).toHaveCount(0);
});
