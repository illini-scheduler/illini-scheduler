import type { Metadata } from "next";
import CopyButton from "@/components/CopyButton";
import { API_URL } from "@/lib/backend";
import { getMeta } from "@/lib/data";

export const metadata: Metadata = {
  title: "Use it from your AI app",
  description: "Connect Claude, ChatGPT, Gemini, Perplexity, Grok, Cursor or another MCP app to Illini Scheduler's course data: search courses, compare professors, find gen-eds and build schedules.",
};

const LINK = "text-action underline hover:text-action-dark";
const REPO = "https://github.com/illini-scheduler/illini-scheduler";

const ASK = [
  "Find me a 3-credit Humanities gen-ed that's also Non-Western, with a high GPA and open seats next term.",
  "Which CS 124 lectures are open, and who teaches them?",
  "Compare the professors for STAT 100 by GPA and Rate My Professors.",
  "Build me a schedule with CS 124, MATH 231 and RHET 105: nothing before 10am, Fridays off, and noon to 1pm free.",
];

const TOOLS: [string, string][] = [
  ["Search courses", "by code, nickname, title words, subject, gen-ed, credit hours or average GPA, and professors by name"],
  ["Read a course", "its sections with CRNs, times, rooms, seats, restrictions and finals, and each professor's GPA and ratings"],
  ["Find gen-eds", "the courses that count for the gen-eds you name, ranked the way the gen-ed finder ranks them"],
  ["Build schedules", "the top conflict-free schedules for your courses and must-haves, each with a link that opens it here"],
];

const MCP_URL = `${API_URL}/mcp`;
const PKG = "illini-scheduler-mcp";

/** Apps that take the server's web address (each app's own help page, read 2026-12-28). */
const BY_URL: { name: string; href: string; steps: string; note?: string }[] = [
  {
    name: "Claude",
    href: "https://claude.ai/customize/connectors",
    steps: "Open Connectors, press Add, then Add custom connector. Paste the address and press Continue, then Add.",
    note: "It then works on the web, on your phone and in Claude Desktop. A free account can have one custom connector.",
  },
  {
    name: "ChatGPT",
    href: "https://chatgpt.com/plugins",
    steps: "On the web, open Plugins, press the plus, then Add custom MCP server. Paste the address, choose No authentication and press Create as a plugin. Install it, then type @ in a chat to pick it.",
    note: "OpenAI lists this for Business, Enterprise and Edu workspaces, where an admin may have to add it. In the ChatGPT desktop app, use Settings, MCP servers, Add server, Streamable HTTP instead.",
  },
  {
    name: "Gemini",
    href: "https://gemini.google.com/apps",
    steps: "On a computer, open Settings, then Connected Apps. Under Custom apps, paste the address and press Next. Type @ in a chat to pick it.",
    note: "Google asks for a personal Google account (not your @illinois.edu one), age 18 or over, in the US, with History on.",
  },
  {
    name: "Perplexity",
    href: "https://www.perplexity.ai/computer/plugins",
    steps: "Open Plugins, then Add custom, Add MCP connector, Remote. Paste the address, set Authentication to None under Advanced, and press Add as plugin.",
  },
  {
    name: "Grok",
    href: "https://grok.com/connectors",
    steps: "Open Connectors, press New Connector, then Custom, and paste the address.",
  },
  {
    name: "Mistral Vibe (Le Chat)",
    href: "https://docs.mistral.ai/vibe/work/web/connectors/mcp-connectors",
    steps: "Open Connectors, press Add Connector, then the Custom MCP Connector tab. Name it illini-scheduler, paste the address and press Connect.",
  },
  {
    name: "VS Code",
    href: "https://code.visualstudio.com/docs/agent-customization/mcp-servers",
    steps: "With GitHub Copilot on, run MCP: Add Server from the Command Palette, choose HTTP and paste the address.",
  },
];

/** Coding tools set up with one command, which starts the npm package on your computer. */
const BY_COMMAND: [string, string][] = [
  ["Claude Code", `claude mcp add illini-scheduler -- npx -y ${PKG}`],
  ["Codex", `codex mcp add illini-scheduler -- npx -y ${PKG}`],
  ["Gemini CLI", `gemini mcp add --scope user illini-scheduler npx -- -y ${PKG}`],
];

