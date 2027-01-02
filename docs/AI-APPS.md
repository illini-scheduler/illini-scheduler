# Add Illini Scheduler to your AI app

Your AI app can answer from this site's sections, seats, GPAs and ratings, and build schedules with the same builder.
It takes about two minutes, with nothing to install and no key. Most apps ask for this address:

```text
https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api/mcp
```

Some apps let you add an icon.
[Ours](https://illini-scheduler.github.io/illini-scheduler/illini-scheduler-icon.png) is a 4 KB PNG, 512 by 512: open it,
then right-click (or press and hold) to save it. The
[AI page](https://illini-scheduler.github.io/illini-scheduler/ai/) has a download link too.

| App | Free account | How these steps were checked |
| --- | --- | --- |
| [Claude](#claude) | Yes, one custom connector | The connector was used in Claude; the clicks are from Claude's help page |
| [ChatGPT](#chatgpt) | Yes | Done on a free account |
| [Gemini](#gemini) | Yes | Done on a free account |
| [Perplexity](#perplexity) | Yes | Done on a free account |
| [Grok](#grok) | Yes | Done on a free account |
| [Mistral Vibe (Le Chat)](#mistral-vibe-le-chat) | Yes | Done on a free account |
| [Claude Code](#claude-code) | Not checked | The command was run and connected |
| [VS Code](#vs-code) | Not checked | From VS Code's help page |

All checked on January 2, 2027. Apps move their buttons often: if a step is wrong,
[open an issue](https://github.com/illini-scheduler/illini-scheduler/issues/new/choose).

Each app warns you about servers it hasn't reviewed. This one only reads the site's public data. Your app sends it the
lookups it makes (a course code, your must-haves), and it doesn't keep them. If the app says "too many requests", wait
a minute: students using the same app can share one limit.

## Claude

1. Open [Connectors](https://claude.ai/customize/connectors).
2. Press **Add**, then **Add custom connector**.
3. Paste the address and press **Continue**.
4. If there's a name box, type `Illini Scheduler`. If it asks how to sign in, choose **No sign-in**.
5. Press **Add**. If you then see **Connect**, press it.
6. In a chat, press the plus, then **Connectors**, and check that Illini Scheduler is on. Ask your question.

It then works on the web, on your phone and in Claude Desktop. On a Team or Enterprise plan, an owner has to add it.

## ChatGPT

1. Open [Plugins](https://chatgpt.com/plugins) on the web.
2. At the top right, press **Add**, then **Add custom MCP server**.
3. Under **Name**, type `Illini Scheduler`. If you want our icon, press the plus beside **Icon** and choose the file.
4. Under **Connection**, keep **Server URL** and paste the address.
5. Change **Authentication** from OAuth to **No authentication**.
6. Read the warning, tick **I understand and want to continue** and press **Create as a plugin**.
7. Press **Connect Illini Scheduler**.
8. In a new chat, type `@Illini`, pick Illini Scheduler from the list and ask your question.

OpenAI's help page lists this only for Business, Enterprise and Edu, but it worked on a free personal account. In a work
or school workspace, an admin may have to add it. In the ChatGPT desktop app, use **Settings**, **MCP servers**,
**Add server**, **Streamable HTTP** instead (from OpenAI's help page).

## Gemini

1. On a computer, open
   [Connectors with the address filled in](https://gemini.google.com/customize/connectors?mcp_url=https%3A%2F%2Fgdohyixadwipbmeennlt.supabase.co%2Ffunctions%2Fv1%2Fapi%2Fmcp).
   If the address isn't there, press **Custom** at the top right and paste it.
2. Press **Next**.
3. Read the warning, tick **I understand and accept** and press **Connect**. This can take 10 seconds.
4. Gemini shows the name and six actions. Press **Connect** again.
5. In a new chat, type `@Illini`, pick Illini Scheduler from the list and ask your question.

It then works in the phone app too. Google asks for a personal Google account (not your @illinois.edu one), age 18 or
over, in the US, with Keep Activity on.

## Perplexity

Perplexity adds it as a plugin from this repository, so you paste a different address:

```text
https://github.com/illini-scheduler/illini-scheduler/tree/main/plugin
```

1. Open [Plugins](https://www.perplexity.ai/computer/plugins).
2. At the top right, press **Add custom**, then **Import plugin or skill from GitHub**.
3. Paste the GitHub address above and press **Import**.
4. The plugin's page opens and says **Installed**, with one connector.
5. Start a new session and begin your question with "Using illini-scheduler". Search mode is enough.

Paid plans can also have **Add custom**, **Add MCP connector**, which takes the first address and, with
**Change icon**, our icon. The free account we used didn't have it. In an organization, an administrator decides whether you can add plugins.

## Grok

1. Open [Connect Apps](https://grok.com/connectors).
2. Scroll to the bottom of the list of apps and press **Add a custom connector**.
3. Under **Name**, type `Illini Scheduler`. Under **Server URL**, paste the address. Leave **Headers** empty.
4. Press **Add MCP**. The top of the page then says **1 connected**, or one more than before.
5. In a new chat, type `@Illini`, pick Illini Scheduler from the list and ask your question.

On Grok Business or Enterprise, a team admin has to add it.

## Mistral Vibe (Le Chat)

1. Open [Connectors](https://chat.mistral.ai/connections).
2. At the top right, press **New connector**, then **Add custom connector**.
3. Under **Server**, paste the address.
4. Under **Title**, change Supabase (the service our server runs on) to `Illini Scheduler`.
5. Wait until **Authentication Method** says No Authentication, then press **Add connector**.
6. Press **Try now** and ask your question.

In an organization, an administrator has to add it.

## Claude Code

Run this in a terminal. It needs no Node.js, and `--scope user` makes it work in every project:

```sh
claude mcp add --transport http --scope user illini-scheduler https://gdohyixadwipbmeennlt.supabase.co/functions/v1/api/mcp
claude mcp get illini-scheduler     # should say "Connected"
```

## VS Code

You need VS Code's AI features (GitHub Copilot) on and a folder open.

1. Press Ctrl+Shift+P (Cmd+Shift+P on a Mac) and run **MCP: Add Server**.
2. Choose **HTTP (HTTP or Server-Sent Events)**, paste the address and press Enter.
3. For the server ID, type `illini-scheduler`.
4. Choose **Global**, then **Copilot Global**, to have it in every project.
5. If it asks whether you trust the server, accept. Ask your question in Copilot's chat.

## Other apps

Codex, Gemini CLI, Claude Desktop, Cursor and apps that start a server on your computer: see
[mcp/README.md](../mcp/README.md#set-it-up).
