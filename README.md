<p align="center">
  <img src="docs/brand/lockup-on-navy.svg" alt="Illini Scheduler" width="560">
</p>

<p align="center">
  <strong>An unofficial course planner for University of Illinois Urbana-Champaign students.</strong><br>
  Compare professors, check degree progress and build a conflict-free week, all in the browser.
</p>

<p align="center">
  <a href="https://illini-scheduler.github.io/illini-scheduler/">Live site</a> ·
  <a href="CHANGELOG.md">What's new</a> ·
  <a href="docs/API.md">Data and API</a> ·
  <a href="docs/README.md">Docs</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

<p align="center">
  <a href="https://github.com/illini-scheduler/illini-scheduler/actions/workflows/ci.yml"><img src="https://github.com/illini-scheduler/illini-scheduler/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="https://github.com/illini-scheduler/illini-scheduler/actions/workflows/pages.yml"><img src="https://github.com/illini-scheduler/illini-scheduler/actions/workflows/pages.yml/badge.svg?branch=main" alt="Deploy"></a>
  <a href="https://www.npmjs.com/package/illini-scheduler-mcp"><img src="https://img.shields.io/npm/v/illini-scheduler-mcp?label=MCP%20server"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-blue" alt="MIT licence"></a>
</p>

<p align="center">
  <a href="https://illini-scheduler.github.io/illini-scheduler/"><picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/intro-still.webp">
    <img src="docs/intro.webp" alt="Illini Scheduler in 25 seconds: find a course, compare its professors, open one to see sections, grades and ratings, build a week with no conflicts, and see what your degree still needs" width="800">
  </picture></a>
</p>

> **Disclaimer.** Illini Scheduler is not affiliated with the University of Illinois. Its data comes from public
> sources and can be out of date. Always confirm sections, seats and restrictions in Self-Service before you register.

For any course, Illini Scheduler puts what you check before registering on one page: professors side by side by GPA
and ratings, sections and when it's offered. It checks your degree progress and builds a conflict-free week
with the CRNs ready to paste into Self-Service. The data is refreshed every night at 09:00 UTC and deployed at 10:00
UTC.

## Contents

