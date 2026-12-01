// POST /v1/reviews (#132, DECISIONS D100): a course review from the Reviews page, by a student signed in with their
// Illinois Google account. The API reads the address from the sign-in, accepts only @illinois.edu, and stores an
// HMAC-SHA256 of it keyed with the function secret REVIEWER_HASH_KEY, never the address, so a student gets one review
// per course and term and the review shows no name. The sign-in (Supabase Auth's user) is kept until the student signs
// out or for two hours at most (D105), so one sign-in can post, report and see Your data. A review shows at once; reports from three students hide it (POST /v1/reviews/{id}/report,
// which needs the same sign-in, so one person can't hide a review alone).
import type { DecideResult, Moderation, ReportedReview } from "../../mcp/src/moderate";
import { contactProblem, postProblems, REPORT_REASONS, type ReviewPost } from "../../web/lib/reviews";
import { filterComment } from "../../web/lib/wordfilter";

/** A review as the database takes it: the answers and the keyed hash of who wrote it. */
export type ReviewRow = ReviewPost & { reviewer: string };
/** What public.post_review answers (supabase/migrations). */
export type StoreResult = "posted" | "duplicate" | "too_many" | "invalid";
/** What public.report_review answers. */
export type ReportResult = "reported" | "hidden" | "not_found";

/** The signed-in student, from their access token: Supabase Auth's user id and their verified address. */
export type Student = { id: string; email: string };

/** What public.my_rows answers (#378): the student's rows as stored, and both tables' column names. */
export type MyRows = {
  reviews: Record<string, unknown>[];
  reports: Record<string, unknown>[];
  /** notes of deleted reviews, without their content (private.review_deletions) */
  deletions: Record<string, unknown>[];
  columns: { reviews: string[]; review_reports: string[]; review_deletions: string[] };
};

export type ReviewConfig = {
  store: (row: ReviewRow) => Promise<StoreResult>;
  report: (id: string, reason: string, reporter: string) => Promise<ReportResult>;
  /** the student a token belongs to, or null when it isn't a valid sign-in */
  student: (token: string) => Promise<Student | null>;
  /** delete a sign-in once it has been used */
  forget: (id: string) => Promise<void>;
  /** the rows whose reviewer (or reporter) is this hash, as stored (Your data, #378) */
  mine: (reviewer: string) => Promise<MyRows>;
  /** delete one of them by its public id, or all of them with null; how many rows went */
  deleteMine: (reviewer: string, id: string | null) => Promise<number>;
  /** REVIEWER_HASH_KEY: the key for the addresses' HMAC */
  hashKey: string;
  /** the queue of reported reviews and a maintainer's decision on one (#383): POST /mcp/moderate */
  moderation?: Moderation;
  /** MODERATOR_TOKENS: each maintainer's token and name (parseModerators); without it, /mcp/moderate lets nobody in */
  moderators?: ReadonlyMap<string, string>;
  /** false when this address has posted or reported too often (limit.ts); no limit when left out */
  limit?: (key: string) => boolean;
};

/** Only addresses at the university count. */
export const ILLINOIS = /^[^@\s]+@illinois\.edu$/i;

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

/** HMAC-SHA256 of an address (lower case) with `key`, in hex: what `reviewer` holds. */
export async function reviewerHash(key: string, email: string): Promise<string> {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(email.trim().toLowerCase())));
}

/** Headers for the service key: a legacy service-role key is a JWT and goes in Authorization too; a new secret key only in `apikey`. */
function serviceHeaders(serviceKey: string): Record<string, string> {
  const h: Record<string, string> = { apikey: serviceKey, "Content-Type": "application/json" };
  if (serviceKey.startsWith("eyJ")) h.Authorization = `Bearer ${serviceKey}`;
  return h;
}

const STORE = new Set<string>(["posted", "duplicate", "too_many", "invalid"]);
const DECIDED = new Set<string>(["approved", "hidden", "deleted", "not_found", "invalid"]);
const REPORT = new Set<string>(["reported", "hidden", "not_found"]);

const isRows = (x: unknown): x is MyRows => {
  const r = x as MyRows | null;
  return (
    !!r &&
    Array.isArray(r.reviews) &&
    Array.isArray(r.reports) &&
    Array.isArray(r.deletions) &&
    !!r.columns &&
    Array.isArray(r.columns.reviews) &&
    Array.isArray(r.columns.review_reports) &&
    Array.isArray(r.columns.review_deletions)
  );
};

