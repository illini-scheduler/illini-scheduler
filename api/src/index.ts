// Illini Scheduler's public HTTP API (#157, #158): the MCP server's answers (mcp/src/answers.ts) over plain HTTP,
// reading the site's JSON from GitHub Pages. It needs no database. The handler only uses web standards (Request,
// Response, fetch), so it runs on Supabase Edge Functions (supabase.ts) and in Node for tests and `npm run dev`.
// POST /mcp is the MCP server itself over Streamable HTTP (#102), for AI apps that add a connector by URL. POST
// /mcp/moderate is the maintainers' own MCP server for reported reviews (#383), only with a moderator's token.
import { version } from "../../mcp/package.json";
import { trimTrailingSlashes } from "../../web/lib/format";
import * as answers from "../../mcp/src/answers";
import { handleMcp, toolsCalled } from "../../mcp/src/http";
import { handleModeration } from "../../mcp/src/moderate";
import { BUILD_ARGS, check, COURSE_OPTIONS, GENED_ARGS, jsonSchema, SEARCH_ARGS } from "../../mcp/src/schemas";
import { NotFound, remoteSource, SITE_URL, type DataSource } from "../../mcp/src/source";
import type { Course } from "../../web/lib/types";
import { openApi } from "./openapi";
import { fromQuery } from "./query";
import { REPORT_REASONS } from "../../web/lib/reviews";
import { checkReview, ILLINOIS, moderatorFor, reportReason, reviewerHash, type ReviewConfig, type Student } from "./reviews";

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
};

const SEARCH = "GET /v1/courses?q=";
const DOCS = "https://github.com/illini-scheduler/illini-scheduler/blob/main/docs/API.md#http-api";
const MAX_BODY = 20_000;

/**
 * A POST body's text, read up to MAX_BODY bytes whether or not the request says its length: a chunked body has no
 * Content-Length, and reading it whole would let one request use any amount of memory.
 */
async function readBody(request: Request): Promise<{ ok: true; text: string } | { ok: false; res: Response }> {
  const tooBig = { ok: false as const, res: error(413, `The request body is over ${MAX_BODY} bytes.`) };
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY) return tooBig;
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) {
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
  return a.ok ? json(a.value, 200, CACHE) : error(a.status, a.message);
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
};
type Route = { method: "GET" | "POST" | "DELETE"; path: RegExp; limited: boolean; run: (c: Ctx) => Response | Promise<Response> };

let query: { search: ReturnType<typeof jsonSchema>; course: ReturnType<typeof jsonSchema>; geneds: ReturnType<typeof jsonSchema> } | null = null;
const queryOf = () => (query ??= { search: jsonSchema(SEARCH_ARGS), course: jsonSchema(COURSE_OPTIONS), geneds: jsonSchema(GENED_ARGS) });

/**
 * Your data (#378, D105): the signed-in student and the keyed hash their rows are under, or the response that says
 * why not. The sign-in is kept, so one sign-in can look, delete and sign out; POST /v1/me/signout deletes it, and the
 * database deletes any older than two hours. Nothing about the student is logged, only which step failed.
 */
async function me(request: Request, reviews: ReviewConfig | undefined): Promise<{ who: Student; reviewer: string } | Response> {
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
  return { who, reviewer: await reviewerHash(reviews.hashKey, who.email) };
}
function meFailed(step: string): Response {
  console.error(JSON.stringify({ me: `${step} failed` }));
  return error(503, "Your data couldn't be reached right now. Try again later.");
}
const NO_STORE = { "Cache-Control": "no-store" };

