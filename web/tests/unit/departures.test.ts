import { describe, expect, it } from "vitest";
import { CACHE_MAX, DEPARTURE_CACHE_MS, departureChecker, FAILED_CACHE_MS, MTD_CALLS_PER_ASKER_HOUR, MTD_CALLS_PER_ASKER_MINUTE, MTD_CALLS_PER_HOUR, MTD_CALLS_PER_MINUTE, MTD_CREDIT, parseDepartures, parseStopPoints } from "@/lib/departures";

// Answers shaped like MTD API v3's documented samples (mtd.dev/reference/stops: GET /stops and GET /stops/{stopId}/departures).
const bp = (stopId: string, name: string, latitude: number, longitude: number) => ({ subName: null, stopId, name, smsCode: "2405", url: null, isAccessible: true, location: { latitude, longitude } });
const STOPS = {
  result: [
    {
      type: 0,
      isStation: false,
      city: "Urbana",
      boardingPoints: [bp("IU:1", "Illini Union (Northwest Corner)", 40.109, -88.2272), bp("IU:2", "Illini Union (Southeast Corner)", 40.1092, -88.2262)],
      stopId: "IU",
      name: "Illini Union",
      location: { latitude: 40.1091, longitude: -88.2267 },
    },
  ],
  error: null,
};
const dep = (route: Record<string, string>, mins: number, extra: Record<string, unknown> = {}) => ({
  stopId: "IU:1",
  headsign: `${route.shortName}E ${route.longName.toUpperCase()} LSQ`,
  destination: "Lincoln Square Garage South",
  scheduledDeparture: "2026-12-07T10:00:00-06:00",
  estimatedDeparture: "2026-12-07T10:02:00-06:00",
  minutesTillDeparture: mins,
  isRealTime: true,
  route,
  ...extra,
});
const SILVER = { routeId: "r1", gtfsRouteId: "SILVER", longName: "Silver", shortName: "13", color: "cccccc", textColor: "000000" };
const TEAL = { routeId: "r2", gtfsRouteId: "TEAL", longName: "Teal", shortName: "12", color: "006991", textColor: "ffffff" };
const DEPARTURES = { result: [dep(TEAL, 9), dep(SILVER, 0), dep(SILVER, 4, { isRealTime: false })], error: null };

const KEY = "secret-test-key";
const isStops = (u: string) => new URL(u).pathname === "/stops";
const isDepartures = (u: string) => /^\/stops\/[^/]+\/departures$/.test(new URL(u).pathname);
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });

function mtd(over: { stops?: () => Response; departures?: () => Response } = {}) {
  const urls: string[] = [];
  const keys: (string | undefined)[] = [];
  const t = { ms: Date.parse("2026-12-07T16:00:00Z") };
  const fetchFn = (async (u: string, init?: RequestInit) => {
    urls.push(u);
    keys.push((init?.headers as Record<string, string> | undefined)?.["X-ApiKey"]);
    if (isStops(u)) return over.stops?.() ?? json(STOPS);
    if (isDepartures(u)) return over.departures?.() ?? json(DEPARTURES);
    return new Response("", { status: 404 });
  }) as unknown as typeof fetch;
  const reports: string[] = [];
  const check = departureChecker({ key: KEY, fetchFn, now: () => t.ms, report: (w) => reports.push(w) });
  return { urls, keys, t, check, reports, stopCalls: () => urls.filter(isStops).length, depCalls: () => urls.filter(isDepartures).length };
}

/** n boarding points, each at its own place (4 decimals, in the area): asking at a point's place finds that point. */
const place = (i: number) => [40.04 + (i % 100) / 1000, -88.3 + Math.floor(i / 100) / 1000] as const;
const manyStops = (n: number) => ({ result: [{ type: 0, boardingPoints: Array.from({ length: n }, (_, i) => bp(`S${i}:1`, `Stop ${i}`, ...place(i))), stopId: "G", name: "G", location: { latitude: 40, longitude: -88 } }], error: null });
function mtdMany(n: number) {
  const m = mtd({ stops: () => json(manyStops(n)) });
  return m;
}

