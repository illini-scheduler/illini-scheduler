# Status page and incidents

What students see when something breaks, how it gets there, and what a maintainer or an AI agent does from the first
sign of trouble to the report afterwards. The rules behind it are DECISIONS D124.

## What students see

- **The status page** (`/status/`): each part of the site (Website, Course data, API and AI apps, Reviews) as
  Working, Partly working, Maintenance or Down, with a bar for each of the last 90 days (green, yellow for partly
  working, red for down, blue for maintenance; today on the right, and hovering a bar names the day and the
  incident); hovering or tapping a day's bar opens a card with that day's incidents, every update and the report, and
  its maintenance (D130); maintenance coming up; and the last 90 days, each with its report. The footer links it.
- **The banner** at the top of every page: a banner someone set, maintenance under way, the worst open incident, the
  build's own notice that its data came from the backup copy of Course Explorer, or, for a day after an incident is
  resolved, a green "Fixed" with its resolving update. Green when something's fixed, yellow when part of the site is
  partly working, red when it's down, blue for maintenance and other news (D129). Hide keeps that message hidden in
  the student's browser (`illini-scheduler:banner-hidden:v1`, on Your data) through reloads and new updates; another
  incident, or the same one turning into an outage, shows a banner again. So write the resolving update as what works
  again: it's the green banner's text.

Both read one file, [`status/status.json`](../status/status.json): the copy in the build, then the live one from GitHub
(`raw.githubusercontent.com`, cached for up to 5 minutes), so an update shows without a deploy. Pushing a change to
`status/` doesn't redeploy the site.

## The file

