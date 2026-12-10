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

/**
 * The most an account keeps on the server, gzip-compressed (D154.6): 50 KB, so 10,000 full accounts fit in Supabase's
 * free 500 MB. JSON plans shrink about 5 to 10 times, so this holds a few hundred KB of plans. The database checks it
 * too. What doesn't fit stays in the browser only (lib/account.ts packForAccount).
 */
export const MAX_SAVED_BYTES = 50_000;

/** The most the saved values may be unpacked, as JSON: a small packed upload that unpacks past this is refused. */
export const MAX_UNPACKED_BYTES = 500_000;

/**
 * What GET /v1/me/saved answers: the saved values, when they last changed (both null when nothing is saved), and how
 * many bytes the account takes on the server, compressed.
 */
export type SavedAnswer = { data: Snapshot | null; updated_at: string | null; bytes?: number };

/** Every chunk of a stream as one array, or null past `max` bytes (the stream is then cancelled) or if it fails. */
async function readAll(stream: ReadableStream<Uint8Array>, max: number): Promise<Uint8Array | null> {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > max) {
        await reader.cancel().catch(() => {});
        return null;
      }
      parts.push(value);
    }
  } catch {
    return null;
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The saved values as the server keeps them: their JSON, gzip-compressed (CompressionStream, in browsers, Deno and Node). */
export async function packSaved(s: Snapshot): Promise<Uint8Array> {
  const stream = new Blob([JSON.stringify(s)]).stream().pipeThrough(new CompressionStream("gzip"));
  return (await readAll(stream, Number.POSITIVE_INFINITY))!;
}

/** packSaved's bytes back as JSON text, or null when they aren't gzip or unpack past `max` bytes (a "zip bomb"). */
export async function unpackSaved(bytes: Uint8Array, max = MAX_UNPACKED_BYTES): Promise<string | null> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  const out = await readAll(stream, max);
  if (!out) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(out);
  } catch {
    return null;
  }
}

/** Bytes as base64, for JSON bodies and the database's `decode(..., 'base64')`. */
export function toBase64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

/** base64 back to bytes, or null when it isn't base64. Line breaks (Postgres adds them) are ignored. */
export function fromBase64(t: string): Uint8Array | null {
  try {
    const s = atob(t.replace(/\s+/g, ""));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** A PUT /v1/me/saved body's values, `{"data": {...}}`, checked: only SYNC_KEYS, each a string, MAX_UNPACKED_BYTES at most. */
export function checkSaved(body: unknown): { ok: true; data: Snapshot } | { ok: false; message: string } {
  const data = (body as { data?: unknown } | null)?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, message: 'The body must be {"data": {...}}, the saved values by key.' };
  const out: Snapshot = {};
  for (const [k, v] of Object.entries(data)) {
    if (!(SYNC_KEYS as readonly string[]).includes(k)) return { ok: false, message: `${k} isn't one of the keys an account keeps: ${SYNC_KEYS.join(", ")}.` };
    if (typeof v !== "string") return { ok: false, message: `${k} must be a string, as the browser stores it.` };
    out[k as SyncKey] = v;
  }
  if (new TextEncoder().encode(JSON.stringify(out)).length > MAX_UNPACKED_BYTES) return { ok: false, message: `Saved data is limited to ${MAX_UNPACKED_BYTES / 1000} KB unpacked.` };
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
