// POST /v1/reviews (#132, DECISIONS D100): a course review from the Reviews page, by a student signed in with their
// Illinois Google account. The API reads the address from the sign-in, accepts only @illinois.edu, and stores keyed
// hashes of it (HMAC-SHA256 with the function secret REVIEWER_HASH_KEY), never the address: one per review, so a student
// gets one review per course and term, the review shows no name, and no two of a student's rows share a value (#531,
// D171; studentKeys below). The sign-in (Supabase Auth's user) is kept until the student signs
// out or for two hours at most (D105), so one sign-in can post, report and see Your data. A review shows at once; reports from three students hide it (POST /v1/reviews/{id}/report,
// which needs the same sign-in, so one person can't hide a review alone).
import { postProblems, REPORT_REASONS, reviewContactProblem, sortPlatforms, type ReviewPost } from "../../web/lib/reviews";
import { cleanFacts } from "../../web/lib/syllabus";
import { filterComment } from "../../web/lib/wordfilter";
import type { Decision, FactsMode, NightlyStart, QueuedReview, WaitingFacts } from "../../web/lib/team";
import type { Contributors } from "./team";
import type { Snapshot } from "../../web/lib/saved";

/**
 * An account's row as the database keeps it (D154.6): `packed`, the gzip of the saved values' JSON as base64, or `data`
 * for a row saved before compression; `bytes` is what it takes. All null and 0 when nothing is saved.
 */
export type StoredSaved = { data: Snapshot | null; packed: string | null; updated_at: string | null; bytes: number };

/**
 * A review as the database takes it: the answers, the review's keyed hash, the student's slots and day hash
 * (studentKeys), and whether the comment had a slur starred out, which puts it in the maintainers' queue at once (#383,
 * D107.4).
 */
export type ReviewRow = ReviewPost & { reviewer: string; today: string; owners: string[]; legacy: string; flagged?: boolean };
/** What public.post_review answers (supabase/migrations); "full" when every one of the student's slots is taken. */
export type StoreResult = "posted" | "duplicate" | "too_many" | "invalid" | "full";
/** What public.report_review answers. */
export type ReportResult = "reported" | "hidden" | "not_found" | "too_many";
/** What public.decide_review answers (#458). */
type DecideResult = "approved" | "hidden" | "deleted" | "not_found" | "invalid";
type FactsDecideResult = "approved" | "rejected" | "not_found" | "invalid";

/** The signed-in student, from their access token: Supabase Auth's user id and their verified address. */
export type Student = { id: string; email: string };

/** A row from before #531, still under the student's old hash: what the API needs to make its new one. */
export type LegacyRow =
  | { kind: "review" | "deletion"; id: string | number; subject: string; number: string; term: string }
  | { kind: "report"; id: string | number; review: string | null };

/** What public.mine answers (#378, #531): the student's rows as stored, both tables' column names, and their rows from before #531. */
export type MyRows = {
  reviews: Record<string, unknown>[];
  reports: Record<string, unknown>[];
  /** notes of deleted reviews, without their content (private.review_deletions) */
  deletions: Record<string, unknown>[];
  legacy: LegacyRow[];
  columns: { reviews: string[]; review_reports: string[]; review_deletions: string[] };
};

/** Where a student's rows are found: their slots, and their hash from before #531. */
export type Owner = { owners: string[]; legacy: string };

