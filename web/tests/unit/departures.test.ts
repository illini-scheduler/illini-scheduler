import { describe, expect, it } from "vitest";
import { DEPARTURE_CACHE_MS, DEPARTURE_COUNT, departureChecker, FAILED_CACHE_MS, FEED_MAX_AGE_S, MTD_CREDIT, parseStatic, STATIC_CACHE_MS, STATIC_FAILED_CACHE_MS } from "@/lib/departures";
import { encodeFeed, type FakeTrip, makeZip, STATIC_FILES, withTerminus } from "./mtd-fixtures";

const FEED_URL = "https://gtfs-rt.mtd.org/trip-updates";
const ZIP_URL = "https://mtd.dev/gtfs.zip";
const T0 = Date.parse("2026-12-07T16:00:00Z");
const S0 = T0 / 1000;

/** MTD, as far as the live buses are concerned: its feed and its zip, counted, each able to fail or change. */
function mtd(trips: (now: number) => FakeTrip[] = (s) => [{ id: "s1", route: "SILVER", stops: [{ stop: "IU:1", departure: s + 4 * 60 + 20 }] }], addTerminus = true) {
  const t = { ms: T0, feed: null as null | (() => Response), zip: null as null | (() => Response), feedAge: 5 };
  const calls = { feed: 0, zip: 0 };
  const urls: string[] = [];
  const reports: string[] = [];
  let zipBytes: Uint8Array | null = null;
  const fetchFn = (async (u: string) => {
    urls.push(u);
    if (u === FEED_URL) {
      calls.feed++;
      return t.feed?.() ?? new Response(body(encodeFeed(Math.floor(t.ms / 1000) - t.feedAge, (addTerminus ? withTerminus : (x: FakeTrip[]) => x)(trips(Math.floor(t.ms / 1000))))));
    }
    if (u === ZIP_URL) {
      calls.zip++;
      zipBytes ??= await makeZip(STATIC_FILES, true);
      return t.zip?.() ?? new Response(body(zipBytes));
    }
    return new Response("", { status: 404 });
  }) as unknown as typeof fetch;
  const check = departureChecker({ fetchFn, now: () => t.ms, report: (w) => reports.push(w) });
  return { t, calls, urls, reports, check };
}
const IU1: [number, number] = [40.109, -88.2272];
const body = (b: Uint8Array) => b as unknown as BodyInit;
const flush = () => new Promise((r) => setTimeout(r, 0)); // lets a refresh made behind an ask finish

describe("parseStatic", () => {
  it("keeps boarding points with a place (not stop groups), routes with a name and each trip's route and headsign", () => {
    const s = parseStatic(new Map(Object.entries(STATIC_FILES)))!;
    expect(s.stops.map((p) => p.id)).toEqual(["IU:1", "IU:2"]);
    expect(s.routes.get("TEAL")).toEqual({ name: "12 Teal", color: "#006991", text: "#ffffff" });
    expect(s.routes.get("ODD")).toEqual({ name: '99 Odd, "quoted"', color: "", text: "" }); // a colour that isn't six hex digits is dropped
    expect(s.trips.get("t1")).toEqual({ route: "TEAL", headsign: "East to Orchard Downs, Urbana" });
  });
  it("leaves out a stop group that isn't marked as one, because boarding points name it as their parent", () => {
    const files = new Map(Object.entries({ ...STATIC_FILES, "stops.txt": STATIC_FILES["stops.txt"].replace("IU,2405,Illini Union,,40.1091,-88.2267,,,1,", "IU,2405,Illini Union,,40.1091,-88.2267,,,,") }));
    expect(parseStatic(files)!.stops.map((p) => p.id)).toEqual(["IU:1", "IU:2"]);
  });
  it("is null when a table is empty", () => {
    expect(
      parseStatic(
        new Map([
          ["stops.txt", ""],
          ["routes.txt", ""],
          ["trips.txt", ""],
        ]),
      ),
    ).toBeNull();
  });
});

