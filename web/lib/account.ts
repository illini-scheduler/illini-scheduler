// Accounts (#151, #153, DECISIONS D154): signed in, your plans, My courses, About you and best-pick weights are saved
// to your account and come back on any device. The browser keys stay the working copy, so the site works the same
// signed out and offline; signing in only copies them to and from the account (GET and PUT /v1/me/saved).
// The first time a tab syncs, the browser's copy and the account's are merged, never overwritten (mergeSnapshots).
// After that, a change on one side is copied to the other; a change on both since the last sync is merged again.
// Before the first sign-in the student agrees to what's kept (the notice on the sign-in page, NOTICE_KEY).
// What's sent is gzip-compressed, and an account keeps 50 KB of it at most (D154.6): plans that don't fit stay in this
// browser only (packForAccount), and the tab remembers which, so taking the account's copy never deletes them.
import { API_URL } from "./backend";
import { decodeState, EMPTY, encodeState, sameState, type MyState } from "./mycourses";
import { addPlans, cleanName, MAX_PLANS, newId, readPlans, uniqueName, type Plan, type PlanStore, type Plans } from "./plans";
import { MAX_SAVED_BYTES, packSaved, SYNC_KEYS, toBase64, type SavedAnswer, type Snapshot, type SyncKey } from "./saved";
export { hideNotice, KEPT_IN_WORDS, NOTICE_KEY, noticeHidden } from "./saved";
import { SYNC_RECORD_KEY } from "./session";

const PLANS: SyncKey = "illini-scheduler:plans:v1";
const CART: SyncKey = "illini-scheduler:cart:v1";
const PREFS: SyncKey = "illini-scheduler:prefs:v1";
const MINE: SyncKey = "illini-scheduler:mycourses:v1";

/** The saved values of SYNC_KEYS in `store`. */
export function snapshot(store: Pick<Storage, "getItem">): Snapshot {
  const out: Snapshot = {};
  for (const k of SYNC_KEYS) {
    const v = store.getItem(k);
    if (v !== null) out[k] = v;
  }
  return out;
}

/** The same string for the same values, whatever order they were set in. */
export const fingerprint = (s: Snapshot) => JSON.stringify(SYNC_KEYS.map((k) => s[k] ?? null));