const ROUTES: Route[] = [
  {
    method: "GET",
    path: /^\/$/,
    limited: false,
    run: ({ base }) =>
      json({
        name: "Illini Scheduler API",
        version,
        about: "Read-only answers over Illini Scheduler's public course data for UIUC: the same answers as the site and its MCP server. No key needed; 60 requests a minute per address.",
        openapi: `${base}/v1/openapi.json`,
        mcp: `${base}/mcp`,
        docs: DOCS,
        endpoints: ["GET /v1/terms", "GET /v1/courses?q=", "GET /v1/courses/{subject}/{number}", "GET /v1/geneds?gened=", "POST /v1/schedules", "POST /v1/reviews", "POST /v1/reviews/{id}/report", "GET /v1/me", "DELETE /v1/me", "DELETE /v1/me/reviews/{id}", "POST /v1/me/signout", "POST /mcp"],
        site: SITE_URL,
      }),
  },
  { method: "GET", path: /^\/health$/, limited: false, run: () => json({ status: "ok", version }, 200, { "Cache-Control": "no-store" }) },
  { method: "GET", path: /^\/v1\/openapi\.json$/, limited: false, run: ({ base }) => json(openApi(version, base), 200, CACHE) },
  { method: "GET", path: /^\/v1\/terms$/, limited: true, run: async ({ asker }) => reply(await answers.terms(asker)) },
  {
    method: "GET",
    path: /^\/v1\/courses$/,
    limited: true,
    run: ({ url, asker }) => checked(SEARCH_ARGS, fromQuery(url.searchParams, queryOf().search, { q: "query" }), (args) => answers.search(asker, args)),
  },
  {
    method: "GET",
    path: /^\/v1\/courses\/([^/]+)\/([^/]+)$/,
    limited: true,
    run: ({ url, asker, match }) =>
      checked(COURSE_OPTIONS, fromQuery(url.searchParams, queryOf().course), (args) =>
        answers.course(asker, { ...args, course: `${decodeURIComponent(match[1])} ${decodeURIComponent(match[2])}` }),
      ),
  },
  {
    method: "GET",
    path: /^\/v1\/geneds$/,
    limited: true,
    run: ({ url, asker }) => checked(GENED_ARGS, fromQuery(url.searchParams, queryOf().geneds), (args) => answers.geneds(asker, args)),
  },
  {
    method: "POST",
    path: /^\/v1\/schedules$/,
    limited: true,
    run: async ({ request, asker }) => {
      const body = await readBody(request);
      if (!body.ok) return body.res;
      const value = parse(body.text);
      if (value === undefined) return error(400, `The body must be JSON, like {"courses": ["CS 124", "MATH 231"], "no_classes_before": "9am"}. ${DOCS}`);
      return checked(BUILD_ARGS, value, (args) => answers.schedules(asker, args));
    },
  },
  {
    method: "POST",
    path: /^\/v1\/reviews$/,
    limited: true,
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
        saved = await reviews.store({ ...r, reviewer: await reviewerHash(reviews.hashKey, who.email) });
      } catch {
        return failed("store");
      }
      // the sign-in stays until the student signs out (POST /v1/me/signout) or for two hours at most (D105)
      if (saved === "duplicate") return error(409, `You already posted a review of ${r.subject} ${r.number} for that term.`);
      if (saved === "too_many") return error(429, "Too many reviews from you today. Try again tomorrow.");
      if (saved === "invalid") return error(400, "The review doesn't fit what the database takes. Check the tags and the comment's length.");
      return json({ status: "posted", message: "Posted. It shows once the course has 5 reviews." }, 201, { "Cache-Control": "no-store" });
    },
  },
  {
    method: "POST",
    path: /^\/v1\/reviews\/([0-9a-f-]{36})\/report$/,
    limited: true,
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
        out = await reviews.report(match[1], reason, await reviewerHash(reviews.hashKey, who.email));
      } catch {
        return failed("report");
      }
      if (out === "not_found") return error(404, "There's no such review, or it's already hidden.");
      return json({ status: out }, 200, { "Cache-Control": "no-store" });
    },
  },
  {
    method: "GET",
    path: /^\/v1\/me$/,
    limited: true,
    run: async ({ request, reviews }) => {
      const m = await me(request, reviews);
      if (m instanceof Response) return m;
      let rows;
      try {
        rows = await reviews!.mine(m.reviewer);
      } catch {
        return meFailed("read");
      }
      return json(
        {
          email: m.who.email,
          reviewer: m.reviewer,
          reviews: rows.reviews,
          reports: rows.reports,
          deletions: rows.deletions,
          columns: rows.columns,
          note: "Every row the database holds under your reviewer ID, as stored. The reviewer ID is a keyed hash of your address; the address itself isn't stored, and course_reviews never shows the reviewer.",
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
    run: async ({ request, reviews }) => {
      const m = await me(request, reviews);
      if (m instanceof Response) return m;
      try {
        return json({ deleted: await reviews!.deleteMine(m.reviewer, null) }, 200, NO_STORE);
      } catch {
        return meFailed("delete");
      }
    },
  },
  {
    method: "DELETE",
    path: /^\/v1\/me\/reviews\/([0-9a-f-]{36})$/,
    limited: true,
    run: async ({ request, reviews, match }) => {
      const m = await me(request, reviews);
      if (m instanceof Response) return m;
      let n;
      try {
        n = await reviews!.deleteMine(m.reviewer, match[1]);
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
    method: "POST",
    path: /^\/mcp$/,
    limited: true,
    run: async ({ request, asker, log }) => {
      const body = await readBody(request);
      if (!body.ok) return body.res;
      const value = parse(body.text);
      for (const tool of toolsCalled(value)) log({ mcp_tool: tool });
      // the body has been read: the transport gets it parsed, or as text again so it answers bad JSON its own way
      const res =
        value === undefined
          ? await handleMcp(new Request(request.url, { method: request.method, headers: request.headers, body: body.text }), asker.src, version)
          : await handleMcp(request, asker.src, version, value);
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
      return new Response(res.body, { status: res.status, headers });
    },
  },
  {
    method: "POST",
    path: /^\/mcp\/moderate$/,
    limited: true,
    run: async ({ request, log, reviews }) => {
      if (!reviews?.moderation) return error(503, "Moderation isn't set up on this server.", NO_STORE);
      // the token, not the address, says who decides; without one of MODERATOR_TOKENS nothing is read
      const moderator = moderatorFor(request.headers.get("Authorization"), reviews.moderators);
      if (!moderator) return error(401, "This endpoint is for Illini Scheduler's maintainers: send your moderator token as Authorization: Bearer.", { ...NO_STORE, "WWW-Authenticate": "Bearer" });
      const body = await readBody(request);
      if (!body.ok) return body.res;
      const value = parse(body.text);
      // which tool, never the arguments: a decision's reason and the reviews stay out of the logs
      for (const tool of toolsCalled(value)) log({ mcp_tool: `moderate/${tool}` });
      const res =
        value === undefined
          ? await handleModeration(new Request(request.url, { method: request.method, headers: request.headers, body: body.text }), reviews.moderation, moderator, version)
          : await handleModeration(request, reviews.moderation, moderator, version, value);
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries({ ...CORS, ...NO_STORE })) headers.set(k, v);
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
export function createApi(sourceFor: () => DataSource, { basePath = "", publicUrl, limit, log = (e) => console.log(JSON.stringify(e)), reviews }: ApiOptions = {}) {
  return {
    async fetch(request: Request): Promise<Response> {
      const url = new URL(request.url);
      let path = trimTrailingSlashes(url.pathname, 1);
      if (basePath && (path === basePath || path.startsWith(`${basePath}/`))) path = path.slice(basePath.length) || "/";
      const base = trimTrailingSlashes(publicUrl ?? `${url.origin}${basePath}`);
      if (request.method === "OPTIONS")
        return new Response(null, {
          status: 204,
          headers: {
            ...CORS,
            "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
            "Access-Control-Max-Age": "86400",
          },
        });
      const at = ROUTES.filter((r) => r.path.test(path));
      if (!at.length) return error(404, `There's no ${url.pathname}. Every endpoint is in ${base}/v1/openapi.json.`);
      const method = request.method === "HEAD" ? "GET" : request.method;
      const route = at.find((r) => r.method === method);
      if (!route) return error(405, `${url.pathname} takes ${at.map((r) => r.method).join(" or ")}.`, { Allow: [...at.map((r) => r.method), "OPTIONS"].join(", ") });
      if (route.limited && limit && !limit(caller(request)))
        return error(429, "Too many requests: each address gets 60 a minute. Wait a minute, or download the JSON files for bulk use (docs/API.md).", { "Retry-After": "60" });
      return route.run({ request, url, base, asker: { src: sourceFor(), search: SEARCH }, match: path.match(route.path)!, log, reviews });
    },
  };
}

// One reader per instance, so each data file is fetched and parsed once per 30 minutes rather than once per request.
let live: { root: string; src: DataSource } | null = null;
/** The site's data (or `dataUrl`'s), read with fetch and cached in memory. */
export function liveSource(dataUrl?: string): DataSource {
  const root = dataUrl || `${SITE_URL}/data`;
  if (live?.root !== root) live = { root, src: remoteSource(root, { userAgent: `illini-scheduler-api/${version}` }) };
  return live.src;
}
