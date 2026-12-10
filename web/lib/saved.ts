// What an account keeps (#153, DECISIONS D154): the browser's own saved values for these keys, as the site writes them.
// Shared by the site (lib/account.ts) and the API (PUT /v1/me/saved), so both take the same set. Where you live
// (`illini-scheduler:home:v1`), your review drafts and the banners you hid are never sent. No imports, so the API
// bundles it without React. The notice before signing in (components/AccountNotice.tsx) is kept here too, so
// lib/reviews.ts can ask whether it was hidden without importing the sync.

/** The keys an account keeps, in the order Your data shows them. tests/unit/account.test.ts checks each against its module. */
export const SYNC_KEYS = [
  "illini-scheduler:plans:v1",
  "illini-scheduler:cart:v1",
  "illini-scheduler:prefs:v1",
  "illini-scheduler:mycourses:v1",
  "illini-scheduler:about-you:v1",
  "illini-score-weights",
] as const;
export type SyncKey = (typeof SYNC_KEYS)[number];

/** One account's saved values, key by key. A key that isn't there wasn't set in any browser. */
export type Snapshot = Partial<Record<SyncKey, string>>;

/** The most an account keeps, as JSON: ten plans and a full checklist fit in about 20 KB. The database checks it too. */
export const MAX_SAVED_BYTES = 100_000;

/** What GET /v1/me/saved answers: the saved values and when they last changed, both null when nothing is saved. */
export type SavedAnswer = { data: Snapshot | null; updated_at: string | null };

/** A PUT /v1/me/saved body, `{"data": {...}}`, checked: only SYNC_KEYS, each a string, MAX_SAVED_BYTES at most. */
export function checkSaved(body: unknown): { ok: true; data: Snapshot } | { ok: false; message: string } {
  const data = (body as { data?: unknown } | null)?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, message: 'The body must be {"data": {...}}, the saved values by key.' };
  const out: Snapshot = {};
  for (const [k, v] of Object.entries(data)) {
    if (!(SYNC_KEYS as readonly string[]).includes(k)) return { ok: false, message: `${k} isn't one of the keys an account keeps: ${SYNC_KEYS.join(", ")}.` };
    if (typeof v !== "string") return { ok: false, message: `${k} must be a string, as the browser stores it.` };
    out[k as SyncKey] = v;
  }
  if (new TextEncoder().encode(JSON.stringify(out)).length > MAX_SAVED_BYTES) return { ok: false, message: `Saved data is limited to ${MAX_SAVED_BYTES / 1000} KB.` };
  return { ok: true, data: out };
}

/** "hidden" once the student ticks "Don't show this again" on the notice before signing in. */
export const NOTICE_KEY = "illini-scheduler:account-notice:v1";

/** Whether the notice before signing in was hidden for good in this browser. */
export function noticeHidden(): boolean {
  try {
    return window.localStorage.getItem(NOTICE_KEY) === "hidden";
  } catch {
    return false;
  }
}

/** Hide the notice before signing in for good in this browser ("Don't show this again"). */
export function hideNotice(): void {
  try {
    window.localStorage.setItem(NOTICE_KEY, "hidden");
  } catch {
    /* storage blocked: the notice shows next time */
  }
}

/** What the notice and the privacy page say an account keeps, in words. */
export const KEPT_IN_WORDS = [
  "Your named plans, each with its courses, locked sections and must-haves",
  "The schedule you're building now and what matters to you in it",
  "My courses: courses taken and in progress, AP, IB and test scores, your major and minors, boxes you ticked and your four-year plan",
  "About you: your level and class standing",
  "Your best-pick weights",
];
