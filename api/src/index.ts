// Illini Scheduler's public HTTP API (#157, #158): the MCP server's answers (mcp/src/answers.ts) over plain HTTP,
// reading the site's JSON from GitHub Pages. It needs no database. The handler only uses web standards (Request,
// Response, fetch), so it runs on Supabase Edge Functions (supabase.ts) and in Node for tests and `npm run dev`.
// POST /mcp is the MCP server itself over Streamable HTTP (#102), for AI apps that add a connector by URL.
import { version } from "../../mcp/package.json";
import { trimTrailingSlashes } from "../../web/lib/format";
import * as answers from "../../mcp/src/answers";
import { handleMcp, toolsCalled } from "../../mcp/src/http";
import { BUILD_ARGS, check, COURSE_OPTIONS, GENED_ARGS, jsonSchema, SEARCH_ARGS } from "../../mcp/src/schemas";
import { NotFound, remoteSource, SITE_URL, type DataSource } from "../../mcp/src/source";
import type { Course, Meta } from "../../web/lib/types";
import { openApi } from "./openapi";
import { fromQuery } from "./query";
import { courseProfs, REPORT_REASONS } from "../../web/lib/reviews";
import { accountHash, checkReview, ILLINOIS, rehash, reportReason, SLOTS, studentKeys, type ReviewConfig, type StoredSaved, type Student, type StudentKeys } from "./reviews";
import { checkSaved, fromBase64, MAX_SAVED_BYTES, MAX_UNPACKED_BYTES, packSaved, toBase64, unpackSaved, type SavedAnswer } from "../../web/lib/saved";
import { DEPARTURE_CACHE_MS, MTD_CREDIT, type DepartureAnswer, type DepartureChecker } from "../../web/lib/departures";
import { SEAT_CACHE_MS, type SeatChecker } from "../../web/lib/seats";
import { cisUrl } from "../../web/lib/format";
import { canModerate, DECISIONS, FACTS_DECISIONS, roleOf, type DecisionResult, type FactsResult, type TeamAccess, type TeamOverview } from "../../web/lib/team";
import { contributorFor } from "./team";

export type ApiOptions = {
  /** a prefix every path has, like Supabase's function name ("/api"); it's removed before routing */
  basePath?: string;
  /** the API's public address, for links and the OpenAPI `servers` (default: the request's origin plus basePath) */
  publicUrl?: string;
  /** false when this address has asked too often (limit.ts); no limit when left out */
  limit?: (key: string) => boolean;
  /** where each MCP tool call is counted, by tool name only (default: one JSON line on the console, which Supabase keeps) */
  log?: (event: { mcp_tool: string }) => void;
  /** where POST /v1/reviews saves; without it, posting answers 503 */
  reviews?: ReviewConfig;
  /** reads Course Explorer for GET /v1/seats and the MCP server's check_seats (web/lib/seats.ts); without it, both answer 503 */
  seats?: SeatChecker;
  /** reads MTD's realtime feed for GET /v1/departures (web/lib/departures.ts, #97); without it, that answers 503 */
  departures?: DepartureChecker;
  /**
   * false when this address has asked for too many live reads (seats, departures and check_seats) in a minute, on top of
   * `limit` (#467, D149.3); no extra limit when left out
   */
  outboundLimit?: (key: string) => boolean;
  /**
   * false when this address has built too many schedules in a minute (POST /v1/schedules and build_schedules), on top
   * of `limit` (#472, D151.2); no extra limit when left out
   */
  buildLimit?: (key: string) => boolean;
};

const SEARCH = "GET /v1/courses?q=";
const DOCS = "https://github.com/illini-scheduler/illini-scheduler/blob/main/docs/API.md#http-api";
const MAX_BODY = 20_000;

/**
 * A POST body's text, read up to MAX_BODY bytes whether or not the request says its length: a chunked body has no
 * Content-Length, and reading it whole would let one request use any amount of memory.
 */
async function readBody(request: Request, max = MAX_BODY): Promise<{ ok: true; text: string } | { ok: false; res: Response }> {
  const tooBig = { ok: false as const, res: error(413, `The request body is over ${max} bytes.`) };
  if (Number(request.headers.get("Content-Length") ?? 0) > max) return tooBig;
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        return tooBig;
      }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(bytes) };
}

/** JSON.parse, or `undefined` for text that isn't JSON. */
function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "Retry-After, Mcp-Session-Id" };
// Answers only change when the site rebuilds (nightly), so a client may reuse one for 10 minutes.
const CACHE = { "Cache-Control": "public, max-age=600" };

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...headers } });
}

function error(status: number, message: string, headers: Record<string, string> = {}): Response {
  return json({ error: { status, message } }, status, headers);
}

function reply(a: answers.Answer): Response {
  return a.ok ? json(a.value, 200, CACHE) : error(a.status, a.message, a.status === 429 ? { "Retry-After": "60" } : {});
}

type Shape = Parameters<typeof check>[0];
/** Checks `input` against the arguments in `shape`, then answers with `run`. */
async function checked<S extends Shape>(shape: S, input: unknown, run: (args: Extract<ReturnType<typeof check<S>>, { ok: true }>["value"]) => Promise<answers.Answer>) {
  const c = check(shape, input);
  return c.ok ? reply(await run(c.value)) : error(400, c.message);
}

