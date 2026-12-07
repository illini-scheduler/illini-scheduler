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

declare const Deno: { env: { get(name: string): string | undefined } } | undefined;
const env = (name: string) => (typeof Deno === "undefined" ? undefined : Deno.env.get(name));
const project = env("SUPABASE_URL");
const serviceKey = serviceKeyFrom(env("SUPABASE_SERVICE_ROLE_KEY"), env("SUPABASE_SECRET_KEYS"));
const hashKey = env("REVIEWER_HASH_KEY");
const mtdKey = env("MTD_API_KEY");
const mtdHourly = Number(env("MTD_CALLS_PER_HOUR")); // optional: MTD's limit for the key, less a few spare; NaN uses the default

export default createApi(() => liveSource(env("DATA_URL")), {
  basePath: "/api",
  publicUrl: project ? `${trimTrailingSlashes(project)}/functions/v1/api` : undefined,
  limit: memoryLimiter(),
  // 10 reviews or reports an hour per address, on top of the database's 10 reviews a day per student
  reviews: project && serviceKey && hashKey ? { ...supabaseReviews(project, serviceKey), hashKey, limit: memoryLimiter(10, 3_600_000) } : undefined,
  // GET /v1/seats and check_seats: one course's Course Explorer page when asked, cached 2 minutes per instance (#410)
  seats: seatChecker({ userAgent: `illini-scheduler-api/${version} (one course's seats when a student asks; +https://github.com/illini-scheduler/illini-scheduler)` }),
  // GET /v1/departures: one MTD stop's next buses when a student asks, cached 2 minutes per stop and under the key's 100 calls an hour (#97). Off without the secret MTD_API_KEY.
  // Only which MTD call failed is logged, never a location or the key.
  departures: mtdKey
    ? departureChecker({
        key: mtdKey,
        callsPerHour: Number.isInteger(mtdHourly) && mtdHourly > 0 ? mtdHourly : undefined,
        userAgent: `illini-scheduler-api/${version} (one stop's next buses when a student asks; +https://github.com/illini-scheduler/illini-scheduler)`,
        report: (what) => console.error(JSON.stringify({ departures: `${what}` })),
      })
    : undefined,
});