describe("departureChecker (#97)", () => {
  it("finds the boarding point nearest the place and lists its tracked buses with their route, colours and headsign", async () => {
    const { check, urls } = mtd((s) => [
      { id: "t1", route: "TEAL", stops: [{ stop: "IU:1", departure: s + 9 * 60 }] },
      { id: "s1", route: "SILVER", stops: [{ stop: "IU:2", departure: s + 60 }, { stop: "IU:1", departure: s + 4 * 60 + 20 }] },
      { id: "s2", route: "SILVER", stops: [{ stop: "IU:1", departure: s + 20 }] },
    ]);
    const a = await check(...IU1);
    expect(a).toMatchObject({ ok: true, stop: { id: "IU:1", name: "Illini Union (Northwest Corner)" }, read_at: "2026-12-07T15:59:55.000Z" });
    expect(a.ok && a.departures).toEqual([
      { route: "13 Silver", color: "#cccccc", text_color: "#000000", headsign: "North to Lincoln Square", minutes: 0, expected: "2026-12-07T16:00:20.000Z" },
      { route: "13 Silver", color: "#cccccc", text_color: "#000000", headsign: "North to Lincoln Square", minutes: 4, expected: "2026-12-07T16:04:20.000Z" },
      { route: "12 Teal", color: "#006991", text_color: "#ffffff", headsign: "East to Orchard Downs, Urbana", minutes: 9, expected: "2026-12-07T16:09:00.000Z" },
    ]);
    expect(urls.sort()).toEqual([FEED_URL, ZIP_URL]);
  });

  it("finds the stop at a place of any precision, and never a stop group", async () => {
    const { check } = mtd();
    expect(await check(40.1090049, -88.2271951)).toMatchObject({ ok: true, stop: { id: "IU:1" } });
    expect(await check(40.1091, -88.2267)).toMatchObject({ ok: true, stop: { id: expect.stringMatching(/^IU:[12]$/) } }); // the group's own place: a boarding point answers
  });

  it("gives the credit line as MTD's license words it", () => {
    expect(MTD_CREDIT).toBe("Data provided by MTD. Illini Scheduler not affiliated with MTD");
  });

  it("leaves out buses already gone, buses more than an hour away and trips MTD's timetable doesn't know, and keeps six", async () => {
    const { check } = mtd((s) => [
      { id: "o1", route: "ODD", stops: [{ stop: "IU:1", departure: s - 31 }] }, // gone
      { id: "t1", route: "TEAL", stops: [{ stop: "IU:1", departure: s - 10 }] }, // just left: still due
      { id: "s9", route: "SILVER", stops: [{ stop: "IU:1", departure: s + 61 * 60 }] }, // too far ahead
      { id: "unknown", route: "NEW", stops: [{ stop: "IU:1", departure: s + 60 }] }, // not in MTD's timetable
      ...["s1", "s2", "s3", "s4", "s5", "s6"].map((id, i): FakeTrip => ({ id, route: "SILVER", stops: [{ stop: "IU:1", departure: s + (i + 2) * 60 }] })),
    ]);
    const a = await check(...IU1);
    expect(a.ok && a.departures.map((d) => d.minutes)).toEqual([0, 2, 3, 4, 5, 6]); // 10 candidates: 1 gone, 1 too far, 1 unknown, 1 just left, 6 coming
    expect(DEPARTURE_COUNT).toBe(6);
  });

  it("doesn't list a bus that is ending its trip at the stop, though the feed gives that stop a departure time", async () => {
    const { check } = mtd(() => [
      { id: "s1", route: "SILVER", stops: [{ stop: "IU:2", departure: S0 + 60 }, { stop: "IU:1", departure: S0 + 120, arrival: S0 + 110 }] }, // ends at IU:1
      { id: "s2", route: "SILVER", stops: [{ stop: "IU:1", departure: S0 + 180 }, { stop: "NEXT:1", departure: S0 + 240 }] }, // goes on
    ], false);
    const a = await check(...IU1);
    expect(a.ok && a.departures.map((d) => d.minutes)).toEqual([3]);
  });

  it("says no buses when none is tracked there, which isn't an error", async () => {
    const { check } = mtd(() => [{ id: "s1", route: "SILVER", stops: [{ stop: "ELSEWHERE:1", departure: S0 + 60 }] }]);
    expect(await check(...IU1)).toMatchObject({ ok: true, departures: [] });
  });

  it("reads the feed once for a burst, and again only after its cache; the static tables once a day", async () => {
    const { t, calls, check } = mtd();
    await Promise.all([check(...IU1), check(...IU1), check(40.1092, -88.2262)]);
    expect(calls).toEqual({ feed: 1, zip: 1 });
    t.ms += DEPARTURE_CACHE_MS - 1;
    await check(...IU1);
    expect(calls).toEqual({ feed: 1, zip: 1 });
    t.ms += 2;
    await check(...IU1);
    expect(calls).toEqual({ feed: 2, zip: 1 });
    t.ms += STATIC_CACHE_MS;
    await check(...IU1);
    expect(calls).toEqual({ feed: 3, zip: 2 });
  });

  it("serves any number of askers from one read of MTD's feed", async () => {
    const { calls, check } = mtd();
    for (let i = 0; i < 300; i++) await check(...IU1);
    expect(calls).toEqual({ feed: 1, zip: 1 });
  });

  it("counts a bus's minutes down from the feed's own times, in whole minutes", async () => {
    const { t, check } = mtd(() => [{ id: "s1", route: "SILVER", stops: [{ stop: "IU:1", departure: S0 + 4 * 60 + 20 }] }]);
    const first = await check(...IU1);
    t.ms += 10_000;
    const later = await check(...IU1);
    expect(first.ok && first.departures[0].minutes).toBe(4); // 4 min 20 s
    expect(later.ok && later.departures[0].minutes).toBe(4); // 4 min 10 s, from the same read
    t.ms += 12_000; // past the cache: a new read; 3 min 58 s is 3 whole minutes
    const third = await check(...IU1);
    expect(third.ok && third.departures[0].minutes).toBe(3);
  });

  it("says busy, for FAILED_CACHE_MS, when the feed fails: an HTTP error, text, or a feed MTD stopped updating", async () => {
    const cases: [string, () => Response, string][] = [
      ["500", () => new Response("", { status: 500 }), "feed 500"],
      ["text", () => new Response("<html>"), "feed unreadable"],
      ["stale", () => new Response(body(encodeFeed(S0 - FEED_MAX_AGE_S - 10, withTerminus([{ id: "s1", route: "SILVER", stops: [{ stop: "IU:1", departure: S0 + 60 }] }])))), "feed stale"],
    ];
    for (const [name, bad, said] of cases) {
      const { t, calls, check, reports } = mtd();
      t.feed = bad;
      expect(await check(...IU1), name).toMatchObject({ ok: false, reason: "busy" });
      await check(...IU1);
      expect(calls.feed, name).toBe(1);
      expect(reports, name).toEqual([said]);
      t.feed = null;
      t.ms += FAILED_CACHE_MS + 1;
      expect(await check(...IU1), name).toMatchObject({ ok: true });
      expect(calls.feed, name).toBe(2);
    }
  });

  it("says busy when the feed times out or the network is down", async () => {
    const check = departureChecker({ fetchFn: (async () => Promise.reject(new Error("timeout"))) as unknown as typeof fetch });
    expect(await check(...IU1)).toMatchObject({ ok: false, reason: "busy" });
  });

  it("says busy when the static tables can't be read, and doesn't download 2.7 MB again at once", async () => {
    const cases: [string, () => Response, string][] = [
      ["404", () => new Response("", { status: 404 }), "gtfs 404"],
      ["not a zip", () => new Response("<html>"), "gtfs unreadable"],
    ];
    for (const [name, bad, said] of cases) {
      const { t, calls, check, reports } = mtd();
      t.zip = bad;
      expect(await check(...IU1), name).toMatchObject({ ok: false, reason: "busy" });
      t.ms += FAILED_CACHE_MS + 1; // the feed's failures are kept 15 s, the zip's 60 s
      await check(...IU1);
      expect(calls.zip, name).toBe(1);
      expect(reports, name).toEqual([said]);
      t.ms += STATIC_FAILED_CACHE_MS;
      t.zip = null;
      expect(await check(...IU1), name).toMatchObject({ ok: true });
      expect(calls.zip, name).toBe(2);
    }
  });

  it("keeps using the last static tables when a day's refresh fails, and tries again in a minute", async () => {
    const { t, calls, check } = mtd();
    await check(...IU1);
    t.ms += STATIC_CACHE_MS;
    t.zip = () => new Response("", { status: 503 });
    expect(await check(...IU1)).toMatchObject({ ok: true });
    await flush();
    expect(calls.zip).toBe(2);
    t.ms += STATIC_FAILED_CACHE_MS - 1;
    await check(...IU1);
    await flush();
    expect(calls.zip).toBe(2);
    t.ms += 2;
    t.zip = null;
    await check(...IU1);
    await flush();
    expect(calls.zip).toBe(3);
  });

  it("doesn't make anyone wait for the daily refresh: the last tables answer at once while a slow download runs, once", async () => {
    const { t, calls, check } = mtd();
    await check(...IU1);
    t.ms += STATIC_CACHE_MS;
    let finish: (r: Response) => void = () => {};
    t.zip = () => new Promise<Response>((r) => (finish = r)) as unknown as Response; // MTD is slow
    for (let i = 0; i < 3; i++) expect(await check(...IU1)).toMatchObject({ ok: true, stop: { id: "IU:1" } }); // never waits
    await flush();
    expect(calls.zip).toBe(2); // one refresh, not one per ask
    finish(new Response(body(await makeZip(STATIC_FILES, true))));
    await flush();
    t.zip = null;
    await check(...IU1);
    await flush();
    expect(calls.zip).toBe(2); // and the new tables are good for another day
  });

  it("asks MTD nothing for a place outside Champaign-Urbana, and says 'missing' when no stop is near", async () => {
    const { urls, check } = mtd();
    expect(await check(41.88, -87.63)).toMatchObject({ ok: false, reason: "outside" });
    expect(urls).toEqual([]);
    expect(await check(40.12, -88.2)).toMatchObject({ ok: false, reason: "missing" });
  });

  it("never reports a place", async () => {
    const { t, check, reports } = mtd();
    t.feed = () => new Response("", { status: 500 });
    await check(40.109, -88.2272);
    expect(reports.join()).not.toMatch(/40\.1|88\.2/);
  });
});