type Ctx = {
  request: Request;
  url: URL;
  base: string;
  asker: answers.Asker;
  match: RegExpMatchArray;
  log: NonNullable<ApiOptions["log"]>;
  reviews?: ReviewConfig;
  seats?: SeatChecker;
  departures?: DepartureChecker;
  /** the request's address, for the live-read limit */
  caller: string;
  outboundLimit?: (key: string) => boolean;
  /** counts `n` more requests from this address toward the 60 a minute; false once it's past them */
  charge: (n: number) => boolean;
};
/**
 * Who a route answers (#469): anyone (`public`), a signed-in @illinois.edu student (`student`), or a contributor
 * (`contributor`). The API test checks every route that isn't public refuses no sign-in, an expired one and another
 * domain, so a new route must say which it is.
 */
export type Access = "public" | "student" | "contributor";
type Route = { method: "GET" | "POST" | "PUT" | "DELETE"; path: RegExp; limited: boolean; access: Access; run: (c: Ctx) => Response | Promise<Response> };

/** A path part decoded, or null for a bad %-escape (#465). */
function decodePart(part: string): string | null {
  try {
    return decodeURIComponent(part);
  } catch {
    return null;
  }
}
const BAD_ESCAPE = "That address has a bad %-escape.";
const tooMany = () =>
  error(429, "Too many requests: each address gets 60 a minute, and each message of a JSON-RPC batch counts as one. Wait a minute, or download the JSON files for bulk use (docs/API.md).", { "Retry-After": "60" });

/** Live reads (Course Explorer, MTD) allowed per address a minute, on top of the 60 requests (#467, D149.3). */
const LIVE_PER_MINUTE = 10;
const tooManyLive = () =>
  error(429, `Too many live checks: each address gets ${LIVE_PER_MINUTE} a minute. Wait a minute, or see the course in Course Explorer.`, { "Retry-After": "60" });

let query: { search: ReturnType<typeof jsonSchema>; course: ReturnType<typeof jsonSchema>; geneds: ReturnType<typeof jsonSchema> } | null = null;
const queryOf = () => (query ??= { search: jsonSchema(SEARCH_ARGS), course: jsonSchema(COURSE_OPTIONS), geneds: jsonSchema(GENED_ARGS) });

/**
 * Your data (#378, D105): the signed-in student and the keyed hash their rows are under, or the response that says
 * why not. The sign-in is kept, so one sign-in can look, delete and sign out; POST /v1/me/signout deletes it, and the
 * database deletes any older than two hours. Nothing about the student is logged, only which step failed.
 */