export type ReviewConfig = {
  store: (row: ReviewRow) => Promise<StoreResult>;
  /** a report by a student: `reporter` is reportHash for this review */
  report: (id: string, reason: string, who: Owner & { reporter: string; today: string }) => Promise<ReportResult>;
  /** the student a token belongs to, or null when it isn't a valid sign-in */
  student: (token: string) => Promise<Student | null>;
  /** delete a sign-in once it has been used */
  forget: (id: string) => Promise<void>;
  /** the student's rows, as stored (Your data, #378) */
  mine: (who: Owner) => Promise<MyRows>;
  /** gives rows from before #531 their new hashes and slots (public.adopt_mine); how many changed */
  adopt: (who: Owner & { today: string }, rows: { kind: string; id: string | number; hash: string }[]) => Promise<number>;
  /** delete one of them by its public id, or all of them with null; how many rows went */
  deleteMine: (who: Owner, id: string | null) => Promise<number>;
  /** REVIEWER_HASH_KEY: the key for the addresses' HMAC */
  hashKey: string;
  /** false when this address has posted or reported too often (limit.ts); no limit when left out */
  limit?: (key: string) => boolean;
  /**
   * the contributors' page (GET /v1/team, D127): how many reviews show and wait, and the health checks; with
   * `moderate` (a maintainer or an owner, #460) also the queue with each review's text and the last decisions. 503
   * when left out.
   */
  team?: (moderate: boolean) => Promise<TeamDb>;
  /** a maintainer's decision on a reported review (public.decide_review, #458); 503 when left out */
  decide?: (id: string, decision: string, reason: string, moderator: string) => Promise<DecideResult>;
  /** a contributor's decision on a review's syllabus facts (#529): public.decide_syllabus */
  decideFacts?: (id: string, decision: string, reason: string, moderator: string) => Promise<FactsDecideResult>;
  /** whether new syllabus facts show at once (#563): public.set_syllabus_auto */
  setFactsMode?: (mode: FactsMode, moderator: string) => Promise<FactsMode | "invalid">;
  /** false when this address has made too many decisions (30 an hour, #458); no limit when left out */
  decideLimit?: (key: string) => boolean;
  /** how many reviews have a report nobody has checked (GET /v1/reviews/waiting, #476); 503 when left out */
  waiting?: () => Promise<number>;
  /** who may open the contributors' page: the CONTRIBUTORS and CONTRIBUTOR_HASH_KEY secrets (api/src/team.ts, D149.2) */
  contributors?: Contributors;
  /**
   * an account's saved plans and settings (#153, D154), by the keyed hash accountHash makes: read, replace and delete.
   * GET, PUT and DELETE /v1/me/saved answer 503 without it.
   */
  saved?: {
    read: (account: string) => Promise<StoredSaved>;
    /** saves the packed (gzip, base64) values: when, "too_many" past 30 a minute (D154.7), or null when the database refuses them */
    save: (account: string, packed: string) => Promise<string | null>;
    remove: (account: string) => Promise<number>;
  };

};

/**
 * What the database tells the contributors' page: counts, the queue and the last decisions (empty for a viewer), the
 * nightly starter's last starts and how many sign-ins the cleanup missed. Never a reviewer's or reporter's hash.
 */
export type TeamDb = { approved: number; courses: number; waiting: number; queue: QueuedReview[]; decisions: Decision[]; starts: NightlyStart[]; old_sign_ins: number; facts: WaitingFacts[]; facts_waiting: number; facts_mode: FactsMode; facts_shown: WaitingFacts[] };

/** Only addresses at the university count. */
export const ILLINOIS = /^[^@\s]+@illinois\.edu$/i;

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
const enc = new TextEncoder();
const hmac = async (key: string) => {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return async (text: string) => hex(await crypto.subtle.sign("HMAC", k, enc.encode(text)));
};

/**
 * HMAC-SHA256 of an address (lower case) with `key`, in hex. What `reviewer` held for every review of a student before
 * #531 (studentKeys' `legacy`), and the contributors' hash (team.ts).
 */
export async function reviewerHash(key: string, email: string): Promise<string> {
  return (await hmac(key))(email.trim().toLowerCase());
}

/** How many slots a student has: their reviews, reports and hidden reviews' notes together (#531). */
export const SLOTS = 300;

/**
 * One student's keyed hashes for a request (#531, D171), none of which two of their rows share:
 * - `review(subject, number, term)`: a review's `reviewer`, the same for the same course and term, so one review each;
 * - `report(id)`: a report's `reporter`, one per student and review, so three reports are three students;
 * - `owners`: the student's numbered slots; each review, report or note takes one, which is how Your data finds them;
 * - `today`: the day's hash the 10 a day are counted under, new each day (UTC, as the database's current_date);
 * - `legacy`: the one hash every row of theirs had before #531, to find and rehash those.
 */
