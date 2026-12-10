import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OLD_SITE_KEYS } from "@/lib/oldsite";
import { STORED } from "@/lib/privacy";
import { SYNC_KEYS } from "@/lib/saved";

// The privacy page (#142) lists every browser storage key the site writes. This reads the code: each
// `setItem(<key>, ...)` call's key, either a string or a constant defined as one, has to be on the page, and every
// key on the page has to be written somewhere.
const ROOT = path.join(__dirname, "..", "..");
const DIRS = ["lib", "components", "app"];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}

const files = DIRS.flatMap((d) => sources(path.join(ROOT, d))).map((p) => ({ p, text: readFileSync(p, "utf8") }));
// lib/oldsite.ts writes what a link to the old address carries (#334): a key from OLD_SITE_KEYS, checked below.
const COPIES_SAVED = path.join("lib", "oldsite.ts");
// lib/account.ts writes back what an account keeps (#153): a key from SYNC_KEYS, checked below.
const SYNCS_SAVED = path.join("lib", "account.ts");
const constant = (name: string, text: string) => new RegExp(`(?:export )?const ${name} = "([^"]+)"`).exec(text)?.[1];

function writtenKeys(): Map<string, string> {
  const out = new Map<string, string>(); // key -> file that writes it
  for (const { p, text } of files) {
    for (const m of text.matchAll(/\.setItem\(\s*("([^"]+)"|[A-Za-z_][A-Za-z0-9_]*)/g)) {
      if (path.relative(ROOT, p) === COPIES_SAVED && m[1] === "key") continue;
      if (path.relative(ROOT, p) === SYNCS_SAVED && m[1] === "k") continue;
      const key = m[2] ?? constant(m[1], text) ?? files.map((f) => constant(m[1], f.text)).find(Boolean);
      expect(key, `${path.relative(ROOT, p)} writes ${m[1]}, which isn't a string this test can read`).toBeTruthy();
      out.set(key!, path.relative(ROOT, p));
    }
  }
  return out;
}

describe("the privacy page's list of what's stored", () => {
  it("lists every key the code writes, and nothing it doesn't", () => {
    const written = writtenKeys();
    const listed = new Set(STORED.map((s) => s.key));
    for (const [key, file] of written) expect(listed.has(key), `${file} writes "${key}": add it to STORED in lib/privacy.ts`).toBe(true);
    for (const key of listed) expect(written.has(key), `"${key}" is on the privacy page, but nothing writes it`).toBe(true);
    expect(written.size).toBe(STORED.length);
  });

  it("saves to an account only keys it lists, and never where you live (#153)", () => {
    const listed = new Set(STORED.map((s) => s.key));
    for (const key of SYNC_KEYS) expect(listed.has(key), key).toBe(true);
    expect(SYNC_KEYS).not.toContain("illini-scheduler:home:v1");
    expect(SYNC_KEYS).not.toContain("illini-scheduler:reviews:v1");
  });

  it("brings over from the old address only keys it lists, and not seat alerts", () => {
    const listed = new Set(STORED.map((s) => s.key));
    for (const key of OLD_SITE_KEYS) expect(listed.has(key), key).toBe(true);
    expect(OLD_SITE_KEYS).not.toContain("illini-scheduler:alerts:v1");
  });

  it("never uses IndexedDB, and sessionStorage only for the sign-in, the account's sync record and the contributors' page's GitHub answers, which the page lists as this tab only", () => {
    // the code that uses it, and the privacy page, which says so
    const allowed = [
      path.join("lib", "session.ts"),
      path.join("lib", "team.ts"),
      path.join("lib", "privacy.ts"),
      path.join("lib", "account.ts"),
      path.join("components", "AccountSync.tsx"),
      path.join("components", "YourData.tsx"),
      path.join("app", "privacy", "page.tsx"),
    ];
    for (const { p, text } of files) {
      expect(/indexedDB/.test(text), path.relative(ROOT, p)).toBe(false);
      if (!allowed.includes(path.relative(ROOT, p))) expect(/sessionStorage/.test(text), path.relative(ROOT, p)).toBe(false);
    }
    expect(STORED.filter((s) => s.tab).map((s) => s.key)).toEqual(["illini-scheduler:sign-in:v1", "illini-scheduler:sign-in-check:v1", "illini-scheduler:account-sync:v1", "illini-scheduler:github-cache:v1"]);
  });
});
