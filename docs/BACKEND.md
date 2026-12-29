# The backend

Illini Scheduler is a static site on GitHub Pages. What has to run on a server lives in [`api/`](../api/) and is
deployed as a Supabase Edge Function (#150): the public HTTP API (#157, #158), documented in
[API.md](API.md#http-api); the MCP server itself at `/mcp`, so AI apps can add Illini Scheduler by URL (#102); and
student reviews, the only student data kept on a server (#132, #318). The project doesn't use Cloudflare (#245).

**Status:** live at https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api since 2026-11-30, on the project
account's Supabase project (#346, D94). It first ran on 2026-11-29 on a maintainer's own project (#247). That first
deploy was run by hand with the Supabase CLI; `api.yml` deploys every later change once the repository has the Actions settings under
[The Supabase project](#the-supabase-project). Until then, a maintainer in the project redeploys with the commands
under Deploying.

| Endpoint | What it answers |
| --- | --- |
| `GET /health` | `{"status": "ok", "version": ...}`, for the deploy check |
| `GET /v1/openapi.json` | The OpenAPI description of every endpoint |
| `GET /v1/terms` | The current, next and open terms and when the data was built (MCP `term_info`) |
| `GET /v1/courses?q=` | Course search (MCP `search_courses`) |
| `GET /v1/courses/{subject}/{number}` | One course and its sections (MCP `get_course`) |
| `GET /v1/geneds` | The gen-ed finder (MCP `find_geneds`) |
| `POST /v1/schedules` | The schedule builder, up to 10 courses (MCP `build_schedules`) |
| `GET /v1/seats/{term}/{subject}/{number}` | One course's seats, read from its Course Explorer page when asked, cached 2 minutes (MCP `check_seats`, #410) |
| `POST /v1/reviews` | A course review from the Reviews page, with a Google sign-in at @illinois.edu (#132) |
| `POST /v1/reviews/{id}/report` | Report a review; three reports of a personal attack or a named person hide it |
| `GET /v1/reviews/waiting` | How many reviews have a report nobody has checked: only the number (#476) |
| `POST /mcp` | The MCP server over Streamable HTTP |

Arguments and answers: [API.md](API.md#http-api) and `/v1/openapi.json`.

**Course data comes from no database.** The API reads the site's public JSON from GitHub Pages, which is rebuilt every
night, and answers with the MCP server's code: `mcp/src/schemas.ts` has the arguments and `mcp/src/answers.ts` the
answers. So the API, the MCP server and the site agree, and `api/test/api.test.ts` asks each endpoint and the
matching MCP tool the same question. The one exception is `GET /v1/seats/...`, which also reads one course's public
Course Explorer page when it's called (`web/lib/seats.ts`, D115): each instance keeps the answer in memory for 2
minutes and answers 503 when Course Explorer is busy. Only reviews touch the database: `POST /v1/reviews` saves one through the database
function `post_review`, and reports and Your data read and delete through it too (below). The database is also for what students may write later: accounts (#151).

## The code

- `api/src/index.ts`: the routes, as one `fetch(request)` handler that only uses web standards (Request, Response,
  fetch), so it runs on Supabase (Deno) and in Node for the tests.
- `api/src/supabase.ts`: the Edge Function. Supabase puts the function's name in front of every path (`/api/v1/terms`)
  and sets `SUPABASE_URL`; `DATA_URL` (a function secret) points it at another copy of the data.
- `mcp/src/http.ts`: the MCP server over Streamable HTTP, served at `POST /mcp`. It's stateless: every request gets
  its own server, so nothing is kept between requests. Each tool call is logged as `{"mcp_tool": "<name>"}` to count
  use; the arguments, which are the questions people ask, are never logged.
- `api/src/limit.ts`: 60 requests a minute per address, counted in each running instance's memory. Instances count
  separately, so it stops a script in a loop, not a determined caller. The address is `CF-Connecting-IP`, which the
  Supabase platform sets on every request ([Supabase docs](https://supabase.com/docs/guides/api/query-plans), read
  2026-11-29), else `X-Real-IP`. `X-Forwarded-For` isn't used: its first entry is whatever the caller sent (#275).
  When 10,000 addresses are counted, expired ones go first, then the half with the fewest requests, so a flood of new
  addresses can't reset the count of one that's calling a lot.
- POST bodies (`/v1/schedules`, `/v1/reviews`, `/mcp`) are read up to 20,000 bytes and answered 413 past that, whether or not the
  request says its length (#275). The MCP transport gets the body already parsed, so it's read once.
- `api/src/reviews.ts`: `POST /v1/reviews` (#132, D100). It checks the body with `postProblems` from
  `web/lib/reviews.ts`, the same check the form makes, and that the course and the professor are in the site's data.
  It reads the student from their sign-in token (`GET /auth/v1/user`), accepts only a confirmed `@illinois.edu`
  address, stores an HMAC-SHA256 of it keyed with `REVIEWER_HASH_KEY` through `public.post_review`, then deletes the
  sign-in (`DELETE /auth/v1/admin/users/{id}`), so the address isn't kept in Supabase Auth. `POST
  /v1/reviews/{id}/report` calls `public.report_review`. Both use the service key Supabase gives every Edge Function
  (`SUPABASE_SERVICE_ROLE_KEY`, else the default key in `SUPABASE_SECRET_KEYS`). 10 posts or reports an hour per
  address are counted in memory; the database allows 10 reviews a day per student. A failure logs only which step
  failed, never the review or the address.
- `npm run bundle` builds all of it, zod and `web/lib` included, into one file with no imports,
  `supabase/functions/api/bundle.js` (git ignores it). `supabase/functions/api/index.ts` serves that file, and
  `supabase/config.toml` makes the function public (`verify_jwt = false`).

## Running it

```sh
(cd mcp && npm ci)   # the API bundles mcp/src, which uses mcp's zod
cd api && npm ci
npm test             # Vitest on the MCP server's saved data (mcp/test/fixtures)
npm run dev          # the bundled function on http://localhost:8787/api/, reading the live site's data
```

Then try `http://localhost:8787/api/v1/courses?q=cs%20124` or `http://localhost:8787/api/v1/openapi.json`.
`DATA_URL=<url> npm run dev` reads another copy, such as a local `make data` export served over HTTP. `npm run dev`
runs the bundle in Node, so it needs neither Docker nor the Supabase CLI.

## Deploying

`.github/workflows/api.yml` runs the tests, bundles the function and loads the bundle on every pull request that
touches `api/`, `supabase/`, `mcp/src/` or `web/lib/`. On `main` it also deploys with
`supabase functions deploy api --no-verify-jwt`, then checks that `/health` and `/v1/terms` answer.

By hand, from a clone linked to the project (below), with the same checks after:

```sh
(cd mcp && npm ci) && (cd api && npm ci && npm run bundle && npm run smoke)
npx supabase functions deploy api --remote=gdohyixadwipbmeennlt --no-verify-jwt
```

## The Supabase project

One free-plan project holds the API and, later, the database and sign-in (#149, #310):

| | |
| --- | --- |
| Reference | `gdohyixadwipbmeennlt` |
| Project URL | https://gdohyixadwipbmeennlt.supabase.co |
| API | https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api, for example `.../functions/v1/api/v1/terms` |
| Dashboard | https://supabase.com/dashboard/project/gdohyixadwipbmeennlt |

Who owns it is in DECISIONS.md (D85, D94), and where each key lives is under [Secrets](#secrets). The project URL and the
publishable key are public by design; the service-role key, the database password and access tokens never go in the
repository.

To work with it from a clone (the CLI keeps its state in `supabase/.temp/`, which git ignores):

```sh
npx supabase login                                      # opens the browser once
npx supabase link --project-ref gdohyixadwipbmeennlt
```

The deploy job needs, once, from an admin of the repository (Settings, Secrets and variables, Actions):

1. The Actions secret `SUPABASE_ACCESS_TOKEN`: a personal access token of the project account, which owns the project
   (Supabase dashboard, Account, Access Tokens), and `SUPABASE_DB_PASSWORD`, the database password, for migrations.
   An admin sets both with `gh secret set NAME` and pastes the value at the prompt; never in an issue or a chat.
2. The Actions variable `SUPABASE_PROJECT_REF` = `gdohyixadwipbmeennlt`. The deploy job is skipped until it's set.

The deploy job also makes sure the function secret `REVIEWER_HASH_KEY` exists, and sets it to 32 random bytes from
`openssl rand -hex 32` the first time. The value is never printed and never in the repository. Who can read it: the
Supabase project's owners and admins (Project Settings, Edge Functions, Secrets, or `supabase secrets list`, which
shows only a digest), and the API at run time. GitHub Actions only sets it once and never reads it back. With the
database and the key together, someone could hash a guessed address and find that student's rows (#531), so keep
the list of project admins short.

**Rotating it** (only if it may have leaked): `supabase secrets set REVIEWER_HASH_KEY=$(openssl rand -hex 32)
--project-ref gdohyixadwipbmeennlt`, then post an incident (docs/STATUS.md). Every existing review, report and saved
plan stays and still shows, but is no longer tied to anyone: students can't see or delete them on Your data, their
saved plans start empty, and they could review a course and term again. So say in the incident that students should
first download Your data and delete what they want gone, and give them a day before rotating.

## Secrets

Every secret the project uses, and where it lives (#333, D146). `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD`
come from the shared project account (#346), not a maintainer's own, so they keep working when someone
leaves. Only a repository admin can add or replace the GitHub ones, with `gh secret set NAME` (add `--env NAME` for an
environment) and the value pasted at the prompt, never in an issue or a chat.

| Secret | Where | What it is | Read by |
| --- | --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Actions secret | A personal access token of the project account | `api.yml`'s `deploy` job, `database.yml`, `backup.yml` |
| `SUPABASE_DB_PASSWORD` | Actions secret | The database password of `gdohyixadwipbmeennlt` | `database.yml`, `backup.yml` |
| `BACKUP_DEPLOY_KEY` | `backup` environment, `main` only | The write deploy key titled `backup.yml` of illini-scheduler/backups, and of nothing else (D182) | `backup.yml`'s `backup` job |
| Backup private key | Not on GitHub: kept by maintainers, see [Backups](#backups) | Opens the backups. `.github/backup-cert.pem` is its public half, which can only lock them | People, to restore |
| `STATUS_DEPLOY_KEY` | `status` environment, `main` only | The write deploy key titled `status.yml` (D140) | `status.yml`'s `publish` job |
| `RELEASE_DEPLOY_KEY` | `release` environment, `main` only | The write deploy key titled `release.yml` (D145) | `release.yml`'s `tag` job |
| `SITE_DATA_DEPLOY_KEY` | illini-scheduler/data, `site-data` environment, `main` only | That repository's write deploy key titled `nightly.yml` (D147) | Its `nightly.yml`'s `publish` job |
| `REVIEWER_HASH_KEY` | Supabase function secret | 32 random bytes, made once by `api.yml` (above) | The API |
| `github_actions_token` | Supabase Vault | A fine-grained GitHub token, Actions: read and write ([Starting the nightly runs](#starting-the-nightly-runs)) | The pg_cron jobs |
| Google and Microsoft client secrets | Supabase Auth, Sign In / Providers | From Google Cloud and Azure ([Google](#google-sign-in-set-up-once), [Microsoft](#microsoft-sign-in-set-up-once-390)) | Sign-in for reviews |

No job that holds one of these runs `npm ci`, `npm install`, `npx` or `pip install`, whose packages' install scripts
could read or misuse it (#476, D151.5): `api.yml`'s `deploy` job takes the test job's bundle, `release.yml`'s `npm`
and `release` jobs take the `pack` job's tarballs, and `review-checks.yml` reads `GET /v1/reviews/waiting` with no
secret. `tools/test_rulesets.py` fails when a job does.

**npm needs no secret.** `release.yml`'s `npm` job publishes with npm trusted publishing (set up on 2026-12-09): on
npmjs.com, the `illini-scheduler-mcp` package's Settings, Trusted Publisher, is GitHub Actions, organization
`illini-scheduler`, repository `illini-scheduler`, workflow `release.yml`, no environment. Renaming the workflow file
breaks publishing until that setting matches. 0.25.1 was the first version published this way; the old `NPM_TOKEN`
secret was deleted and the token revoked on 2026-12-09.

`SUPABASE_PROJECT_REF` is an Actions variable, not a secret. There are no organization secrets: no secret is needed by
more than one repository, and illini-scheduler/data has only `SITE_DATA_DEPLOY_KEY` (2026-12-08). A secret two repositories need
becomes an organization secret limited to those repositories.


## Limits

Supabase's free plan gives an Edge Function at most 2 s of CPU, 256 MB of memory and 150 s of wall-clock time per
request ([Edge Functions limits](https://supabase.com/docs/guides/functions/limits), read on 2026-11-25). Requests
that wait on the network, like reading the data, don't use CPU.

Measured on the 2026-11-25 data, once the files are in memory:

| Endpoint | CPU, typical |
| --- | --- |
| `/health`, `/v1/openapi.json` | under 1 ms |
| `/v1/terms`, `/v1/courses/{subject}/{number}` | 3 to 6 ms |
| `/v1/seats/{term}/{subject}/{number}` | a few ms to parse the page; up to 8 s waiting on Course Explorer, which uses no CPU |
| `/v1/geneds` | about 13 ms |
| `/v1/courses?q=` | 30 to 50 ms |
| `POST /v1/schedules`, 5 courses | about 500 ms; at most about 1.2 s with 10 (below) |

The first request in a new instance also parses the files it reads (`search.json` alone takes about 14 ms). A
schedule build searches for at most 1 second (`BUILD_BUDGET_MS` in `mcp/src/tools.ts`) and each "which lock rules
everything out" retry for 0.1 s, then answers with the best schedules found and a warning naming what to tighten
(#472). Each address gets 6 builds a minute (`BUILDS_PER_MINUTE`, answered with 429), and the same courses and rules
are answered from memory for 10 minutes. `locked_crns` takes up to 20 CRNs, `blocked_times` 30 and `days_off` 7.

## The database

The schema is in `supabase/migrations/`, one SQL file per change, applied in name order and never edited in the
dashboard (#149, #311). Students write two things to it: reviews (#132) and, while signed in, their saved plans and
settings (#151):

- An event trigger, `rls_auto_enable`, turns on row-level security for every table created in `public`, so a new
  table answers nothing to the public key until a migration adds its policies.
- `keepalive()` returns the time and reads no table. `review-checks.yml`'s keepalive job calls it so the free project doesn't pause (#312).
- `private.reviews` and `private.review_reports` (#318): anonymous course reviews, with the Reviews page's questions
  (`web/lib/reviews.ts`) and the same limits as check constraints, and reports for moderation (#134). The schema
  `private` isn't served by the REST API and the public key can't use it; only the service role reads or writes it.
  Since #531 (D171) every row has its own keyed hashes (HMAC-SHA256 keyed with the function secret
  `REVIEWER_HASH_KEY`, 32 random bytes, set on the project), never the address, and no two of a student's rows share
  one. A review's `reviewer` hashes `review:`, the address, the course and the term, so a student gets one review per
  course and term (D86.2, D100); a report's `reporter` hashes `report:`, the address and the review. `owner`, on
  reviews, reports and deletion notes, is one of the student's 300 numbered slots (`owner:`, the address and a
  number): Your data and My reviews find a student's rows by them (`public.mine`, `public.delete_mine`). The 10 reviews
  and 10 reports a day are counted in `private.daily_counts` under `day:`, the address and the date, and
  `private.forget_old_counts` empties the day's rows hourly once the day is over. Rows from before #531 have `owner`
  null and the old hash of the address alone; the API still finds them by it, and rehashes them
  (`public.adopt_mine`) the first time the student opens Your data or My reviews. `professor` is the course-file key of the professor the student picked, or null. `ta` is true when they took it with a
  teaching assistant instead (D137); `professor` is then null.
- `public.post_review(review jsonb)` saves one review as approved and answers `posted`, `duplicate`, `too_many` (10 in
  a day from one student), `full` (all 300 slots taken) or `invalid`. `public.report_review_by(review_id, reason,
  reporter, today, owners, legacy)` records a report and hides the review at the third report of harm (D149.4). Only the service role may call them, so only the API writes.
- `public.course_reviews` and `public.course_review_summaries`: what anyone can read, at
  `https://gdohyixadwipbmeennlt.supabase.co/rest/v1/course_reviews` with the publishable key. Approved reviews only,
  without the reviewer, the status, the grade or when it was posted, and `id` is random. Since D101 every approved
  review shows, with its term and professor. `public.course_review_grades` counts the grades reviews gave by letter,
  for a course (`professor` null) and each professor in it, only once 5 approved reviews give one (D134.2). The Reviews page and course pages read `course_reviews` with the publishable key
  (`web/lib/backend.ts`), and the gen-ed finder reads every row of `course_review_summaries` once a visit for its
  Student reviews column (#133).
- `private.saved_data` (#153, D154): one row per account, `account` (an HMAC-SHA256 of `account:` and the address,
  keyed with `REVIEWER_HASH_KEY`, so it can't be matched to `reviewer`), `packed` (the gzip of a JSON object of browser
  storage key to the string the browser keeps, only the keys in `SYNC_KEYS` in `web/lib/saved.ts`, at most 50,000
  bytes, D154.6), `data` (the same uncompressed, only for rows saved before 2026-12-11, until their next save) and
  `updated_at`. `public.my_saved(who)`, `public.save_packed(who, packed)` and `public.delete_saved(who)` read, replace
  and delete it; only the service role runs them, through `GET`, `PUT` and `DELETE /v1/me/saved`. The API unpacks every
  upload (at most 500,000 bytes unpacked) to check its keys before saving. At 50 KB each, 10,000 full accounts take
  500 MB, the free plan's database; most take a few KB. 30 saves a minute per account, counted in the row, and the
  daily pg_cron job `forget-unused-saved` deletes any account nobody has read or saved for 365 days (D154.7). To see the
  total:
  `select count(*), pg_size_pretty(sum(octet_length(packed))) from private.saved_data;`.

### Google sign-in (set up once)

Posting needs Supabase Auth's Google provider. Until it's on, the form keeps reviews in the browser and says posting
opens soon (it reads `GET /auth/v1/settings`).

1. In Google Cloud (console.cloud.google.com), create a project, then APIs and Services: set up the OAuth consent
   screen (External, app name Illini Scheduler, scopes `email` and `openid`) and publish it; then Credentials, Create
   credentials, OAuth client ID, Web application, with the authorized redirect URI
   `https://gdohyixadwipbmeennlt.supabase.co/auth/v1/callback`.
2. In the Supabase dashboard, Authentication, Sign In / Providers, Google: turn it on and paste the client ID and secret.
3. Authentication, URL Configuration: add `https://illini-scheduler.github.io/illini-scheduler/reviews/**`,
   `https://illini-scheduler.github.io/illini-scheduler/your-data/**` (#379),
   `https://illini-scheduler.github.io/illini-scheduler/course/**` (reporting from a course page, #383) and
   `https://illini-scheduler.github.io/illini-scheduler/sign-in/**` (the sign-in page, #390) to the redirect URLs (and `http://localhost:3000/**` for `make dev`).

### Microsoft sign-in (set up once, #390)

The sign-in page shows "Continue with Microsoft" as soon as Supabase's Azure provider is on (D108). Illinois accounts
are Microsoft 365 accounts, so students can use the same @illinois.edu address as with Google and get the same reviews.

1. Sign in to the Azure portal (portal.azure.com) with an account the project controls, not an @illinois.edu one:
   the university's directory decides who may register apps in it. Microsoft Entra ID, App registrations, New
   registration: name Illini Scheduler; supported account types "Accounts in any organizational directory
   (multitenant)"; redirect URI, Web, `https://gdohyixadwipbmeennlt.supabase.co/auth/v1/callback`.
2. Certificates and secrets, New client secret. Copy its Value (shown once) and write down when it expires (24
   months at most): sign-in with Microsoft stops working that day unless a new secret is pasted into Supabase.
3. Token configuration, Add optional claim, ID: `email` and `xms_edov`. Supabase needs to know the address is
   verified, and `xms_edov` says so.
4. In the Supabase dashboard, Authentication, Sign In / Providers, Azure: turn it on and paste the Application
   (client) ID and the secret's Value. Azure Tenant URL:
   `https://login.microsoftonline.com/44467e6f-462c-4ea2-823f-7800de5434e3`, the university's own directory, so
   only Illinois accounts can sign in. Not `common` or `organizations`: anyone can make a Microsoft directory and give
   an account an @illinois.edu address there. The API refuses a Microsoft sign-in from any other directory anyway
   (`fromIllinoisTenant`, D108.4).
5. Try it from `/sign-in/` with an @illinois.edu account. If Microsoft says the app needs an administrator's approval,
   the university's directory doesn't let students consent to new apps themselves: ask Technology Services
   (help.illinois.edu) to approve "Illini Scheduler" for the `openid`, `email` and `profile` permissions. Until then,
   turn the provider off again so students only see Google.

### Moderating reviews

Reviews show as soon as they're posted, with curse words and slurs starred out (D106.3). Reporting needs the same
Illinois sign-in. The site has had no Report button since 0.31.0 (Ask for removal opens an email), so reports come only
through `POST /v1/reviews/{id}/report`. Every reported review waits in a queue until a maintainer
decides (#383, D107), and so does every review that had a slur starred out (a report from the site itself, with no
reporter). Reports from three different students (counted by the keyed hash of each address,
`review_reports.reporter`) that it's a "Personal attack" or "Names a student or TA" also hide it at once
(`status = 'hidden'`, `status_reason = 'Hidden after 3 reports of harm'`); "Spam or fake" and "Not about this course"
only queue it, so three accounts can't take down a fair review (#468, D149.4). A student may report 10 reviews a day;
`report_review` answers `too_many` after that and the API answers 429.

**Who and how often.** Every contributor with access to the Supabase project checks reports. The target is every
report checked within 2 days. `review-checks.yml` keeps one issue, "Reviews waiting for a check: N", open while any
wait (it holds only the number) and closes it when none do. Whoever sees it first takes the queue.

**Deciding**, on the contributors' page, as a maintainer or the owner (#458): each review in the Reviews card has a
reason box and Approve, Hide and Delete buttons (Delete asks to confirm). The page sends
`POST /v1/team/reviews/{id}/decision`, which calls `public.decide_review` with your handle from `CONTRIBUTORS` as the
moderator, never your address; 30 decisions an hour per address. Each item says how long it has waited, its reports
and their reasons, and warns when 2 or more reports came within an hour (mass reporting, #468). The last 50 decisions
(`public.recent_decisions`, no comment or hash) show under the queue.

If the page can't decide, use the dashboard's SQL editor, as the project's owner. Put your own name (letters, digits,
`-` or `_`) as the last argument, so the decision is kept under it:

```sql
-- the queue: reviews with a report nobody has checked, oldest first (no hashes)
select * from public.reported_reviews();
select public.unchecked_report_count();

-- record a decision: 'approve' shows it again, 'hide' hides it with the reason, 'delete' deletes it
select public.decide_review('6f1b8a52-58c4-4a07-9f43-1b0d5b8a2d11', 'approve', 'Criticism of the course', 'ishaan');

-- every decision, newest first
select * from private.review_decisions order by decided_at desc limit 20;
```

To delete a review a student asks about, find it by course, term and what it said, and `delete` it. Only the keyed
hash links a review to an address.

**Syllabus facts** (#529, DECISIONS D162). A review can carry `syllabus` (answers only, never a file or text), kept in
`private.reviews.syllabus` and checked by `private.syllabus_ok` (the same shapes as `syllabusProblems` in
`web/lib/syllabus.ts`). New facts without a link show at once while `private.syllabus_setting.auto` is true or unset
(#563, D185; the `auto_approve_facts` trigger). On manual, new facts are `waiting` in `facts_status`; `public.post_review` approves them, and every waiting
set that matches, once another approved review of the same course, term and professor gives weights within 2 points
(`private.weights_match`). A set with a link always waits. `public.course_reviews` shows `syllabus` only when approved.
The contributors page's Syllabus facts card lists `public.waiting_syllabus_facts()` (oldest first, no hash) with
Approve and Reject, and `public.shown_syllabus_facts()` (the last 100) with Remove, which rejects them; it sends `POST /v1/team/reviews/{id}/facts`, which calls `public.decide_syllabus` and keeps the
decision in `review_decisions` as `approve_facts` or `reject_facts`. Rejecting hides only the facts. The card's Automatic
and Manual buttons send `POST /v1/team/syllabus-mode`, which calls `public.set_syllabus_auto` and keeps who changed it
and when. Facts already waiting stay waiting. From the SQL editor:

```sql
select * from public.waiting_syllabus_facts();
select public.set_syllabus_auto(false, 'ishaan'); -- manual; true is automatic
select public.decide_syllabus('6f1b8a52-58c4-4a07-9f43-1b0d5b8a2d11', 'reject', 'Weights made up', 'ishaan');
```

**Emailed requests** (#394). Every review has an "Ask for removal" link to the project address,
`illinischeduler@gmail.com` (`CONTACT_EMAIL` in `web/lib/contact.ts`), with `Removal request: review <id>` as the
subject; the terms page gives the same address. The contributors who check reports read the mailbox, with the same
target: every email answered within 2 days. Find the review by the id in the subject (`select * from
course_reviews where id = '<id>'`), or by course, term and what it said, and decide it by the posting rules with
`public.decide_review`, as for a report. Never say who wrote a review (the database can't tell you either), and never
copy a request or the sender's address into a public issue.

**Corrections** (#283). The privacy, terms and data sources pages give the same address. A wrong Rate My Professors
match is fixed within a week: add a dated row to `data/name_overrides.csv` in illini-scheduler/data so the next
build keeps it fixed (D3.3). Anything shown that isn't from a public source is removed or hidden; a mistake in a
public source is corrected at the source first (terms page, Corrections and removals).

### Your data and sign-ins

A signed-in student reads their own rows with `GET /v1/me` and deletes them with `DELETE /v1/me` or
`DELETE /v1/me/reviews/{id}` (#378, D105), through `public.my_rows(who)` and `public.delete_my_rows(who, one)`, which
only the service role runs. Those keep the sign-in until `POST /v1/me/signout`. The pg_cron job `forget-old-sign-ins`
runs `private.forget_old_sign_ins()` at 17 past each hour and deletes every Supabase Auth user whose last sign-in is
over two hours old. To check it ran: `select * from cron.job_run_details order by start_time desc limit 5;`.
Deleting a sign-in leaves `private.saved_data` alone: the account's plans come back at the next sign-in. `DELETE
/v1/me` deletes them too, and Your data's "Delete everything" then signs out.

`.github/workflows/database.yml` applies every migration to a fresh local database and runs the pgTAP tests in
`supabase/tests/database/` on each pull request that touches them. On `main` it runs `supabase db push` to the project,
once the repository has the Actions settings under Deploying (and the secret `SUPABASE_DB_PASSWORD` if the CLI asks
for the database password).

To add a migration and test it locally (needs Docker):

```sh
npx supabase migration new <what_it_does>   # writes supabase/migrations/<timestamp>_<what_it_does>.sql
npx supabase db start                       # a local database with every migration applied
npx supabase test db                        # the pgTAP tests
npx supabase db stop
```

### Deleting for a student

A student who can't sign in, or would rather not, asks at `illinischeduler@gmail.com` (#380). The Your data page
(`/your-data/`) gives a signed-in student a link that fills in `Deletion request: reviews <keys>` as the subject (each
review's own `reviewer` hash, shown only on that page), and the privacy and terms pages say the same. The target is the one for
removal requests: every email answered within 2 days. Never copy a request, an ID or the sender's address into a
public issue.

**With review keys** (64 hex characters each). A key is a review's `reviewer`, which only comes from signing in to
Your data, so having it is enough to act on. Never act on a review's public id alone: `course_reviews` shows it to
everyone. Since #531 nothing ties a student's reviews together without their sign-in, so delete each one named. In the
SQL editor, as the project's owner:

```sql
-- delete the review with this key; answers deleted, or not_found
select public.decide_review((select public_id from private.reviews where reviewer = '<64 hex>'), 'delete',
  'Deletion request by email', '<your netid>');
```

`decide_review` with `delete` leaves a note in `private.review_deletions` (course, term and the review's hash, never
what it said) that stops the same course and term being posted again by that student, as for a hidden review. Saved
plans are under the account ID, which Your data also shows: `select public.delete_saved('<account 64 hex>');`. Reply
that it's done, with the count. Reports the student made can't be found without their sign-in; Delete all on Your
data removes them.

**Without one.** Find the review by course, term and what it said (`select * from course_reviews where ...`) and
`delete` it with `public.decide_review`, as under Moderating reviews. Don't look up or share which ID wrote it, and
don't delete a review the sender can't tie to the course, term and comment they name.

### Starting the nightly runs

GitHub starts scheduled workflows late or skips them (on 2026-12-06 none of the data read's four hourly tries ran in
Course Explorer's 3am to 7am Central window), so the database starts the ones that matter (D128,
`supabase/migrations/20261206000000_start_nightly.sql`). Three pg_cron jobs call `private.start_workflow`, which asks
GitHub's API to run a workflow on `main` through pg_net (a fourth starts the status check, D153):

| Job | When (Central) | Starts |
| --- | --- | --- |
| `start-nightly-data` | 3:05am | illini-scheduler/data `nightly.yml`, the data read (about 2 hours 20 minutes) |
| `start-site-deploy` | 6:30am | `pages.yml`, the deploy with that data, after the read's 200-minute timeout (D147.3) |
| `start-site-deploy-retry` | 8:00am | `pages.yml` again, in case the 6:30am deploy failed or the data was late (D147.5) |
| `start-status-check` | every 30 minutes | `status.yml`, the status check, which opens `data-stale` when the data is 48 hours old (D153) |

pg_cron runs in UTC, so each job is scheduled at both UTC hours its Central time can be and does nothing in the wrong
one. A run started this way always reads; the GitHub schedules stay as backups and skip once today's data is in.

It needs a fine-grained GitHub token in Supabase Vault, set once and again before it expires:

1. github.com/settings/personal-access-tokens/new: resource owner illini-scheduler, only the repositories `data`
   and `illini-scheduler`, permission **Actions: Read and write** and nothing else, expiry at most a year.
2. In the project's SQL editor, `select vault.create_secret('<token>', 'github_actions_token');` (to replace it:
   `select vault.update_secret((select id from vault.secrets where name = 'github_actions_token'), '<token>');`).

To check: `select private.start_workflow('illini-scheduler/illini-scheduler', 'pages.yml', extract(hour from now() at time zone 'America/Chicago')::int);`
starts a deploy now and answers `started` (`no_token` without the secret). GitHub's answer is in
`select status_code, content from net._http_response order by created desc limit 5;` for 6 hours: 204 worked, 401 is a
bad or expired token, 403 a token without Actions: write, 404 a repository the token can't see. The jobs' runs are in
`cron.job_run_details`.

### Contributors' page

`/contributors/` (D127) shows a contributor, after an Illinois sign-in, the status file, where the build's and the
latest export's terms came from, the review database's counts and queue, the last run of each workflow
(`WORKFLOWS` in `web/lib/team.ts`, from GitHub's public API in the contributor's browser), what waits on someone
(urgent issues, pull requests and their checks, and CI on `main`, in `web/lib/team.ts`, each answer kept 10 minutes,
#461, D152.5) and links to the Supabase dashboard. The counts and the queue come from `GET /v1/team`, which checks the sign-in like `GET /v1/me`, then
checks the keyed hash (HMAC-SHA-256 with the function secret `CONTRIBUTOR_HASH_KEY`) of the lower-case address
against the function secret `CONTRIBUTORS`, and answers 403 to anyone else (keeping their sign-in). The site asks
`GET /v1/team/access` whether to show the page's link; the list is never in the site's code, so nobody can test an
address against it offline (#464, D149.2). Without `CONTRIBUTORS` the page answers 503. It reads `public.reported_reviews()` and `public.course_review_summaries` with
the service key; it never returns a reviewer's or reporter's hash. Decisions are made on the page (Moderating reviews).

**Roles** (#460, D152.3), the third value of each line of the list: `owner` (everything, including the Supabase
links), `maintainer` (also the queue with each review's text, and the decision buttons) or `viewer` (the status, the
data, the workflows, the health checks and how many reviews wait, never a review's text). The API enforces it: a
viewer's `GET /v1/team` has an empty `queue` and `decisions`, and the decision route answers 403. The script refuses
any other role, and a handle that isn't a GitHub handle.

**Health** (#459): the Health card is red when the nightly starter had no 204 from GitHub in the last 26 hours
(`public.nightly_starts`, from `private.nightly_starts`, which `private.start_workflow` fills and the
`note-start-answers` job completes every 15 minutes from `net._http_response`, which keeps answers only 6 hours; no
token is kept), when any sign-in is older than 2 hours (`public.old_sign_in_count`), when Supabase Auth's public
settings have email, phone or anonymous sign-in on, or when the API's version isn't the site's.

**Work** (#461): the Work card reads GitHub's public API in the contributor's browser: open `priority: critical` and
`priority: high` issues in both repositories, open pull requests that aren't drafts with their checks, and `main`'s
last CI run. Each answer is kept in `sessionStorage` for 10 minutes, since unsigned requests get 60 an hour.

Supabase never shows a secret's value again, so the key and the list are set together, from your own computer. Write
the list in a file outside the repository, one line per contributor: `netid@illinois.edu, github-handle, role`. Then:

```sh
node api/scripts/contributors-secret.mjs < ~/contributors.txt > .env.contributors
npx supabase secrets set --project-ref gdohyixadwipbmeennlt --env-file .env.contributors
rm .env.contributors
```

The script makes a new `CONTRIBUTOR_HASH_KEY` each time and writes it with `CONTRIBUTORS`, the keyed hashes, handles
and roles; the addresses stay in your file. To add or remove someone, edit the file and run the three lines again.
`api.yml` warns when `CONTRIBUTORS` isn't set. A new secret reaches the function at once; no deploy is needed.

### Security checks

`supabase/tests/database/access.test.sql` fails when the public key or a signed-in browser can run any function but
`keepalive()`, reach any table or view but the three public review views, or use the private schema, and when a
private table has row-level security off. `api/test/access.test.ts` lists every API route with who it answers
(`ROUTE_ACCESS` in `api/src/index.ts`) and checks each non-public route refuses no sign-in, an expired one and another
domain; a new route fails it until it's listed. After each deploy, `api/scripts/access-check.mjs` asks the live project
the same questions with only the publishable key (D149.5), calling every function the migrations make in `public`.

New tables, sequences and functions start closed: `20261213000001_default_privileges.sql` removes the default grants to
`anon`, `authenticated` and `PUBLIC`, so a migration grants what it opens (D159). `access.test.sql` checks this, and
that every security definer function sets its `search_path`.

The live reads of Course Explorer are capped in the database too (`public.take_outbound`, 30 a minute
across every instance of the function, D149.3); the API lets a read through if the database can't answer.

Every page carries a Content-Security-Policy that `web/scripts/csp.mjs` writes after the build (D150). A new origin the
site fetches from must be added to `CONNECT` in that script, or the browser refuses the request;
`web/tests/e2e/csp.spec.ts` opens each route and fails on any refusal.

What else the review of 2026-12-08 (#462) fixed, and the test that keeps each fixed:

| What | Where it's checked |
| --- | --- |
| A bad `%`-escape answers 400 and a route that throws answers 500 JSON, logging only the route (#465) | `api/test/api.test.ts`, "bad addresses and crashes" |
| Three reports of spam or off-topic only queue a review; 10 reports a day (#468, D149.4) | `supabase/tests/database/security_review.test.sql` |
| 6 schedule builds a minute per address, 1 second each (#472, D151.2) | `api/test/api.test.ts` |
| Links from the data go only to `https` on `illinois.edu` or `www.ratemyprofessors.com` (#473, D151.3) | `safeHref` in `web/tests/unit/format.test.ts` |
| The site deploys only the data files it reads (#470, D151.4) | `tools/site_data_check.py`, run by `tools/site-data.sh`; `tools/test_site_data_check.py` |
| No job with a deploy or publish secret installs packages (#476, D151.5) | `tools/test_rulesets.py` |

The review of 2026-12-10 (accounts, D154.5 to D154.7):

| What | Where it's checked |
| --- | --- |
| The sign-in notice's Cancel goes only to a path on this site | `safeReturn` in `web/tests/unit/reviews.test.ts` |
| A failing account sync waits 30 seconds, doubling to 10 minutes, and stops on a refused sign-in (D154.5) | `retryDelay` in `web/tests/unit/account.test.ts` |
| An upload over 50 KB compressed is 413; one that unpacks past 500 KB (a "zip bomb") or isn't gzip is 400 (D154.6) | `api/test/saved.test.ts`; `supabase/tests/database/saved_data_packed.test.sql` |
| 30 saves a minute per account, counted in the database across every instance (D154.7) | `supabase/tests/database/saved_data_limits.test.sql`; `api/test/saved.test.ts` |
| An account unused for 365 days is deleted daily by `forget-unused-saved` (D154.7) | `supabase/tests/database/saved_data_limits.test.sql` |

The review of 2026-12-10 (the third pass, D155):

| What | Where it's checked |
| --- | --- |
| Each message of a `POST /mcp` batch counts toward the 60 a minute (D155.1) | `api/test/mcp.test.ts`, "counts each message of a batch" |
| One student's posts and reports take a lock first, so a burst can't get past the daily caps (D155.2) | `supabase/tests/database/review_limits_lock.test.sql` |

What isn't fixed, and why: the 60-a-minute limit per address is counted in each instance's memory, so many
addresses or instances get past it; and the public review views (`course_reviews` and the rest) are read straight from
Supabase's REST API, which has no per-address limit on the free plan. Both are public data, so the risk is load, not a
leak: a flood could use up the free plan's monthly Edge Function calls or egress. Fixing either needs a proxy that
limits by address (Cloudflare in front of the API) or Supabase's paid plan; until then the status check sees the API
go down and the incident steps in docs/STATUS.md apply.

### Sign-in settings

The site signs in only with Google (and Microsoft once it's on, D108), so in Authentication, Providers only those are
on: Email, Phone and anonymous sign-ins are off. Don't turn on "Disable signups": it would stop new students signing
in with Google too. In Authentication, URL Configuration, the Site URL is the site's address and the redirect list holds
only the addresses sign-in returns to (the site's `/sign-in/` page), with no wildcard hosts. `status.yml` reads the
public `/auth/v1/settings` every run and opens a quiet incident (`auth-open`) when `email`, `phone` or
`anonymous_users` is on (#463, D149.6).

The sign-up hook `public.hook_illinois_only` refuses any address that isn't `name@illinois.edu`. It does nothing until
it's turned on in the dashboard: Authentication, Hooks, "Before user created", Postgres function
`public.hook_illinois_only` (#463).

## Pausing

Supabase pauses a free project after 7 days with too little database activity; "a few user requests to the database
each day" keeps it awake ([Project pausing](https://supabase.com/docs/guides/platform/free-project-pausing), read
2026-11-29). The API reads GitHub Pages, not the database, so its calls may not count. The keepalive job in
`.github/workflows/review-checks.yml` calls `keepalive()` through the REST API with the publishable key at 02:23 and
14:23 UTC (it was `keepalive.yml` until D142), and fails if the project
doesn't answer (GitHub emails a failed scheduled run to whoever last changed the workflow's schedule).

If it's paused anyway, the API and the database stop answering until someone in its Supabase organization opens the
dashboard, picks the project and clicks **Resume project**. Supabase emails the owner a week before it pauses a project,
and a paused project can be resumed for a year with its data.

## Backups

Supabase's free plan keeps none, so `.github/workflows/backup.yml` makes one every day at 10:47 UTC (#601, D182). It
copies `private.reviews`, `review_reports`, `review_deletions`, `review_decisions` and `saved_data`, restores the copy
into an empty database to prove it works, encrypts it, and pushes it to the private repository
illini-scheduler/backups as `YYYY-MM-DD.sql.gz.cms`. That repository holds one commit with the last 14 days, replaced
each time. GitHub can keep a replaced commit on its servers for a while longer, still encrypted. A failed run opens an
issue, "The database backup failed".

**Who can open them.** Whoever has the private key, which is not on GitHub or Supabase. Two maintainers should each keep
it in a password manager: without it the backups can't be read. The repository alone is not enough, and the copies hold
keyed hashes, never an address. If the key may have leaked, make a new pair with the command below and replace
`.github/backup-cert.pem` in a pull request; older copies still open with the old key.

```sh
openssl req -x509 -newkey rsa:4096 -nodes -days 36500 -subj "/CN=illini-scheduler backups" \
  -keyout backup-key.pem -out .github/backup-cert.pem
```

**Restoring one**, into a project that has every migration and none of these rows:

```sh
openssl cms -decrypt -binary -inform DER -in 2026-12-30.sql.gz.cms -inkey backup-key.pem | gunzip > private.sql
psql "<connection string>" -v ON_ERROR_STOP=1 --single-transaction -f private.sql
rm private.sql
```

A review or plan a student deleted after that copy was made comes back, so ask students in the incident to check Your
data.

**What a backup can't bring back.** `REVIEWER_HASH_KEY` isn't in it, and nobody can read it back from Supabase. If the
project itself is lost, restored reviews still show, but students can't see or delete them on Your data and their saved
plans don't come back to their accounts, as after a rotation ([Deploying](#deploying)).

## Adding to it

- Put a new endpoint's arguments in `mcp/src/schemas.ts` and its answer in `mcp/src/answers.ts` when the MCP server
  should offer it too. Otherwise keep it in `api/src/`.
- Nothing behind a NetID login, ever, and nothing about the person asking is stored. A review stores only what the
  student wrote and the keyed hash of their address.
- Secrets the function needs go in Supabase with `supabase secrets set`, never in the repository.
- Every table gets policies in the migration that creates it, and a pgTAP test that one user can't read another's
  rows.
