// Saved data from the old address (#334, D92). The site was at kamransingri.github.io/illini-scheduler/ until
// 2026-11-29, and what students saved there stays in their browsers under that origin, where this one can't read it.
// The old address's 404 page (tools/old-address.js) sends each old link to the same page here, with the saved keys in
// the URL fragment, which browsers never send to a server. This reads them back; nothing is sent anywhere.
import { CART_KEY, decodeCart } from "./cart";
import { addPlans, PLANS_KEY, readPlans, type Plan, type PlanStore } from "./plans";
import { PREFS_KEY } from "./prefs";

/** What the old address adds: `#old-site=` then base64url JSON `{ v: 1, h: <the link's own fragment>, k: { key: value } }`. */
export const OLD_SITE_HASH = "#old-site=";

/**
 * The keys the old address passes on: every key on the privacy page (lib/privacy.ts) on 2026-11-29 but seat alerts,
 * whose push subscription belongs to the old address and can't move. tools/old-address.js lists the same ones. The
 * watch list it also sends is dropped: the site has none since #409.
 */
export const OLD_SITE_KEYS = [
  CART_KEY,
  PREFS_KEY,
  PLANS_KEY,
  "illini-scheduler:about-you:v1",
  "illini-scheduler:home:v1",
  "illini-score-weights",
  "illini-scheduler:mycourses:v1",
] as const;

/** The schedule: the active plan's courses and must-haves, and the list of plans. They never move one at a time. */
const SCHEDULE: readonly string[] = [CART_KEY, PREFS_KEY, PLANS_KEY];

export type OldSite = { hash: string; saved: Record<string, string> };

/** What an `#old-site=` fragment carries, or null when the fragment isn't one or can't be read. Other keys are dropped. */
export function readOldSite(hash: string): OldSite | null {
  if (!hash.startsWith(OLD_SITE_HASH)) return null;
  try {
    const bin = atob(hash.slice(OLD_SITE_HASH.length).replace(/-/g, "+").replace(/_/g, "/"));
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))) as { v?: unknown; h?: unknown; k?: unknown };
    if (o?.v !== 1 || !o.k || typeof o.k !== "object") return null;
    const k = o.k as Record<string, unknown>;
    const saved: Record<string, string> = {};
    for (const key of OLD_SITE_KEYS) if (typeof k[key] === "string" && k[key]) saved[key] = k[key] as string;
    const own = typeof o.h === "string" && o.h.startsWith("#") && !o.h.startsWith(OLD_SITE_HASH) ? o.h : "";
    return { hash: own, saved };
  } catch {
    return null;
  }
}

type Get = (key: string) => string | null;

/** A store that reads through to `get` and keeps its own writes, so working out what would change changes nothing. */
function scratch(get: Get): PlanStore {
  const own = new Map<string, string | null>();
  return { getItem: (k) => (own.has(k) ? own.get(k)! : get(k)), setItem: (k, v) => void own.set(k, v), removeItem: (k) => void own.set(k, null) };
}

/** No courses in the schedule here, now or in any plan. lib/plans.ts saves an empty "Plan A" on the first visit. */
function scheduleEmpty(get: Get): boolean {
  return !readPlans(scratch(get)).plans.some((x) => decodeCart(x.cart).length);
}

/**
 * What bringing the saved data over would do. `keys`: the saved keys to write, only those empty in this browser, so
 * nothing saved here is replaced. The schedule comes over whole when the schedule here has no courses (it replaces at
 * most an empty plan and its must-haves); otherwise `plans` are the old plans with courses that aren't plans here
 * yet, added to the list without opening one.
 */
export function whatMoves(saved: Record<string, string>, get: Get): { keys: string[]; plans: Plan[] } {
  const keys = Object.keys(saved).filter((key) => !SCHEDULE.includes(key) && !get(key));
  if (!SCHEDULE.some((key) => key in saved)) return { keys, plans: [] };
  if (scheduleEmpty(get)) return { keys: [...keys, ...SCHEDULE.filter((key) => key in saved)], plans: [] };
  const old = readPlans(scratch((key) => saved[key] ?? null)).plans;
  return { keys, plans: addPlans(old, scratch(get)) };
}

/** Bring the saved data over, and tell the open page to read it again (each store listens for "storage"). */
export function bringOver(saved: Record<string, string>): number {
  const store = window.localStorage;
  const move = whatMoves(saved, (key) => store.getItem(key));
  let n = 0;
  try {
    for (const key of move.keys) {
      store.setItem(key, saved[key]);
      n++;
    }
    if (move.plans.length) n += addPlans(move.plans, store).length;
  } catch {
    /* storage full or blocked: what was written stays */
  }
  if (n) window.dispatchEvent(new StorageEvent("storage")); // key null: everything may have changed
  return n;
}
