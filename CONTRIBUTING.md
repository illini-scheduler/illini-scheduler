# Contributing

Thank you for helping build Illini Scheduler. This guide covers how a change gets from your laptop to the live site:
branches, commits, pull requests, versions and releases.

- Setup and commands: the [README](README.md#run-it-locally). The docs index: [docs/README.md](docs/README.md).
- Writing an issue or a pull request (titles, templates, labels, milestones, assignees):
  [docs/ISSUES-AND-PRS.md](docs/ISSUES-AND-PRS.md).
- AI coding tools are welcome. [docs/AI-USE.md](docs/AI-USE.md) is the policy, and [AGENTS.md](AGENTS.md) (copied to
  [CLAUDE.md](CLAUDE.md)) is what the tools read.

## Your first change

1. Set up as in the README: `npm ci` in `web/` and `mcp/`, then `make data`. Data work (the pipeline, degree files,
   AP and IB credit) happens in [illini-scheduler/data](https://github.com/illini-scheduler/data).
2. Pick an issue, highest priority first (`priority: critical`, `high`, `medium`, `low`; `good first issue` is a good
   start), and assign yourself or ask on it, so two people don't do the same work. Every new issue gets one priority
   label: [docs/ISSUES-AND-PRS.md](docs/ISSUES-AND-PRS.md#priority) says which.
3. Branch, change, and run `make test-quick` and `make lint`. For a page, `make dev` and look at it at 1280px and
   375px.
4. Add a CHANGELOG line if students will notice, update the docs the change touches, and open a pull request.

## The flow

```text
main ─────────────●──────────────────────────────●── merge commit ──► deploy (pages.yml)
                   \                            /                 └─► tag vX.Y.Z + GitHub release (release.yml),
                    feature/x: commits ─► pull request                 when the branch bumped the version
                                          ├─ checks: test, versions, e2e
                                          └─ a review is welcome, not required
```

1. Branch from the latest `main` as `type/short-name`.
2. Commit, push and open a pull request. CI runs the checks, and GitHub asks the code owners for a review. Ask for one
   on anything risky; the ruleset doesn't require it (D91.4).
3. When the checks pass, merge it with a merge commit. `main` deploys, and if the branch ran `make release`, the
   release workflow tags it.

The data workflows and their commits live in [illini-scheduler/data](https://github.com/illini-scheduler/data) (#338),
so the only automation that writes here is the release workflow's tag. The ruleset files would let it through, but in
an organization that needs a GitHub App the organization owns, since GitHub refuses its Actions app as a bypass actor.
Until there is one (#346), the `v*` tag ruleset stays off so releases can still be tagged (#146, D91).

### Skipping the slow checks: `/no-checks-pr`

For a small change you've checked yourself, comment `/no-checks-pr` on its pull request. Only the project's
contributors as of 2026-11-27 can: the five logins in `.github/pr-command-users.txt`, who also need write access. The
list is locked:
`tools/test_rulesets.py` fails if anyone is added, it's read from `main` (so a pull request can't add its author), and
`/.github/` changes need the owners' review. Anyone else's command is answered and ignored, and so is a
`no-checks-pr` label they add by hand. Never on pull requests from forks. `commands.yml` runs `tools/pr-command.sh`:

| Comment | What happens |
| --- | --- |
| `/no-checks-pr` | Labels the pull request `no-checks-pr` and re-runs its CI without `test` and `e2e` (skipped jobs count as passed); `versions` still runs. Later pushes skip them too. Remove the label to bring them back from the next push |

It skips the safety net, so use it only for changes you've checked yourself. If something breaks, `main` is fixed by
the next pull request, as usual. `/no-checks-main`, which merged without checks or a review, was removed on
2026-11-30 (DECISIONS D89); commenting it only gets that answer.

## Branches

| Branch | What it is | Who writes to it |
| --- | --- | --- |
| `main` | What's live. Every push rebuilds and deploys the site (`pages.yml`) in a few minutes, with the data from illini-scheduler/data's `site-data` branch (#337). | Merged pull requests, and the release workflow's tags |
| `live-seats`, `availability` | Old copies, no longer written. Both moved to [illini-scheduler/data](https://github.com/illini-scheduler/data) with the workflows that replace them (#338), next to its `site-data` branch. | Nobody. Never branch from them or merge them |
| `type/short-name` | One piece of work, branched from the latest `main` | You |

Work branch types:

| Type | For |
| --- | --- |
| `feature/` | Something new people can use: `feature/program-search` |
| `fix/` | A bug: `fix/gened-chip-wrap` |
| `docs/` | Docs only |
| `chore/` | Tooling, CI, dependencies, refactors nobody sees |
| `data/` | Hand-kept data, which now lives in [illini-scheduler/data](https://github.com/illini-scheduler/data) (`data/degrees/*.yaml`, `data/name_overrides.csv`, `data/notes/` and so on) |
| `hotfix/` | An urgent fix to the live site, released as a patch straight away |
| `release/` | Only a version bump, when it isn't part of a feature branch |

Lower case with hyphens. CI fails a pull request from a branch named any other way.

```sh
git switch main && git pull
git switch -c feature/program-search
# ...commit...
git push -u origin feature/program-search
gh pr create --fill          # or open it on GitHub
```

Keep branches short-lived: a few days, a week at most. A bigger change goes in as several pull requests (the issue's
sub-issues are a good split), each one leaving `main` working. A branch nobody has pushed to in two weeks should be
finished, split or closed.

**When `main` moves on,** bring it in with `git fetch && git merge origin/main` (GitHub's "Update branch" button does
the same merge) and resolve conflicts on your branch, never on `main`. Rebase only a branch nobody else has pulled.
After the merge, read CHANGELOG.md once: when `main` released a version while your branch was open, git can move your
**Unreleased** lines into that version's section without a conflict. Move them back under **Unreleased**; a released
section must match its GitHub release.

## Commits

- One line saying what changes, in the imperative, under ~72 characters: "Degree checklist: search programs by name or
  acronym". A body for the why when it isn't obvious.
- `data:` is reserved for the bots' commits, so a person's commit is easy to tell apart.
- A commit should leave the build working, so a bisect can land anywhere.

## Pull requests

1. Open one against `main`. The template asks for the issues it closes, what changed in a few bullets and a one-line
   test summary ([docs/ISSUES-AND-PRS.md](docs/ISSUES-AND-PRS.md#pull-requests)). AI coding tools are fine; when one
   wrote most of the pull request, say so in one line ([docs/AI-USE.md](docs/AI-USE.md)).
2. CI runs these checks, and all must pass:
   - `test`: lint, type checks and unit tests (about 2 minutes)
   - `versions`: the version files agree, CHANGELOG covers the version, the version only goes up, and the branch name
     follows the convention
   - `e2e`: the Playwright suite against this branch's build, when it changes `web/` or `mcp/`, with the data from
     illini-scheduler/data's `site-data` branch (#337). `pages.yml` runs the whole suite again after merge.

   Before you push, `make test-quick` (or `python -m tools.quick_test`) runs only the unit tests for what changed since
   `origin/main`: a changed module's own test file, and the Vitest tests that import a changed file. It takes seconds
   where `make test` takes a minute or more, and keeps a laptop quiet; CI still runs everything. On a laptop, run
   Playwright with `--workers=1`.
3. **Review.** The checks above have to pass; an approving review is welcome but not required (D91.4). GitHub requests
   reviewers from [`.github/CODEOWNERS`](.github/CODEOWNERS) by path. When you review, review for what the pull
   request says it does: does it do that, are the tests real, and does the CHANGELOG line read right for students.
4. Merge with **a merge commit** (the default), so each branch's history stays readable on `main`.
5. The branch is deleted automatically (the repository's "Automatically delete head branches" setting). GitHub keeps a "Restore branch" button on the pull
   request. Locally: `git switch main && git pull --prune && git branch -d feature/program-search`.

## Versions

One version number for the whole repo, in `pyproject.toml`, `web/package.json` and `mcp/package.json` (and their lock
files), always the same. The MCP server's package and the GitHub release carry it too. It follows
[Semantic Versioning](https://semver.org/). Until 1.0:

| Bump | When | Example |
| --- | --- | --- |
| minor `0.X.0` | A new page or feature, a change in behaviour people will notice, or anything that breaks old share links or saved data | Tracks in the degree checklist, the HTTP API |
| patch `0.17.X` | Fixes, wording, speed, and docs about the site | A gen-ed chip that wrapped |
| pre-release `0.X.0-beta.N` | Part of a bigger change, put live to try out | `0.2.0-beta.1` before the redesign was finished |
| none | Data refreshes, CI and tooling, internal docs | The nightly refresh, this file |

Never edit the version files by hand. `make release` keeps them in step, and CI fails if they disagree. `make version`
checks them locally.

1.0.0 is for when the site is ready to be relied on outside the beta: degree data checked by hand. A
1.0.0 went out by mistake on 2026-11-27; its tag and release were deleted and the same changes re-released as 0.17.0
(DECISIONS D69). CI's `versions` check lets the version go down only when the higher one has no tag, as then.

## Changelog

[CHANGELOG.md](CHANGELOG.md) lists what changed in each version, for the people using the site. Add your line under
**Unreleased** in the same pull request as the change, under Added, Changed, Fixed or Removed. Leave out changes nobody
will notice. CI warns, without failing, when code changed but the changelog didn't.

The exported JSON is a public API ([docs/API.md](docs/API.md)). A new field needs a row there, merged before the data
repository's change that adds it: its tests and nightly run check the export against this file. Renaming or removing a
field, or changing what it means, also raises `DATA_FORMAT` in the data repository's `pipeline/export.py` and gets a
line under **Changed** or **Removed**.

## Releasing

1. On the branch that finishes the work (or a `release/0.18.0` branch from `main`):

   ```sh
   make release V=minor          # or patch, 0.18.0-beta.1
   git commit -am "Release 0.18.0"
   ```

   This moves every version file to 0.18.0 and turns Unreleased into `## [0.18.0] - <today>` with a fresh, empty
   Unreleased above it. Read the section once more: it becomes the release notes.
2. Push and open the pull request. CI checks the new version is higher than `main`'s and not tagged yet.
3. Merge it. The **Release** workflow (`release.yml`) tags the merge commit `v0.18.0`, publishes a GitHub release with
   that changelog section (pre-releases marked as such) and attaches the MCP server package
   (`illini-scheduler-mcp.tgz`). The deploy runs at the same time.

Don't create `v*` tags by hand: the workflow tags the commit that actually reached `main`. To re-run a release that
failed, use "Run workflow" on the Release workflow in the Actions tab; it only does what's missing.

**Hotfix:** branch `hotfix/short-name` from `main`, fix it, `make release V=patch`, open the pull request, merge.

## Who owns what

Each service belongs to the GitHub organization or to the shared project account (email `illinischeduler@gmail.com`),
not to one maintainer, so nothing is lost when someone leaves (#346, D94, D146). The project account's passwords and
recovery codes are in the shared vault. Never put one in the repository or an issue.

| Service | Owned by |
| --- | --- |
| GitHub organization `illini-scheduler` (this repository and illini-scheduler/data) | Owners: kamransingri, and the project account `illinischeduler`, invited as the second owner on 2026-12-11 (#495) |
| Supabase project `gdohyixadwipbmeennlt` (the API, the hosted MCP server, reviews, saved data) | The project account's Supabase organization (D94) |
| npm package `illini-scheduler-mcp` | The npm user `illini-scheduler`, on the project account. `release.yml` publishes it with trusted publishing and no token ([docs/BACKEND.md](docs/BACKEND.md), Secrets) |
| GitHub Packages `@illini-scheduler/illini-scheduler-mcp` | The GitHub organization (D90) |
| Old Supabase project `ttmnndoukapuazzqyxhi`, unused since D94 | ishaanmanoor's own account, until it's deleted (#495) |
| The shared vault | Who can open it isn't written down yet (#495) |

## Repository settings (owner)

These need admin rights on the repository, so they're kept as files to apply rather than applied by the workflows:

- **Rulesets.** Settings, then Rules, Rulesets, New ruleset, Import a ruleset, once for each file in
  `.github/rulesets/`. From a terminal:
  `gh api -X POST repos/illini-scheduler/illini-scheduler/rulesets --input .github/rulesets/main.json`.
  - `main.json`: `main` can't be deleted or force-pushed. Changes arrive through pull requests with `test`,
    `versions` and `e2e` passing; no approval is required (D91.4). (`e2e` passes when it has
    nothing to test, so a docs change isn't held up.)
  - `version-tags.json`: `v*` tags can't be created, moved or deleted by hand.
  - GitHub Actions can't be let through a ruleset in an organization, so both let deploy keys and admins through
    instead (D140, D145). The two workflows that need it use their own write deploy key, each a secret of an
    environment whose deployments are limited to `main`: `status.yml` with `STATUS_DEPLOY_KEY` (environment `status`)
    and `release.yml` with `RELEASE_DEPLOY_KEY` (environment `release`). Those two stay the only write deploy keys.
  - The files are the source of truth: change a rule here first, then apply it. To update a ruleset that's already
    on: `gh api repos/illini-scheduler/illini-scheduler/rulesets` lists them with their ids, then
    `gh api -X PUT repos/illini-scheduler/illini-scheduler/rulesets/<id> --input .github/rulesets/main.json`.
  - Applied (#146, D91, D145): `main.json` since 2026-11-30, and `version-tags.json` once `release.yml` tags with
    `RELEASE_DEPLOY_KEY`.
- **Settings, General, Pull Requests:** keep "Allow merge commits" on and tick "Automatically delete head branches"
  (D142.1).