describe("parsing MTD's answers", () => {
  it("lists every boarding point of every stop group", () => {
    expect(parseStopPoints(STOPS)?.map((p) => p.id)).toEqual(["IU:1", "IU:2"]);
    expect(parseStopPoints(STOPS)?.[1]).toEqual({ id: "IU:2", name: "Illini Union (Southeast Corner)", lat: 40.1092, lon: -88.2262 });
  });
  it("orders departures soonest first, with colours as #hex, the destination's name and live from isRealTime", () => {
    const d = parseDepartures(DEPARTURES)!;
    expect(d.map((x) => x.minutes)).toEqual([0, 4, 9]);
    expect(d[0]).toMatchObject({ route: "13 Silver", color: "#cccccc", text_color: "#000000", headsign: "Lincoln Square Garage South", live: true, expected: "2026-12-07T10:02:00-06:00" });
    expect(d[1].live).toBe(false);
  });
  it("falls back to the headsign when the destination is a stop's id, and to the timetable time when there is no estimate", () => {
    const d = parseDepartures({ result: [dep(TEAL, 3, { destination: "BTSLRMN:2", estimatedDeparture: null })], error: null })!;
    expect(d[0]).toMatchObject({ headsign: "12E TEAL LSQ", expected: "2026-12-07T10:00:00-06:00" });
  });
  it("is null when MTD gives an error or no list, and skips rows it can't read", () => {
    expect(parseDepartures({ result: null, error: { message: "bad key" } })).toBeNull();
    expect(parseDepartures({ result: [{ nope: 1 }, dep(TEAL, 3)], error: null })).toHaveLength(1);
    expect(parseStopPoints("html")).toBeNull();
    expect(parseStopPoints({ result: [], error: { message: "x" } })).toBeNull();
  });
  it("keeps six departures at most, and ignores a colour that isn't six hex digits", () => {
    const many = { result: Array.from({ length: 9 }, (_, i) => dep({ ...TEAL, color: "javascript" }, i)), error: null };
    const d = parseDepartures(many)!;
    expect(d).toHaveLength(6);
    expect(d[0].color).toBe("");
  });
  it("reads a live answer from MTD's v3 as it came", () => {
    const live = { result: [{ stopId: "IT:1", headsign: "50E GREEN LSQ", trip: { tripId: "4219__GR3_UISU_LATE", direction: { id: 0, name: "East", shortName: "E" } }, recordedTime: "2026-12-06T21:23:54.995-06:00", scheduledDeparture: "2026-12-06T21:46:00-06:00", estimatedDeparture: "2026-12-06T21:46:00-06:00", vehicleId: "1721", minutesTillDeparture: 22, isRealTime: true, destination: "Lincoln Square Garage South", departsIn: "22 mins", route: { routeId: "0b63ef7a", gtfsRouteId: "GREEN LATE NIGHT SUNDAY", longName: "Green", shortName: "50", color: "008063", textColor: "ffffff" } }], error: null };
    expect(parseDepartures(live)).toEqual([{ route: "50 Green", color: "#008063", text_color: "#ffffff", headsign: "Lincoln Square Garage South", minutes: 22, expected: "2026-12-06T21:46:00-06:00", scheduled: "2026-12-06T21:46:00-06:00", live: true }]);
  });
});

