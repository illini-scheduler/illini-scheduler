# Illini Scheduler MCP server

Ask your own AI app about UIUC courses and get answers from Illini Scheduler's data instead of the model's memory. It
works with Claude, ChatGPT, Gemini, Perplexity, Grok, Codex, Cursor, VS Code and any other
[MCP](https://modelcontextprotocol.io) client, by web address or as a local server. Try asking:

- "Find me a 3-credit Humanities gen-ed that's also Non-Western, with a high GPA, offered next term."
- "Which CS 124 lectures are open for Spring 2027, and who teaches them?"
- "Compare the professors for STAT 100 by GPA and Rate My Professors."
- "Build me a Spring 2027 schedule with CS 124, MATH 231 and RHET 105: nothing before 10am, Fridays off, and noon to 1pm free."

It's read-only. It reads the site's public JSON ([docs/API.md](../docs/API.md)) from GitHub Pages, the same files the
site loads in your browser, and never registers you for anything or changes anything. The data is unofficial and can be
out of date, so check sections, seats and restrictions in Course Explorer and Self-Service before you register.

## Tools

| Tool | What it answers |
| --- | --- |
| `term_info` | The current and next term, first and last day of classes, breaks, and when the data was built |
| `search_courses` | Courses by code, nickname or title words, subject, gen-ed, credit hours, average GPA and term; professors by name |
| `get_course` | One course: description, prerequisites, gen-eds, GPA, when it's offered, and every section of a term (CRN, times, room, instructors, restrictions, finals; seats aren't tracked) with each professor's GPA and Rate My Professors ratings |
| `find_geneds` | The site's gen-ed finder: courses that count for the gen-eds you name, ranked by the site's best-pick score |
| `build_schedules` | The site's schedule builder: the top conflict-free schedules for a list of courses, with locked CRNs, must-haves (earliest start, latest end, days off, blocked times) and one of the site's five presets for what matters to you. Each schedule has its CRNs, sections, warnings and a link that opens it in the builder; when nothing fits, it says why |
| `check_seats` | One course's seats now: reads its Course Explorer page and returns each section's CRN, code, type and availability (Open, Closed, Open (Restricted)...), with when it was read. Only when you ask about a course; the same course is answered from a 2-minute cache, and a busy Course Explorer says to try again in a minute (#410) |

Every answer includes the term it covers and when the data was built (`data.built_at`). `build_schedules` ranks the
way the site does for someone who just opened it: default best-pick weights, and no About you, so restrictions are
only checked once the student opens the link.

## Set it up

**With nothing to install:** the same server runs at `https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api/mcp` ([docs/BACKEND.md](../docs/BACKEND.md)). AI
apps that add connectors by URL (Claude, ChatGPT, Gemini, Perplexity, Grok, Mistral, VS Code) can use that address;
it needs no key. Apps that start a local server take the steps below. The site's
[Use it from your AI app](https://illini-scheduler.github.io/illini-scheduler/ai/) page has the steps for each app, with copy buttons.

You need [Node.js](https://nodejs.org) 20 or newer. Every release of the site publishes the server to npm as
[`illini-scheduler-mcp`](https://www.npmjs.com/package/illini-scheduler-mcp), with provenance, and `npx` (part of
Node.js) downloads and starts it, so there's nothing else to install. `npx -y illini-scheduler-mcp` starts the newest
version.

**Claude Code**

```sh
claude mcp add illini-scheduler -- npx -y illini-scheduler-mcp
claude mcp get illini-scheduler     # should say "Connected"
```

On Windows (not WSL), put `cmd /c` before `npx`. Add `--scope user` to have it in every project, not just the
current folder.

**Claude Desktop.** Open Settings, then Developer, then **Edit Config**. That opens `claude_desktop_config.json`:
`%APPDATA%\Claude\` on Windows, `~/Library/Application Support/Claude/` on macOS. Add this and restart Claude Desktop:

```json
{
  "mcpServers": {
    "illini-scheduler": {
      "command": "npx",
      "args": ["-y", "illini-scheduler-mcp"]
    }
  }
}
```

**Codex and Gemini CLI**

```sh
codex mcp add illini-scheduler -- npx -y illini-scheduler-mcp
gemini mcp add --scope user illini-scheduler npx -- -y illini-scheduler-mcp
```

**Cursor** takes the same JSON as Claude Desktop, in `~/.cursor/mcp.json`.

**Other apps** take the same command, `npx -y illini-scheduler-mcp`, in their MCP settings.
Apps that only accept a URL use `https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api/mcp`.

**A fixed version.** Use `illini-scheduler-mcp@X.Y.Z` (for example `illini-scheduler-mcp@0.18.0`) to stay on that
version.

**Without npm.** Each release on the [releases page](https://github.com/illini-scheduler/illini-scheduler/releases)
also has the package as a file: `npx -y` with
`https://github.com/illini-scheduler/illini-scheduler/releases/latest/download/illini-scheduler-mcp.tgz` starts the
newest one, and `illini-scheduler-mcp-X.Y.Z.tgz` a fixed version. npx keeps a copy it downloaded from a link and
doesn't update it: to get a newer one, delete npx's folder (`~/.npm/_npx`, or `%LocalAppData%\npm-cache\_npx` on
Windows) and restart your app. The npm name doesn't have this problem.

**From a copy of the repository**, to try changes before they're released:

```sh
git clone https://github.com/illini-scheduler/illini-scheduler
cd illini-scheduler/mcp
npm ci
npm run build        # writes dist/index.js
```

Then use `node /full/path/to/illini-scheduler/mcp/dist/index.js` as the command instead of `npx -y illini-scheduler-mcp`.
On Windows, write the path in Claude Desktop's config with forward slashes (`C:/Users/you/illini-scheduler/mcp/dist/index.js`)
or doubled backslashes.

**From GitHub Packages.** Each release is also published as `@illini-scheduler/illini-scheduler-mcp` on GitHub's npm
registry. GitHub asks for a token to install from it, even though the package is public, so npm is simpler. To use it, make a [personal access token (classic)](https://github.com/settings/tokens) with only
`read:packages`, and add these two lines to `~/.npmrc`:

```text
@illini-scheduler:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=YOUR_TOKEN
```

Then the command is `npx -y @illini-scheduler/illini-scheduler-mcp`.

## Options

| Environment variable | Default | What it does |
| --- | --- | --- |
| `ILLINI_SCHEDULER_DATA` | `https://illini-scheduler.github.io/illini-scheduler/data` | Where to read the data: another URL, or a local folder such as `../web/public/data` after `make data` |

Files are cached in memory for 30 minutes. The site rebuilds once a night.

## Working on it

- `src/tools.ts` builds each tool's answer from the JSON. The search, the gen-ed filters, the best-pick score and the
  schedule generator are imported from `web/lib`, so the server always ranks things the way the site does.
- `src/server.ts` registers the tools and their descriptions with the MCP SDK. Each tool's arguments are in
  `src/schemas.ts`, and `src/answers.ts` reads the files and answers. The HTTP API in [`api/`](../docs/BACKEND.md)
  uses the same two files, so the API and the server always give the same answers.
- `src/source.ts` fetches and caches the files and imports nothing from Node, so the API's Edge Function can use it;
  `src/data.ts` adds reading a local folder.
- `npm test` builds `dist/index.js` and runs Vitest against the saved data in `test/fixtures/data`, including a run of
  the built server over stdio. `npx tsc --noEmit` type-checks. `make test` and `make lint` at the repo root run both.
- `node scripts/make-fixtures.mjs` refreshes the saved data from the live site (or pass a folder). Do it when the data
  format changes (`format_version` in `meta.json`).
- `npm run smoke` is the package as people get it: it packs it, installs it into an empty folder, starts it with
  `npx` against the saved data and calls every tool once. CI runs it.
- Releases: the package has the site's version (`tools.release` moves `package.json` with the rest) and is one file,
  `dist/index.js`, with no dependencies to install. The Release workflow builds it from the tagged commit and attaches
  it to the GitHub release, publishes it to GitHub Packages as `@illini-scheduler/illini-scheduler-mcp` with the
  workflow's own token, and publishes it to npm once the repository has an `NPM_TOKEN` secret.