/** The database and sign-in calls, over Supabase's REST and Auth APIs with the service key Supabase gives the function. */
export function supabaseReviews(projectUrl: string, serviceKey: string, fetcher: typeof fetch = fetch): Omit<ReviewConfig, "hashKey" | "limit" | "moderators"> {
  const base = projectUrl.replace(/\/+$/, "");
  const call = async (fn: string, args: unknown): Promise<unknown> => {
    const res = await fetcher(`${base}/rest/v1/rpc/${fn}`, { method: "POST", headers: serviceHeaders(serviceKey), body: JSON.stringify(args) });
    if (!res.ok) throw new Error(`${fn} answered ${res.status}`);
    return res.json();
  };
  const rpc = async (fn: string, args: unknown, ok: Set<string>) => {
    const out = await call(fn, args);
    if (typeof out === "string" && ok.has(out)) return out;
    throw new Error(`${fn} gave an unexpected answer`);
  };
  return {
    store: async (row) => (await rpc("post_review", { review: row }, STORE)) as StoreResult,
    report: async (id, reason, reporter) => (await rpc("report_review", { review_id: id, reason, reporter }, REPORT)) as ReportResult,
    student: async (token) => {
      const res = await fetcher(`${base}/auth/v1/user`, { headers: { apikey: serviceKey, Authorization: `Bearer ${token}` } });
      if (res.status === 401 || res.status === 403 || res.status === 404) return null;
      if (!res.ok) throw new Error(`auth answered ${res.status}`);
      const u = (await res.json()) as { id?: unknown; email?: unknown; email_confirmed_at?: unknown };
      return typeof u.id === "string" && typeof u.email === "string" && u.email_confirmed_at ? { id: u.id, email: u.email } : null;
    },
    mine: async (reviewer) => {
      const out = await call("my_rows", { who: reviewer });
      if (isRows(out)) return out;
      throw new Error("my_rows gave an unexpected answer");
    },
    deleteMine: async (reviewer, id) => {
      const out = await call("delete_my_rows", { who: reviewer, one: id });
      if (typeof out === "number" && Number.isInteger(out)) return out;
      throw new Error("delete_my_rows gave an unexpected answer");
    },
    moderation: {
      queue: async () => {
        const out = await call("reported_reviews", {});
        if (Array.isArray(out)) return out as ReportedReview[];
        throw new Error("reported_reviews gave an unexpected answer");
      },
      decide: async (id, decision, reason, moderator) =>
        (await rpc("decide_review", { review_id: id, decision, reason, moderator }, DECIDED)) as DecideResult,
    },
    forget: async (id) => {
      const res = await fetcher(`${base}/auth/v1/admin/users/${encodeURIComponent(id)}`, { method: "DELETE", headers: serviceHeaders(serviceKey) });
      if (!res.ok && res.status !== 404) throw new Error(`deleting the sign-in answered ${res.status}`);
    },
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

/** A review the database takes, and how many slurs its comment had starred out (`filterComment`). */
export type Checked = { ok: true; value: ReviewPost; slurs: number } | { ok: false; message: string };

/**
 * The body as a review the database takes, keeping only the fields it has, with curse words and slurs in the comment
 * starred out (#376, D106.3); or what's wrong with it. The form stars them too, so this only matters for a client
 * that doesn't.
 */
export function checkReview(body: unknown): Checked {
  const gaps = postProblems(body);
  if (gaps.length) return { ok: false, message: `Add ${gaps.join(", ")}.` };
  const r = body as ReviewPost;
  const contact = contactProblem(r.comment);
  if (contact) return { ok: false, message: contact };
  const filtered = filterComment(r.comment.trim());
  return {
    ok: true,
    slurs: filtered.slurs,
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
      comment: filtered.text,
    },
  };
}

/** A report's reason: one of the site's, or null. */
export function reportReason(body: unknown): string | null {
  const r = body && typeof body === "object" ? (body as { reason?: unknown }).reason : undefined;
  return typeof r === "string" && (REPORT_REASONS as readonly string[]).includes(r) ? r : null;
}

/** A maintainer's name: what decisions are kept under (private.review_decisions.moderator). */
const MODERATOR_NAME = /^[A-Za-z0-9_-]{1,40}$/;
/** Tokens shorter than this are ignored, so a guessable one can't open the endpoint. */
export const MIN_TOKEN = 32;

/**
 * The function secret MODERATOR_TOKENS (#383): `name:token` pairs separated by commas or new lines, one per maintainer,
 * as a map from token to name. Pairs with a bad name or a token under MIN_TOKEN characters are left out.
 */
export function parseModerators(secret: string | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const pair of (secret ?? "").split(/[,\n]/)) {
    const i = pair.indexOf(":");
    const name = pair.slice(0, i).trim();
    const token = pair.slice(i + 1).trim();
    if (i > 0 && MODERATOR_NAME.test(name) && token.length >= MIN_TOKEN) out.set(token, name);
  }
  return out;
}

/** Equal strings in time that doesn't depend on where they differ. */
function same(a: string, b: string): boolean {
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

/** The maintainer an `Authorization: Bearer` header belongs to, or null. Every token is compared, so timing says nothing. */
export function moderatorFor(header: string | null, moderators: ReadonlyMap<string, string> | undefined): string | null {
  const token = /^Bearer (\S+)$/.exec(header ?? "")?.[1];
  if (!token || !moderators) return null;
  let who: string | null = null;
  for (const [t, name] of moderators) if (same(t, token)) who = name;
  return who;
}
