import { readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { version } from "../../mcp/package.json";
import { dataSource } from "../../mcp/src/data";
import { createServer } from "../../mcp/src/server";
import { readFileSync } from "node:fs";
import { departureChecker } from "../../web/lib/departures";
import { encodeFeed, makeZip, STATIC_FILES, withTerminus } from "../../web/tests/unit/mtd-fixtures";
import { seatChecker } from "../../web/lib/seats";
import { createApi } from "../src/index";
import { memoryLimiter } from "../src/limit";

// The MCP server's test data (mcp/test/fixtures): Spring 2027 as the next term, CS 124, MATH 231, STAT 100, PSYC 100,
// ADV 250 (once ADV 283), and the search and gen-ed indexes.
const DATA = path.join(import.meta.dirname, "..", "..", "mcp", "test", "fixtures", "data");
const api = createApi(() => dataSource(DATA));
const get = (p: string, init?: RequestInit) => api.fetch(new Request(`https://api.test${p}`, init));
const post = (p: string, body: unknown) => get(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

describe("the same answers as the MCP tools", () => {
  const client = new Client({ name: "test", version: "0" });
  beforeAll(async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer(dataSource(DATA)).connect(a);
    await client.connect(b);
  });
  afterAll(() => client.close());
  const tool = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })) as { content: { text: string }[] }).content[0].text);

  it.each([
    ["/v1/terms", "term_info", {}],
    ["/v1/courses?q=cs%20124&limit=3", "search_courses", { query: "cs 124", limit: 3 }],
    ["/v1/courses?gened=QR1&credits=3&offered=next&sort=gpa", "search_courses", { gened: ["QR1"], credits: 3, offered: "next", sort: "gpa" }],
    ["/v1/courses?gened=QR1&gened=SBS", "search_courses", { gened: ["QR1", "SBS"] }],
    ["/v1/courses/CS/124", "get_course", { course: "CS 124" }],
    ["/v1/courses/cs/124?lectures_only=true&max_sections=3", "get_course", { course: "CS 124", lectures_only: true, max_sections: 3 }],
    ["/v1/courses/ADV/283", "get_course", { course: "ADV 283" }],
    ["/v1/geneds?gened=QR1&limit=2", "find_geneds", { gened: ["QR1"], limit: 2 }],
    ["/v1/geneds?open_only=false&min_gpa_students=0&two_or_more_categories=1&sort=pctA", "find_geneds", { open_only: false, min_gpa_students: 0, two_or_more_categories: true, sort: "pctA" }],
  ])("GET %s = %s", async (p, name, args) => {
    const res = await get(p);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual(await tool(name, args));
    expect(body.data.built_at).toBe("2026-11-19T05:05:22+00:00");
    expect(body.data.note).toMatch(/Unofficial data/);
  });

  it("POST /v1/schedules = build_schedules", async () => {
    const args = { courses: ["cs124", "STAT 100"], no_classes_before: "10am", days_off: ["F"], what_matters: { preset: "sleep" }, limit: 2 };
    const res = await post("/v1/schedules", args);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual(await tool("build_schedules", args));
    expect(body.schedules.length).toBeGreaterThan(0);
    expect(body.schedules[0].open_on_site).toMatch(/^https:\/\/illini-scheduler\.github\.io\/illini-scheduler\/schedule\//);
  });
});

