// The API as a Supabase Edge Function named `api` (docs/BACKEND.md). `npm run bundle` builds this file and everything
// it imports into one file, supabase/functions/api/bundle.js, which supabase/functions/api/index.ts serves. Supabase
// puts the function's name in front of every path (/api/v1/terms) and sets SUPABASE_URL to the project's address and
// the service key; POST /v1/reviews also needs the function secret REVIEWER_HASH_KEY, and refuses the slurs in the
// optional secret REVIEW_BLOCKED_WORDS (docs/BACKEND.md).
import { trimTrailingSlashes } from "../../web/lib/format";
import { parseBlockedWords } from "../../web/lib/reviews";
import { createApi, liveSource } from "./index";
import { memoryLimiter } from "./limit";
import { serviceKeyFrom, supabaseReviews } from "./reviews";

declare const Deno: { env: { get(name: string): string | undefined } } | undefined;
const env = (name: string) => (typeof Deno === "undefined" ? undefined : Deno.env.get(name));
const project = env("SUPABASE_URL");
const serviceKey = serviceKeyFrom(env("SUPABASE_SERVICE_ROLE_KEY"), env("SUPABASE_SECRET_KEYS"));
const hashKey = env("REVIEWER_HASH_KEY");
const blockedWords = parseBlockedWords(env("REVIEW_BLOCKED_WORDS"));

export default createApi(() => liveSource(env("DATA_URL")), {
  basePath: "/api",
  publicUrl: project ? `${trimTrailingSlashes(project)}/functions/v1/api` : undefined,
  limit: memoryLimiter(),
  // 10 reviews or reports an hour per address, on top of the database's 10 reviews a day per student
  reviews: project && serviceKey && hashKey ? { ...supabaseReviews(project, serviceKey), hashKey, blockedWords, limit: memoryLimiter(10, 3_600_000) } : undefined,
});