export async function studentKeys(key: string, email: string, now = new Date()) {
  const sign = await hmac(key);
  const e = email.trim().toLowerCase();
  return {
    review: (subject: string, number: string, term: string) => sign(`review:${e}|${subject}|${number}|${term}`),
    // `id` in the one form the routes take (index.ts), so one student and review always give the same hash
    report: (id: string) => sign(`report:${e}|${id.toLowerCase()}`),
    owners: await Promise.all(Array.from({ length: SLOTS }, (_, i) => sign(`owner:${e}|${i}`))),
    today: await sign(`day:${e}|${now.toISOString().slice(0, 10)}`),
    legacy: await sign(e),
  };
}
export type StudentKeys = Awaited<ReturnType<typeof studentKeys>>;

/** The new hash of each row from before #531, for public.adopt_mine. */
export async function rehash(keys: StudentKeys, rows: LegacyRow[]): Promise<{ kind: string; id: string | number; hash: string }[]> {
  const out = [];
  for (const r of rows) {
    if (r.kind === "report") {
      if (r.review) out.push({ kind: r.kind, id: r.id, hash: await keys.report(r.review) });
    } else out.push({ kind: r.kind, id: r.id, hash: await keys.review(r.subject, r.number, r.term) });
  }
  return out;
}

/**
 * The keyed hash an account's saved data is kept under (#153, D154): the same key as reviewerHash with "account:" in
 * front of the address, so saved data and reviews can't be matched by their hashes.
 */
export const accountHash = (key: string, email: string) => reviewerHash(key, `account:${email.trim().toLowerCase()}`);

/** Headers for the service key: a legacy service-role key is a JWT and goes in Authorization too; a new secret key only in `apikey`. */
function serviceHeaders(serviceKey: string): Record<string, string> {
  const h: Record<string, string> = { apikey: serviceKey, "Content-Type": "application/json" };
  if (serviceKey.startsWith("eyJ")) h.Authorization = `Bearer ${serviceKey}`;
  return h;
}

const STORE = new Set<string>(["posted", "duplicate", "too_many", "invalid", "full"]);
const REPORT = new Set<string>(["reported", "hidden", "not_found", "too_many"]);
const DECIDE = new Set<string>(["approved", "hidden", "deleted", "not_found", "invalid"]);
const DECIDE_FACTS = new Set<string>(["approved", "rejected", "not_found", "invalid"]);
const FACTS_MODE = new Set<string>(["auto", "manual", "invalid"]);

const isRows = (x: unknown): x is MyRows => {
  const r = x as MyRows | null;
  return (
    !!r &&
    Array.isArray(r.reviews) &&
    Array.isArray(r.reports) &&
    Array.isArray(r.deletions) &&
    Array.isArray(r.legacy) &&
    !!r.columns &&
    Array.isArray(r.columns.reviews) &&
    Array.isArray(r.columns.review_reports) &&
    Array.isArray(r.columns.review_deletions)
  );
};

/** The parts of Supabase Auth's user (GET /auth/v1/user) the API reads. */
type AuthUser = {
  id?: unknown;
  email?: unknown;
  email_confirmed_at?: unknown;
  identities?: { provider?: unknown; identity_data?: unknown }[];
};

/** The University of Illinois' Microsoft directory (Entra tenant), from login.microsoftonline.com/illinois.edu. */
export const ILLINOIS_TENANT = "44467e6f-462c-4ea2-823f-7800de5434e3";

/**
 * Whether every Microsoft sign-in on the user came from the university's own directory (#390, D108.4). Anyone can make
 * a Microsoft directory and give an account any address, so a Microsoft sign-in counts only when its tenant (the
 * token's `tid`, or the tenant in its issuer) is Illinois'. A user with no Microsoft sign-in (Google) passes.
 */
export function fromIllinoisTenant(u: AuthUser): boolean {
  return (u.identities ?? [])
    .filter((i) => i.provider === "azure")
    .every((i) => {
      const d = (i.identity_data ?? {}) as { iss?: unknown; custom_claims?: { tid?: unknown } };
      const tid = d.custom_claims?.tid;
      return tid === ILLINOIS_TENANT || (typeof d.iss === "string" && d.iss.startsWith(`https://login.microsoftonline.com/${ILLINOIS_TENANT}/`));
    });
}

