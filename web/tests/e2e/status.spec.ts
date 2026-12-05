import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { STATUS_URL, type Status } from "../../lib/status";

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
  for (const i of FILE.incidents.filter((i) => !i.resolved_at)) await expect(page.getByRole("heading", { name: i.title })).toBeVisible();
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
          { at: "2026-12-05T20:30:00Z", status: "identified", text: "A bad deploy broke search.", by: "Claude Code" },
          { at: "2026-12-05T20:00:00Z", status: "investigating", text: "Looking into it.", by: "Status check" },
        ],
      },
    ],
  });
  await page.goto("./status/");
  await expect(page.getByTestId("status-banner")).toContainText("Outage: Search is down.");
  await expect(page.getByTestId("status-overall")).toHaveText("Part of the site is down.");
  await expect(page.getByTestId("status-component").filter({ hasText: "Website" })).toContainText("Down");
  const card = page.getByTestId("status-incident").filter({ hasText: "Search is down" });
  await expect(card.getByRole("listitem")).toHaveText([/^Cause found.*Claude Code\s*A bad deploy broke search\.$/, /^Investigating.*Status check\s*Looking into it\.$/]);
});
