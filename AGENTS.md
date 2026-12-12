# Instructions for AI coding tools

Read by AI coding tools working on Illini Scheduler. [CLAUDE.md](CLAUDE.md) is a copy of this file for Claude Code:
change both together, so they stay the same. The rules for people are in [CONTRIBUTING.md](CONTRIBUTING.md) and
[docs/AI-USE.md](docs/AI-USE.md); they apply to you too. Where this file and those disagree, those win: fix this file.

## 1. First, every session: start from the latest `main`

Before you read or edit any code, run:

```sh
git fetch origin
git status            # commit or stash anything uncommitted first
git switch main && git pull --ff-only
git switch <branch>   # the branch you're working on, if it isn't main
git merge main        # resolve conflicts here, on the branch
```

Don't skip this because the clone looks recent: others merge into `main` every day.
Working from an old copy means your pull request quietly undoes what `main` already changed.

If `git pull` says `refusing to merge unrelated histories` or `Not possible to fast-forward`, the clone is from before
the history rewrite (#183). Stop and tell the person: don't merge the two histories. Once they've saved anything
unpushed, `git reset --hard origin/main` fixes `main`.

## 2. What this repository is

An unofficial course planner for UIUC students, live at https://illini-scheduler.github.io/illini-scheduler/. A Python
pipeline in [illini-scheduler/data](https://github.com/illini-scheduler/data) reads public sources and exports JSON to its `site-data` branch (#339);
this repository downloads it (`make data`), and a Next.js static export turns that JSON into about 7,100
course pages plus the gen-ed finder, degree checklist, schedule builder and reviews. The same JSON feeds an MCP
server and an HTTP API. Signing in is optional: signed out, the only student data on a server is a review a student
chooses to post (#318); signed in, their plans and settings are also saved to their account (#151, D154).

| Path | What's there |
| --- | --- |
| `web/` | Next.js 15 App Router, TypeScript, Tailwind 4. Pages in `web/app/`, components in `web/components/`, the logic (search, ranking, schedule generator, degree checks) in `web/lib/`. Vitest tests in `web/tests/unit/`, Playwright in `web/tests/e2e/` |
| `mcp/` | The MCP server. `src/schemas.ts` (arguments) and `src/answers.ts` (answers) are shared with `api/`; search and ranking are imported from `web/lib` |
| `api/`, `supabase/` | The HTTP API at `/v1/` and the hosted MCP server at `/mcp`, as one Supabase Edge Function that reads no database; the database's migrations and pgTAP tests in `supabase/migrations/` and `supabase/tests/` ([docs/BACKEND.md](docs/BACKEND.md)) |
| `tools/` | Repo tooling: `release.py` (versions), `quick_test.py`, `site-data.sh` (downloads the data), `status.py` (the status page), `contributors.py` (the footer's list), `test_rulesets.py`. The only Python here |
| `docs/` | Reference docs, indexed in [docs/README.md](docs/README.md). `docs/API.md` documents every exported file and field; the data repository's tests check its export against it |
| illini-scheduler/data | Not here: the pipeline (`pipeline/`), the hand-kept data (`data/degrees/*.yaml`, AP, IB and test credit, notes...), `fixtures/`, the workflows that read sources, and the one-commit `site-data`, `live-seats` and `availability` branches. Its own CLAUDE.md covers data work |
| `.github/` | Workflows, issue and pull request templates, CODEOWNERS, rulesets |

## 3. Commands

```sh
(cd web && npm ci) && (cd mcp && npm ci)
make data                          # download the nightly export from illini-scheduler/data (no Python)
make test-quick                    # only the unit tests for what changed since origin/main
make test                          # Vitest (web and mcp)
make lint                          # ESLint, tsc, Knip (unused exports)
make lint-tools test-tools         # ruff, mypy, pytest for tools/ (pip install -r requirements.txt)
make test-api                      # api/: type-check and Vitest (needs `npm ci` in api/ and mcp/)
PAGES_LIMIT=50 make build          # static export with 50 course pages instead of ~7,100
cd web && npx playwright test <spec> --workers=1
```

Keep the load on the person's laptop light: prefer `make test-quick` and `PAGES_LIMIT` builds, run Playwright with
`--workers=1` and only the specs you touched, and stop `make serve` or `make dev` when you're done. CI runs everything.

On Windows: the repository may sit in a synced folder (OneDrive); a full build writes about 28,600 files, so suggest
pausing sync first. The "lower-case course URL redirects" Playwright test fails locally because the file system
ignores case; it passes on CI. Write files as UTF-8 explicitly.

## 4. Rules CI or reviewers enforce

**Branches and pull requests**

- Work on a `type/short-name` branch from the latest `main`: `feature/`, `fix/`, `docs/`, `chore/`, `data/`,
  `hotfix/`, `release/`. Lower case with hyphens; CI fails other names.
- Changes reach `main` through a pull request with `test`, `versions` and `e2e` passing (a review is welcome, not
  required), merged with a merge commit. Push straight to `main`, or comment `/no-checks-pr` on a pull request (CONTRIBUTING.md),
  only when the person explicitly tells you to.
- Never branch from, merge or push to `live-seats`, `availability` or `site-data` (in illini-scheduler/data, #338): each
  is one commit a workflow replaces. This repository's old `live-seats` and `availability` branches are no longer written.
- Don't commit, push, open pull requests or comment on issues unless the person asked.

**Versions and the changelog**

- Never edit version numbers by hand (`pyproject.toml`, `web/package.json`, `mcp/package.json` and their lock files).
  `make release V=patch|minor` changes them all and turns **Unreleased** into the new version. The project is a beta,
  before 1.0: never a major bump unless the person says it's time for 1.0 ([CONTRIBUTING.md](CONTRIBUTING.md), Versions).
- Never create, move or delete `v*` tags. `release.yml` tags the commit that reaches `main`.
- A change people will notice gets one line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md), under Added,
  Changed, Fixed or Removed, written for students. Internal changes get none.

**The data** (the pipeline and the data files are in illini-scheduler/data; these rules hold there too)

- Facts the site shows (degree requirements, AP, IB, SAT and ACT credit, restrictions, sections, grades) are copied
  word for word from their source or parsed by tested code. Never write, guess or fill them in from memory. If a source
  can't be read, leave the data empty and say so. Where our copy must differ from the source, add a `fix` note that
  quotes both (the data repository's docs/AP-CREDIT.md and docs/DEGREE-DATA.md).
- Nothing behind a NetID login (Self-Service, Canvas, DARS) is ever fetched or scraped.
- The exported JSON is a public API. A new field needs a row in [docs/API.md](docs/API.md), merged here first, or the
  data repository's tests and nightly run fail. Renaming or removing a field, or changing its meaning, also raises
  `DATA_FORMAT` in the data repository's `pipeline/export.py`.
- Fixtures are saved from the real source with the commands in the data repository's `fixtures/README.md`, never
  edited by hand. `web/tests/unit/fixtures/bundle-parity.json` is a copy of its `fixtures/bundle-parity.json`: change both.

**Students' data and AI**

- Everything a student enters stays in their browser and their share link. No page sends it to a server or calls an
  AI API. There are three exceptions. A review the student posts (#132) goes through `POST /v1/reviews` to
  `private.reviews` in Supabase after a Google sign-in with an @illinois.edu address. Only a keyed hash of the address
  is stored, never the address, the sign-in is deleted after posting, and anyone sees reviews only through the
  `course_reviews` views, which never show who wrote a review (docs/BACKEND.md, DECISIONS D86, D100, D101). And
  when a student presses "Show the next buses there" (#97), the location of one MTD stop from the public timetable, the
  stop nearest their class, goes to `GET /v1/departures`: never their schedule, classes, home or position, and it is
  never logged (DECISIONS D132.4, D133; approved by the owner). And while a student is signed in (#151), the keys in
  `SYNC_KEYS` (`web/lib/saved.ts`: plans, cart, schedule rules, My courses, About you, score weights) go through
  `PUT /v1/me/saved` to `private.saved_data`, under a keyed hash of the address made differently from the reviewer
  hash. Where they live, review drafts and banners are never saved there. The sign-in page shows what's kept and
  that it's never sold before the first sign-in, and Your data downloads and deletes it (D154; approved by the owner).
- The MCP server and the API keep nothing between requests and never log the arguments of a call.

**When something breaks**

- Follow [docs/STATUS.md](docs/STATUS.md): post an incident with `python -m tools.status open ...` within 30
  minutes (what students see and what to do, never who wrote it), update it as you learn more, and resolve it with a report. Write only what you have checked. Ask
  the person before deploying with `skip_checks` or starting the data repository's workflows.

**Code**

- The site, the MCP server and the API must agree. Put shared logic in `web/lib` and import it; a new API endpoint the
  MCP server should offer goes in `mcp/src/schemas.ts` and `mcp/src/answers.ts`.
- Keep changes to what was asked. Match the style of the file you're in. Add or update tests for what you change.
- Commit messages: one imperative line under ~72 characters ("Degree checklist: search programs by name"). The
  `data:` prefix is reserved for the bots.

## 5. Keep the docs true

Update the doc in the same change as the behaviour it describes:

| You changed | Update |
| --- | --- |
| Anything students notice | `CHANGELOG.md` (Unreleased), and `README.md` if it changes what a page does |
| A judgment call (a threshold, a rule, a trade-off) | `docs/DECISIONS.md`: a new numbered entry at the end, with the date and issue |
| Something the site can't do, or does approximately | `docs/LIMITATIONS.md` |
| An exported JSON field, or an API endpoint | `docs/API.md` |
| A page's layout, a token or a shared component | `docs/DESIGN.md` (Part 5 says what each page may hold) |
| Degree, AP, IB or test credit formats | The data repository's `docs/DEGREE-DATA.md`, `docs/AP-CREDIT.md` |
| A workflow, a `make` target or a command | `README.md` (Commands, Automation) |
| How work is branched, reviewed or released | `CONTRIBUTING.md`, and this file and `CLAUDE.md` |
| How AI is used, or what is sent to AI services | `docs/AI-USE.md` |
| An incident, maintenance or the status check | `status/status.json` with `tools/status.py`, `docs/STATUS.md` |

Write docs the way the existing ones are written: short, plain sentences in sentence case; say what changes for
students; name files, functions and fields; give numbers, not adjectives. No emoji, no em dashes, no `[Feature]` tags.

## 6. Issues and pull requests

- Issue titles and bodies follow [docs/ISSUES-AND-PRS.md](docs/ISSUES-AND-PRS.md) and the templates in
  `.github/ISSUE_TEMPLATE/`: Bug report, Task and Parent (with GitHub sub-issues), the last two with "Where it goes".
  Data issues open in illini-scheduler/data; questions and ideas go to Discussions.
- Every issue gets a kind label, an area label, a milestone and one priority label: `priority: critical` (site down or
  wrong data students could act on), `priority: high` (blocks a milestone or registration, or a project-wide risk),
  `priority: medium` (normal work) or `priority: low` (nice to have). Work on the highest priority first.
- A pull request title reads like a commit with the issues it closes: "Area: what changes (#N)". The body is short:
  `Closes #N`, a few bullets on what people will notice, and a one-line **Tests:** summary. A change to a page shows
  it before and after at 1280px and 375px.
- When an AI tool wrote most of a pull request, the description says so in one line.
