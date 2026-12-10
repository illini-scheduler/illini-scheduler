# AI use policy

This policy covers how AI tools are used to build Illini Scheduler, what the site sends to them (nothing), and how AI
tools may read its data. Last updated 2026-12-05. Change this page in the same pull request as anything it describes.

## Building the site

- **AI coding tools are allowed** for code, tests, docs and issues.
- **A person is responsible for every change.** A person opens and merges every pull request, and the checks (`test`,
  `versions`, `e2e`) must pass whoever or whatever wrote it. A review is welcome but not required
  ([CONTRIBUTING.md](../CONTRIBUTING.md)).
- **Start every session from the latest `main`.** Before an AI tool edits anything, pull `main` and merge it into your
  branch (`git switch main && git pull`, then `git switch <your-branch> && git merge main`). A tool working from an old
  copy builds on code that has since changed, and its pull request brings back what `main` already fixed or removed.
  [AGENTS.md](../AGENTS.md) tells AI tools to do this first; check that they did.
- **The tools read [AGENTS.md](../AGENTS.md).** It holds the repository's rules for AI tools: commands, what CI
  enforces, where data comes from and which doc to update. [CLAUDE.md](../CLAUDE.md) is a copy for Claude Code. Change
  both together, in the same pull request as the rule they describe.
- **Disclose it.** When an AI tool wrote most of a pull request, the description says so in one line. Whoever merges it
  reads it as closely as any other.
- **Facts come from sources, not models.** Data the site shows as fact (degree requirements, AP, IB and test credit
  tables, restrictions, sections, grades) is copied word for word from its source or parsed by tested code
  ([ISSUES-AND-PRS.md](ISSUES-AND-PRS.md#data)). A model never writes or fills it in. A model may write the parser, and
  the tests prove what it reads.

- **AI agents may post status updates** ([STATUS.md](STATUS.md)): open an incident, add updates, resolve it and write
  its report with `tools/status.py` or `status.yml`. Updates aren't signed, by people or AI tools; git history shows
  who changed the file. Agents write only what they have checked, and ask a person before deploying without the checks.

## Students' data

- **The site never sends anything to an AI service.** Everything a student enters stays in their browser, or in their
  own account while they're signed in ([privacy page](https://illini-scheduler.github.io/illini-scheduler/privacy/)),
  and no page calls an AI API. What an account keeps is never given to an AI service or used to train one (D154).
- **"Ask your AI" buttons (on a schedule) only copy text the student has already seen** (#103). The student pastes it into their own
  AI app, under that app's policy.

## AI tools reading the site

- The site is built to be read by AI tools: [`llms.txt`](../web/public/llms.txt), the [JSON data API](API.md) and the
  [MCP server](../mcp/README.md).
- The hosted MCP server at `/mcp` ([BACKEND.md](BACKEND.md)) keeps nothing between requests and logs only which tool
  was called, never the question asked.
- Each of them says the data is unofficial and can be out of date, and tells the AI tool to have students confirm
  sections, seats and restrictions in Course Explorer and Self-Service before registering.
- Reusing the data means crediting its sources, as the
  [terms of use](https://illini-scheduler.github.io/illini-scheduler/terms/) and
  [API.md](API.md#where-the-data-comes-from) say. Course reviews posted on the site may not be used to train AI models.

## Contact

Questions about this policy, or something it gets wrong: email illinischeduler@gmail.com or open an issue.
