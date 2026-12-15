// After `next build`: gives every page in out/ a Content-Security-Policy meta tag with the SHA-256 of each of its own
// inline scripts (#466, DECISIONS D150). GitHub Pages sends no headers, so the policy is a meta tag, and the hashes are
// computed from the built pages so they can't go stale. `node scripts/csp.mjs --check` changes nothing and fails when
// a page's inline script isn't in its policy. To let the site call a new origin, add it to CONNECT below.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const SUPABASE = readFileSync(path.join(here, "..", "lib", "backend.ts"), "utf8").match(/SUPABASE_URL = "([^"]+)"/)[1];

/** Every origin the site's code fetches from: the API and sign-in, GitHub (status, the data's meta, workflow runs) and
 * the map's tiles (lib/maplibre.ts). */
export const CONNECT = [SUPABASE, "https://api.github.com", "https://raw.githubusercontent.com", "https://tiles.openfreemap.org"];

const JS = /^(|text\/javascript|application\/javascript|module)$/i;

/** The text of each inline script a browser would run, in page order (src= scripts and data blocks like JSON-LD aren't). */
export function inlineScripts(html) {
  const out = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)) {
    if (/\ssrc\s*=/i.test(m[1])) continue;
    const type = (m[1].match(/\stype\s*=\s*"([^"]*)"/i) ?? [])[1] ?? "";
    if (JS.test(type.trim())) out.push(m[2]);
  }
  return out;
}

export const hashOf = (text) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;

export function policy(hashes) {
  return [
    "default-src 'self'",
    `script-src 'self' ${[...new Set(hashes)].join(" ")}`.trim(),
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' ${CONNECT.join(" ")}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const META = /<meta http-equiv="Content-Security-Policy" content="[^"]*"\/>/;

/** The page with its policy right after <meta charSet> (which must stay in the first 1,024 bytes), before any script. */
export function withPolicy(html) {
  const tag = `<meta http-equiv="Content-Security-Policy" content="${policy(inlineScripts(html).map(hashOf))}"/>`;
  if (META.test(html)) return html.replace(META, () => tag);
  const charset = html.match(/<meta charSet="utf-8"\/>/i);
  const at = charset ? charset.index + charset[0].length : html.indexOf("<head>") + 6;
  if (at < 6) throw new Error("no <head>");
  return html.slice(0, at) + tag + html.slice(at);
}

/** What's wrong with a built page's policy: no policy, or an inline script whose hash isn't in it. */
export function problems(html) {
  const m = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"\/>/);
  if (!m) return ["no Content-Security-Policy meta tag"];
  if (html.indexOf(m[0]) > html.search(/<script\b/i) && html.search(/<script\b/i) >= 0) return ["the policy comes after a script"];
  const script = m[1].split("; ").find((d) => d.startsWith("script-src ")) ?? "";
  return inlineScripts(html)
    .map(hashOf)
    .filter((h) => !script.split(" ").includes(h))
    .map((h) => `inline script ${h} isn't in the policy`);
}

function pages(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    // Google Search Console's verification file (web/public/google*.html) must stay byte for byte as Google gave it
    if (/^google[0-9a-f]+\.html$/.test(f)) return [];
    return statSync(p).isDirectory() ? pages(p) : p.endsWith(".html") ? [p] : [];
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.join(here, "..", "out");
  const check = process.argv.includes("--check");
  const bad = [];
  let n = 0;
  for (const p of pages(out)) {
    const html = readFileSync(p, "utf8");
    if (check) for (const why of problems(html)) bad.push(`${path.relative(out, p)}: ${why}`);
    else writeFileSync(p, withPolicy(html));
    n++;
  }
  if (bad.length) {
    console.error(bad.slice(0, 20).join("\n"));
    process.exit(1);
  }
  console.log(`${check ? "checked" : "set"} the Content-Security-Policy of ${n} pages`);
}
