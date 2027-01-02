import { expect, test } from "@playwright/test";

// The "Use it from your AI app" page (#101): the footer links to it, and it gives the hosted server's address for apps
// that take one, and the npx setup for the rest, with a link to the full guide.
const PKG = "illini-scheduler-mcp";

test("the footer links to the AI app page, which sets up the MCP server by address or with npx", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Use it from your AI app" }).click();
  await expect(page).toHaveURL(/\/ai\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Use it from your AI app");
  const code = page.locator("pre");
  await expect(code.first()).toHaveText(/^https:\/\/\S+\/functions\/v1\/api\/mcp$/);
  for (const app of ["Claude", "ChatGPT", "Gemini", "Perplexity", "Grok", "Mistral Vibe (Le Chat)", "VS Code"])
    await expect(page.getByTestId("ai-by-url").getByRole("link", { name: app, exact: true })).toHaveAttribute("href", /\/blob\/main\/docs\/AI-APPS\.md#[a-z-]+$/);
  await expect(code.filter({ hasText: "claude mcp" })).toHaveText(`claude mcp add illini-scheduler -- npx -y ${PKG}`);
  await expect(code.filter({ hasText: "codex mcp" })).toHaveText(`codex mcp add illini-scheduler -- npx -y ${PKG}`);
  await expect(code.filter({ hasText: "gemini mcp" })).toHaveText(`gemini mcp add --scope user illini-scheduler npx -- -y ${PKG}`);
  const config = JSON.parse((await code.filter({ hasText: "mcpServers" }).textContent()) ?? "");
  expect(config.mcpServers["illini-scheduler"]).toEqual({ command: "npx", args: ["-y", PKG] });
  await expect(page.getByRole("link", { name: "full setup guide" })).toHaveAttribute("href", /\/blob\/main\/mcp\/README\.md$/);
  await expect(page.getByRole("button", { name: "Copy address" })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "download ours" }).click();
  expect((await download).suggestedFilename()).toBe("illini-scheduler-icon.png");
  await expect(page.locator("body")).not.toContainText(/undefined|NaN/);
});

test("the AI app page fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./ai/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
