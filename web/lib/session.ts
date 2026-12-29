// The Illinois sign-in, kept for this tab only (#379, DECISIONS D105). Supabase sends the student back with an access
// token after the # (takeSignIn in lib/reviews.ts); it's kept in sessionStorage, so it goes when the tab closes, and
// never in localStorage. The address shown in the header is read from the token in the browser. Sign out asks the API
// to delete the sign-in (POST /v1/me/signout), and the database deletes any sign-in older than two hours anyway.
import { API_URL, PUBLISHABLE_KEY, SUPABASE_URL } from "./backend";
import type { DecisionResult, FactsMode, FactsResult, TeamOverview } from "./team";

export const SESSION_KEY = "illini-scheduler:sign-in:v1";
/** The one-time check for a sign-in this tab started (startSignIn), until Supabase sends the student back. */
const SIGN_IN_CHECK_KEY = "illini-scheduler:sign-in-check:v1";
/** The query parameter that carries the check through Supabase and back. */
export const SIGN_IN_PARAM = "signin";
/** What this tab last saved to the account (lib/account.ts), so it knows what changed since; gone at sign-out. */
export const SYNC_RECORD_KEY = "illini-scheduler:account-sync:v1";
/** Fired on window whenever the sign-in starts or ends, so the header and pages update in the same tab. */
export const SESSION_EVENT = "illini-scheduler:sign-in";

export type Session = { token: string; email: string; expires: number };

/** The `email` and `exp` claims of a Supabase access token (a JWT), read without checking it: the API checks it. */
export function readToken(token: string): { email: string; expires: number } | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "="));
    const c = JSON.parse(json) as { email?: unknown; exp?: unknown };
    if (typeof c.email !== "string" || typeof c.exp !== "number") return null;
    return { email: c.email, expires: c.exp * 1000 };
  } catch {
    return null;
  }
}

function store(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

const announce = () => window.dispatchEvent(new Event(SESSION_EVENT));

/**
 * Start a sign-in from this tab: a random check, kept here and sent through Supabase in the address to come back to.
 * A sign-in that comes back without the same check wasn't started here (a link someone sent with their own token
 * after the #), so it's refused: otherwise a student could post a review under someone else's sign-in (#379).
 */
export function startSignIn(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const check = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  store()?.setItem(SIGN_IN_CHECK_KEY, check);
  return check;
}

/** Whether a returned sign-in carries the check this tab started; the check is used up either way. */
export function finishSignIn(check: string | null): boolean {
  const want = store()?.getItem(SIGN_IN_CHECK_KEY) ?? null;
  store()?.removeItem(SIGN_IN_CHECK_KEY);
  return !!want && !!check && want === check;
}

/** The active sign-in, or null when there's none or it has expired. */
export function readSession(now = Date.now()): Session | null {
  const raw = store()?.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Session;
    if (typeof s.token === "string" && typeof s.email === "string" && typeof s.expires === "number" && s.expires > now) return s;
  } catch {
    /* not ours */
  }
  store()?.removeItem(SESSION_KEY);
  return null;
}

/** Keep a sign-in from Supabase for this tab; null when the token can't be read. */
export function saveSession(token: string): Session | null {
  const t = readToken(token);
  if (!t) return null;
  const s: Session = { token, ...t };
  store()?.setItem(SESSION_KEY, JSON.stringify(s));
  announce();
  return s;
}

/** Forget the sign-in in this tab (the API's copy is deleted by signOut). */
export function clearSession(): void {
  store()?.removeItem(SESSION_KEY);
  store()?.removeItem(SYNC_RECORD_KEY);
  announce();
}

/** Sign out: the API deletes the sign-in, then this tab forgets it. The tab forgets it even if the API can't be reached. */
export async function signOut(fetcher: typeof fetch = fetch): Promise<boolean> {
  const s = readSession();
  let ok = true;
  if (s) {
    try {
      ok = (await fetcher(`${API_URL}/v1/me/signout`, { method: "POST", headers: { Authorization: `Bearer ${s.token}` } })).ok;
    } catch {
      ok = false;
    }
  }
  clearSession();
  return ok;
}