describe("departureChecker (#97)", () => {
  it("finds the boarding point nearest the place, asks MTD for it with the key in a header, and answers", async () => {
    const { urls, keys, check } = mtd();
    const a = await check(40.1091, -88.2263);
    expect(a).toMatchObject({ ok: true, stop: { id: "IU:2", name: "Illini Union (Southeast Corner)" }, read_at: "2026-12-07T16:00:00.000Z" });
    expect(a.ok && a.departures.map((d) => d.route)).toEqual(["13 Silver", "13 Silver", "12 Teal"]);
    expect(urls).toEqual(["https://api.mtd.dev/stops", "https://api.mtd.dev/stops/IU%3A2/departures?time=60"]);
    expect(keys).toEqual([KEY, KEY]);
    expect(urls.join()).not.toContain(KEY); // never in an address, which logs keep
  });

  it("never puts the key in an answer", async () => {
    const { check } = mtd();
    expect(JSON.stringify(await check(40.109, -88.2272))).not.toContain(KEY);
    const down = mtd({ stops: () => new Response("", { status: 403 }) });
    expect(JSON.stringify(await down.check(40.109, -88.2272))).not.toContain(KEY);
  });

  it("honours the cache per stop, then asks again; the list of stops is read once", async () => {
    const { t, check, stopCalls, depCalls } = mtd();
    await check(40.109, -88.2272);
    await check(40.109, -88.2272);
    await check(40.109001, -88.2272); // rounds to the same place
    expect(depCalls()).toBe(1);
    expect(stopCalls()).toBe(1);
    t.ms += DEPARTURE_CACHE_MS + 1;
    await check(40.109, -88.2272);
    expect(depCalls()).toBe(2);
    expect(stopCalls()).toBe(1); // the list is kept for a day
    t.ms += 24 * 3_600_000;
    await check(40.109, -88.2272);
    expect(stopCalls()).toBe(2);
  });

  it("shares one read among a burst of asks", async () => {
    const { urls, check } = mtd();
    await Promise.all([check(40.109, -88.2272), check(40.109, -88.2272), check(40.109, -88.2272)]);
    expect(urls).toHaveLength(2);
  });

  it("says busy, for a minute, when MTD fails: an HTTP error, an error object, text or a timeout", async () => {
    for (const bad of [() => new Response("", { status: 500 }), () => new Response("", { status: 401 }), () => json({ result: null, error: { message: "Invalid API key" } }), () => new Response("<html>")]) {
      const { t, check, reports, depCalls } = mtd({ departures: bad });
      expect(await check(40.109, -88.2272)).toMatchObject({ ok: false, reason: "busy" });
      await check(40.109, -88.2272);
      expect(depCalls()).toBe(1);
      expect(reports.length).toBeGreaterThan(0);
      expect(reports.join()).not.toContain(KEY);
      t.ms += FAILED_CACHE_MS + 1;
      await check(40.109, -88.2272);
      expect(depCalls()).toBe(2);
    }
    const timedOut = departureChecker({ key: KEY, fetchFn: (async () => Promise.reject(new Error("timeout"))) as unknown as typeof fetch });
    expect(await timedOut(40.109, -88.2272)).toMatchObject({ ok: false, reason: "busy" });
  });

  it("reports which step MTD refused, such as a rejected key, and nothing else", async () => {
    const { check, reports } = mtd({ stops: () => new Response("", { status: 401 }) });
    await check(40.109, -88.2272);
    expect(reports).toEqual(["stops 401"]);
  });

  it("asks MTD nothing for a place outside Champaign-Urbana, and says 'missing' when no stop is near", async () => {
    const { urls, check, depCalls } = mtd();
    expect(await check(41.88, -87.63)).toMatchObject({ ok: false, reason: "outside" });
    expect(urls).toEqual([]);
    expect(await check(40.12, -88.2)).toMatchObject({ ok: false, reason: "missing" });
    expect(depCalls()).toBe(0);
  });

  it("answers an empty list when no bus is due", async () => {
    const { check } = mtd({ departures: () => json({ result: [], error: null }) });
    expect(await check(40.109, -88.2272)).toMatchObject({ ok: true, departures: [] });
  });

  it("treats the same place at any precision as one place", async () => {
    const { urls, check } = mtd();
    await check(40.109, -88.2272);
    await check(40.10900004, -88.22720004);
    await check(40.1090049, -88.2271951);
    expect(urls).toHaveLength(2);
  });

  it("gives MTD's credit line as its license words it", () => {
    expect(MTD_CREDIT).toBe("Data provided by MTD. Illini Scheduler not affiliated with MTD");
  });

  it(`makes at most ${MTD_CALLS_PER_HOUR} calls to MTD an hour in all (MTD gives the key 100), then says busy until the hour is up`, async () => {
    const { urls, t, check } = mtdMany(200);
    // each distinct stop costs one call (the list of stops is one more); each asker is its own address
    for (let i = 0; i < MTD_CALLS_PER_HOUR - 1; i++) {
      if (i % 5 === 0) t.ms += 61_000; // a few at a time, as the per-minute limit allows
      expect(await check(...place(i), `a${i}`)).toMatchObject({ ok: true });
    }
    expect(urls.length).toBe(MTD_CALLS_PER_HOUR);
    expect(await check(...place(150), "late")).toMatchObject({ ok: false, reason: "busy" });
    expect(urls.length).toBe(MTD_CALLS_PER_HOUR);
    t.ms += 3_601_000;
    expect(await check(...place(150), "late")).toMatchObject({ ok: true }); // MTD is asked again
  });

  it(`a burst can't use the hour's allowance: at most ${MTD_CALLS_PER_MINUTE} calls to MTD in a minute, then it waits`, async () => {
    const { urls, t, check } = mtdMany(200);
    for (let i = 0; i < MTD_CALLS_PER_MINUTE + 20; i++) await check(...place(i), `a${i}`);
    expect(urls.length).toBe(MTD_CALLS_PER_MINUTE);
    t.ms += 61_000;
    expect(await check(...place(150), "later")).toMatchObject({ ok: true });
  });

  it(`lets one address cause ${MTD_CALLS_PER_ASKER_HOUR} calls an hour, spread out, not the whole allowance`, async () => {
    const { urls, t, check } = mtdMany(200);
    for (let i = 0; i < MTD_CALLS_PER_ASKER_HOUR - 1; i++) {
      t.ms += 30_000; // two a minute, under the per-minute limits
      await check(...place(i), "steady");
    }
    expect(urls.length).toBe(MTD_CALLS_PER_ASKER_HOUR);
    t.ms += 30_000;
    expect(await check(...place(150), "steady")).toMatchObject({ ok: false, reason: "busy" });
    expect(await check(...place(150), "someone else")).toMatchObject({ ok: true });
  });

  it(`lets one address cause ${MTD_CALLS_PER_ASKER_MINUTE} calls a minute, so it can't use up everyone else's share`, async () => {
    const { urls, check } = mtdMany(200);
    for (let i = 0; i < MTD_CALLS_PER_ASKER_MINUTE - 1; i++) await check(...place(i), "hog");
    expect(urls.length).toBe(MTD_CALLS_PER_ASKER_MINUTE); // the list of stops and 3 stops
    expect(await check(...place(50), "hog")).toMatchObject({ ok: false, reason: "busy" });
    expect(urls.length).toBe(MTD_CALLS_PER_ASKER_MINUTE);
    // someone else is served, and a place with no stop is answered for them at once, with no call
    expect(await check(...place(50), "student")).toMatchObject({ ok: true });
    const before = urls.length;
    expect(await check(40.12, -88.2, "student")).toMatchObject({ ok: false, reason: "missing" });
    expect(urls.length).toBe(before);
    // the hog's own cached answers still cost nothing
    expect(await check(...place(0), "hog")).toMatchObject({ ok: true });
    expect(urls.length).toBe(before);
  });

  it("doesn't keep 'over our own limit' as a failed read: it's tried again at once when there's room", async () => {
    const { urls, t, check } = mtdMany(200);
    for (let i = 0; i < MTD_CALLS_PER_ASKER_MINUTE - 1; i++) await check(...place(i), "hog");
    expect(await check(...place(60), "hog")).toMatchObject({ ok: false, reason: "busy" });
    // 30 s later the hog's earlier calls are still counted, but another asker is served the very same place (not a cached "busy")
    t.ms += 30_000;
    expect(await check(...place(60), "other")).toMatchObject({ ok: true });
    expect(urls.length).toBe(MTD_CALLS_PER_ASKER_MINUTE + 1);
  });

  it("takes the hourly limit from its option, for when MTD raises the key's 100 an hour", async () => {
    expect(MTD_CALLS_PER_HOUR).toBe(90);
    const urls: string[] = [];
    const fetchFn = (async (u: string) => (urls.push(u), isStops(u) ? json(manyStops(20)) : json(DEPARTURES))) as unknown as typeof fetch;
    const check = departureChecker({ key: KEY, fetchFn, callsPerHour: 3, callsPerMinute: 3 });
    for (let i = 0; i < 6; i++) await check(...place(i), `a${i}`);
    expect(urls).toHaveLength(3);
  });

  it("keeps only the newest stops' answers once there are too many: the oldest are asked again, a recent one isn't", async () => {
    expect(CACHE_MAX).toBe(500);
    const urls: string[] = [];
    let ms = Date.parse("2026-12-07T16:00:00Z");
    const fetchFn = (async (u: string) => (urls.push(u), isStops(u) ? json(manyStops(CACHE_MAX + 5)) : json(DEPARTURES))) as unknown as typeof fetch;
    const check = departureChecker({ key: KEY, fetchFn, now: () => ms, callsPerHour: 1e6, callsPerMinute: 1e6 }); // the cache's size is what's tested, not the limits
    const depCalls = () => urls.filter(isDepartures).length;
    for (let i = 0; i < CACHE_MAX + 5; i++) {
      ms += 100; // all within one answer's life
      await check(...place(i), `u${i}`); // each from its own address, under its limit
    }
    expect(depCalls()).toBe(CACHE_MAX + 5);
    await check(...place(CACHE_MAX + 4), "v"); // the newest: from its cache
    await check(...place(100), "v"); // recent: from its cache
    expect(depCalls()).toBe(CACHE_MAX + 5);
    await check(...place(0), "v"); // the oldest were dropped, not everything: it's asked again
    expect(depCalls()).toBe(CACHE_MAX + 6);
  });
});
