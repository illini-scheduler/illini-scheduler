import { describe, expect, it } from "vitest";
import { CACHE_MAX, DEPARTURE_CACHE_MS, departureChecker, FAILED_CACHE_MS, MTD_CALLS_PER_ASKER_HOUR, MTD_CALLS_PER_ASKER_MINUTE, MTD_CALLS_PER_HOUR, MTD_CALLS_PER_MINUTE, parseDepartures, parseStopPoints } from "@/lib/departures";

// Answers shaped like MTD's documented v2.2 samples (developer.mtd.org: GetStopsByLatLon and GetDeparturesByStop).
const STOPS = {
  status: { code: 200, msg: "ok" },
  stops: [
    {
      stop_id: "IU",
      stop_name: "Illini Union",
      distance: 12,
      stop_points: [
        { code: "MTD1", stop_id: "IU:1", stop_lat: 40.109, stop_lon: -88.2272, stop_name: "Illini Union (Northwest Corner)" },
        { code: "MTD2", stop_id: "IU:2", stop_lat: 40.1092, stop_lon: -88.2262, stop_name: "Illini Union (Southeast Corner)" },
      ],
    },
  ],
};
const dep = (route: Record<string, string>, mins: number, extra: Record<string, unknown> = {}) => ({
  stop_id: "IU:1",
  headsign: `${route.route_short_name}N ${route.route_long_name}`,
  route,
  trip: { trip_id: "t", trip_headsign: "NORTH" },
  is_monitored: true,
  is_scheduled: true,
  scheduled: "2026-12-07T10:00:00-06:00",
  expected: "2026-12-07T10:02:00-06:00",
  expected_mins: mins,
  ...extra,
});
const SILVER = { route_color: "cccccc", route_id: "SILVER", route_long_name: "Silver", route_short_name: "13", route_text_color: "000000" };
const TEAL = { route_color: "006991", route_id: "TEAL", route_long_name: "Teal", route_short_name: "12", route_text_color: "ffffff" };
const DEPARTURES = { status: { code: 200, msg: "ok" }, departures: [dep(TEAL, 9), dep(SILVER, 0), dep(SILVER, 4, { is_monitored: false })] };

const KEY = "secret-test-key";
function mtd(over: { stops?: () => Response; departures?: () => Response } = {}) {
  const urls: string[] = [];
  const t = { ms: Date.parse("2026-12-07T16:00:00Z") };
  const fetchFn = (async (u: string) => {
    urls.push(u);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (u.includes("/getstopsbylatlon?")) return over.stops?.() ?? json(STOPS);
    if (u.includes("/getdeparturesbystop?")) return over.departures?.() ?? json(DEPARTURES);
    return new Response("", { status: 404 });
  }) as unknown as typeof fetch;
  const reports: string[] = [];
  const check = departureChecker({ key: KEY, fetchFn, now: () => t.ms, report: (w) => reports.push(w) });
  return { urls, t, check, reports };
}

describe("parsing MTD's answers", () => {
  it("lists every stop point of every stop", () => {
    expect(parseStopPoints(STOPS)?.map((p) => p.id)).toEqual(["IU:1", "IU:2"]);
  });
  it("orders departures soonest first, with colours as #hex and live from is_monitored", () => {
    const d = parseDepartures(DEPARTURES)!;
    expect(d.map((x) => x.minutes)).toEqual([0, 4, 9]);
    expect(d[0]).toMatchObject({ route: "13 Silver", color: "#cccccc", text_color: "#000000", headsign: "13N Silver", live: true });
    expect(d[1].live).toBe(false);
  });
  it("is null unless MTD says 200, and skips rows it can't read", () => {
    expect(parseDepartures({ status: { code: 400, msg: "bad key" }, departures: [] })).toBeNull();
    expect(parseDepartures({ status: { code: 200 }, departures: [{ nope: 1 }, dep(TEAL, 3)] })).toHaveLength(1);
    expect(parseStopPoints("html")).toBeNull();
  });
  it("keeps six departures at most, and ignores a colour that isn't six hex digits", () => {
    const many = { status: { code: 200 }, departures: Array.from({ length: 9 }, (_, i) => dep({ ...TEAL, route_color: "javascript" }, i)) };
    const d = parseDepartures(many)!;
    expect(d).toHaveLength(6);
    expect(d[0].color).toBe("");
  });
});