async function me(request: Request, reviews: ReviewConfig | undefined): Promise<{ who: Student; keys: StudentKeys; account: string } | Response> {
  if (!reviews) return error(503, "Your data isn't set up on this server yet.");
  const token = /^Bearer (\S+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  if (!token) return error(401, "Sign in with your @illinois.edu Google account to see your data.");
  let who;
  try {
    who = await reviews.student(token);
  } catch {
    return meFailed("sign-in check");
  }
  if (!who) return error(401, "Your sign-in has expired. Sign in again.");
  if (!ILLINOIS.test(who.email)) {
    await reviews.forget(who.id).catch(() => {});
    return error(403, "Only @illinois.edu accounts have reviews here. Sign in with your Illinois Google account.");
  }
  return { who, keys: await studentKeys(reviews.hashKey, who.email), account: await accountHash(reviews.hashKey, who.email) };
}
function meFailed(step: string): Response {
  console.error(JSON.stringify({ me: `${step} failed` }));
  return error(503, "Your data couldn't be reached right now. Try again later.");
}
const NO_STORE = { "Cache-Control": "no-store" };

/** The account's row as the site reads it (D154.6): the values unpacked, when they changed and how many bytes they take. */
async function openSaved(s: StoredSaved): Promise<SavedAnswer> {
  if (s.packed === null) return { data: s.data, updated_at: s.updated_at, bytes: s.bytes };
  const bytes = fromBase64(s.packed);
  const text = bytes && (await unpackSaved(bytes));
  if (!text) throw new Error("saved data didn't unpack");
  return { data: JSON.parse(text) as SavedAnswer["data"], updated_at: s.updated_at, bytes: s.bytes };
}

/**
 * A PUT /v1/me/saved body as the bytes to store: `{"packed": base64}` (the site's: gzip of the values' JSON, D154.6),
 * unpacked to check it, or `{"data": {...}}`, packed here. Either way only SYNC_KEYS, and MAX_SAVED_BYTES packed.
 */
async function savedBody(body: unknown): Promise<{ ok: true; packed: Uint8Array } | { ok: false; res: Response }> {
  const tooBig = () => ({ ok: false as const, res: error(413, `An account keeps ${MAX_SAVED_BYTES / 1000} KB compressed at most. The site keeps what doesn't fit in your browser.`) });
  const packedText = (body as { packed?: unknown } | null)?.packed;
  if (typeof packedText === "string") {
    const packed = fromBase64(packedText);
    if (!packed || packed.length === 0) return { ok: false, res: error(400, "`packed` must be base64: the gzip of the saved values' JSON.") };
    if (packed.length > MAX_SAVED_BYTES) return tooBig();
    const text = await unpackSaved(packed);
    if (text === null) return { ok: false, res: error(400, `\`packed\` isn't gzip, or unpacks past ${MAX_UNPACKED_BYTES / 1000} KB.`) };
    const c = checkSaved({ data: parse(text) });
    return c.ok ? { ok: true, packed } : { ok: false, res: error(400, c.message) };
  }
  const c = checkSaved(body);
  if (!c.ok) return { ok: false, res: error(400, c.message) };
  const packed = await packSaved(c.data);
  return packed.length > MAX_SAVED_BYTES ? tooBig() : { ok: true, packed };
}
/** private.saved_data's columns (supabase/migrations/20261211000000_saved_data.sql), for Your data's column check. */
const SAVED_COLUMNS = ["account", "data", "packed", "updated_at"];

/**
 * The signed-in @illinois.edu student's address, or the response that says why not: 503 without reviews set up, 401
 * without a sign-in or with an expired one, 403 for another domain (whose sign-in is deleted). `what` ends the 401.
 */
async function signedIn(request: Request, reviews: ReviewConfig | undefined, what: string): Promise<{ email: string } | Response> {
  if (!reviews) return error(503, "Sign-in isn't set up on this server yet.");
  const token = /^Bearer (\S+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  if (!token) return error(401, `Sign in with your @illinois.edu account ${what}.`);
  let who;
  try {
    who = await reviews.student(token);
  } catch {
    return meFailed("sign-in check");
  }
  if (!who) return error(401, "Your sign-in has expired. Sign in again.");
  if (!ILLINOIS.test(who.email)) {
    await Promise.resolve()
      .then(() => reviews.forget(who.id))
      .catch(() => {});
    return error(403, "Only @illinois.edu accounts can do this. Sign in with your Illinois account.");
  }
  return { email: who.email };
}

const ROUTES: Route[] = [
  {
    method: "GET",
    path: /^\/$/,
    limited: false,
    access: "public",
    run: ({ base }) =>
      json({
        name: "Illini Scheduler API",
        version,
        about: "Read-only answers over Illini Scheduler's public course data for UIUC: the same answers as the site and its MCP server. No key needed; 60 requests a minute per address.",
        openapi: `${base}/v1/openapi.json`,
        mcp: `${base}/mcp`,
        docs: DOCS,
        endpoints: ["GET /v1/terms", "GET /v1/courses?q=", "GET /v1/courses/{subject}/{number}", "GET /v1/geneds?gened=", "POST /v1/schedules", "GET /v1/seats/{term}/{subject}/{number}", "GET /v1/departures?lat=&lon=", "GET /v1/stops", "GET /v1/buildings", "POST /v1/reviews", "POST /v1/reviews/{id}/report", "GET /v1/reviews/waiting", "GET /v1/me", "DELETE /v1/me", "DELETE /v1/me/reviews/{id}", "GET /v1/me/saved", "PUT /v1/me/saved", "DELETE /v1/me/saved", "POST /v1/me/signout", "GET /v1/team/access", "GET /v1/team", "POST /v1/team/reviews/{id}/decision", "POST /v1/team/reviews/{id}/facts", "POST /mcp"],
        site: SITE_URL,
      }),
  },
  { method: "GET", path: /^\/health$/, limited: false, access: "public", run: () => json({ status: "ok", version }, 200, { "Cache-Control": "no-store" }) },
  { method: "GET", path: /^\/v1\/openapi\.json$/, limited: false, access: "public", run: ({ base }) => json(openApi(version, base), 200, CACHE) },
  { method: "GET", path: /^\/v1\/terms$/, limited: true, access: "public", run: async ({ asker }) => reply(await answers.terms(asker)) },
  {
    method: "GET",
    path: /^\/v1\/courses$/,
    limited: true,
    access: "public",
    run: ({ url, asker }) => checked(SEARCH_ARGS, fromQuery(url.searchParams, queryOf().search, { q: "query" }), (args) => answers.search(asker, args)),
  },
  {
    method: "GET",
    path: /^\/v1\/courses\/([^/]+)\/([^/]+)$/,
    limited: true,
    access: "public",
    run: ({ url, asker, match }) =>
{
      const [subject, number] = [decodePart(match[1]), decodePart(match[2])];
      if (subject === null || number === null) return error(400, BAD_ESCAPE);
      return checked(COURSE_OPTIONS, fromQuery(url.searchParams, queryOf().course), (args) => answers.course(asker, { ...args, course: `${subject} ${number}` }));
    },
  },
  {
    method: "GET",
    path: /^\/v1\/geneds$/,
    limited: true,
    access: "public",
    run: ({ url, asker }) => checked(GENED_ARGS, fromQuery(url.searchParams, queryOf().geneds), (args) => answers.geneds(asker, args)),
  },
  {
    // one course's seats, read from Course Explorer when asked (#410, D115); a busy Course Explorer answers 503
    method: "GET",
    path: /^\/v1\/seats\/([^/]+)\/([^/]+)\/([^/]+)$/,
    limited: true,
    access: "public",
    run: async ({ asker, match, caller, outboundLimit }) => {
      const parts = match.slice(1, 4).map(decodePart);
      if (parts.some((x) => x === null)) return error(400, BAD_ESCAPE);
      const [term, subject, number] = parts as string[];
      if (outboundLimit && !outboundLimit(caller)) return tooManyLive();
      const a = await answers.seats(asker, { course: `${subject} ${number}`, term });
      if (a.ok) return json(a.value, 200, { "Cache-Control": `public, max-age=${SEAT_CACHE_MS / 1000}` });
      return error(a.status, a.message, a.status === 503 ? { "Retry-After": "60" } : {});
    },
  },
  {
    // the next MTD buses at a timetable stop (#97, D133), from MTD's realtime feed, which is read at most every 15 seconds
    method: "GET",
    path: /^\/v1\/departures$/,
    limited: true,
    access: "public",
    run: async ({ url, departures, asker, caller, outboundLimit }) => {
      if (!departures) return error(503, "Live bus times aren't turned on on this server yet.");
      const coord = (name: string) => {
        const v = url.searchParams.get(name);
        return v !== null && /^-?\d{1,3}(\.\d{1,8})?$/.test(v) ? Number(v) : null;
      };
      const lat = coord("lat");
      const lon = coord("lon");
      if (lat === null || lon === null) return error(400, "Give lat and lon of a stop, like ?lat=40.1097&lon=-88.2272.");
      // only the timetable's own stops: the places asked about are a few hundred, not every point in town
      const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
      let stops: [string, number, number][];
      try {
        stops = (await asker.src.read<{ stops: [string, number, number][] }>("transit.json")).stops;
      } catch {
        return error(502, "The bus stops couldn't be read. Try again in a minute.");
      }
      if (!stops.some(([, a, o]) => r4(a) === r4(lat) && r4(o) === r4(lon))) return error(404, "That isn't one of the timetable's stops (transit.json).");
      if (outboundLimit && !outboundLimit(caller)) return tooManyLive();
      // nothing about where was asked is logged
      const a = await departures(lat, lon);
      if (a.ok) {
        const body: DepartureAnswer = {
          stop: a.stop,
          read_at: a.read_at,
          departures: a.departures,
          credit: MTD_CREDIT,
          note: "Read from MTD's live feed when asked. Only buses MTD is tracking are listed: a bus it isn't tracking, or a detour, isn't here. Buses run late: check MTD before you rely on one.",
        };
        return json(body, 200, { "Cache-Control": `public, max-age=${Math.floor(DEPARTURE_CACHE_MS / 2000)}` });
      }
      if (a.reason === "busy") return error(503, a.message, { "Retry-After": "60" });
      return error(a.reason === "missing" ? 404 : 400, a.message);
    },
  },
  {
    // where each building is, from OpenStreetMap (#159)
    method: "GET",
    path: /^\/v1\/buildings$/,
    limited: true,
    access: "public",
    run: async ({ asker }) => reply(await answers.buildings(asker)),
  },
  {
    // MTD's timetable stops, the places GET /v1/departures answers for (#159)
    method: "GET",
    path: /^\/v1\/stops$/,
    limited: true,
    access: "public",
    run: async ({ asker }) => reply(await answers.stops(asker)),
  },
  {
    method: "POST",
    path: /^\/v1\/schedules$/,
    limited: true,
    access: "public",
    run: async ({ request, asker }) => {
      const body = await readBody(request);
      if (!body.ok) return body.res;
      const value = parse(body.text);
      if (value === undefined) return error(400, `The body must be JSON, like {"courses": ["CS 124", "MATH 231"], "no_classes_before": "9am"}. ${DOCS}`);
      return checked(BUILD_ARGS, value, (args) => answers.schedules(asker, args));
    },
  },
  {
    // How many reviews have a report nobody has checked (#476): only the number, which review-checks.yml already puts
    // in a public issue, so that workflow needs no account token. Never a review, a reason or a reporter.
    method: "GET",
    path: /^\/v1\/reviews\/waiting$/,
    limited: true,
    access: "public",
    run: async ({ reviews }) => {
      if (!reviews?.waiting) return error(503, "Reviews aren't set up on this server yet.");
      let waiting;
      try {
        waiting = await reviews.waiting();
      } catch {
        return meFailed("report count");
      }
      return json({ waiting }, 200, NO_STORE);
    },
  },
  {
    method: "POST",
    path: /^\/v1\/reviews$/,
    limited: true,
    access: "student",
    run: async ({ request, asker, reviews }) => {
      if (!reviews) return error(503, "Posting reviews isn't set up on this server yet.");
      const token = /^Bearer (\S+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
      if (!token) return error(401, "Sign in with your @illinois.edu Google account to post a review.");
      const body = await readBody(request);
      if (!body.ok) return body.res;
      const value = parse(body.text);
      if (value === undefined) return error(400, `The body must be a review as JSON. ${DOCS}`);
      const c = checkReview(value);
      if (!c.ok) return error(400, c.message);
      const r = c.value;
      // the course, and the professor when one is named, must be in the site's data
      let course: Course;
      try {
        course = await asker.src.read<Course>(`course/${r.subject}/${r.number}.json`);
      } catch (e) {
        if (e instanceof NotFound) return error(400, `${r.subject} ${r.number} isn't in the course data.`);
        return error(502, "The course data couldn't be read. Try again in a minute.");
      }
      if (r.professor && !course.instructors[r.professor]) return error(400, `That professor isn't listed for ${r.subject} ${r.number}.`);
      // the professor is required when the Reviews page lists any for the course (D134.7); a teaching assistant counts (D137)
      if (!r.professor && !r.ta) {
        let current: string;
        try {
          current = (await asker.src.read<Meta>("meta.json")).current_term;
        } catch {
          return error(502, "The course data couldn't be read. Try again in a minute.");
        }
        if (courseProfs(course, current).length) return error(400, `Pick the professor you had for ${r.subject} ${r.number}.`);
      }
      if (reviews.limit && !reviews.limit(caller(request))) return error(429, "Too many reviews from this address. Try again in an hour.", { "Retry-After": "3600" });
      // nothing about the review or the student is logged, only which step failed
      const failed = (step: string) => {
        console.error(JSON.stringify({ reviews: `${step} failed` }));
        return error(503, "The review couldn't be saved right now. Try again later.");
      };
      let who;
      try {
        who = await reviews.student(token);
      } catch {
        return failed("sign-in check");
      }
      if (!who) return error(401, "Your sign-in has expired. Sign in again to post.");
      if (!ILLINOIS.test(who.email)) {
        await reviews.forget(who.id).catch(() => {});
        return error(403, "Only @illinois.edu accounts can post. Sign in with your Illinois Google account.");
      }
      let saved;
      try {
        const k = await studentKeys(reviews.hashKey, who.email);
        // a slur the filter starred out puts the review in the maintainers' queue at once (D107.4); it still shows
        saved = await reviews.store({
          ...r,
          reviewer: await k.review(r.subject, r.number, r.term),
          today: k.today,
          owners: k.owners,
          legacy: k.legacy,
          flagged: c.slurs > 0,
        });
      } catch {
        return failed("store");
      }
      // the sign-in stays until the student signs out (POST /v1/me/signout) or for two hours at most (D105)
      if (saved === "duplicate") return error(409, `You already posted a review of ${r.subject} ${r.number} for that term.`);
      if (saved === "too_many") return error(429, "Too many reviews from you today. Try again tomorrow.");
      if (saved === "full") return error(409, `You have ${SLOTS} reviews and reports kept, the most one account can. Delete some on Your data to post more.`);
      if (saved === "invalid") return error(400, "The review doesn't fit what the database takes. Check the tags and the comment's length.");
      return json({ status: "posted", message: "Posted. It shows once the course has 5 reviews." }, 201, { "Cache-Control": "no-store" });
    },
  },
  {
    method: "POST",
    path: /^\/v1\/reviews\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/report$/,
    limited: true,
    access: "student",
    run: async ({ request, reviews, match }) => {
      if (!reviews) return error(503, "Reporting reviews isn't set up on this server yet.");
      const token = /^Bearer (\S+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
      if (!token) return error(401, "Sign in with your @illinois.edu Google account to report a review.");
      const body = await readBody(request);
      if (!body.ok) return body.res;
      const reason = reportReason(parse(body.text));
      if (!reason) return error(400, `Give a reason: one of ${REPORT_REASONS.join(", ")}.`);
      if (reviews.limit && !reviews.limit(caller(request))) return error(429, "Too many reports from this address. Try again in an hour.", { "Retry-After": "3600" });
      const failed = (step: string) => {
        console.error(JSON.stringify({ reviews: `${step} failed` }));
        return error(503, "The report couldn't be saved right now. Try again later.");
      };
      let who;
      try {
        who = await reviews.student(token);
      } catch {
        return failed("sign-in check");
      }
      if (!who) return error(401, "Your sign-in has expired. Sign in again to report.");
      if (!ILLINOIS.test(who.email)) {
        await reviews.forget(who.id).catch(() => {});
        return error(403, "Only @illinois.edu accounts can report. Sign in with your Illinois Google account.");
      }
      let out;
      try {
        const k = await studentKeys(reviews.hashKey, who.email);
        out = await reviews.report(match[1], reason, { reporter: await k.report(match[1]), today: k.today, owners: k.owners, legacy: k.legacy });
      } catch {
        return failed("report");
      }
      if (out === "not_found") return error(404, "There's no such review, or it's already hidden.");
      // 10 reports a day per student, counted in the database whatever address they use (D149.4)
      if (out === "too_many") return error(429, "You've reported 10 reviews today. Try again tomorrow.", { "Retry-After": "86400" });
      return json({ status: out }, 200, { "Cache-Control": "no-store" });
    },
  },
  {
    method: "GET",
    path: /^\/v1\/me$/,
    limited: true,
    access: "student",
    run: async ({ request, reviews }) => {
      const m = await me(request, reviews);
      if (m instanceof Response) return m;
      let rows, saved;
      try {
        [rows, saved] = await Promise.all([reviews!.mine(m.keys), reviews!.saved ? reviews!.saved.read(m.account).then(openSaved) : null]);
      } catch {
        return meFailed("read");
      }
      // rows from before #531 get their new hashes the first time the student looks (D171); if that fails they're
      // still listed, deleted and counted under the old hash, and the next look tries again
      if (rows.legacy.length) {
        try {
          if (await reviews!.adopt(m.keys, await rehash(m.keys, rows.legacy))) rows = await reviews!.mine(m.keys);
        } catch {
          console.error(JSON.stringify({ me: "rehash failed" }));
        }
      }
      return json(
        {
          email: m.who.email,
          reviews: rows.reviews,
          reports: rows.reports,
          deletions: rows.deletions,
          account: m.account,
          saved: saved && saved.data !== null ? { account: m.account, ...saved } : null,
          columns: { ...rows.columns, saved_data: SAVED_COLUMNS },
          note: "Every row the database holds for you, as stored. Each review, report and note has its own keyed hashes of your address (reviewer or reporter, and owner), and your saved data has another (account), all made differently so no two can be matched; the address itself isn't stored, and course_reviews never shows them.",
        },
        200,
        NO_STORE,
      );
    },
  },
  {
    method: "DELETE",
    path: /^\/v1\/me$/,
    limited: true,
    access: "student",
    run: async ({ request, reviews }) => {
      const m = await me(request, reviews);
      if (m instanceof Response) return m;
      try {
        const [n, s] = await Promise.all([reviews!.deleteMine(m.keys, null), reviews!.saved ? reviews!.saved.remove(m.account) : 0]);
        return json({ deleted: n + s }, 200, NO_STORE);
      } catch {
        return meFailed("delete");
      }
    },
  },
  {
    // an account's saved plans and settings (#153, D154): what was saved and when, both null when nothing is
    method: "GET",
    path: /^\/v1\/me\/saved$/,
    limited: true,
    access: "student",
    run: async ({ request, reviews }) => {
      const m = await me(request, reviews);
      if (m instanceof Response) return m;
      if (!reviews!.saved) return error(503, "Saving to your account isn't set up on this server yet.");
      try {
        return json(await openSaved(await reviews!.saved.read(m.account)), 200, NO_STORE);
      } catch {
        return meFailed("saved read");
      }
    },
  },
  {
    // replaces the account's saved values with the body's {"packed": base64} or {"data": {...}} (the site merges and
    // packs first, web/lib/account.ts)
    method: "PUT",
    path: /^\/v1\/me\/saved$/,
    limited: true,
    access: "student",
    run: async ({ request, reviews }) => {
      const m = await me(request, reviews);
      if (m instanceof Response) return m;
      if (!reviews!.saved) return error(503, "Saving to your account isn't set up on this server yet.");
      const body = await readBody(request, MAX_UNPACKED_BYTES + 1_000);
      if (!body.ok) return body.res;
      const s = await savedBody(parse(body.text));
      if (!s.ok) return s.res;
      let at;
      try {
        at = await reviews!.saved.save(m.account, toBase64(s.packed));
      } catch {
        return meFailed("save");
      }
      if (at === null) return error(400, `The database didn't take that data. It keeps ${MAX_SAVED_BYTES / 1000} KB compressed at most.`);
      // counted per account in the database, so it holds across every copy of the API (D154.7)
      if (at === "too_many") return error(429, "Too many saves to your account: it takes 30 a minute. Your changes are kept in this browser.", { "Retry-After": "60" });
      return json({ updated_at: at, bytes: s.packed.length }, 200, NO_STORE);
    },
  },
  {
    method: "DELETE",
    path: /^\/v1\/me\/saved$/,
    limited: true,
    access: "student",
    run: async ({ request, reviews }) => {
      const m = await me(request, reviews);
      if (m instanceof Response) return m;
      if (!reviews!.saved) return error(503, "Saving to your account isn't set up on this server yet.");
      try {
        return json({ deleted: await reviews!.saved.remove(m.account) }, 200, NO_STORE);
      } catch {
        return meFailed("delete saved");
      }
    },
  },
  {
    method: "DELETE",
    path: /^\/v1\/me\/reviews\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/,
    limited: true,
    access: "student",
    run: async ({ request, reviews, match }) => {
      const m = await me(request, reviews);
      if (m instanceof Response) return m;
      let n;
      try {
        n = await reviews!.deleteMine(m.keys, match[1]);
      } catch {
        return meFailed("delete");
      }
      return n ? json({ deleted: n }, 200, NO_STORE) : error(404, "You have no review with that id.");
    },
  },
  {
    method: "POST",
    path: /^\/v1\/me\/signout$/,
    limited: true,
    // signing out needs no valid sign-in: with none, or an expired one, the answer is still "signed out"
    access: "public",
    run: async ({ request, reviews }) => {
      if (!reviews) return error(503, "Your data isn't set up on this server yet.");
      const token = /^Bearer (\S+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
      let who = null;
      if (token) {
        try {
          who = await reviews.student(token);
        } catch {
          return meFailed("sign-in check");
        }
      }
      // signing out twice, or with an expired sign-in, is still signed out
      if (who) {
        try {
          await reviews.forget(who.id);
        } catch {
          return meFailed("sign-out");
        }
      }
      return json({ status: "signed_out" }, 200, NO_STORE);
    },
  },
  {
    // Whether the signed-in student is a contributor, so the header knows to show the page's link (#464, D149.2). The
    // list is a function secret (api/src/team.ts); the site's code never holds it. No database read.
    method: "GET",
    path: /^\/v1\/team\/access$/,
    limited: true,
    access: "student",
    run: async ({ request, reviews }) => {
      const t = await signedIn(request, reviews, "to check your access");
      if (t instanceof Response) return t;
      const body: TeamAccess = { contributor: (await contributorFor(reviews!.contributors, t.email)) !== null };
      return json(body, 200, NO_STORE);
    },
  },
  {
    // The contributors' page (D127, D149.2): only a contributor's sign-in gets the database's counts and health checks.
    // The queue, with each review's text, and the last decisions go to a maintainer or an owner only (#460, D152.3); a
    // viewer gets the number waiting. Anyone else's sign-in is kept, as it is for Your data, and gets a 403.
    method: "GET",
    path: /^\/v1\/team$/,
    limited: true,
    access: "contributor",
    run: async ({ request, reviews }) => {
      const t = await signedIn(request, reviews, "to open the contributors' page");
      if (t instanceof Response) return t;
      if (!reviews?.team || !reviews.contributors?.list.length) return error(503, "The contributors' page isn't set up on this server yet.");
      const c = await contributorFor(reviews.contributors, t.email);
      if (!c) return error(403, "This page is for Illini Scheduler's contributors. Ask a maintainer to add your address.");
      const role = roleOf(c.role);
      const moderate = canModerate(role);
      let db;
      try {
        db = await reviews.team(moderate);
      } catch {
        return meFailed("team overview");
      }
      const body: TeamOverview = {
        email: t.email,
        handle: c.handle,
        role,
        version,
        reviews: {
          approved: db.approved,
          courses: db.courses,
          waiting: db.waiting,
          queue: moderate ? db.queue : [],
          decisions: moderate ? db.decisions : [],
          facts_waiting: db.facts_waiting,
          facts: moderate ? db.facts : [],
        },
        health: { starts: db.starts, old_sign_ins: db.old_sign_ins },
      };
      return json(body, 200, NO_STORE);
    },
  },
  {
    // A maintainer's or owner's decision on a reported review (#458, D152.1): public.decide_review with the
    // contributor's handle from CONTRIBUTORS as the moderator, never the address. The review's text and the reason are
    // never logged.
    method: "POST",
    path: /^\/v1\/team\/reviews\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/decision$/,
    limited: true,
    access: "contributor",
    run: async ({ request, reviews, match }) => {
      const t = await signedIn(request, reviews, "to decide on a review");
      if (t instanceof Response) return t;
      if (!reviews?.decide || !reviews.contributors?.list.length) return error(503, "Deciding on reviews isn't set up on this server yet.");
      const c = await contributorFor(reviews.contributors, t.email);
      if (!c) return error(403, "This page is for Illini Scheduler's contributors. Ask a maintainer to add your address.");
      if (!canModerate(roleOf(c.role))) return error(403, "Your role is viewer: only a maintainer or an owner can decide on reviews.");
      const body = await readBody(request);
      if (!body.ok) return body.res;
      const input = parse(body.text) as { decision?: unknown; reason?: unknown } | null;
      const decision = typeof input?.decision === "string" && (DECISIONS as readonly string[]).includes(input.decision) ? input.decision : null;
      if (!decision) return error(400, `Give a decision: one of ${DECISIONS.join(", ")}.`);
      const reason = typeof input?.reason === "string" ? input.reason.trim() : "";
      if (reason.length < 1 || reason.length > 500) return error(400, "Give a reason of 1 to 500 characters.");
      if (reviews.decideLimit && !reviews.decideLimit(caller(request))) return error(429, "Too many decisions from this address: 30 an hour. Try again later.", { "Retry-After": "3600" });
      let out;
      try {
        out = await reviews.decide(match[1], decision, reason, c.handle);
      } catch {
        return meFailed("decision");
      }
      if (out === "not_found") return error(404, "There's no such review: someone may have deleted it already.");
      if (out === "invalid") return error(503, "Your handle in CONTRIBUTORS isn't a GitHub handle, so the decision can't be kept. Ask the owner to fix the list.");
      const res: DecisionResult = { result: out };
      return json(res, 200, NO_STORE);
    },
  },
  {
    // A maintainer's or owner's decision on a review's syllabus facts (#529, D162.3): public.decide_syllabus. The review
    // itself stays either way. Neither the facts nor the reason are logged.
    method: "POST",
    path: /^\/v1\/team\/reviews\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/facts$/,
    limited: true,
    access: "contributor",
    run: async ({ request, reviews, match }) => {
      const t = await signedIn(request, reviews, "to decide on syllabus facts");
      if (t instanceof Response) return t;
      if (!reviews?.decideFacts || !reviews.contributors?.list.length) return error(503, "Deciding on syllabus facts isn't set up on this server yet.");
      const c = await contributorFor(reviews.contributors, t.email);
      if (!c) return error(403, "This page is for Illini Scheduler's contributors. Ask a maintainer to add your address.");
      if (!canModerate(roleOf(c.role))) return error(403, "Your role is viewer: only a maintainer or an owner can decide on syllabus facts.");
      const body = await readBody(request);
      if (!body.ok) return body.res;
      const input = parse(body.text) as { decision?: unknown; reason?: unknown } | null;
      const decision = typeof input?.decision === "string" && (FACTS_DECISIONS as readonly string[]).includes(input.decision) ? input.decision : null;
      if (!decision) return error(400, `Give a decision: one of ${FACTS_DECISIONS.join(", ")}.`);
      const reason = typeof input?.reason === "string" ? input.reason.trim() : "";
      if (reason.length < 1 || reason.length > 500) return error(400, "Give a reason of 1 to 500 characters.");
      if (reviews.decideLimit && !reviews.decideLimit(caller(request))) return error(429, "Too many decisions from this address: 30 an hour. Try again later.", { "Retry-After": "3600" });
      let out;
      try {
        out = await reviews.decideFacts(match[1], decision, reason, c.handle);
      } catch {
        return meFailed("decision");
      }
      if (out === "not_found") return error(404, "There are no syllabus facts on that review: someone may have deleted it already.");
      if (out === "invalid") return error(503, "Your handle in CONTRIBUTORS isn't a GitHub handle, so the decision can't be kept. Ask the owner to fix the list.");
      const res: FactsResult = { result: out };
      return json(res, 200, NO_STORE);
    },
  },
  {
    method: "POST",
    path: /^\/mcp$/,
    limited: true,
    access: "public",
    run: async ({ request, asker: given, log, caller, outboundLimit, charge }) => {
      // check_seats counts toward the same live-read limit as GET /v1/seats (#467)
      const seats = given.seats;
      const asker: answers.Asker =
        seats && outboundLimit
          ? {
              ...given,
              seats: (term, subject, number) =>
                outboundLimit(caller)
                  ? seats(term, subject, number)
                  : Promise.resolve({ ok: false, reason: "busy", url: cisUrl(term, subject, number), message: `Too many live checks from this address: ${LIVE_PER_MINUTE} a minute. Try again in a minute.` }),
            }
          : given;
      const body = await readBody(request);
      if (!body.ok) return body.res;
      const value = parse(body.text);
      // a JSON-RPC batch holds up to 100 messages: each past the first counts as a request too, or one request a
      // second could make 100 calls a second (D155.1)
      if (Array.isArray(value) && value.length > 1 && !charge(value.length - 1)) return tooMany();
      for (const tool of toolsCalled(value)) log({ mcp_tool: tool });
      // the body has been read: the transport gets it parsed, or as text again so it answers bad JSON its own way
      const res =
        value === undefined
          ? await handleMcp(new Request(request.url, { method: request.method, headers: request.headers, body: body.text }), asker.src, version, undefined, asker.seats, asker.builds)
          : await handleMcp(request, asker.src, version, value, asker.seats, asker.builds);
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
      return new Response(res.body, { status: res.status, headers });
    },
  },
];

/**
 * The address a request comes from, for the rate limit. Supabase sets CF-Connecting-IP on every request (and X-Real-IP)
 * from the connection itself; X-Forwarded-For isn't used, because its first entry is whatever the caller sent.
 */
function caller(request: Request): string {
  return request.headers.get("CF-Connecting-IP")?.trim() || request.headers.get("X-Real-IP")?.trim() || "unknown";
}

/** The API's fetch handler over `sourceFor()`'s data (tests pass the MCP fixtures). */
export function createApi(sourceFor: () => DataSource, { basePath = "", publicUrl, limit, log = (e) => console.log(JSON.stringify(e)), reviews, seats, departures, outboundLimit, buildLimit }: ApiOptions = {}) {
  /** One request. Anything a route throws answers 500 as JSON with the CORS headers (#465); only the route is logged. */
  async function handle(request: Request): Promise<Response> {
      const url = new URL(request.url);
      let path = trimTrailingSlashes(url.pathname, 1);
      if (basePath && (path === basePath || path.startsWith(`${basePath}/`))) path = path.slice(basePath.length) || "/";
      const base = trimTrailingSlashes(publicUrl ?? `${url.origin}${basePath}`);
      if (request.method === "OPTIONS")
        return new Response(null, {
          status: 204,
          headers: {
            ...CORS,
            "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
            "Access-Control-Max-Age": "86400",
          },
        });
      const at = ROUTES.filter((r) => r.path.test(path));
      if (!at.length) return error(404, `There's no ${url.pathname}. Every endpoint is in ${base}/v1/openapi.json.`);
      const method = request.method === "HEAD" ? "GET" : request.method;
      const route = at.find((r) => r.method === method);
      if (!route) return error(405, `${url.pathname} takes ${at.map((r) => r.method).join(" or ")}.`, { Allow: [...at.map((r) => r.method), "OPTIONS"].join(", ") });
      if (route.limited && limit && !limit(caller(request))) return tooMany();
      const charge = (n: number) => {
        for (let i = 0; i < n; i++) if (limit && !limit(caller(request))) return false;
        return true;
      };
      try {
        return await route.run({ request, url, base, asker: { src: sourceFor(), search: SEARCH, seats, ...(buildLimit ? { builds: () => buildLimit(caller(request)) } : {}) }, match: path.match(route.path)!, log, reviews, departures, caller: caller(request), outboundLimit, charge });
      } catch (e) {
        if (e instanceof URIError) return error(400, BAD_ESCAPE, NO_STORE);
        // never the path, query, body or token: only which route failed
        console.error(JSON.stringify({ route: `${route.method} ${route.path.source}`, failed: true }));
        return error(500, "Something went wrong on our side. Try again later.", NO_STORE);
      }
  }
  return {
    async fetch(request: Request): Promise<Response> {
      try {
        return await handle(request);
      } catch {
        console.error(JSON.stringify({ request: "failed before routing" }));
        return error(500, "Something went wrong on our side. Try again later.", NO_STORE);
      }
    },
  };
}

/** Every route's method, path and who it answers, for the access test (#469). */
export const ROUTE_ACCESS = ROUTES.map((r) => ({ method: r.method, path: r.path, access: r.access }));

// One reader per instance, so each data file is fetched and parsed once per 30 minutes rather than once per request.
let live: { root: string; src: DataSource } | null = null;
/** The site's data (or `dataUrl`'s), read with fetch and cached in memory. */
export function liveSource(dataUrl?: string): DataSource {
  const root = dataUrl || `${SITE_URL}/data`;
  if (live?.root !== root) live = { root, src: remoteSource(root, { userAgent: `illini-scheduler-api/${version}` }) };
  return live.src;
}