describe("errors say what to fix", () => {
  const message = async (res: Response) => ((await res.json()) as { error: { status: number; message: string } }).error;

  it("refuses unknown, missing and out-of-range parameters with 400", async () => {
    let res = await get("/v1/courses?qq=cs");
    expect(res.status).toBe(400);
    expect((await message(res)).message).toMatch(/qq/);
    res = await get("/v1/courses?credits=three");
    expect(res.status).toBe(400);
    expect((await message(res)).message).toMatch(/credits/);
    res = await get("/v1/geneds?limit=500");
    expect((await message(res)).message).toMatch(/limit/);
    res = await post("/v1/schedules", { courses: [] });
    expect(res.status).toBe(400);
    res = await post("/v1/schedules", { courses: ["CS 124"], locked_crns: ["123"] });
    expect((await message(res)).message).toMatch(/locked_crns/);
    res = await get("/v1/schedules", { method: "POST", body: "not json", headers: { "Content-Type": "application/json" } });
    expect((await message(res)).message).toMatch(/must be JSON/);
  });

  it("404s an unknown course or endpoint, pointing to the search", async () => {
    let res = await get("/v1/courses/CS/999");
    expect(res.status).toBe(404);
    expect((await message(res)).message).toMatch(/No course CS 999.*GET \/v1\/courses\?q=/);
    res = await get("/v1/nope");
    expect(res.status).toBe(404);
    expect((await message(res)).message).toMatch(/openapi\.json/);
    res = await post("/v1/schedules", { courses: ["CS 999"] });
    expect(res.status).toBe(400);
    expect((await message(res)).message).toMatch(/CS 999/);
  });

  it("405s the wrong method, naming the right one", async () => {
    const res = await get("/v1/schedules");
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("POST, OPTIONS");
  });

  it("502s when the site's data can't be read", async () => {
    const down = createApi(() => ({ root: "https://down.test/data", site: "https://down.test", read: () => Promise.reject(new Error("HTTP 503")) }));
    const res = await down.fetch(new Request("https://api.test/v1/terms"));
    expect(res.status).toBe(502);
    expect((await message(res)).message).toMatch(/down\.test.*503/);
  });
});