```json
{
  "version": 1,
  "updated_at": "2026-12-05T22:30:00Z",
  "banner": { "level": "maintenance", "text": "The site is down for 10 minutes at 9pm.", "until": "2026-12-06T03:10:00Z" },
  "components": [{ "id": "data", "name": "Course data", "about": "..." }],
  "maintenance": [{ "id": "...", "title": "...", "components": ["site"], "starts_at": "...", "ends_at": "...", "text": "..." }],
  "incidents": [
    {
      "id": "2026-12-05-data-from-mirror",
      "title": "Section notes and some professors are missing",
      "impact": "minor",
      "components": ["data"],
      "started_at": "2026-12-05T17:52:00Z",
      "resolved_at": null,
      "auto": "data-backup",
      "quiet": false,
      "updates": [{ "at": "...", "status": "identified", "text": "..." }],
      "report": null
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `impact` | `minor` (Partly working, a yellow banner), `major` (Down, a red banner) or `maintenance` |
| `updates` | Newest first. `status` is `investigating`, `identified` (cause found), `monitoring` (fixed, watching) or `resolved` |
| `auto` | The check that owns the incident: it resolves the incident when the check passes again. Set it on an incident you open by hand for a problem the check also sees, so it doesn't open a second one |
| `quiet` | On the status page only, not in the banner or the bars (site updates paused: the site still works) |
| `report` | After it's resolved: what happened, why, and what changed so it doesn't happen again |
| `banner.until` | When the banner stops showing on its own; `null` keeps it until it's cleared |

Never edit the file by hand when the tool can do it: `tools/status.py` checks every field before it writes, and the
site ignores a file it can't read (parseStatus in `web/lib/status.ts`). Times are UTC; the page shows Central time.

## The check

`status.yml` runs `python -m tools.status check` every 30 minutes, started by the database's `start-status-check`
pg_cron job (D153, docs/BACKEND.md) with GitHub's schedule as the backup. Each check opens an incident when it fails and
resolves its own incident when it passes again. A failure is asked 3 times, 20 seconds apart, before it counts.
GitHub throttles its own schedule to about one run in 3 hours, so most checks are the database's. Those start through the
API with a token, so the Actions list says "Manually run by" the token's owner; the run's name says where it came from:
"Status check every 30 minutes (started by the database)" or "Status check (GitHub schedule, the backup)".

| Check (`auto`) | Fails when | Incident |
| --- | --- | --- |
| `site-down` | The home page doesn't answer 200 | Website, major |
| `data-backup` | `meta.json` says the current or next term didn't come from the Course Explorer API (`source` isn't `cis-api`) | Course data, minor |
| `data-stale` | `meta.json`'s `built_at` is more than 48 hours old | Course data, minor |
| `api-down` | The API's `/health` doesn't answer 200 | API and AI apps, major |
| `deploys-failing` | The last finished `pages.yml` run on `main` failed | Website, minor, quiet |

When the check opens an incident, the workflow run fails once on purpose, so GitHub emails the people who watch the
repository's Actions. The workflow commits to `main` with a deploy key (D140): `STATUS_DEPLOY_KEY`, the write deploy
key titled `status.yml`, which the `main` ruleset lets through. It's a secret of the `status` environment, whose
deployments are limited to `main`, not a repository secret; it and `release.yml`'s key (D145) must stay the only write deploy keys. Only the
`publish` job reads it: it runs from `main`, after the check, and pushes nothing but `status/status.json`. If the key
is ever removed, a change fails the run and its summary shows it for a person to post in a pull request (step 6).

## How to write updates

Say what students see, what to do instead, and when it should be fixed. No names: an update never says who wrote it
(a person, a bot or an AI tool); git history keeps that. Short sentences, no blame, no jargon.

## When something breaks

The same steps for a maintainer and for an AI agent working for one. An AI agent writes only what it has checked,
and asks its person before deploying without the
checks or touching the data repository.

1. **Look.** `python -m tools.status show`, the latest `pages.yml` and data repository `nightly.yml` runs
   (`gh run list --workflow pages.yml --limit 3`), and the live site.
2. **Post within 30 minutes**, even before the cause is known. Students only need to know what doesn't work and what
   to do instead:
   ```sh
   python -m tools.status open --id 2026-12-06-search-down --title "Course search isn't working" \
     --impact major --components site --text "Searching shows no courses. Course pages still open from their links."
   ```
   Or, without a clone: `gh workflow run status.yml -f action=open -f id=... -f title=... -f impact=major -f components=site -f text=...`,
   which commits it itself.
   If the check already opened one, post updates to its id instead of opening another.
3. **Update** each time something changes (`identified` when the cause is found, `monitoring` once a fix is live):
   `python -m tools.status update --id ... --status identified --text "..."`.
4. **Get back to working.** Fix it the usual way: a branch and a pull request, or a direct push when the person says
   so. If good code can't deploy because of the data (the 2026-12-05 case), a person may start `pages.yml` by hand with
   `skip_checks`. Data problems are fixed in illini-scheduler/data; its nightly run can be started by hand, but it
   reads Course Explorer only between 3am and 7am Central.
5. **Resolve with a report**: what students saw, why it happened, how long it lasted, and what changed so it won't
   happen again. Plain sentences, numbers not adjectives:
   `python -m tools.status resolve --id ... --text "Search works again." --report "..."`.
6. **Commit** `status/status.json` on a `chore/status-...` branch (`git commit -m "Status: resolve
   2026-12-06-search-down"`), open a pull request and merge it once its checks pass; the site picks it up within 5
   minutes, and no deploy runs. The workflow does this step itself, straight to `main`.

## Maintenance

- A banner for a while: `python -m tools.status banner --level maintenance --text "..." --until 2026-12-06T03:10:00Z`;
  `banner --clear` removes it.
- A window that shows on the status page beforehand and as Maintenance while it runs:
  `python -m tools.status maintenance --id ... --title ... --components site --starts ... --ends ... --text "..."`.

## Data from the backup copy

When the data repository's nightly read misses Course Explorer's 3am to 7am Central window, the terms come from
Wade's mirror, which has no section notes (so no restrictions) and lacks some professors. Since 2026-12-05:

- the data repository tries once an hour across the window and never publishes the mirror over a term it read from
  the API (its `tools/check_export.py` and `tools/nightly_gate.py`);
- the site shows its own banner and status page notice for those terms (`dataNotice` in `web/lib/status.ts`);
- the browser tests that need the API's data (`needsFullData()` in `web/tests/e2e/full-data.ts`) skip with that reason
  instead of stopping every deploy, and run again once the data is back;
- the check opens a `data-backup` incident and resolves it when both terms come from the API again.
