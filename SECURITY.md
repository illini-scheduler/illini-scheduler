# Security policy

Illini Scheduler is an unofficial, student-run course planner for UIUC. Thank you for helping keep it and its users
safe.

## Reporting a vulnerability

Report it privately, not in a public issue, pull request or discussion:

1. **GitHub's private reporting** (preferred): [Report a vulnerability](https://github.com/illini-scheduler/illini-scheduler/security/advisories/new),
   or the Security tab, then "Report a vulnerability". Only the maintainers see it.
2. **Email**, if you can't use GitHub: illinischeduler@gmail.com, with "Security" in the subject.

Say what's affected (a page, an API endpoint, the review database, a workflow), how to reproduce it, and what someone
could do with it. A short proof of concept helps; screenshots of other people's data don't, and shouldn't exist.

We're a small volunteer team. We aim to reply within 7 days, keep you posted until it's fixed, and credit you in the
advisory and the changelog if you'd like. There's no bug bounty.

## What's in scope

| Part | Where |
| --- | --- |
| The site (static pages on GitHub Pages) | `web/`, illini-scheduler.github.io/illini-scheduler |
| The HTTP API and hosted MCP server (one Supabase Edge Function) | `api/`, `mcp/`, `/v1/` and `/mcp` |
| The review database, its row-level security and sign-in | `supabase/`, [docs/BACKEND.md](docs/BACKEND.md) |
| The MCP server package | `@illini-scheduler/illini-scheduler-mcp` |
| This repository's workflows and the status file | `.github/workflows/`, `status/` |
| The data pipeline and its published data | [illini-scheduler/data](https://github.com/illini-scheduler/data) (report there, the same way) |

Most worth reporting: anything that reveals who wrote a review (only a keyed hash of the address is kept, D100), lets
someone read, change or delete another person's rows, gets past the `@illinois.edu` check, runs script in a page, or
lets a pull request or comment get at the repository's secrets or write to `main`.

Not vulnerabilities, by design:

- The Supabase publishable key in the code and workflows. It can do only what row-level security allows (DECISIONS
  D85.2).
- Public data: everything in the exported JSON, `status/status.json` and posted reviews, which are public on purpose.
- What a student keeps in their own browser storage (docs/LIMITATIONS.md, "Storage shared with the organization's
  other Pages sites", #276).
- Course data that's wrong or out of date: open a normal issue.

Course Explorer, Self-Service, Rate My Professors and the university's own systems aren't ours. Report problems in
them to their owners, such as the University's Technology Services.

## Testing

- Use your own account and your own reviews. Don't read, change or delete anyone else's data; if you reach some by
  accident, stop, don't keep it, and tell us.
- No denial of service, load testing or high-volume automated scanning: the backend is a free Supabase project with
  CPU limits, and students rely on it before registration.
- No phishing or social engineering of maintainers or students, and nothing behind a NetID login.

If you follow these and report what you find to us first, we won't take action against you for it.

What we check on every change: who can reach each API route (`api/test/access.test.ts`), what the public key can reach
in the database (`supabase/tests/database/access.test.sql`), and, after each deploy, the live project from outside
(`api/scripts/access-check.mjs`). Each build also checks every page's Content-Security-Policy (`web/scripts/csp.mjs`),
and every data download is checked before it replaces the old copy (`tools/site_data_check.py`). docs/BACKEND.md,
Security checks, lists each check and its test.

## Supported versions

The project is a beta (0.x). Only the latest version, the one live on the site and on `main`, gets fixes. Fixes ship
as a new version; when a problem affected students, the [status page](https://illini-scheduler.github.io/illini-scheduler/status/)
says so ([docs/STATUS.md](docs/STATUS.md)).