describe("serving", () => {
  it("/health answers without reading data or counting against the limit", async () => {
    const limit = vi.fn(() => false);
    const res = await createApi(() => dataSource(DATA), { limit }).fetch(new Request("https://api.test/health"));
    expect(await res.json()).toEqual({ status: "ok", version });
    expect(limit).not.toHaveBeenCalled();
  });

  it("limits each address and says when to retry", async () => {
    const limit = vi.fn((key: string) => key !== "203.0.113.9");
    const limited = createApi(() => dataSource(DATA), { limit });
    const from = (ip: string) => limited.fetch(new Request("https://api.test/v1/terms", { headers: { "CF-Connecting-IP": ip } }));
    expect((await from("198.51.100.1")).status).toBe(200);
    const res = await from("203.0.113.9");
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("60");
    expect(limit).toHaveBeenLastCalledWith("203.0.113.9");
  });

  it("keys the limit on the connection's address, not on an X-Forwarded-For the caller made up (#275)", async () => {
    const limited = createApi(() => dataSource(DATA), { limit: memoryLimiter(60) });
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) {
      const headers = { "CF-Connecting-IP": "203.0.113.9", "X-Forwarded-For": `198.51.100.${i}` };
      statuses.push((await limited.fetch(new Request("https://api.test/v1/terms", { headers }))).status);
    }
    expect(statuses.filter((s) => s === 200)).toHaveLength(60);
    expect(statuses.at(-1)).toBe(429);
  });

  it("caps a POST body by the bytes read, with or without Content-Length (#275)", async () => {
    const big = JSON.stringify({ courses: ["CS 124"], pad: "x".repeat(30_000) });
    // a stream has no Content-Length, as a chunked request doesn't
    const chunked = () => new ReadableStream({ start: (c) => (c.enqueue(new TextEncoder().encode(big)), c.close()) });
    for (const p of ["/v1/schedules", "/mcp"]) {
      const res = await get(p, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: chunked(), duplex: "half" } as RequestInit);
      expect(res.status, p).toBe(413);
    }
    expect((await post("/v1/schedules", { courses: ["CS 124"] })).status).toBe(200);
  });

  it("counts 60 a minute per address in memory", () => {
    let t = 0;
    const ok = memoryLimiter(60, 60_000, () => t, 3);
    for (let i = 0; i < 60; i++) expect(ok("a")).toBe(true);
    expect(ok("a")).toBe(false);
    expect(ok("b")).toBe(true);
    t = 60_000;
    expect(ok("a")).toBe(true);
    ok("c");
    ok("d"); // a fourth address: the expired ones go first
    expect(ok("d")).toBe(true);
  });

  it("a flood of new addresses doesn't reset a busy address's count (#275)", () => {
    const ok = memoryLimiter(60, 60_000, () => 0, 10_000);
    for (let i = 0; i < 60; i++) ok("busy");
    expect(ok("busy")).toBe(false);
    for (let i = 0; i < 10_001; i++) ok(`198.51.${i >> 8}.${i & 255}`);
    expect(ok("busy")).toBe(false); // still over its 60, so not dropped
  });

  it("lets any site call it (CORS) and caches answers for 10 minutes", async () => {
    const pre = await get("/v1/schedules", { method: "OPTIONS" });
    expect(pre.status).toBe(204);
    expect(pre.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(pre.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    const res = await get("/v1/terms/");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=600");
  });

  it("describes every endpoint and parameter in /v1/openapi.json", async () => {
    const doc = await (await get("/v1/openapi.json")).json();
    expect(doc.servers).toEqual([{ url: "https://api.test" }]);
    expect(Object.keys(doc.paths)).toEqual(["/v1/terms", "/v1/courses", "/v1/courses/{subject}/{number}", "/v1/geneds", "/v1/seats/{term}/{subject}/{number}", "/v1/departures", "/v1/stops", "/v1/buildings", "/v1/schedules", "/v1/reviews", "/v1/reviews/{id}/report", "/v1/reviews/waiting", "/v1/me", "/v1/me/reviews/{id}", "/v1/me/saved", "/v1/me/signout", "/v1/team/access", "/v1/team", "/v1/team/reviews/{id}/decision", "/v1/team/reviews/{id}/facts"]);
    const names = (p: string) => doc.paths[p].get.parameters.map((x: { name: string }) => x.name);
    expect(names("/v1/courses")).toEqual(["q", "subject", "gened", "credits", "min_gpa", "offered", "sort", "limit"]);
    expect(names("/v1/courses/{subject}/{number}")).toEqual(["subject", "number", "term", "lectures_only", "max_sections"]);
    expect(doc.paths["/v1/schedules"].post.requestBody.content["application/json"].schema.required).toEqual(["courses"]);
    const index = await (await get("/")).json();
    expect(index.openapi).toBe("https://api.test/v1/openapi.json");
  });
});

