import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";
import { API_URL } from "@/lib/backend";

// The server's address is typed out in the plugin that Perplexity imports and in the steps students follow.
const read = (path: string) => readFileSync(resolve(__dirname, "../../..", path), "utf8");
const MCP_URL = `${API_URL}/mcp`;

test("the plugin and docs/AI-APPS.md give the server's address", () => {
  expect(JSON.parse(read("plugin/.mcp.json")).mcpServers["illini-scheduler"]).toEqual({ type: "http", url: MCP_URL });
  const doc = read("docs/AI-APPS.md");
  expect(doc).toContain(MCP_URL);
  expect(doc).toContain(`?mcp_url=${encodeURIComponent(MCP_URL)}`);
  expect(new Set(doc.match(/https:\/\/\w+\.supabase\.co[^\s)]*/g))).toEqual(new Set([MCP_URL]));
});

test("every app the AI page links to has its steps in docs/AI-APPS.md", () => {
  const anchors = [...read("web/app/ai/page.tsx").matchAll(/^  \["[^"]+", "([a-z-]+)"\],$/gm)].map((m) => m[1]);
  const headings = [...read("docs/AI-APPS.md").matchAll(/^## (.+)$/gm)].map((m) => m[1].toLowerCase().replace(/[^a-z0-9 -]/g, "").replace(/ /g, "-"));
  expect(anchors).toHaveLength(7);
  for (const a of anchors) expect(headings).toContain(a);
});

test("the icon students download fits ChatGPT's limits: a PNG of at least 256 by 256, up to 10 KB", () => {
  const png = readFileSync(resolve(__dirname, "../../public/illini-scheduler-icon.png"));
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([512, 512]);
  expect(png.length).toBeLessThanOrEqual(10_000);
});
