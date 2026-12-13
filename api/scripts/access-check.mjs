// `node scripts/access-check.mjs <project url> <publishable key>`: after a deploy, checks from outside, with no
// sign-in and only the public key, that the doors #469 tests for are still shut on the live project (D149.5). Read-only:
// a handful of requests, never a sign-in, never a write.
import { readdirSync, readFileSync } from "node:fs";

const [base, key] = process.argv.slice(2);
if (!base || !key) throw new Error("usage: access-check.mjs <project url> <publishable key>");
const api = `${base.replace(/\/+$/, "")}/functions/v1/api`;
const rest = `${base.replace(/\/+$/, "")}/rest/v1`;
const headers = { apikey: key, "Content-Type": "application/json" };
const problems = [];
const expect = async (what, res, ok) => {
  if (!ok(res.status)) problems.push(`${what} answered ${res.status}`);
};
await expect("GET /v1/team with no sign-in", await fetch(`${api}/v1/team`), (s) => s === 401);
await expect("GET /v1/team/access with no sign-in", await fetch(`${api}/v1/team/access`), (s) => s === 401);
await expect("GET /v1/me with no sign-in", await fetch(`${api}/v1/me`), (s) => s === 401);
// every function the migrations make in public but keepalive() is for the service role (or Auth) only: the public key
// gets an error, never 200. Read from the migrations, so a new function is checked without editing this list.
const migrations = new URL("../../supabase/migrations/", import.meta.url);
const fns = new Set();
for (const f of readdirSync(migrations).filter((f) => f.endsWith(".sql")))
  for (const m of readFileSync(new URL(f, migrations), "utf8").matchAll(/create\s+(?:or\s+replace\s+)?function\s+public\.(\w+)/gi)) fns.add(m[1]);
fns.delete("keepalive");
if (fns.size < 10) problems.push(`found only ${fns.size} functions in supabase/migrations`);
for (const fn of [...fns].sort())
  await expect(`rpc ${fn} with the public key`, await fetch(`${rest}/rpc/${fn}`, { method: "POST", headers, body: "{}" }), (s) => s >= 400);
// the private schema isn't served at all
for (const table of ["reviews", "saved_data"])
  await expect(`private.${table} with the public key`, await fetch(`${rest}/${table}?limit=1`, { headers: { ...headers, "Accept-Profile": "private" } }), (s) => s >= 400);
// the public view answers, without who wrote a review or their grade
const view = await fetch(`${rest}/course_reviews?limit=1`, { headers });
await expect("course_reviews with the public key", view, (s) => s === 200);
if (view.ok) {
  const rows = await view.json();
  for (const col of ["reviewer", "grade", "created_at"]) if (rows[0] && col in rows[0]) problems.push(`course_reviews shows ${col}`);
}
if (problems.length) {
  for (const p of problems) console.log(`::error::${p}`);
  process.exit(1);
}
console.log("ok - the live API and database refuse the public key and anonymous callers where they should");
