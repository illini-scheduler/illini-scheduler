# Illini Scheduler

An unofficial course planner for University of Illinois Urbana-Champaign students. For any course it puts what you
check before registering on one page (professors side by side by GPA and ratings, sections, seats, when it's offered),
checks your degree progress, and builds a conflict-free week from your courses with the CRNs ready to paste into
Self-Service.

**Live site:** https://illini-scheduler.github.io/illini-scheduler/

Data refreshed every night at 09:00 UTC (in illini-scheduler/data) and deployed at 10:00 UTC. Live seat updates within the day are under development (#160). What changed in
each version: [CHANGELOG.md](CHANGELOG.md), or "What's new" at the bottom of every page.

> **Disclaimer.** Unofficial and not affiliated with the University of Illinois. Data comes from public sources and
> can be out of date. Always confirm sections, seats and restrictions in Self-Service before registering.

- [What it does](#what-it-does)
- [Using the data from code or an AI app](#using-the-data-from-code-or-an-ai-app)
- [Run it locally](#run-it-locally)
- [How it works](#how-it-works)
- [Data sources](#data-sources)
- [Commands](#commands)
- [Automation](#automation)
- [Contributing](#contributing)
- [Docs](#docs)
- [Licence](#licence)

## What it does

The header has four tabs: **Course search**, **Gen-ed finder**, **Degree checklist** and **Schedule builder**, then a
Sign in menu with **Reviews** under it (your NetID, Your data and Sign out once you're signed in). Press
`/` on any page to search.

| Page | What it answers |
| --- | --- |
| **Course search** (`/`) | Find a course by code in any spelling (`cs124`, `CS 124`), title, nickname (`calc 2`), professor or **CRN** (a CRN opens the course page on that exact section). Courses that run in summer or the coming winter session are marked, and summer and winter classes with no page here open Course Explorer. The home page also shows often-searched courses, the most-taken gen-ed courses and what just opened. |
| **Course page** (`/course/CS/124/`) | One row per professor teaching the term: GPA in this course and how far above or below the course average they grade, grade distribution, Rate My Professors quality, difficulty and would-take-again with rating counts, teaching awards (Teachers Ranked as Excellent, then the ISG FLEX Award), lectures taught and how many are open. A row opens to that professor's sections, what students said about them in reviews posted here, their Rate My Professors reviews and tags, and exam notes; "Compare" shows a sortable table. Then sections (CRN to copy, times, rooms, seat status, final exam, links to live seats and Self-Service), the offering pattern and next-term prediction, whether it runs in summer or winter session and what changed. Sections open from a dropdown. |
| **Gen-ed finder** (`/geneds/`) | Courses that count for every gen-ed category you pick, ranked by the best pick score (or GPA, % A, RMP, open lectures), across a row of terms, with a **Double-dips only** switch. A **Student reviews** column shows the hours a week and difficulty from reviews posted on the Reviews page, with how many there are. Open sections only, your schedule-builder times, credit hours, minimum RMP and the score weights sit under **More filters**. Its **Summer** view lists the newest summer's classes by gen-ed, session, online or on campus, and how many recent summers they ran; its **Winter** view does the same for the coming winter session, which is one session. |
| **Degree checklist** (`/degree/`) | Three steps, each of which opens and closes: your program (with level, and class standing for undergraduates), what you've taken (type a course and pick it from the suggestions, paste a transcript or add exam scores, in one box), and what's left. Your finished, transfer and in-progress courses checked against any of 317 undergraduate majors and concentrations, 127 minors and 22 LAS certificates from the 2026-2027 catalog. Each requirement shows as done, in progress, partly done or open, with the best options for what's left and a **Professor** column you can step through. Pick a track where a program has them; minors your major can't take are greyed out. Add an optional second major (dual or additional) and it gets its own checklist from the same courses. Paste your transcript or DARS audit to fill in your courses. Add AP, IB, SAT and ACT scores for the credit CITL's tables give. Prerequisites are checked against your courses and the class standing you pick (a catalog line like "Restricted to students with Senior class standing" counts as one), **You can take next** lists what you're ready for, and a four-year plan ("Plan by term", after the requirements) warns about prerequisites that won't be done in time. Kept in your browser and the share link, never on a server. |
| **Schedule builder** (`/schedule/`) | Every conflict-free combination of your courses (lecture plus its linked discussion or lab), ranked by what you care about. **Must-haves** are never broken: earliest start, latest end, days off, a lunch break, open sections only, sections you can register for, blocked times, no rushed walks. Lock a section and the rest is built around it. **What matters to you** ranks the rest (expected GPA, ratings, open sections, gaps, early or late classes, walking time) with one-click presets. Weekly calendar, finals week with clash warnings, CRN copy, `.ics` download and share links. **Getting there** says when to leave and which MTD bus to take from where you live, how long a longer trip takes by bike, with a map of each day. **Plans** keep up to 10 named schedules to compare. |
| **Reviews** (`/reviews/`) | Opens on two options. **Find reviews**: search a class, pick one of its professors, and see their reviews, kept apart by source: students' reviews posted here, your own, and Rate My Professors; any review can be reported. **Write a review** of a class you took: type a subject or code (`CS`, `CS 124`) and pick the course from the list, then the term, the professor (optional), hours a week on the class, major or non-major, whether attendance was required, difficulty from 1 to 5, whether you'd take it again, up to 5 green or red tags about the professor's teaching, and an optional comment. **Post review** asks you to sign in with your Illinois Google account, then posts it with no name shown (only a keyed hash of your address is kept, for one review per course and term). A copy stays in your browser under Your reviews; one that couldn't be posted can be posted from there later. |
| **Just opened** (`/opened/`) | Sections that just went from closed to open, newest first, updated while the page is open: the CRN to copy, a button that adds that exact section to your schedule, a watch list and an optional browser notification. Linked from the home page, course pages, the schedule builder and the footer. |

Other pages: **Use it from your AI app** (`/ai/`), **Data sources** (`/data-sources/`), **What's new** (`/versions/`),
**Privacy** (`/privacy/`), **Your data** (`/your-data/`: after an Illinois sign-in, every row the review database holds
for you, exactly as stored, beside what everyone sees, plus everything saved in this browser, each with Delete) and
**Terms** (`/terms/`). **Sign in** (`/sign-in/`): a button per way to sign in with an Illinois account (Google, and
Microsoft once it's on), opened from the header. Signed in, the header shows your NetID with Your data and Sign out.

**Best pick score.** One score per professor and course from course GPA, the professor's GPA difference, RMP and open
seats, with small samples pulled toward an average and a breakdown behind every score. Students set the weights.
Formula: [docs/DECISIONS.md](docs/DECISIONS.md) D13.18.

## Using the data from code or an AI app

The data behind the site is public and free to reuse with credit to its sources
([docs/API.md](docs/API.md#where-the-data-comes-from)).

| Way in | What it is | Docs |
| --- | --- | --- |
| JSON files | Every file the site loads, at `https://illini-scheduler.github.io/illini-scheduler/data/`: search index, one file per course, gen-eds, degrees, credit tables, buildings, bus times, seat events | [docs/API.md](docs/API.md) |
| MCP server | Five tools (`term_info`, `search_courses`, `get_course`, `find_geneds`, `build_schedules`) for Claude Desktop, Claude Code and other MCP apps, started with `npx -y illini-scheduler-mcp` from npm | [mcp/README.md](mcp/README.md) |
| HTTP API | The same answers at `/v1/` with an OpenAPI description and no key, plus the MCP server over HTTP at `/mcp`. Live at `https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api` | [docs/API.md](docs/API.md#http-api), [docs/BACKEND.md](docs/BACKEND.md) |
| `llms.txt` | Points AI tools to the docs and the data | [web/public/llms.txt](web/public/llms.txt) |

## Run it locally

You need Node.js 20 or newer (CI uses 22), `make`, git and bash. On Windows, run the commands from Git Bash or WSL.

```bash
git clone https://github.com/illini-scheduler/illini-scheduler
cd illini-scheduler
(cd web && npm ci) && (cd mcp && npm ci)
make data      # download last night's data from illini-scheduler/data into web/public/data
make build     # ~35 s: static export of ~7,100 course pages to web/out
make serve     # http://localhost:4173
```

Faster ways to try a change:

- `make dev` runs the Next.js dev server on http://localhost:3000 against the downloaded data.
- `PAGES_LIMIT=50 make build` renders 50 course pages plus the reference courses.

The data itself (the pipeline, the degree files, AP and IB credit, fixtures) is built in [illini-scheduler/data](https://github.com/illini-scheduler/data); work on
it there. A full build writes about 28,600 files: pause OneDrive or Dropbox syncing first if the clone is in a synced
folder.

## How it works

```
Course Explorer ─┐   illini-scheduler/data                                        ┌─> GitHub Pages (static site)
Wade's datasets ─┼─> Python pipeline, nightly ─> site-data branch ─> make data ─> ├─> MCP server (mcp/)
RMP, OSM, MTD  ──┘   (checks pass first)          (the JSON)       (this repo)   └─> HTTP API (api/, Supabase)
Course Explorer ───> live seat check (data repo) ─> live.json on its `live-seats` branch ─> Just opened
```

- **The data** is built in [illini-scheduler/data](https://github.com/illini-scheduler/data) (Python): it reads every source, checks the result and publishes the
  JSON to its one-commit `site-data` branch. [docs/API.md](docs/API.md) documents every file and field, and that
  repository's tests check its export against it.
- **`web/`** (Next.js 15 App Router, TypeScript, Tailwind 4): every course page is pre-rendered; details load from the
  per-course JSON. The schedule generator (`web/lib/schedule.ts`) is an exact branch-and-bound search that runs in the
  browser. Design tokens and shared components: [docs/DESIGN.md](docs/DESIGN.md).
- **`mcp/`** and **`api/`** answer from the same JSON with the site's own search and ranking code from `web/lib`, so all
  three agree. The API needs no database: it reads the JSON from GitHub Pages.
- Search by CRN loads `data/crns.json` (every section of the current and next term) only once someone types digits.

| Folder | What's there |
| --- | --- |
| `web/` | The site: `app/` pages, `components/`, `lib/` logic, `tests/unit/` Vitest and `tests/e2e/` Playwright |
| `mcp/` | The MCP server ([mcp/README.md](mcp/README.md)) |
| `api/`, `supabase/` | The HTTP API as a Supabase Edge Function ([docs/BACKEND.md](docs/BACKEND.md)) |
| `tools/` | Release, quick-test, ruleset checks and `site-data.sh` (the only Python is here) |
| `docs/` | Everything else ([docs/README.md](docs/README.md)) |

## Data sources

| Source | Used for | Coverage in this build |
| --- | --- | --- |
| [Course Explorer API](https://courses.illinois.edu/cisdocs/explorer) (public XML) and course pages | Sections, meeting times, instructors, descriptions, gen-ed attributes, seat status, final exams | History from Wade Fagen-Ulmschneider's mirror ([wadefagen/datasets `course-catalog/`](https://github.com/wadefagen/datasets/tree/main/course-catalog)), Fall 2022 to Spring 2027 (17 terms with Winter 2024 to 2026). The coming winter (Winter 2027) is read from the Course Explorer API, and the current and next term are read from the live course pages by the availability jobs |
| [UIUC GPA dataset](https://github.com/wadefagen/datasets/tree/main/gpa) | Course and instructor GPA, grade distributions | Fall 2015 to Summer 2026. "Recent" = Fall 2022 to Spring 2026 |
| [Gen-ed list](https://github.com/wadefagen/datasets/tree/main/geneds) | Gen-ed categories | Spring 2027 |
| [Teachers Ranked as Excellent and ISG FLEX Award](https://github.com/wadefagen/datasets/tree/main/teachers-ranked-as-excellent) | Teaching award badges | Fall 2020 to Summer 2026 (the FLEX award from Fall 2025), instructors only |
| [Grade disparity view](https://waf.web.engr.illinois.edu/discovery/grade_disparity_between_sections_at_uiuc/) | Design reference for the instructor comparison | Recomputed from the GPA dataset |
| Rate My Professors (unofficial GraphQL) | Ratings, tags, snippets | Optional; cached 7 days; the site works without it |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) (Overpass API) | Where each building is | Cached 7 days; 97% of next term's in-person meetings; names that don't match go through `data/buildings.csv`. © OpenStreetMap contributors, ODbL |
| [MTD GTFS feed](https://developer.mtd.org/) | Bus stops, routes and a normal week's times near campus (Getting there) | Downloaded weekly; one term at a time. Data provided by Champaign-Urbana Mass Transit District |
| [OpenFreeMap](https://openfreemap.org/) | Map tiles for the map of each day (Getting there) | Loaded in the browser only when a map is opened; free, no key. OpenFreeMap © OpenMapTiles, data from OpenStreetMap |
| Student notes (the data repository's `data/notes/*.yaml`) | Exam and grading notes | Added by a maintainer, each with a source |
| [Academic Catalog](https://catalog.illinois.edu/) | Degree requirements (`data/degrees/*.yaml`) | 317 majors and concentrations and 127 minors, 2026-2027; 7 majors checked by hand |
| LAS certificate pages | Undergraduate certificates (`data/degrees/*.yaml`, `type: certificate`) | The 22 LAS certificates, as a link and one box to tick |
| [CITL credit tables](https://citl.illinois.edu/current-cutoff-scores) | Courses each AP, IB, SAT or ACT score gives (`data/ap-credit/`, `data/ib-credit/`, `data/test-credit/`) | AP: students entering 2024-2025 to 2026-2027. IB: 2026-2027. SAT and ACT: 2025-2026 and 2026-2027. Copied by hand, watched weekly |

The hand-kept files named here (`data/degrees/`, `data/ap-credit/` and so on) are in [illini-scheduler/data](https://github.com/illini-scheduler/data). Students
see a short version of this table on the site's `/data-sources/` page.

Self-Service (Banner) needs a NetID and is never scraped: the site only links to it and copies CRNs. Seat counts and
waitlists live only there, so the site knows open, restricted or closed, not how many seats are left. What else the
site can't do: [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Commands

| Command | What it does |
| --- | --- |
| `make data` | Download the nightly export from illini-scheduler/data's `site-data` branch into `web/public/data` (what the deploy uses) |
| `make test` | Vitest (web and the MCP server) |
| `make test-quick` | Only the unit tests for what changed since `origin/main` (`python -m tools.quick_test` without make) |
| `make test-api` | The HTTP API in `api/`: type-check and Vitest |
| `make lint` | ESLint, tsc |
| `make lint-tools`, `make test-tools` | ruff, mypy and pytest for `tools/` (after `pip install -r requirements.txt`) |
| `make dev` | Next.js dev server on :3000 |
| `make build` / `make serve` | Static export to `web/out`, served on :4173 |
| `PAGES_LIMIT=50 make build` | Quick build with only 50 course pages (plus the reference courses) |
| `make e2e` | Playwright against the static build (`npx playwright test --workers=1` on a laptop) |
| `make clean` | Delete `web/out`, `web/.next` and `web/public/data` |
| `make version` | Check that the version files agree and CHANGELOG.md covers the version |
| `make release V=minor` | Next version (`minor`, `patch` or `0.18.0-beta.1`; no `major` until 1.0) in every version file, and Unreleased in CHANGELOG.md becomes that version |

The pipeline's commands (`python -m pipeline.run`, the degree, AP and CITL checks, the seat crawls) are in the data
repository's README.

## Automation

The workflows that read data sources (`nightly.yml`, `availability.yml`, `live-seats.yml`, the term, CITL and quarterly
checks, Reddit and the fixture refresh) run in [illini-scheduler/data](https://github.com/illini-scheduler/data), with the
one-commit `site-data`, `availability` and `live-seats` branches (#338). This repository's workflows:

| Workflow | When | What |
| --- | --- | --- |
| `pages.yml` | Every push to `main` that changes more than Markdown, nightly 10:00 UTC, manual | Downloads the data from illini-scheduler/data's `site-data` branch (`tools/site-data.sh`), which that repository's nightly run (09:00 UTC) replaces only after its checks pass; builds and tests the site and deploys `web/out` to GitHub Pages in a few minutes (#337) |
| `ci.yml` | Every push and pull request | Lint and unit tests (`test`); version files, changelog and branch name (`versions`); on pull requests that touch a page, Playwright against this branch's build with the `site-data` export (`e2e`) |
| `api.yml` | Pull requests and pushes to `main` that touch `api/`, `supabase/`, `mcp/src/` or `web/lib/`, manual | Tests and bundles the HTTP API; on `main`, deploys it to Supabase once the repository has the Supabase settings (docs/BACKEND.md) |
| `database.yml` | Pull requests and pushes to `main` that touch `supabase/migrations/`, `supabase/tests/` or `supabase/config.toml`, manual | Applies every migration to a fresh database and runs the pgTAP tests; on `main`, pushes the migrations to Supabase once the project is set up ([docs/BACKEND.md](docs/BACKEND.md#the-database)) |
| `review-checks.yml` | 02:23 and 14:23 UTC, manual | Counts reported reviews nobody has checked and keeps one issue, "Reviews waiting for a check: N", open while any wait; it holds only the number ([docs/BACKEND.md](docs/BACKEND.md#moderating-reviews)) |
| `keepalive.yml` | 05:41 and 17:41 UTC, manual | Calls the Supabase database once so the free project doesn't pause after a week without requests ([docs/BACKEND.md](docs/BACKEND.md#pausing)) |
| `release.yml` | A new version reaching `main` | Tags that commit `vX.Y.Z`, publishes the GitHub release from CHANGELOG.md, attaches the MCP server package and publishes it to GitHub Packages as `@illini-scheduler/illini-scheduler-mcp` |
| `branch-cleanup.yml` | A pull request merged, manual | Deletes the merged branch; a manual run deletes older merged branches |
| `commands.yml` | A `/no-checks-pr` comment on a pull request, from one of the five contributors in the locked `.github/pr-command-users.txt` | Skips `test` and `e2e` on the pull request (CONTRIBUTING.md) |
| `dependabot.yml` | Mondays | Dependabot opens update pull requests for `web/`, `mcp/`, `api/`, the Python packages and the workflows' actions: minor and patch updates grouped, each major update on its own (none for `@types/node` or TypeScript, DECISIONS D80) |

Don't turn on GitHub Pages for any other repository in the `illini-scheduler` organization, and don't add a
`illini-scheduler.github.io` site: they would share this site's origin, and so its students' saved data, until it has a
domain of its own (#276, docs/DECISIONS.md D82).

## Contributing

Work happens on `type/short-name` branches (`feature/`, `fix/`, `docs/`, `chore/`, `data/`, `hotfix/`, `release/`)
merged into `main` through pull requests with the checks passing (a review is welcome, not required); `main` is what's live. One
version for the whole repository, changed only with `make release`; merging a new version tags it and publishes its
release notes from [CHANGELOG.md](CHANGELOG.md).

- [CONTRIBUTING.md](CONTRIBUTING.md): branches, commits, pull requests, versions and releases.
- **No other GitHub Pages site in the organization.** Every Pages site under `illini-scheduler.github.io` shares one
  browser origin, so another one could read what students save on this site, and an `illini-scheduler.github.io`
  repository could take over the whole origin with a service worker. Don't turn on Pages for any other repository in
  the organization, and don't create that repository, until the site has its own domain (#276, D82).
- [docs/ISSUES-AND-PRS.md](docs/ISSUES-AND-PRS.md): how to write an issue or a pull request.
- [docs/AI-USE.md](docs/AI-USE.md) and [AGENTS.md](AGENTS.md): AI coding tools are welcome; these are the rules they
  and their users follow.
- [GitHub issues](https://github.com/illini-scheduler/illini-scheduler/issues): what we'd like to build next (student
  reviews, Reddit feedback, seat alerts with the site closed, accounts), labelled by area. `good first issue` is a
  good place to start.

## Docs

| Doc | What's in it |
| --- | --- |
| [docs/LIMITATIONS.md](docs/LIMITATIONS.md) | What the site can't do yet, or does only approximately |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Every judgment call, numbered, with the reasons |
| [docs/DESIGN.md](docs/DESIGN.md) | Design system, navigation and how much each page may hold |
| [docs/API.md](docs/API.md) | Every public JSON file and field, and the HTTP API |
| [illini-scheduler/data](https://github.com/illini-scheduler/data) | The pipeline, the degree and credit data formats (`docs/DEGREE-DATA.md`, `docs/AP-CREDIT.md`) and the fixtures |
| [docs/BACKEND.md](docs/BACKEND.md), [docs/PUSH.md](docs/PUSH.md) | The HTTP API on Supabase, and seat alerts with the site closed |
| [docs/README.md](docs/README.md) | The full index |

## Licence

The code, including the MCP server's npm package, is under the [MIT licence](LICENSE). The data keeps its sources'
terms: [docs/API.md](docs/API.md#where-the-data-comes-from) says what you may reuse and how to credit it.