/** The database and sign-in calls, over Supabase's REST and Auth APIs with the service key Supabase gives the function. */
export function supabaseReviews(
  projectUrl: string,
  serviceKey: string,
  fetcher: typeof fetch = fetch,
): Omit<ReviewConfig, "hashKey" | "limit"> & { team: (moderate: boolean) => Promise<TeamDb>; waiting: () => Promise<number>; decide: NonNullable<ReviewConfig["decide"]>; decideFacts: NonNullable<ReviewConfig["decideFacts"]>; setFactsMode: NonNullable<ReviewConfig["setFactsMode"]>; saved: NonNullable<ReviewConfig["saved"]> } {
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
    report: async (id, reason, who) =>
      (await rpc("report_review_by", { review_id: id, reason, reporter: who.reporter, today: who.today, owners: who.owners, legacy: who.legacy }, REPORT)) as ReportResult,
    student: async (token) => {
      const res = await fetcher(`${base}/auth/v1/user`, { headers: { apikey: serviceKey, Authorization: `Bearer ${token}` } });
      if (res.status === 401 || res.status === 403 || res.status === 404) return null;
      if (!res.ok) throw new Error(`auth answered ${res.status}`);
      const u = (await res.json()) as AuthUser;
      if (!fromIllinoisTenant(u)) return null;
      return typeof u.id === "string" && typeof u.email === "string" && u.email_confirmed_at ? { id: u.id, email: u.email } : null;
    },
    mine: async (who) => {
      const out = await call("mine", { owners: who.owners, legacy: who.legacy });
      if (isRows(out)) return out;
      throw new Error("mine gave an unexpected answer");
    },
    adopt: async (who, rows) => {
      const out = await call("adopt_mine", { today: who.today, owners: who.owners, legacy: who.legacy, items: rows });
      if (typeof out === "number" && Number.isInteger(out)) return out;
      throw new Error("adopt_mine gave an unexpected answer");
    },
    deleteMine: async (who, id) => {
      const out = await call("delete_mine", { owners: who.owners, legacy: who.legacy, one: id });
      if (typeof out === "number" && Number.isInteger(out)) return out;
      throw new Error("delete_mine gave an unexpected answer");
    },
    team: async (moderate) => {
      // a viewer's answer never reads a review's text: only the count of those waiting
      const [queue, decisions, waiting, starts, old, rows, facts, factsWaiting, factsAuto, factsShown] = await Promise.all([
        moderate ? call("reported_reviews", {}) : [],
        moderate ? call("recent_decisions", { n: 50 }) : [],
        moderate ? null : call("unchecked_report_count", {}),
        call("nightly_starts", { n: 20 }),
        call("old_sign_in_count", {}),
        fetcher(`${base}/rest/v1/course_review_summaries?select=reviews`, { headers: serviceHeaders(serviceKey) }).then(async (res) => {
          if (!res.ok) throw new Error(`course_review_summaries answered ${res.status}`);
          return (await res.json()) as { reviews?: unknown }[];
        }),
        // a viewer gets only how many syllabus facts wait (#529), never the answers
        moderate ? call("waiting_syllabus_facts", {}) : [],
        call("waiting_syllabus_count", {}),
        call("syllabus_auto", {}),
        moderate ? call("shown_syllabus_facts", {}) : [],
      ]);
      if (!Array.isArray(queue) || !Array.isArray(decisions) || !Array.isArray(starts) || !Array.isArray(rows) || !Array.isArray(facts) || !Array.isArray(factsShown) || typeof factsAuto !== "boolean") throw new Error("the team overview gave an unexpected answer");
      const n = moderate ? queue.length : waiting;
      if (typeof n !== "number" || !Number.isInteger(n) || typeof old !== "number" || !Number.isInteger(old) || typeof factsWaiting !== "number" || !Number.isInteger(factsWaiting)) throw new Error("the team overview gave an unexpected answer");
      return {
        approved: rows.reduce((t, r) => t + (Number(r.reviews) || 0), 0),
        courses: rows.length,
        waiting: n,
        queue: queue as QueuedReview[],
        decisions: decisions as Decision[],
        starts: starts as NightlyStart[],
        old_sign_ins: old,
        facts: facts as WaitingFacts[],
        facts_waiting: factsWaiting,
        facts_mode: factsAuto ? "auto" : "manual",
        facts_shown: factsShown as WaitingFacts[],
      };
    },
    decide: async (id, decision, reason, moderator) => (await rpc("decide_review", { review_id: id, decision, reason, moderator }, DECIDE)) as DecideResult,
    decideFacts: async (id, decision, reason, moderator) => (await rpc("decide_syllabus", { review_id: id, decision, reason, moderator }, DECIDE_FACTS)) as FactsDecideResult,
    setFactsMode: async (mode, moderator) => (await rpc("set_syllabus_auto", { auto: mode === "auto", moderator }, FACTS_MODE)) as FactsMode | "invalid",
    waiting: async () => {
      const out = await call("unchecked_report_count", {});
      if (typeof out === "number" && Number.isInteger(out) && out >= 0) return out;
      throw new Error("unchecked_report_count gave an unexpected answer");
    },
    saved: {
      read: async (account) => {
        const out = (await call("my_saved", { who: account })) as { data?: unknown; packed?: unknown; updated_at?: unknown; bytes?: unknown } | null;
        if (out === null) return { data: null, packed: null, updated_at: null, bytes: 0 };
        const data = typeof out.data === "object" && out.data !== null && !Array.isArray(out.data) ? (out.data as Snapshot) : null;
        const packed = typeof out.packed === "string" ? out.packed : null;
        if ((data || packed) && typeof out.updated_at === "string" && typeof out.bytes === "number") return { data, packed, updated_at: out.updated_at, bytes: out.bytes };
        throw new Error("my_saved gave an unexpected answer");
      },
      save: async (account, packed) => {
        const out = await call("save_packed", { who: account, packed });
        if (out === null || typeof out === "string") return out;
        throw new Error("save_packed gave an unexpected answer");
      },
      remove: async (account) => {
        const out = await call("delete_saved", { who: account });
        if (typeof out === "number" && Number.isInteger(out)) return out;
        throw new Error("delete_saved gave an unexpected answer");
      },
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
 * and a typed platform starred out (#376, D106.3, #456); or what's wrong with it. The form stars them too, so this only matters for a client
 * that doesn't.
 */
export function checkReview(body: unknown): Checked {
  const gaps = postProblems(body);
  if (gaps.length) return { ok: false, message: `Add ${gaps.join(", ")}.` };
  const r = body as ReviewPost;
  const contact = reviewContactProblem(r);
  if (contact) return { ok: false, message: contact };
  const filtered = filterComment(r.comment.trim());
  // a typed platform (#456) is starred like the comment; its slurs count toward the maintainers' queue too
  const platforms = (r.platforms ?? []).map((p) => filterComment(p));
  // a typed grade part (#529) likewise
  const facts = cleanFacts(r.syllabus);
  const parts = (facts?.weights ?? []).map((w) => filterComment(w.part));
  const syllabus = facts && { ...facts, weights: facts.weights.map((w, i) => ({ ...w, part: parts[i].text })) };
  // and the final's typed Other (#535)
  const finalOther = r.final_format === "other" && r.final_other ? filterComment(r.final_other) : null;
  return {
    ok: true,
    slurs: filtered.slurs + platforms.reduce((n, p) => n + p.slurs, 0) + parts.reduce((n, p) => n + p.slurs, 0) + (finalOther?.slurs ?? 0),
    value: {
      subject: r.subject,
      number: r.number,
      term: r.term,
      professor: r.professor ?? null,
      ta: r.ta ?? false,
      hours: r.hours,
      major: r.major,
      attendance: r.attendance,
      difficulty: r.difficulty,
      again: r.again,
      quality: r.quality,
      grade: r.grade ?? null,
      course_tags: r.course_tags ?? [],
      final_format: r.final_format ?? null,
      final_other: finalOther?.text ?? null,
      midterms: r.midterms ?? null,
      midterm_where: r.midterms ? (r.midterm_where ?? null) : null,
      platforms: sortPlatforms(platforms.map((p) => p.text)),
      textbook: r.textbook ?? null,
      syllabus,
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