describe("GET /v1/seats and check_seats (#410)", () => {
  // The page illini-scheduler/data saved from Course Explorer; the test data's Fall 2026 CS 124 has the same CRNs.
  const PAGE = readFileSync(path.join(import.meta.dirname, "..", "..", "web", "tests", "unit", "fixtures", "course-explorer-2026-fa_CS124.html"), "utf8");
  const explorer = (status: number) => {
    const urls: string[] = [];
    const fetchFn = (async (u: string) => (urls.push(u), new Response(status === 200 ? PAGE : "", { status }))) as unknown as typeof fetch;
    return { urls, seats: seatChecker({ fetchFn, now: () => Date.parse("2026-12-04T15:00:00Z") }) };
  };

  it("reads the course's Course Explorer page once, names each section and caches for 2 minutes", async () => {
    const { urls, seats } = explorer(200);
    const withSeats = createApi(() => dataSource(DATA), { seats });
    const res = await withSeats.fetch(new Request("https://api.test/v1/seats/2026-fa/cs/124"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=120");
    const body = await res.json();
    expect(body).toMatchObject({ term: "2026-fa", course: "CS 124", read_at: "2026-12-04T15:00:00.000Z", course_explorer: "https://courses.illinois.edu/schedule/2026/fall/CS/124" });
    expect(body.sections).toHaveLength(17);
    expect(body.sections).toContainEqual({ crn: "74481", code: "QBA", availability: "Open" });
    expect(body.sections).toContainEqual({ crn: "76898", code: "WWC", availability: "Closed" });
    await withSeats.fetch(new Request("https://api.test/v1/seats/2026-fa/CS/124"));
    expect(urls).toHaveLength(1);
  });

  it("gives the MCP tool the same answer", async () => {
    const { seats } = explorer(200);
    const client = new Client({ name: "test", version: "0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer(dataSource(DATA), "0", seats).connect(a);
    await client.connect(b);
    const tool = JSON.parse(((await client.callTool({ name: "check_seats", arguments: { course: "CS 124", term: "2026-fa" } })) as { content: { text: string }[] }).content[0].text);
    const res = await createApi(() => dataSource(DATA), { seats }).fetch(new Request("https://api.test/v1/seats/2026-fa/CS/124"));
    expect(await res.json()).toEqual(tool);
    await client.close();
  });

  it.each([202, 429])("answers 503 with Retry-After when Course Explorer answers %s", async (status) => {
    const res = await createApi(() => dataSource(DATA), { seats: explorer(status).seats }).fetch(new Request("https://api.test/v1/seats/2026-fa/CS/124"));
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBe("60");
    expect(((await res.json()) as { error: { message: string } }).error.message).toMatch(/busy, try again in a minute.*courses\.illinois\.edu/);
  });

  it("never reads Course Explorer for a course or term the data doesn't have", async () => {
    const { urls, seats } = explorer(200);
    const api2 = createApi(() => dataSource(DATA), { seats });
    expect((await api2.fetch(new Request("https://api.test/v1/seats/2026-fa/CS/999"))).status).toBe(404);
    expect((await api2.fetch(new Request("https://api.test/v1/seats/2019-fa/CS/124"))).status).toBe(404);
    expect((await api2.fetch(new Request("https://api.test/v1/seats/2026-fa/not-a/code"))).status).toBe(400);
    expect(urls).toEqual([]);
  });

  it("says it's off without a seat checker", async () => {
    const res = await get("/v1/seats/2026-fa/CS/124");
    expect(res.status).toBe(503);
  });

  it("gives each address 10 live checks a minute, for GET /v1/seats and check_seats together (#467)", async () => {
    const { seats } = explorer(200);
    const a = createApi(() => dataSource(DATA), { seats, outboundLimit: memoryLimiter(10, 60_000) });
    const from = (ip: string) => new Request("https://api.test/v1/seats/2026-fa/CS/124", { headers: { "CF-Connecting-IP": ip } });
    for (let i = 0; i < 10; i++) expect((await a.fetch(from("1.1.1.1"))).status).toBe(200);
    const res = await a.fetch(from("1.1.1.1"));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("60");
    expect(((await res.json()) as { error: { message: string } }).error.message).toMatch(/Course Explorer/);
    expect((await a.fetch(from("2.2.2.2"))).status).toBe(200);
    // the MCP tool counts against the same limit
    const mcp = await a.fetch(
      new Request("https://api.test/mcp", {
        method: "POST",
        headers: { "CF-Connecting-IP": "1.1.1.1", "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_seats", arguments: { course: "CS 124", term: "2026-fa" } } }),
      }),
    );
    expect(await mcp.text()).toMatch(/busy, try again in a minute/);
  });

  it("gives each address 6 schedule builds a minute, for POST /v1/schedules and build_schedules together (#472)", async () => {
    const a = createApi(() => dataSource(DATA), { buildLimit: memoryLimiter(6, 60_000) });
    const from = (ip: string, i: number) =>
      new Request("https://api.test/v1/schedules", { method: "POST", headers: { "CF-Connecting-IP": ip, "Content-Type": "application/json" }, body: JSON.stringify({ courses: ["CS 124", "STAT 100"], limit: 1 + (i % 3) }) });
    for (let i = 0; i < 6; i++) expect((await a.fetch(from("1.1.1.1", i))).status).toBe(200);
    const res = await a.fetch(from("1.1.1.1", 6));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("60");
    expect(((await res.json()) as { error: { message: string } }).error.message).toMatch(/6 a minute/);
    expect((await a.fetch(from("2.2.2.2", 0))).status).toBe(200);
    const mcp = await a.fetch(
      new Request("https://api.test/mcp", {
        method: "POST",
        headers: { "CF-Connecting-IP": "1.1.1.1", "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "build_schedules", arguments: { courses: ["CS 124"] } } }),
      }),
    );
    expect(await mcp.text()).toMatch(/Too many schedule builds/);
  });

  it("refuses long lists of locked CRNs, blocked times and days off (#472)", async () => {
    const many = (n: number, f: (i: number) => unknown) => Array.from({ length: n }, (_, i) => f(i));
    for (const extra of [
      { locked_crns: many(21, (i) => String(10000 + i)) },
      { blocked_times: many(31, () => ({ days: "M", from: "9am", to: "10am" })) },
      { days_off: many(8, () => "M") },
    ]) {
      const res = await post("/v1/schedules", { courses: ["CS 124"], ...extra });
      expect(res.status).toBe(400);
    }
    expect((await post("/v1/schedules", { courses: ["CS 124"], locked_crns: many(20, (i) => String(10000 + i)) })).status).toBe(200);
  });

  it("answers busy without reading Course Explorer when the cap across instances is reached (#467)", async () => {
    const urls: string[] = [];
    const fetchFn = (async (u: string) => (urls.push(u), new Response(""))) as unknown as typeof fetch;
    const seats = seatChecker({ fetchFn, allow: async () => false });
    const res = await createApi(() => dataSource(DATA), { seats }).fetch(new Request("https://api.test/v1/seats/2026-fa/CS/124"));
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBe("60");
    expect(urls).toEqual([]);
  });
});

describe("bad addresses and crashes (#465)", () => {
  it.each(["/v1/courses/%E0%A4%A/124", "/v1/courses/CS/%E0%A4%A", "/v1/seats/2026-fa/%E0%A4%A/124"])("answers %s with a 400 JSON answer and CORS", async (p) => {
    const res = await get(p);
    expect(res.status).toBe(400);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(((await res.json()) as { error: { message: string } }).error.message).toBe("That address has a bad %-escape.");
  });

});

describe("GET /v1/buildings and GET /v1/stops (#159)", () => {
  // the data folder plus a saved-shape buildings.json and transit.json (docs/API.md)
  const BUILDINGS = {
    credit: "© OpenStreetMap contributors",
    osm_base: "2026-12-09T03:00:00Z",
    buildings: {
      "Siebel Center for Comp Sci": { name: "Thomas M. Siebel Center for Computer Science", short: "SC", lat: 40.1138, lon: -88.2249 },
      "Altgeld Hall": { name: "Altgeld Hall", short: null, lat: 40.1092, lon: -88.2283 },
    },
  };
  const TRANSIT = { credit: "Data provided by Champaign-Urbana Mass Transit District", feed: { version: "2026-fall-v3", start: "2026-08-16", end: "2026-12-19" }, stops: [["Illini Union", 40.109, -88.2272]] };
  const withFiles = () => {
    const base = dataSource(DATA);
    const files: Record<string, unknown> = { "buildings.json": BUILDINGS, "transit.json": TRANSIT };
    return { ...base, read: (f: string) => (f in files ? Promise.resolve(files[f]) : base.read(f)) } as typeof base;
  };
  const ask = (p: string) => createApi(withFiles).fetch(new Request(`https://api.test${p}`));

  it("lists the buildings in name order, with OpenStreetMap's credit, terms and date", async () => {
    const res = await ask("/v1/buildings");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=600");
    const body = await res.json();
    expect(body.count).toBe(2);
    expect(body.buildings[0]).toEqual({ building: "Altgeld Hall", name: "Altgeld Hall", short: null, lat: 40.1092, lon: -88.2283 });
    expect(body.source).toMatchObject({ name: "OpenStreetMap", terms: "https://www.openstreetmap.org/copyright", read_at: "2026-12-09T03:00:00Z" });
    expect(body.source.credit).toMatch(/ODbL/);
    expect(body.data.built_at).toBe("2026-11-19T05:05:22+00:00");
  });

  it("lists the timetable's stops with MTD's credit and the feed's version and dates", async () => {
    const body = await (await ask("/v1/stops")).json();
    expect(body.stops).toEqual([{ name: "Illini Union", lat: 40.109, lon: -88.2272 }]);
    expect(body.source).toMatchObject({ credit: "Data provided by Champaign-Urbana Mass Transit District", read_at: "2026-fall-v3", feed_start: "2026-08-16", feed_end: "2026-12-19" });
    expect(body.next_buses).toMatch(/\/v1\/departures/);
  });

  it("answers 404 when the data has no such file", async () => {
    expect((await get("/v1/buildings")).status).toBe(404);
  });
});

describe("GET /v1/departures (#97)", () => {
  // MTD's realtime feed and static zip, in the shapes they have (web/tests/unit/mtd-fixtures.ts)
  const NOW = Date.parse("2026-12-07T16:00:00Z");
  const body = (b: Uint8Array) => b as unknown as BodyInit;
  const mtd = (ok = true) => {
    const urls: string[] = [];
    let zip: Uint8Array | null = null;
    const fetchFn = (async (u: string) => {
      urls.push(u);
      if (!ok) return new Response("", { status: 500 });
      if (u.includes("trip-updates")) return new Response(body(encodeFeed(NOW / 1000 - 5, withTerminus([{ id: "s1", route: "SILVER", stops: [{ stop: "IU:1", departure: NOW / 1000 + 130 }] }]))));
      zip ??= await makeZip(STATIC_FILES, true);
      return new Response(body(zip));
    }) as unknown as typeof fetch;
    return { urls, departures: departureChecker({ fetchFn, now: () => NOW }) };
  };
  // the data folder plus a timetable with three stops (the API only asks MTD about the timetable's own)
  const withStops = () => {
    const base = dataSource(DATA);
    const transit = { stops: [["Illini Union", 40.109, -88.2272], ["Far stop", 40.12, -88.2], ["Chicago", 41.88, -87.63]] };
    return { ...base, read: (f: string) => (f === "transit.json" ? Promise.resolve(transit) : base.read(f)) } as typeof base;
  };
  const ask = (departures: ReturnType<typeof mtd>["departures"] | undefined, q: string) => createApi(withStops, { departures }).fetch(new Request(`https://api.test/v1/departures${q}`));

  it("answers a stop's next buses with MTD's credit, and reads MTD once for a burst", async () => {
    const { urls, departures } = mtd();
    const a = createApi(withStops, { departures });
    const res = await a.fetch(new Request("https://api.test/v1/departures?lat=40.109&lon=-88.2272"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=7");
    const body = await res.json();
    expect(body).toMatchObject({
      stop: { id: "IU:1", name: "Illini Union (Northwest Corner)" },
      read_at: "2026-12-07T15:59:55.000Z",
      departures: [{ route: "13 Silver", color: "#cccccc", headsign: "North to Lincoln Square", minutes: 2, expected: "2026-12-07T16:02:10.000Z" }],
      credit: "Data provided by MTD. Illini Scheduler not affiliated with MTD",
    });
    expect(body.departures[0]).not.toHaveProperty("live");
    await a.fetch(new Request("https://api.test/v1/departures?lat=40.109&lon=-88.2272"));
    expect(urls).toHaveLength(2); // the feed and the zip, once each
  });

  it("answers a route that throws with a 500 JSON answer, logging only the route (#465)", async () => {
    const logged: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((x: string) => void logged.push(x));
    const boom = (async () => {
      throw new Error("secret detail");
    }) as unknown as ReturnType<typeof mtd>["departures"];
    const res = await ask(boom, "?lat=40.109&lon=-88.2272");
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(((await res.json()) as { error: { status: number } }).error.status).toBe(500);
    expect(logged.join(" ")).toMatch(/departures/);
    expect(logged.join(" ")).not.toMatch(/secret detail|40\.109|88\.2272/);
  });

  it("says it's off when the server has no checker", async () => {
    expect((await ask(undefined, "?lat=40.109&lon=-88.2272")).status).toBe(503);
  });

  it("asks MTD nothing for a missing, odd or out-of-area place", async () => {
    const { urls, departures } = mtd();
    for (const q of ["", "?lat=40.1", "?lat=abc&lon=-88.2", "?lat=40.1&lon=-88.2;drop", "?lat=1e2&lon=-88.2"]) expect((await ask(departures, q)).status, q).toBe(400);
    expect((await ask(departures, "?lat=41.88&lon=-87.63")).status).toBe(400); // Chicago
    expect(urls).toEqual([]);
  });

  it("asks MTD nothing for a place that isn't one of the timetable's stops, however many digits it has", async () => {
    const { urls, departures } = mtd();
    for (let i = 0; i < 20; i++) expect((await ask(departures, `?lat=40.05${String(i).padStart(2, "0")}&lon=-88.2272`)).status).toBe(404);
    expect(urls).toEqual([]);
    expect((await ask(departures, "?lat=40.10900001&lon=-88.22720001")).status).toBe(200); // the same stop, rounded
    expect(urls).toHaveLength(2);
  });

  it("answers 404 when MTD has no stop there", async () => {
    expect((await ask(mtd().departures, "?lat=40.12&lon=-88.2")).status).toBe(404);
  });

  it("answers 503 with Retry-After when MTD fails", async () => {
    const res = await ask(mtd(false).departures, "?lat=40.109&lon=-88.2272");
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBe("60");
  });
});

describe("the Supabase Edge Function (src/supabase.ts)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("serves under /api, links its public address and reads DATA_URL once per file", async () => {
    const fetchFn = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
      const file = String(url).replace("https://pages.test/site/data/", "");
      return new Response(await readFile(path.join(DATA, file), "utf8"), { headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchFn);
    const vars: Record<string, string> = { SUPABASE_URL: "https://abcd.supabase.co", DATA_URL: "https://pages.test/site/data" };
    vi.stubGlobal("Deno", { env: { get: (name: string) => vars[name] } });
    const { default: fn } = await import("../src/supabase");
    // Supabase passes the path after /functions/v1, starting with the function's name
    const at = (p: string) => fn.fetch(new Request(`https://abcd.supabase.co/api${p}`));

    const res = await at("/v1/courses/STAT/100");
    expect(res.status).toBe(200);
    expect((await res.json()).links.page).toBe("https://pages.test/site/course/STAT/100/");
    await at("/v1/courses/STAT/100");
    expect(fetchFn.mock.calls.map(([u]) => String(u)).sort()).toEqual(["https://pages.test/site/data/course/STAT/100.json", "https://pages.test/site/data/meta.json"]);
    expect(fetchFn.mock.calls[0][1]?.headers).toEqual({ "User-Agent": `illini-scheduler-api/${version}` });

    expect((await (await at("/v1/openapi.json")).json()).servers).toEqual([{ url: "https://abcd.supabase.co/functions/v1/api" }]);
    expect((await (await at("")).json()).openapi).toBe("https://abcd.supabase.co/functions/v1/api/v1/openapi.json");
    expect((await at("/health")).status).toBe(200);
  });
});