function Command({ text, label }: { text: string; label: string }) {
  return (
    <div className="mt-2 rounded border border-line bg-panel p-3">
      <pre className="overflow-x-auto whitespace-pre text-sm">
        <code>{text}</code>
      </pre>
      <CopyButton text={text} label={label} className="mt-2" />
    </div>
  );
}

export default function AiPage() {
  const repo = getMeta()?.repo_url ?? REPO;
  const guide = `${repo}/blob/main/mcp/README.md`;
  const config = JSON.stringify({ mcpServers: { "illini-scheduler": { command: "npx", args: ["-y", PKG] } } }, null, 2);
  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-2xl font-bold text-heading">Use it from your AI app</h1>
      <p className="mt-2">
        Connect Claude, ChatGPT, Gemini or any other app that supports <a target="_blank" rel="noopener noreferrer" className={LINK} href="https://modelcontextprotocol.io">MCP</a> to this site&apos;s data. It
        then answers from the same sections, seats, GPAs and ratings you see here instead of from memory, and builds schedules with the same builder.
        Try asking:
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {ASK.map((q) => (
          <li key={q}>&ldquo;{q}&rdquo;</li>
        ))}
      </ul>

      <h2 className="mt-8 font-display text-xl font-bold text-heading">What it can do</h2>
      <ul className="mt-2 space-y-1">
        {TOOLS.map(([name, what]) => (
          <li key={name}>
            <strong>{name}</strong>: {what}.
          </li>
        ))}
      </ul>
      <p className="mt-2">
        It only reads the site&apos;s public data. It never registers you or changes anything, and the data can be out of date, so check sections, seats
        and restrictions in Course Explorer and Self-Service before you register.
      </p>

      <h2 className="mt-8 font-display text-xl font-bold text-heading">Add it with a web address</h2>
      <p className="mt-2">Nothing to install and no key. Copy this address, then follow the steps for your app:</p>
      <Command text={MCP_URL} label="address" />
      <ul className="mt-4 space-y-3" data-testid="ai-by-url">
        {BY_URL.map((a) => (
          <li key={a.name}>
            <a target="_blank" rel="noopener noreferrer" className={`font-semibold ${LINK}`} href={a.href}>
              {a.name}
            </a>
            : {a.steps}
            {a.note && <span className="block text-sm text-muted">{a.note}</span>}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted">
        Your app sends its lookups (a course code, your must-haves) to Illini Scheduler&apos;s server, which doesn&apos;t keep them. Students using the
        same app can share one limit, so if it says &ldquo;too many requests&rdquo;, wait a minute or run it on your computer.
      </p>

      <h2 className="mt-8 font-display text-xl font-bold text-heading">Run it on your computer</h2>
      <p className="mt-2">
        You need <a target="_blank" rel="noopener noreferrer" className={LINK} href="https://nodejs.org">Node.js</a> 20 or newer. For these, run one
        command in a terminal:
      </p>
      {BY_COMMAND.map(([name, command]) => (
        <div key={name}>
          <h3 className="mt-4 font-semibold text-heading">{name}</h3>
          <Command text={command} label={`${name} command`} />
        </div>
      ))}
      <p className="mt-1 text-sm text-muted">
        On Windows (not WSL), Claude Code needs <code>cmd /c</code> before <code>npx</code>.
      </p>
      <h3 className="mt-4 font-semibold text-heading">Claude Desktop and Cursor</h3>
      <p className="mt-1">
        In Claude Desktop, open Settings, then Developer, then <strong>Edit Config</strong>. For Cursor (its help now calls it Grok Build), open{" "}
        <code>~/.cursor/mcp.json</code>. Add this to the file and restart the app:
      </p>
      <Command text={config} label="config" />
      <p className="mt-4">
        Other apps, options and versions are in the{" "}
        <a target="_blank" rel="noopener noreferrer" className={LINK} href={guide}>
          full setup guide
        </a>
        . Developers can also read the data directly: see the{" "}
        <a target="_blank" rel="noopener noreferrer" className={LINK} href={`${repo}/blob/main/docs/API.md`}>
          data API
        </a>
        .
      </p>
    </div>
  );
}