- [Features](#features)
- [Privacy](#privacy)
- [Use the data from code or an AI app](#use-the-data-from-code-or-an-ai-app)
- [Run it locally](#run-it-locally)
- [How it works](#how-it-works)
- [Data sources](#data-sources)
- [Commands](#commands)
- [Automation](#automation)
- [Contributing](#contributing)
- [Documentation](#documentation)
- [Licence](#licence)

## Features

- **Course search.** Find a course by code in any spelling (`cs124`, `CS 124`), title, nickname (`calc 2`), professor
  or CRN. Press `/` on any page to search.
- **Course pages.** Every professor teaching the term side by side: GPA and how far above or below the course average
  they grade, grade distributions, Rate My Professors ratings, teaching awards and student reviews, then every section
  with its CRN, times, room and final exam, and a link to send the page to a friend.
- **Gen-ed finder.** Courses that count for every gen-ed category you pick, ranked by a best pick score, with a
  double-dip switch and summer and winter views.
- **Degree checklist.** Your courses checked against 317 majors and concentrations, 127 minors and 22 LAS certificates
  from the 2026-2027 catalog, with prerequisites, AP, IB, SAT and ACT credit and an optional second major. Gen-eds
  you've finished can be ticked off.
- **Four-year plan.** A box for every term until you graduate, a row per school year, winter and summer included, with
  hours, offering and prerequisite warnings, and the term each requirement gets finished in.
- **Schedule builder.** Every conflict-free combination of your courses, ranked by what you care about, with
  must-haves, locked sections, finals week, `.ics` export, MTD bus and bike directions, and up to 10 saved plans.
- **Reviews.** Read and write anonymous course reviews after an Illinois sign-in, listed with Rate My Professors' written reviews; **My reviews** keeps the ones you wrote.

<details>
<summary><strong>Every page in detail</strong></summary>

The header has **Course search**, **Gen-ed finder**, a **Plan** menu with the **Degree checklist**, the **Four-year
plan** and the **Schedule builder**, and **Reviews**, then **Sign in** (your NetID once you're signed in, with My reviews, Your data, Contributors for
contributors, and Sign out).

| Page | What it answers |
| --- | --- |
| **Course search** (`/`) | Find a course by code in any spelling (`cs124`, `CS 124`), title, nickname (`calc 2`), professor or **CRN** (a CRN opens the course page on that exact section). Courses that run in summer or the coming winter session are marked, and summer and winter classes with no page here open Course Explorer. The home page also shows often-searched courses, and the top gen-eds for the coming term, 4 at a time on 4 rotating pages. Under the search and the top gen-eds, students' reviews slide left to right, each with its class and professor; they stop on hover, on focus or with Pause, and stay still for anyone who asks for less motion. |
| **Course page** (`/course/CS/124/`) | One row per professor teaching the term: GPA in this course and how far above or below the course average they grade, grade distribution, Rate My Professors quality and difficulty with rating counts, teaching awards (Teachers Ranked as Excellent, then the ISG FLEX Award), and lectures taught. A row opens to that professor's sections, what students said about them in reviews posted here, their Rate My Professors reviews and tags, and exam notes; "Compare" shows a sortable table. Every row starts closed; an open one shows the professor's first 4 sections and Show more. Hover or tap a score to see how it's worked out. The Sections tab starts with what you'll need to buy that term (from Course Explorer's section text and official course pages, with the syllabus and the bookstore linked), then one table (CRN to copy, section, times, rooms, final exam, professor, Add). Above them: Course Explorer, Add to schedule, Add to plan and Copy link (Share on a phone), recent GPA, the term's lectures and the best pick, the offering pattern and next-term prediction, whether it runs in summer or winter session, what changed, prerequisites and the description. Professors and Sections are two tabs. |
| **Gen-ed finder** (`/geneds/`) | Courses that count for every gen-ed category you pick, ranked by the best pick score (or GPA, % A, RMP, lectures), across a row of terms, with a **Double-dips only** switch. A **Student reviews** column shows the hours a week and difficulty from reviews posted on the Reviews page, with how many there are. Only courses offered in a term you pick, your schedule-builder times, credit hours, minimum RMP and the score weights sit under **More filters**. Its **Summer** view lists the newest summer's classes by gen-ed, session, online or on campus, and how many recent summers they ran; its **Winter** view does the same for the coming winter session, which is one session. |
| **Degree checklist** (`/degree/`) | Three steps, each of which opens and closes: your program (with level, and class standing for undergraduates), what you've taken (type a course and pick it from the suggestions, paste a transcript, add exam scores or tick off finished gen-eds, in one box), and what's left. Your finished, transfer and in-progress courses checked against any of 317 undergraduate majors and concentrations, 127 minors and 22 LAS certificates from the 2026-2027 catalog. Each requirement shows as done, in progress, partly done or open, with the best options for what's left and a **Professor** column you can step through. Pick a track where a program has them; minors your major can't take are greyed out. Add an optional second major (dual or additional) and it gets its own checklist from the same courses. Paste your transcript or DARS audit to fill in your courses. Add AP, IB, SAT and ACT scores for the credit CITL's tables give. Prerequisites are checked against your courses and the class standing you pick (a catalog line like "Restricted to students with Senior class standing" counts as one), **You can take next** lists what you're ready for, and the four-year plan page warns about prerequisites that won't be done in time. General education requirements are listed once, after your majors and minors. Kept in your browser and the share link, never on a server. |
| **Four-year plan** (`/plan/`) | The courses you mean to take in each term until you graduate, a row per school year: fall, winter, spring and summer (winter and summer when you switch them on, or when they hold a course). Type a code into a term, drag a course between terms, or use **Add to plan** on a course page or a degree checklist option; the schedule builder's **Add to four-year plan** puts its courses into the term it's building. Each term shows its hours with the Registrar's limits, and warns when a course doesn't usually run then or its prerequisites aren't planned before it. What you've taken is listed above the terms, and you can add to it there. Below, your program's open requirements with the term the plan finishes each one in. Kept in your browser, the share link and your account when signed in. |
| **Schedule builder** (`/schedule/`) | Every conflict-free combination of your courses (lecture plus its linked discussion or lab), ranked by what you care about. **Must-haves** are never broken: earliest start, latest end, days off, sections you can register for, blocked times. **About you** (level, class standing, major and minors) is asked once, before the first schedules, to leave out sections you can't register for. Lock a section and the rest is built around it. **What matters to you** ranks the rest (expected GPA, ratings, gaps, early or late classes, walking time) with one of five presets. Weekly calendar, estimated materials cost, finals week with clash warnings, CRN copy, `.ics` download and share links (on a phone, the share menu). **Getting there** says when to leave and which MTD bus to take from where you live, how long a longer trip takes by bike, with a map of each day. **Plans** keep up to 10 named schedules to compare. |
| **Reviews** (`/reviews/`) | Opens on two options, with the row of students' reviews below them until you pick a class. **Find reviews**: search a class and see all its reviews (All professors, first), or pick one of its professors and see their reviews, kept apart by source: students' reviews posted here, your own, and Rate My Professors; a review's removal can be asked for by email. **Write a review** of a class you took: type a subject or code (`CS`, `CS 124`) and pick the course from the list, then the term, the professor (required when the course lists any) or a teaching assistant, your grade (optional, only ever shown in totals once 5 students give one), hours a week on the class, major or non-major, whether attendance was required, overall quality and difficulty from 1 to 5, whether you'd take it again, how the course is run (optional: the final's format, up to 3 platforms assignments are turned in on, and whether the textbook was needed), up to 5 green or red tags about the course and 5 about the professor's teaching, and an optional comment. A class's reviews sum up how it's run once 3 answer. A posted review can't be changed: delete it on Your data and post it again. Reviews sort by term, quality or difficulty and filter by term, stars, tag and professor, on the Reviews page and on course pages. **Post review** asks you to sign in with your Illinois Google account, then posts it with no name shown (only a keyed hash of your address is kept, for one review per course and term). **My reviews** (`/reviews/mine/`) needs sign-in: it lists your posted reviews from the review database, from any browser, and the drafts kept in this one, so a review that couldn't be posted can be posted later. |

Other pages: **Use it from your AI app** (`/ai/`), **Data sources** (`/data-sources/`), **What's new** (`/versions/`),
**Status** (`/status/`: whether the website, course data, API and reviews work, open incidents with their updates, and
the last 90 days with reports; a banner on every page shows maintenance, an open problem or backup data),
**Privacy** (`/privacy/`), **Your data** (`/your-data/`: after an Illinois sign-in, every row the review database holds
for you, exactly as stored, beside what everyone sees, plus everything saved in this browser, each with Delete) and
**Terms** (`/terms/`). **Sign in** (`/sign-in/`) has a button for each way to sign in with an Illinois account (Google,
and Microsoft once it's on). **Contributors** (`/contributors/`, not in search engines) shows contributors, once
signed in, the status, the course data's source, the review queue, the last run of each workflow and backend links.

**Best pick score.** One score per professor and course, 0 to 100, from four parts: easiness (the course's GPA,
% A and withdrawals, recent terms first, and how the professor compares on each), likeability (teaching awards,
then this site's reviews as they come in), experience and workload (terms the professor has taught the course,
and hours a week per credit hour from reviews) and consistency (fall against spring, and year to year), less
points for a statistically significant fall in the professor's grades. No Rate My Professors data. Small samples are pulled toward an average, every score has a breakdown, and students set the
weights. Every setting is in `SCORE_CONFIG` (`web/lib/score.ts`); the formula is in
[docs/DECISIONS.md](docs/DECISIONS.md) D119.

</details>

## Privacy

Signed out, everything a student enters (courses, schedules, where they live) stays in their browser and their share
link, and no page sends it to a server or an AI service. There are three exceptions. One is a review a student chooses
to post: it needs an Illinois sign-in, only a keyed hash of the address is stored, and nobody can see who wrote it.
Another is the button "Show the next buses there": it sends the location of one MTD bus stop, never a schedule, home or position.
The third is signing in: while signed in, a student's plans, My courses and settings are saved to their account so
they come back on their other devices. Before the first sign-in the page says what's kept, that it's in a private
database only the site's server reads, and that it's never sold; Your data downloads or deletes it, and where they
live is never saved there.
Details are on the site's [privacy page](https://illini-scheduler.github.io/illini-scheduler/privacy/) and in
[docs/BACKEND.md](docs/BACKEND.md). Questions, corrections and removal requests go to illinischeduler@gmail.com.

## Use the data from code or an AI app

The data behind the site is public and free to reuse with credit to its sources
([docs/API.md](docs/API.md#where-the-data-comes-from)).

| Way in | What it is | Docs |
| --- | --- | --- |
| JSON files | Every file the site loads, at `https://illini-scheduler.github.io/illini-scheduler/data/`: search index, one file per course, gen-eds, degrees, credit tables, buildings, bus times | [docs/API.md](docs/API.md) |
| MCP server | Six tools (`term_info`, `search_courses`, `get_course`, `find_geneds`, `build_schedules`, `check_seats`) for Claude, ChatGPT, Gemini, Perplexity, Grok, Cursor and other MCP apps. Add it by web address, or start it with `npx -y illini-scheduler-mcp` | [mcp/README.md](mcp/README.md) |
| HTTP API | The same answers at `/v1/` with an OpenAPI description and no key, plus the MCP server over HTTP at `/mcp`. Live at `https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api` | [docs/API.md](docs/API.md#http-api), [docs/BACKEND.md](docs/BACKEND.md) |
| `llms.txt` | Points AI tools to the docs and the data | [web/public/llms.txt](web/public/llms.txt) |

## Run it locally

You need Node.js 20 or newer (CI uses 22), `make`, git and bash. On Windows, run the commands from Git Bash or WSL.

```bash
git clone https://github.com/illini-scheduler/illini-scheduler
cd illini-scheduler
(cd web && npm ci) && (cd mcp && npm ci)
make data      # download last night's data from illini-scheduler/data into web/public/data
make build     # about 35 s: static export of about 7,100 course pages to web/out
make serve     # http://localhost:4173
```

For a faster loop while you work:

- `make dev` runs the Next.js dev server on http://localhost:3000 against the downloaded data.
- `PAGES_LIMIT=50 make build` renders 50 course pages plus the reference courses.

A full build writes about 28,600 files. If the clone is in a synced folder (OneDrive, Dropbox), pause syncing first.
The data itself (the pipeline, degree files, AP and IB credit, fixtures) is built in
[illini-scheduler/data](https://github.com/illini-scheduler/data); work on it there.

## How it works

```
Course Explorer ─┐   illini-scheduler/data                                        ┌─> GitHub Pages (static site)
Wade's datasets ─┼─> Python pipeline, nightly ─> site-data branch ─> make data ─> ├─> MCP server (mcp/)
RMP, OSM, MTD  ──┘   (checks pass first)          (the JSON)       (this repo)   └─> HTTP API (api/, Supabase)
```

- **The data** is built in [illini-scheduler/data](https://github.com/illini-scheduler/data) (Python). It reads every
  source, checks the result and publishes the JSON to its one-commit `site-data` branch.
  [docs/API.md](docs/API.md) documents every file and field, and that repository's tests check its export against it.
- **`web/`** (Next.js 15 App Router, TypeScript, Tailwind 4) pre-renders every course page; details load from the
  per-course JSON. The schedule generator (`web/lib/schedule.ts`) is an exact branch-and-bound search that runs in the
  browser. Design tokens and shared components are in [docs/DESIGN.md](docs/DESIGN.md).
- **`mcp/`** and **`api/`** answer from the same JSON with the site's own search and ranking code from `web/lib`, so
  all three agree. The API needs no database: it reads the JSON from GitHub Pages.
- Search by CRN loads `data/crns.json` (every section of the current and next term) only once someone types digits.

| Folder | What's there |
| --- | --- |
| `web/` | The site: `app/` pages, `components/`, `lib/` logic, `tests/unit/` Vitest and `tests/e2e/` Playwright |
| `mcp/` | The MCP server ([mcp/README.md](mcp/README.md)) |
| `api/`, `supabase/` | The HTTP API as a Supabase Edge Function, and the review database ([docs/BACKEND.md](docs/BACKEND.md)) |
| [illini-scheduler/archive](https://github.com/illini-scheduler/archive) | Not here: every term since Summer 2026 as CSV files, with classes, professors and GPAs, updated monthly |
| `tools/` | Release, quick-test, ruleset checks and `site-data.sh` (the only Python in this repository) |
| `docs/` | Reference docs ([docs/README.md](docs/README.md)) and the logo files (`docs/brand/`) |

## Data sources

| Source | Used for | Coverage in this build |
| --- | --- | --- |
| [Course Explorer API](https://courses.illinois.edu/cisapp/) (public XML) | Sections, meeting times, instructors, descriptions, gen-ed attributes, final exams. No seat status: Technology Services took it out of the API and asked outside apps not to track it (#408). The MCP server's `check_seats` reads one course's public Course Explorer page when a student's AI app asks (#410) | History from Wade Fagen-Ulmschneider's mirror ([wadefagen/datasets `course-catalog/`](https://github.com/wadefagen/datasets/tree/main/course-catalog)), Fall 2022 to Spring 2027 (17 terms with Winter 2024 to 2026). The coming winter (Winter 2027), the current and the next term are read from the Course Explorer API once a night, between 3am and 7am Central |
| [UIUC GPA dataset](https://github.com/wadefagen/datasets/tree/main/gpa) | Course and instructor GPA, grade distributions | Fall 2015 to Summer 2026. "Recent" means Fall 2022 to Spring 2026 |
| [Gen-ed list](https://github.com/wadefagen/datasets/tree/main/geneds) | Gen-ed categories | Spring 2027 |
| [Teachers Ranked as Excellent and ISG FLEX Award](https://github.com/wadefagen/datasets/tree/main/teachers-ranked-as-excellent) | Teaching award badges | Fall 2020 to Summer 2026 (the FLEX award from Fall 2025), instructors only |
| [Grade disparity view](https://waf.web.engr.illinois.edu/discovery/grade_disparity_between_sections_at_uiuc/) | Design reference for the instructor comparison | Recomputed from the GPA dataset |
| Rate My Professors (unofficial GraphQL) | Ratings, tags, snippets | Optional; asked again once a semester (D120); the site works without it |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) (Overpass API) | Where each building is | Cached 7 days; 97% of next term's in-person meetings; names that don't match go through `data/buildings.csv`. © OpenStreetMap contributors, ODbL |
| [MTD GTFS feed](https://developer.mtd.org/) | Bus stops, routes and a normal week's times near campus (Getting there) | Downloaded weekly; one term at a time. Data provided by Champaign-Urbana Mass Transit District |
| [OpenFreeMap](https://openfreemap.org/) | Map tiles for the map of each day (Getting there) | Loaded in the browser only when a map is opened; free, no key. OpenFreeMap © OpenMapTiles, data from OpenStreetMap |
| Student notes (`data/notes/*.yaml`) | Exam and grading notes | Added by a maintainer, each with a source |
| [Academic Catalog](https://catalog.illinois.edu/) | Degree requirements (`data/degrees/*.yaml`) | 317 majors and concentrations and 127 minors, 2026-2027; 8 majors and 1 minor checked by hand |
| LAS certificate pages | Undergraduate certificates (`data/degrees/*.yaml`, `type: certificate`) | The 22 LAS certificates, as a link and one box to tick |
| [CITL credit tables](https://citl.illinois.edu/current-cutoff-scores) | Courses each AP, IB, SAT or ACT score gives (`data/ap-credit/`, `data/ib-credit/`, `data/test-credit/`) | AP: students entering 2024-2025 to 2026-2027. IB: 2026-2027. SAT and ACT: 2025-2026 and 2026-2027. Copied by hand, watched weekly |

The hand-kept files named here (`data/degrees/`, `data/ap-credit/` and so on) are in
[illini-scheduler/data](https://github.com/illini-scheduler/data). Students see a short version of this table on the
site's `/data-sources/` page.

Self-Service (Banner) needs a NetID and is never scraped: the site only links to it and copies CRNs. Seat counts and
waitlists exist only there. The site doesn't track whether a section is open either: Technology Services, who run
Course Explorer, asked outside apps not to (#408), so each section links to its Course Explorer page. Everything else the site can't do is in [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Commands

| Command | What it does |
| --- | --- |
| `make data` | Download the nightly export from illini-scheduler/data's `site-data` branch into `web/public/data` (what the deploy uses) |
| `make test` | Vitest (web and the MCP server) |
| `make test-quick` | Only the unit tests for what changed since `origin/main` (`python -m tools.quick_test` without make) |
| `make test-api` | The HTTP API in `api/`: type-check and Vitest |
| `make lint` | ESLint, tsc, and Knip for unused files and exports (`knip.json`) |
| `make lint-tools`, `make test-tools` | ruff, mypy and pytest for `tools/` (after `pip install -r requirements.txt`) |
| `make dev` | Next.js dev server on :3000 |
| `make build` / `make serve` | Static export to `web/out`, served on :4173 |
| `PAGES_LIMIT=50 make build` | Quick build with only 50 course pages (plus the reference courses) |
| `make e2e` | Playwright against the static build (`npx playwright test --workers=1` on a laptop) |
| `python -m tools.status show` | The status page's open incidents; `open`, `update`, `resolve`, `report`, `banner` and `maintenance` write `status/status.json` ([docs/STATUS.md](docs/STATUS.md)) |
| `make clean` | Delete `web/out`, `web/.next` and `web/public/data` |
| `make version` | Check that the version files agree and CHANGELOG.md covers the version |
| `make release V=minor` | Next version (`minor`, `patch` or `0.18.0-beta.1`; no `major` until 1.0) in every version file, and Unreleased in CHANGELOG.md becomes that version |

The pipeline's commands (`python -m pipeline.run`, the degree, AP and CITL checks) are in the data
repository's README.

## Automation

The workflows that read data sources (`nightly.yml`, the term, CITL and quarterly checks and the fixture
refresh) run in [illini-scheduler/data](https://github.com/illini-scheduler/data), with its one-commit `site-data`
branch (#338). No workflow reads seat status: Technology Services asked outside apps not to (#408).
This repository's workflows:

| Workflow | When | What |
| --- | --- | --- |
| `pages.yml` | Every push to `main` that changes more than Markdown, 6:30am and 8am Central (started by the database, D128, D147.3, D147.5), nightly 10:00 UTC as a backup, manual | Downloads the data from illini-scheduler/data's `site-data` branch (`tools/site-data.sh`), which that repository's nightly run (09:00 UTC) replaces only after its checks pass; builds the site once, runs the browser tests in 4 jobs at once (`--shard`; the few that need the Course Explorer API's data skip when a term came from the backup copy) and deploys `web/out` to GitHub Pages in a few minutes (#337), trying the deploy a second time, through the REST API with up to 30 minutes, when GitHub Pages stalls past 10 minutes (D156) |
| `ci.yml` | Every push and pull request | Lint and unit tests (`test`); version files, changelog and branch name (`versions`); on pull requests that touch a page, Playwright against this branch's build with the `site-data` export (`e2e`) |
| `api.yml` | Pull requests and pushes to `main` that touch `api/`, `supabase/`, `mcp/src/` or `web/lib/`, manual | Tests and bundles the HTTP API; on `main`, deploys it to Supabase once the repository has the Supabase settings ([docs/BACKEND.md](docs/BACKEND.md)) |
| `database.yml` | Pull requests and pushes to `main` that touch `supabase/migrations/`, `supabase/tests/` or `supabase/config.toml`, manual | Applies every migration to a fresh database and runs the pgTAP tests; on `main`, pushes the migrations to Supabase once the project is set up ([docs/BACKEND.md](docs/BACKEND.md#the-database)) |
| `backup.yml` | 10:47 UTC, manual | Copies the reviews and saved plans, proves the copy restores, encrypts it and keeps the last 14 days in the private repository illini-scheduler/backups; opens an issue when it fails ([docs/BACKEND.md](docs/BACKEND.md#backups)) |
| `review-checks.yml` | 02:23 and 14:23 UTC, manual | Keeps every scheduled workflow switched on (GitHub turns them off after 60 days without activity). Calls the Supabase database once so the free project doesn't pause after a week without requests ([docs/BACKEND.md](docs/BACKEND.md#pausing)); counts reported reviews nobody has checked and keeps one issue, "Reviews waiting for a check: N", open while any wait; it holds only the number ([docs/BACKEND.md](docs/BACKEND.md#moderating-reviews)) |
| `contributors.yml` | Mondays 13:17 UTC, manual | `tools/contributors.py` adds new contributors of both repositories, with their avatars, to the footer's list; when someone is new, opens a pull request from `chore/contributors-refresh`; press **Approve workflows to run** on it, then merge |
| `status.yml` | Every 30 minutes, manual | `tools/status.py check` looks at the live site, its data, the API and the last deploy, and opens or resolves incidents in `status/status.json`, committed to `main` with the `status` environment's deploy key; a new incident fails the run once so maintainers get an email. A manual run posts an incident, update, report or banner ([docs/STATUS.md](docs/STATUS.md)) |
| `release.yml` | A new version reaching `main` | Tags that commit `vX.Y.Z` with the `release` environment's deploy key (the `v*` tag ruleset lets only deploy keys and admins tag), publishes the GitHub release from CHANGELOG.md, attaches the MCP server package and publishes it to GitHub Packages as `@illini-scheduler/illini-scheduler-mcp` |
| `commands.yml` | A `/no-checks-pr` comment on a pull request, from one of the five contributors in the locked `.github/pr-command-users.txt` | Skips `test` and `e2e` on the pull request ([CONTRIBUTING.md](CONTRIBUTING.md)) |
| `dependabot-merge.yml` | Every Dependabot pull request | Merges a minor or patch security update once every check passes, then deploys the API; everything else waits for a person |
| `dependabot.yml` | Monthly | Dependabot opens update pull requests for `web/`, `mcp/`, `api/`, the Python packages and the workflows' actions: for npm one for minor and patch updates and one for majors, across the three folders; one each for pip and actions (none for `@types/node` or TypeScript majors, DECISIONS D80, D131.4) |

## Contributing

Contributions are welcome. Work happens on `type/short-name` branches (`feature/`, `fix/`, `docs/`, `chore/`, `data/`,
`hotfix/`, `release/`), merged into `main` through pull requests once the checks pass; a review is welcome but not
required. `main` is what's live. The whole repository has one version, changed only with `make release`; merging a new
version tags it and publishes its release notes from [CHANGELOG.md](CHANGELOG.md).

- [CONTRIBUTING.md](CONTRIBUTING.md): branches, commits, pull requests, versions and releases.
- [docs/ISSUES-AND-PRS.md](docs/ISSUES-AND-PRS.md): how to write an issue or a pull request.
- [docs/AI-USE.md](docs/AI-USE.md) and [AGENTS.md](AGENTS.md): AI coding tools are welcome; these are the rules they
  and their users follow.
- [GitHub issues](https://github.com/illini-scheduler/illini-scheduler/issues): what we'd like to build next, labelled
  by area. `good first issue` is a good place to start.

**No other GitHub Pages site in the organization.** Every Pages site under `illini-scheduler.github.io` shares one
browser origin, so another one could read what students save on this site, and an `illini-scheduler.github.io`
repository could take over the whole origin with a service worker. Don't turn on Pages for any other repository in the
organization, and don't create that repository, until the site has its own domain (#276,
[docs/DECISIONS.md](docs/DECISIONS.md) D82).

## Documentation

| Doc | What's in it |
| --- | --- |
| [docs/LIMITATIONS.md](docs/LIMITATIONS.md) | What the site can't do yet, or does only approximately |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Every judgment call, numbered, with the reasons |
| [docs/DESIGN.md](docs/DESIGN.md) | Design system, navigation and how much each page may hold |
| [docs/API.md](docs/API.md) | Every public JSON file and field, and the HTTP API |
| [docs/BACKEND.md](docs/BACKEND.md) | The HTTP API and review database on Supabase |
| [illini-scheduler/data](https://github.com/illini-scheduler/data) | The pipeline, the degree and credit data formats (`docs/DEGREE-DATA.md`, `docs/AP-CREDIT.md`) and the fixtures |
| [SECURITY.md](SECURITY.md) | How to report a vulnerability privately, and what's in scope |
| [docs/README.md](docs/README.md) | The full index |

## Licence

The code, including the MCP server's npm package, is under the [MIT licence](LICENSE). The data keeps its sources'
terms: [docs/API.md](docs/API.md#where-the-data-comes-from) says what you may reuse and how to credit it.
