// Starts the Illini Scheduler MCP server on stdio, for Claude Desktop, Claude Code and other MCP clients (mcp/README.md).
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { seatChecker } from "../../web/lib/seats";
import { version } from "../package.json";
import { dataSource } from "./data";
import { createServer } from "./server";

const src = dataSource();
// check_seats reads Course Explorer from this computer, only when it's called (#410)
const seats = seatChecker({ userAgent: `illini-scheduler-mcp/${version} (one course's seats when asked; +https://github.com/illini-scheduler/illini-scheduler)` });
await createServer(src, version, seats).connect(new StdioServerTransport());
console.error(`illini-scheduler MCP server ${version} running on stdio (data: ${src.root})`);
