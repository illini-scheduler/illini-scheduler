// The API as a Supabase Edge Function named `api` (docs/BACKEND.md). `npm run bundle` builds this file and everything
// it imports into one file, supabase/functions/api/bundle.js, which supabase/functions/api/index.ts serves. Supabase
// puts the function's name in front of every path (/api/v1/terms) and sets SUPABASE_URL to the project's address and
// the service key; POST /v1/reviews also needs the function secret REVIEWER_HASH_KEY (docs/BACKEND.md).
import { version } from "../../mcp/package.json";
import { trimTrailingSlashes } from "../../web/lib/format";
import { departureChecker } from "../../web/lib/departures";
import { seatChecker } from "../../web/lib/seats";
import { createApi, liveSource } from "./index";
import { memoryLimiter } from "./limit";
import { serviceKeyFrom, supabaseReviews } from "./reviews";
import { parseContributors } from "./team";
import { OUTBOUND_PER_MINUTE, outboundCap } from "./outbound";
import { BUILDS_PER_MINUTE } from "../../mcp/src/answers";

declare const Deno: { env: { get(name: string): string | undefined } } | undefined;
const env = (name: string) => (typeof Deno === "undefined" ? undefined : Deno.env.get(name));
const project = env("SUPABASE_URL");
const serviceKey = serviceKeyFrom(env("SUPABASE_SERVICE_ROLE_KEY"), env("SUPABASE_SECRET_KEYS"));
const hashKey = env("REVIEWER_HASH_KEY");
// the contributors' page (D149.2): both secrets, or the page answers 503
const contributorKey = env("CONTRIBUTOR_HASH_KEY");
const contributorList = parseContributors(env("CONTRIBUTORS"));
const contributors = contributorKey && contributorList ? { key: contributorKey, list: contributorList } : undefined;
// live reads across every instance, counted in the database (#467, D149.3); without the database, only per instance
const cap = project && serviceKey ? outboundCap(project, serviceKey) : undefined;

export default createApi(() => liveSource(env("DATA_URL")), {
  basePath: "/api",
  publicUrl: project ? `${trimTrailingSlashes(project)}/functions/v1/api` : undefined,
  limit: memoryLimiter(),
  // 10 reviews or reports an hour per address, on top of the database's 10 reviews a day per student
  reviews: project && serviceKey && hashKey ? { ...supabaseReviews(project, serviceKey), hashKey, limit: memoryLimiter(10, 3_600_000), decideLimit: memoryLimiter(30, 3_600_000), contributors } : undefined,
  // 10 live reads (seats, departures, check_seats) a minute per address (#467)
  outboundLimit: memoryLimiter(10, 60_000),
  // 6 schedule builds (POST /v1/schedules, build_schedules) a minute per address: each can search for a second (#472)
  buildLimit: memoryLimiter(BUILDS_PER_MINUTE, 60_000),
  // GET /v1/seats and check_seats: one course's Course Explorer page when asked, cached 2 minutes per instance (#410)
  seats: seatChecker({ allow: cap && (() => cap("course_explorer", OUTBOUND_PER_MINUTE.course_explorer)), userAgent: `illini-scheduler-api/${version} (one course's seats when a student asks; +https://github.com/illini-scheduler/illini-scheduler)` }),
  // GET /v1/departures: one MTD stop's next buses when a student asks, from MTD's public realtime feed (no key), read at most every 15 seconds (#97).
  // Only which step failed is logged, never a location.
  departures: departureChecker({
    allow: cap && (() => cap("mtd", OUTBOUND_PER_MINUTE.mtd)),
    userAgent: `illini-scheduler-api/${version} (one stop's next buses when a student asks; +https://github.com/illini-scheduler/illini-scheduler)`,
    report: (what) => console.error(JSON.stringify({ departures: what })),
  }),
});