describe("departureChecker (#97)", () => {
  it("finds the stop point nearest the place, asks MTD for it with the key, and answers", async () => {
    const { urls, check } = mtd();
    const a = await check(40.1091, -88.2263);
    expect(a).toMatchObject({ ok: true, stop: { id: "IU:2", name: "Illini Union (Southeast Corner)" }, read_at: "2026-12-07T16:00:00.000Z" });
    expect(a.ok && a.departures.map((d) => d.route)).toEqual(["13 Silver", "13 Silver", "12 Teal"]);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain(`key=${KEY}`);
    expect(urls[1]).toMatch(/getdeparturesbystop\?.*stop_id=IU%3A2/);
  });

  it("never puts the key in an answer", async () => {
    const { check } = mtd();
    expect(JSON.stringify(await check(40.109, -88.2272))).not.toContain(KEY);
    const down = mtd({ stops: () => new Response("", { status: 403 }) });
    expect(JSON.stringify(await down.check(40.109, -88.2272))).not.toContain(KEY);
  });

  it("honours the one-minute cache per stop, then asks again", async () => {
    const { urls, t, check } = mtd();
    await check(40.109, -88.2272);
    await check(40.109, -88.2272);
    await check(40.109001, -88.2272); // rounds to the same place
    expect(urls.filter((u) => u.includes("getdeparturesbystop"))).toHaveLength(1);
    expect(urls.filter((u) => u.includes("getstopsbylatlon"))).toHaveLength(1);
    t.ms += DEPARTURE_CACHE_MS + 1;
    await check(40.109, -88.2272);
    expect(urls.filter((u) => u.includes("getdeparturesbystop"))).toHaveLength(2);
    expect(urls.filter((u) => u.includes("getstopsbylatlon"))).toHaveLength(1); // the stop is known for a day
  });

  it("shares one read among a burst of asks", async () => {
    const { urls, check } = mtd();
    await Promise.all([check(40.109, -88.2272), check(40.109, -88.2272), check(40.109, -88.2272)]);
    expect(urls).toHaveLength(2);
  });

  it("says busy, once a minute, when MTD fails: an HTTP error, a bad key, text or a timeout", async () => {
    for (const bad of [() => new Response("", { status: 500 }), () => new Response(JSON.stringify({ status: { code: 401, msg: "Invalid API key" } })), () => new Response("<html>")]) {
      const { urls, t, check, reports } = mtd({ departures: bad });
      expect(await check(40.109, -88.2272)).toMatchObject({ ok: false, reason: "busy" });
      await check(40.109, -88.2272);
      expect(urls.filter((u) => u.includes("getdeparturesbystop"))).toHaveLength(1);
      expect(reports.length).toBeGreaterThan(0);
      expect(reports.join()).not.toContain(KEY);
      t.ms += FAILED_CACHE_MS + 1;
      await check(40.109, -88.2272);
      expect(urls.filter((u) => u.includes("getdeparturesbystop"))).toHaveLength(2);
    }
    const timedOut = departureChecker({ key: KEY, fetchFn: (async () => Promise.reject(new Error("timeout"))) as unknown as typeof fetch });
    expect(await timedOut(40.109, -88.2272)).toMatchObject({ ok: false, reason: "busy" });
  });

  it("asks MTD nothing for a place outside Champaign-Urbana, and says 'missing' when no stop is near", async () => {
    const { urls, check } = mtd();
    expect(await check(41.88, -87.63)).toMatchObject({ ok: false, reason: "outside" });
    expect(urls).toEqual([]);
    expect(await check(40.12, -88.2)).toMatchObject({ ok: false, reason: "missing" });
    expect(urls.filter((u) => u.includes("getdeparturesbystop"))).toHaveLength(0);
  });

  it("answers an empty list when no bus is due", async () => {
    const { check } = mtd({ departures: () => new Response(JSON.stringify({ status: { code: 200 }, departures: [] })) });
    expect(await check(40.109, -88.2272)).toMatchObject({ ok: true, departures: [] });
  });

  it("treats the same place at any precision as one place", async () => {
    const { urls, check } = mtd();
    await check(40.109, -88.2272);
    await check(40.10900004, -88.22720004);
    await check(40.1090049, -88.2271951);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain("lat=40.109&lon=-88.2272");
  });

  it(`makes at most ${MTD_CALLS_PER_HOUR} calls to MTD an hour in all (MTD's limit is 1,000), then says busy until the hour is up`, async () => {
    const { urls, t, check } = mtd();
    // each distinct place costs one call here (MTD finds no stop near it); each asker is its own address
    for (let i = 0; i < MTD_CALLS_PER_HOUR; i++) {
      if (i % MTD_CALLS_PER_MINUTE === 0) t.ms += 61_000; // a minute's burst at a time, as the per-minute limit allows
      await check(40.1 + (i % 90) / 10000, -88.2 - Math.floor(i / 90) / 10000, `a${i}`);
    }
    expect(urls.length).toBe(MTD_CALLS_PER_HOUR);
    expect(await check(40.15, -88.25, "late")).toMatchObject({ ok: false, reason: "busy" });
    expect(urls.length).toBe(MTD_CALLS_PER_HOUR);
    t.ms += 3_601_000;
    expect(await check(40.15, -88.25, "late")).toMatchObject({ ok: false, reason: "missing" }); // MTD is asked again
  });

  it(`a burst can't use the hour's allowance: at most ${MTD_CALLS_PER_MINUTE} calls to MTD in a minute, then it waits`, async () => {
    const { urls, t, check } = mtd();
    for (let i = 0; i < MTD_CALLS_PER_MINUTE + 20; i++) await check(40.1 + (i % 90) / 10000, -88.2, `a${i}`);
    expect(urls.length).toBe(MTD_CALLS_PER_MINUTE);
    t.ms += 61_000;
    expect(await check(40.15, -88.25, "later")).toMatchObject({ ok: false, reason: "missing" });
  });

  it(`lets one address cause ${MTD_CALLS_PER_ASKER_HOUR} calls an hour, spread out, not the whole allowance`, async () => {
    const { urls, t, check } = mtd();
    for (let i = 0; i < MTD_CALLS_PER_ASKER_HOUR; i++) {
      t.ms += 30_000; // two a minute, under the per-minute limits
      await check(40.1 + (i % 90) / 10000, -88.2 - Math.floor(i / 90) / 10000, "steady");
    }
    expect(urls.length).toBe(MTD_CALLS_PER_ASKER_HOUR);
    t.ms += 30_000;
    expect(await check(40.15, -88.25, "steady")).toMatchObject({ ok: false, reason: "busy" });
    expect(await check(40.15, -88.25, "someone else")).toMatchObject({ ok: false, reason: "missing" });
  });

  it(`lets one address cause ${MTD_CALLS_PER_ASKER_MINUTE} calls a minute, so it can't use up everyone else's share`, async () => {
    const { urls, check } = mtd();
    for (let i = 0; i < MTD_CALLS_PER_ASKER_MINUTE; i++) await check(40.1 + i / 10000, -88.2, "hog");
    expect(urls.length).toBe(MTD_CALLS_PER_ASKER_MINUTE);
    expect(await check(40.15, -88.25, "hog")).toMatchObject({ ok: false, reason: "busy" });
    expect(urls.length).toBe(MTD_CALLS_PER_ASKER_MINUTE);
    // someone else is served, MTD is asked for them, and a place the hog can't have is answered for them at once
    expect(await check(40.109, -88.2272, "student")).toMatchObject({ ok: true });
    expect(await check(40.15, -88.25, "student")).toMatchObject({ ok: false, reason: "missing" });
    // the hog's own cached answers still cost nothing
    const before = urls.length;
    expect(await check(40.109, -88.2272, "hog")).toMatchObject({ ok: true });
    expect(urls.length).toBe(before);
  });

  it("doesn't keep 'over our own limit' as a failed read: it's tried again at once when there's room", async () => {
    const { urls, t, check } = mtd();
    for (let i = 0; i < MTD_CALLS_PER_ASKER_MINUTE; i++) await check(40.1 + i / 10000, -88.2, "hog");
    expect(await check(40.109, -88.2272, "hog")).toMatchObject({ ok: false, reason: "busy" });
    // 30 s later the hog's earlier calls are still counted, but another asker is served the very same place (not a cached "busy")
    t.ms += 30_000;
    expect(await check(40.109, -88.2272, "other")).toMatchObject({ ok: true });
    expect(urls.length).toBe(MTD_CALLS_PER_ASKER_MINUTE + 2);
  });

  it("takes the hourly limit from its option, for when MTD raises the key's 100 an hour", async () => {
    expect(MTD_CALLS_PER_HOUR).toBe(90);
    const urls: string[] = [];
    const fetchFn = (async (u: string) => (urls.push(u), new Response(JSON.stringify(STOPS)))) as unknown as typeof fetch;
    const check = departureChecker({ key: KEY, fetchFn, callsPerHour: 3, callsPerMinute: 3 });
    for (let i = 0; i < 6; i++) await check(40.1 + i / 10000, -88.2, `a${i}`);
    expect(urls).toHaveLength(3);
  });

  it("keeps only the newest stops once there are too many: the oldest are looked up again, a recent one isn't", async () => {
    expect(CACHE_MAX).toBe(500);
    const urls: string[] = [];
    let ms = Date.parse("2026-12-07T16:00:00Z");
    // MTD finds a stop exactly where it's asked, so every place is a valid stop that stays cached for a day
    const fetchFn = (async (u: string) => {
      urls.push(u);
      if (u.includes("/getstopsbylatlon?")) {
        const q = new URL(u).searchParams;
        return new Response(JSON.stringify({ status: { code: 200 }, stops: [{ stop_points: [{ stop_id: `S${q.get("lat")}`, stop_lat: Number(q.get("lat")), stop_lon: Number(q.get("lon")), stop_name: "x" }] }] }));
      }
      return new Response(JSON.stringify(DEPARTURES));
    }) as unknown as typeof fetch;
    const check = departureChecker({ key: KEY, fetchFn, now: () => ms, callsPerHour: 1e6, callsPerMinute: 1e6 }); // the cache's size is what's tested, not the limits
    const place = (i: number) => [40.04 + (i % 100) / 1000, -88.3 + Math.floor(i / 100) / 1000] as const; // 4 decimals, in the area
    const stopCalls = () => urls.filter((u) => u.includes("getstopsbylatlon")).length;
    for (let i = 0; i < CACHE_MAX + 5; i++) {
      ms += 10_000; // 360 places (720 calls) an hour, under the 900 an hour
      await check(...place(i), `u${i}`); // each from its own address, under its limit
    }
    expect(stopCalls()).toBe(CACHE_MAX + 5);
    await check(...place(CACHE_MAX + 4), "v"); // the newest: from its cache
    await check(...place(100), "v"); // recent: from its cache
    expect(stopCalls()).toBe(CACHE_MAX + 5);
    await check(...place(0), "v"); // the oldest were dropped, not everything: it's looked up again
    expect(stopCalls()).toBe(CACHE_MAX + 6);
  });
});
