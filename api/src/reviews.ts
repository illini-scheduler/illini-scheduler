// POST /v1/reviews (#132, DECISIONS D99): an anonymous course review from the Reviews page. The body is the form's
// answers and a random ID the student's browser made (web/lib/reviews.ts); there's no name, address or NetID. The ID
// is stored only as an HMAC-SHA256 keyed with the function secret REVIEWER_HASH_KEY, so one browser gets one review per
// course and term, and the database can't be used to tell who wrote what. Every review waits for a moderator.
import { postProblems, type ReviewPost } from "../../web/lib/reviews";

/** What public.post_review answers (supabase/migrations/20261201000000_review_posting.sql). */
export type StoreResult = "posted" | "duplicate" | "too_many" | "invalid";
/** Saves one checked review, its reviewer already hashed. */
export type ReviewStore = (row: ReviewPost) => Promise<StoreResult>;

export type ReviewConfig = {
  store: ReviewStore;
  /** REVIEWER_HASH_KEY: the key for the reviewer IDs' HMAC */
  hashKey: string;
  /** false when this address has posted too often (limit.ts); no limit when left out */
  limit?: (key: string) => boolean;
};

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

/** HMAC-SHA256 of a reviewer ID with `key`, in hex: what `reviewer` holds. */
export async function reviewerHash(key: string, id: string): Promise<string> {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(id)));
}

const RESULTS = new Set<StoreResult>(["posted", "duplicate", "too_many", "invalid"]);

/**
 * Saves through public.post_review, which only the service role may call, over Supabase's REST API. A legacy
 * service-role key is a JWT and goes in Authorization too; a new secret key (sb_secret_...) only in `apikey`.
 */
export function supabaseStore(projectUrl: string, serviceKey: string, fetcher: typeof fetch = fetch): ReviewStore {
  return async (row) => {
    const headers: Record<string, string> = { apikey: serviceKey, "Content-Type": "application/json" };
    if (serviceKey.startsWith("eyJ")) headers.Authorization = `Bearer ${serviceKey}`;
    const res = await fetcher(`${projectUrl.replace(/\/+$/, "")}/rest/v1/rpc/post_review`, { method: "POST", headers, body: JSON.stringify({ review: row }) });
    if (!res.ok) throw new Error(`post_review answered ${res.status}`);
    const out: unknown = await res.json();
    if (typeof out === "string" && RESULTS.has(out as StoreResult)) return out as StoreResult;
    throw new Error("post_review gave an unexpected answer");
  };
}

/** The service key Supabase gives an Edge Function: the legacy service-role JWT, else the default new secret key. */
export function serviceKeyFrom(serviceRole: string | undefined, secretKeys: string | undefined): string | undefined {
  if (serviceRole) return serviceRole;
  try {
    const keys = JSON.parse(secretKeys ?? "") as Record<string, unknown>;
    const k = keys.default ?? Object.values(keys)[0];
    return typeof k === "string" ? k : undefined;
  } catch {
    return undefined;
  }
}

export type Checked = { ok: true; value: ReviewPost } | { ok: false; message: string };

/** The body as a review the database takes, keeping only the fields it has; or what's wrong with it. */
export function checkReview(body: unknown): Checked {
  const gaps = postProblems(body);
  if (gaps.length) return { ok: false, message: `Add ${gaps.join(", ")}.` };
  const r = body as ReviewPost;
  return {
    ok: true,
    value: {
      subject: r.subject,
      number: r.number,
      term: r.term,
      professor: r.professor ?? null,
      hours: r.hours,
      major: r.major,
      attendance: r.attendance,
      difficulty: r.difficulty,
      again: r.again,
      tags: r.tags,
      comment: r.comment.trim(),
      reviewer: r.reviewer,
    },
  };
}