/** A store holding a snapshot, for reading it with readPlans. */
function memStore(s: Snapshot): PlanStore {
  const m = new Map<string, string>(Object.entries(s));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

const blankPlan = (p: Plan) => p.cart === "" && p.prefs === null;
const samePlan = (a: Plan, b: Plan) => a.cart === b.cart && a.prefs === b.prefs;

/**
 * The account's plans with this browser's added, never overwritten (#153): a plan with the same courses and must-haves
 * is there once; one with the same name or id and other courses comes in as "Name (this device)"; empty plans add
 * nothing. The account's plans come first and its active plan stays active. `left`: this browser's plans that
 * didn't fit in MAX_PLANS, which the sync keeps in OVERFLOW_KEY so none is lost; `dropped` counts them.
 */
export function mergePlans(server: Plans, local: Plans): { plans: Plans; dropped: number; left: Plan[] } {
  if (local.plans.every(blankPlan)) return { plans: server, dropped: 0, left: [] };
  if (server.plans.every(blankPlan)) return { plans: local, dropped: 0, left: [] };
  const out: Plans = { active: server.active, plans: server.plans.filter((p) => !blankPlan(p) || p.id === server.active) };
  const left: Plan[] = [];
  for (const p of local.plans) {
    if (blankPlan(p) || out.plans.some((x) => samePlan(x, p))) continue;
    if (out.plans.length >= MAX_PLANS) {
      left.push(p);
      continue;
    }
    const taken = out.plans.some((x) => x.name.toLowerCase() === p.name.toLowerCase());
    const name = taken ? uniqueName(out, `${cleanName(p.name).slice(0, 26)} (this device)`) : p.name;
    out.plans.push({ ...p, id: out.plans.some((x) => x.id === p.id) ? newId(out) : p.id, name });
  }
  return { plans: out, dropped: left.length, left };
}

/**
 * The account's My courses with this browser's added (#153): every course from both (the account's status wins for
 * one in both), minors and ticked boxes from both, and for the rest (major, scores, tracks, entering year, the
 * four-year plan) the account's when it has one, else this browser's.
 */
export function mergeMine(server: MyState, local: MyState): MyState {
  if (sameState(local, EMPTY)) return server;
  if (sameState(server, EMPTY)) return local;
  const union = <T>(a: T[], b: T[], key: (x: T) => string) => [...a, ...b.filter((x) => !a.some((y) => key(y) === key(x)))];
  const either = <T>(a: T[], b: T[]) => (a.length ? a : b);
  const program = server.program || local.program;
  const major2 = server.major2 || (local.major2 !== program ? local.major2 : "");
  return {
    courses: union(server.courses, local.courses, (c) => `${c.s} ${c.n}`),
    program,
    major2,
    minors: union(server.minors, local.minors, (m) => m).slice(0, 3),
    ticked: union(server.ticked, local.ticked, (t) => t),
    ap: union(server.ap, local.ap, (a) => a.exam),
    ib: union(server.ib, local.ib, (a) => `${a.exam} ${a.level}`),
    tests: union(server.tests, local.tests, (a) => a.exam),
    tracks: either(server.tracks, local.tracks),
    year: server.year || local.year,
    declined: union(server.declined, local.declined, (d) => d),
    plan: server.plan.grad || Object.keys(server.plan.terms).length ? server.plan : local.plan,
  };
}

/** The account's saved values merged with this browser's (#153): plans, My courses, and the rest the account's if it has them. */
export function mergeSnapshots(server: Snapshot, local: Snapshot): { data: Snapshot; dropped: number; left: Plan[] } {
  const { plans, dropped, left } = mergePlans(readPlans(memStore(server)), readPlans(memStore(local)));
  const active = plans.plans.find((p) => p.id === plans.active) ?? plans.plans[0];
  const data: Snapshot = { [PLANS]: JSON.stringify(plans), [CART]: active.cart };
  if (active.prefs !== null) data[PREFS] = active.prefs;
  const mine = mergeMine(decodeState(server[MINE] ?? null), decodeState(local[MINE] ?? null));
  if (!sameState(mine, EMPTY)) data[MINE] = encodeState(mine);
  for (const k of SYNC_KEYS) if (!(k in data) && k !== PREFS && k !== MINE && (server[k] ?? local[k]) !== undefined) data[k] = server[k] ?? local[k];
  return { data, dropped, left };
}

/**
 * This browser's plans that didn't fit when it was merged with the account (more than MAX_PLANS together): kept here,
 * never sent, until the student brings one back or deletes it on Your data. Not one of SYNC_KEYS.
 */
export const OVERFLOW_KEY = "illini-scheduler:plans-overflow:v1";
/** The most plans OVERFLOW_KEY keeps: the oldest go first past this. */
const MAX_OVERFLOW = 20;

/** The plans kept in OVERFLOW_KEY, newest last. */
export function readOverflow(store: Pick<Storage, "getItem">): Plan[] {
  try {
    const v = JSON.parse(store.getItem(OVERFLOW_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((p): p is Plan => !!p && typeof p.id === "string" && typeof p.name === "string" && typeof p.cart === "string") : [];
  } catch {
    return [];
  }
}

function writeOverflow(store: Pick<Storage, "setItem" | "removeItem">, plans: Plan[]): void {
  try {
    if (plans.length) store.setItem(OVERFLOW_KEY, JSON.stringify(plans.slice(-MAX_OVERFLOW)));
    else store.removeItem(OVERFLOW_KEY);
  } catch {
    /* storage full or blocked */
  }
}

/** Keep plans a merge left out, skipping one already kept with the same courses and must-haves. */
export function keepOverflow(store: Pick<Storage, "getItem" | "setItem" | "removeItem">, plans: Plan[]): void {
  const kept = readOverflow(store);
  const fresh = plans.filter((p) => !kept.some((k) => samePlan(k, p)));
  if (fresh.length) writeOverflow(store, [...kept, ...fresh]);
}

/** Delete one kept plan by its position in OVERFLOW_KEY. */
export function forgetOverflow(store: Pick<Storage, "getItem" | "setItem" | "removeItem">, index: number): void {
  writeOverflow(store, readOverflow(store).filter((_, i) => i !== index));
}

/** Bring a kept plan back into the plan list; false when the list already has MAX_PLANS. */
export function bringBackOverflow(store: PlanStore & Pick<Storage, "getItem">, index: number): boolean {
  const p = readOverflow(store)[index];
  if (!p) return false;
  if (readPlans(store).plans.length >= MAX_PLANS) return false;
  addPlans([p], store);
  forgetOverflow(store, index);
  return true;
}

/** Write a snapshot to the browser's keys (a key it doesn't have is removed), and tell every page to read them again. */
export function applySnapshot(store: Pick<Storage, "setItem" | "removeItem">, s: Snapshot): void {
  try {
    for (const k of SYNC_KEYS) {
      const v = s[k];
      if (v === undefined) store.removeItem(k);
      else store.setItem(k, v);
    }
  } catch {
    /* storage full or blocked: this tab keeps what it had */
  }
  // every page that reads these keys also listens for other tabs' changes; a null key means "read everything again"
  if (typeof window !== "undefined") window.dispatchEvent(new StorageEvent("storage", { key: null }));
}

/**
 * What this tab last saved: the account's `updated_at` then, the browser's values then, and the ids of the plans that
 * didn't fit in the account and stayed in this browser only (`local`).
 */
type SyncRecord = { at: string | null; fp: string; dropped: number; local?: string[] };

function readRecord(tab: Pick<Storage, "getItem">): SyncRecord | null {
  try {
    const r = JSON.parse(tab.getItem(SYNC_RECORD_KEY) ?? "null") as SyncRecord | null;
    return r && typeof r.fp === "string" ? r : null;
  } catch {
    return null;
  }
}

/** Whether the browser's values changed since this tab last saved them (or it hasn't yet). */
export function changedSinceSync(store: Pick<Storage, "getItem">, tab: Pick<Storage, "getItem">): boolean {
  return readRecord(tab)?.fp !== fingerprint(snapshot(store));
}

/** How many plans from this browser didn't fit in the account at the last sync (MAX_PLANS). */
export const droppedAtSync = (tab: Pick<Storage, "getItem">) => readRecord(tab)?.dropped ?? 0;

/** A snapshot's plans exactly as saved (not readPlans, which fills the active plan in from the live cart), or null. */
function savedPlans(s: Snapshot): Plans | null {
  try {
    const p = JSON.parse(s[PLANS] ?? "null") as Plans | null;
    return p && typeof p.active === "string" && Array.isArray(p.plans) && p.plans.every((x) => x && typeof x.id === "string") ? p : null;
  } catch {
    return null;
  }
}

/** How many of this browser's plans are kept here only, because the account was full at the last sync (D154.6). */
export const localOnlyAtSync = (tab: Pick<Storage, "getItem">) => readRecord(tab)?.local?.length ?? 0;

/**
 * What to send the account (D154.6): the values gzip-compressed, at most MAX_SAVED_BYTES. When they don't fit, plans
 * are left out from the last one back until they do; the active plan, the schedule, My courses and the settings always
 * go. `local`: the ids of the plans left out, which stay in this browser only. Not ok when even that doesn't fit.
 */
export async function packForAccount(
  data: Snapshot,
  max = MAX_SAVED_BYTES,
): Promise<{ ok: true; packed: Uint8Array; sent: Snapshot; local: string[] } | { ok: false; message: string }> {
  let packed = await packSaved(data);
  if (packed.length <= max) return { ok: true, packed, sent: data, local: [] };
  const all = savedPlans(data) ?? { active: "", plans: [] };
  const keep = [...all.plans];
  const local: string[] = [];
  for (let i = keep.length - 1; i >= 0; i--) {
    if (keep[i].id === all.active) continue;
    local.unshift(keep[i].id);
    keep.splice(i, 1);
    const sent: Snapshot = { ...data, [PLANS]: JSON.stringify({ active: all.active, plans: keep }) };
    packed = await packSaved(sent);
    if (packed.length <= max) return { ok: true, packed, sent, local };
  }
  return { ok: false, message: `Your current plan and settings are over ${max / 1000} KB even compressed, so they're kept in this browser only.` };
}

/** The account's values with this browser's plans that were kept here only (`ids`) put back, so taking them loses none. */
export function withLocalOnly(server: Snapshot, local: Snapshot, ids: string[]): Snapshot {
  const theirs = savedPlans(server);
  if (!ids.length || !theirs) return server;
  const mine = (savedPlans(local)?.plans ?? []).filter((p) => ids.includes(p.id));
  const plans = [...theirs.plans, ...mine.filter((p) => !theirs.plans.some((x) => x.id === p.id))].slice(0, MAX_PLANS);
  return { ...server, [PLANS]: JSON.stringify({ active: theirs.active, plans }) };
}

/**
 * How long a tab waits before syncing again after `failures` failed syncs in a row: 30 seconds, doubling to 10
 * minutes at most, so a failing save (the server down, over the limit) never turns every open tab into a request
 * every few seconds (D154.5).
 */
export const retryDelay = (failures: number) => (failures <= 0 ? 0 : Math.min(30_000 * 2 ** (failures - 1), 600_000));

export type SyncOutcome = { ok: true; at: string | null; dropped: number } | { ok: false; signIn: boolean; message: string };

async function api<T>(method: string, path: string, token: string, fetcher: typeof fetch, payload?: unknown): Promise<{ ok: true; value: T } | { ok: false; signIn: boolean; message: string }> {
  try {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (payload !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetcher(`${API_URL}${path}`, { method, headers, body: payload === undefined ? undefined : JSON.stringify(payload) });
    const body = (await res.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
    if (res.ok && body) return { ok: true, value: body };
    // a failed sync never signs the tab out: it stops saving, and the next thing that needs the sign-in says so
    const signIn = res.status === 401 || res.status === 403;
    return { ok: false, signIn, message: body?.error?.message ?? `The server answered ${res.status}.` };
  } catch {
    return { ok: false, signIn: false, message: "Your account couldn't be reached right now. Your changes are kept in this browser." };
  }
}

/** The account's saved values (GET /v1/me/saved). */
export const loadSaved = (token: string, fetcher: typeof fetch = fetch) => api<SavedAnswer>("GET", "/v1/me/saved", token, fetcher);
/** Delete the account's saved values (DELETE /v1/me/saved); this browser's copy stays. */
export const deleteSaved = (token: string, fetcher: typeof fetch = fetch) => api<{ deleted: number }>("DELETE", "/v1/me/saved", token, fetcher);

/**
 * Copy between this browser and the account: read the account, then merge, take one side or the other, or do nothing,
 * by what changed since this tab last synced (the first sync in a tab always merges), and save the result to both.
 */
export async function syncNow(
  token: string,
  { fetcher = fetch, store = window.localStorage, tab = window.sessionStorage }: { fetcher?: typeof fetch; store?: Storage; tab?: Storage } = {},
): Promise<SyncOutcome> {
  const got = await loadSaved(token, fetcher);
  if (!got.ok) return got;
  const server = got.value.data ?? {};
  const local = snapshot(store);
  const rec = readRecord(tab);
  const serverChanged = !rec || rec.at !== got.value.updated_at;
  const localChanged = !rec || rec.fp !== fingerprint(local);
  let data = local;
  let dropped = rec?.dropped ?? 0;
  if (serverChanged && localChanged) {
    const m = mergeSnapshots(server, local);
    ({ data, dropped } = m);
    // plans past MAX_PLANS together stay in this browser, out of the plan list, instead of being lost
    keepOverflow(store, m.left);
  }
  else if (serverChanged) data = withLocalOnly(server, local, rec?.local ?? []);
  if (fingerprint(data) !== fingerprint(local)) applySnapshot(store, data);
  const pack = await packForAccount(data);
  if (!pack.ok) return { ok: false, signIn: false, message: pack.message };
  let at = got.value.updated_at;
  if (got.value.data === null || fingerprint(pack.sent) !== fingerprint(server)) {
    const put = await api<{ updated_at: string }>("PUT", "/v1/me/saved", token, fetcher, { packed: toBase64(pack.packed) });
    if (!put.ok) return put;
    at = put.value.updated_at;
  }
  try {
    tab.setItem(SYNC_RECORD_KEY, JSON.stringify({ at, fp: fingerprint(data), dropped, local: pack.local } satisfies SyncRecord));
  } catch {
    /* blocked: the next sync merges again, which changes nothing */
  }
  return { ok: true, at, dropped };
}