export type Row = Record<string, unknown>;
/** What GET /v1/me answers: every row the database holds for the student, as stored (#378, #531). */
export type MyData = {
  email: string;
  reviews: Row[];
  reports: Row[];
  deletions: Row[];
  /** the keyed hash the account's saved data is under (#153), made differently from the reviews' hashes */
  account?: string;
  /** the account's saved plans and settings as stored, or null when nothing is saved (#154) */
  saved?: { account: string; data: Record<string, string>; updated_at: string; bytes?: number } | null;
  columns: { reviews: string[]; review_reports: string[]; review_deletions: string[]; saved_data?: string[] };
};

export type Answer<T> = { ok: true; value: T } | { ok: false; message: string; signIn: boolean };

/** `ends`: the answers that mean the sign-in is gone (a 403 from GET /v1/team only means "not a contributor"). */
async function call<T>(method: string, path: string, token: string, fetcher: typeof fetch, ends: number[] = [401, 403], payload?: unknown): Promise<Answer<T>> {
  try {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (payload !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetcher(`${API_URL}${path}`, { method, headers, body: payload === undefined ? undefined : JSON.stringify(payload) });
    const body = (await res.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
    if (res.ok && body) return { ok: true, value: body };
    const signIn = ends.includes(res.status);
    if (signIn) clearSession();
    return { ok: false, message: body?.error?.message ?? `The server answered ${res.status}.`, signIn };
  } catch {
    return { ok: false, message: "The server couldn't be reached. Try again later.", signIn: false };
  }
}

/** Every row the database holds for this sign-in's student. */
export const loadMyData = (token: string, fetcher: typeof fetch = fetch) => call<MyData>("GET", "/v1/me", token, fetcher);
/** The contributors' page (GET /v1/team, D127): the database's counts and the review queue, for a contributor only. */
export const loadTeam = (token: string, fetcher: typeof fetch = fetch) => call<TeamOverview>("GET", "/v1/team", token, fetcher, [401]);
/** A maintainer's decision on a reported review (#458): approve, hide or delete, with a reason of 1 to 500 characters. */
export const decideReview = (token: string, id: string, decision: string, reason: string, fetcher: typeof fetch = fetch) =>
  call<DecisionResult>("POST", `/v1/team/reviews/${encodeURIComponent(id)}/decision`, token, fetcher, [401], { decision, reason });
/** A maintainer's decision on a review's syllabus facts (#529): approve or reject, with a reason. */
export const decideFacts = (token: string, id: string, decision: "approve" | "reject", reason: string, fetcher: typeof fetch = fetch) =>
  call<FactsResult>("POST", `/v1/team/reviews/${encodeURIComponent(id)}/facts`, token, fetcher, [401], { decision, reason });
/** Whether new syllabus facts show at once or wait for a contributor (#563). */
export const setFactsMode = (token: string, mode: FactsMode, fetcher: typeof fetch = fetch) =>
  call<{ mode: FactsMode }>("POST", "/v1/team/syllabus-mode", token, fetcher, [401], { mode });
/** Delete one of the student's reviews by its id (`public_id`). */
export const deleteMyReview = (token: string, id: string, fetcher: typeof fetch = fetch) =>
  call<{ deleted: number }>("DELETE", `/v1/me/reviews/${encodeURIComponent(id)}`, token, fetcher);
/** Delete every review and report of the student's. */
export const deleteAllMine = (token: string, fetcher: typeof fetch = fetch) => call<{ deleted: number }>("DELETE", "/v1/me", token, fetcher);

/**
 * The same reviews as everyone reads them, from the public course_reviews view with the publishable key, by their ids:
 * what the page compares with the stored rows. A hidden review isn't there. Null when the view can't be reached.
 */
export async function loadPublicRows(ids: string[], fetcher: typeof fetch = fetch): Promise<Row[] | null> {
  if (!ids.length) return [];
  try {
    const q = new URLSearchParams({ id: `in.(${ids.join(",")})` });
    const res = await fetcher(`${SUPABASE_URL}/rest/v1/course_reviews?${q}`, { headers: { apikey: PUBLISHABLE_KEY } });
    return res.ok ? ((await res.json()) as Row[]) : null;
  } catch {
    return null;
  }
}

/** Column names that would hold who someone is. The page checks the tables' columns against it and says what it found. */
export const PERSONAL_COLUMN = /(^|_)(email|name|address|netid|ip|phone)($|_)/i;
