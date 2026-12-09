// `node api/scripts/contributors-secret.mjs < list.txt > .env.contributors`: the two function secrets for the
// contributors' page (D149.2), from a list made on your own computer. Each line of the list is
// `address, github-handle, role`, the role one of owner, maintainer or viewer. It makes a new CONTRIBUTOR_HASH_KEY (Supabase never shows a secret's value again, so
// the key and the list are always set together) and writes both as an env file for `supabase secrets set --env-file`.
// The addresses never leave your computer: only their keyed hashes go in the file. Delete the file once it's set.
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

export const ILLINOIS = /^[^@\s]+@illinois\.edu$/i;
export const HANDLE = /^[A-Za-z0-9_-]{1,40}$/;
// owner: everything; maintainer: also decides on reported reviews; viewer: no review text (web/lib/team.ts, D152.3)
export const ROLES = ["owner", "maintainer", "viewer"];
export const hashOf = (key, email) => createHmac("sha256", key).update(email.trim().toLowerCase()).digest("hex");

/** The CONTRIBUTORS list from the lines, or throws naming the first bad line. */
export function contributors(text, key) {
  const list = [];
  for (const [n, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    const [email, handle, role] = line.split(",").map((s) => s.trim());
    if (!ILLINOIS.test(email ?? "") || !handle || !role) throw new Error(`line ${n + 1}: write it as "netid@illinois.edu, github-handle, role"`);
    // the moderator kept with a decision is the handle (public.decide_review), so it must be a GitHub handle
    if (!HANDLE.test(handle)) throw new Error(`line ${n + 1}: "${handle}" isn't a GitHub handle`);
    if (!ROLES.includes(role.toLowerCase())) throw new Error(`line ${n + 1}: the role is one of ${ROLES.join(", ")}`);
    list.push({ hash: hashOf(key, email), handle, role: role.toLowerCase() });
  }
  if (!list.length) throw new Error("the list is empty");
  return list;
}

if (process.argv[1]?.endsWith("contributors-secret.mjs")) {
  const key = randomBytes(32).toString("hex");
  const list = contributors(readFileSync(0, "utf8"), key);
  process.stdout.write(`CONTRIBUTOR_HASH_KEY=${key}\nCONTRIBUTORS='${JSON.stringify(list)}'\n`);
  console.error(`${list.length} contributors: ${list.map((c) => `${c.handle} (${c.role})`).join(", ")}`);
}
