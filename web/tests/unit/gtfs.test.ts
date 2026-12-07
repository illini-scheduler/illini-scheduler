import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseCsv, unzipText } from "@/lib/gtfs";
import { parseTripUpdates } from "@/lib/gtfsrt";
import { encodeFeed, makeZip, STATIC_FILES } from "./mtd-fixtures";

describe("reading MTD's realtime trip updates (#97)", () => {
  it("reads a capture of MTD's real feed (fixtures/mtd-trip-updates.pb, saved unedited 2026-12-06)", () => {
    const feed = parseTripUpdates(new Uint8Array(readFileSync(path.join(__dirname, "fixtures", "mtd-trip-updates.pb"))))!;
    expect(feed.timestamp).toBe(1796614991);
    expect(feed.trips).toHaveLength(42);
    expect(feed.trips.reduce((n, t) => n + t.stops.length, 0)).toBe(1145);
    const t = feed.trips[0];
    expect(t.tripId).toBe("3755__T1_UISU_LATE");
    expect(t.routeId).toBe("TEAL LATE NIGHT SUNDAY");
    expect(t.stops.slice(0, 3).map((s) => s.stopId)).toEqual(["IT:5", "LGN1ST:3", expect.any(String)]);
    // every stop is a time after the feed was made and within a day of it
    for (const trip of feed.trips) {
      for (const s of trip.stops) {
        expect(s.time).toBeGreaterThan(feed.timestamp - 600);
        expect(s.time).toBeLessThan(feed.timestamp + 86_400);
      }
    }
    // Illini Union's boarding point is among them
    expect(feed.trips.some((trip) => trip.stops.some((s) => s.stopId === "IU:1"))).toBe(true);
  });

  it("reads the trips, their route and each stop's departure time, else its arrival", () => {
    const feed = parseTripUpdates(
      encodeFeed(1_800_000_000, [
        { id: "a", route: "TEAL", stops: [{ stop: "IU:1", departure: 1_800_000_100, arrival: 1_800_000_090 }, { stop: "IU:2", arrival: 1_800_000_200 }] },
      ]),
    )!;
    expect(feed).toEqual({ timestamp: 1_800_000_000, trips: [{ tripId: "a", routeId: "TEAL", stops: [{ stopId: "IU:1", time: 1_800_000_100 }, { stopId: "IU:2", time: 1_800_000_200 }] }] });
  });

  it("leaves out skipped stops, stops with no time, cancelled and deleted trips, and trips with nothing left", () => {
    const feed = parseTripUpdates(
      encodeFeed(1_800_000_000, [
        { id: "skipped", route: "R", stops: [{ stop: "A", departure: 1_800_000_100, relationship: 1 }, { stop: "B", departure: 1_800_000_200 }, { stop: "C", relationship: 2, arrival: 1_800_000_300 }, { stop: "D" }] },
        { id: "cancelled", route: "R", cancelled: true, stops: [{ stop: "A", departure: 1_800_000_100 }] },
        { id: "deleted", route: "R", deleted: true, stops: [{ stop: "A", departure: 1_800_000_100 }] },
        { id: "empty", route: "R", stops: [{ stop: "A", relationship: 1, departure: 1_800_000_100 }] },
      ]),
    )!;
    expect(feed.trips.map((t) => [t.tripId, t.stops.map((s) => s.stopId)])).toEqual([["skipped", ["B"]]]);
  });

  it("is null for bytes that aren't a feed: text, a cut-off message, or no header", () => {
    expect(parseTripUpdates(new TextEncoder().encode("<html>Service unavailable</html>"))).toBeNull();
    const good = encodeFeed(1_800_000_000, [{ id: "a", route: "R", stops: [{ stop: "A", departure: 1_800_000_100 }] }]);
    expect(parseTripUpdates(good.subarray(0, good.length - 3))).toBeNull();
    expect(parseTripUpdates(new Uint8Array(0))).toBeNull();
    expect(parseTripUpdates(good.subarray(good.indexOf(0x12, 5)))).toBeNull(); // entities, no header
  });
});

describe("reading MTD's static GTFS zip (#97)", () => {
  const names = ["stops.txt", "routes.txt", "trips.txt"];

  it("reads the named files, stored or deflated, and ignores the rest", async () => {
    for (const deflate of [false, true]) {
      const zip = await makeZip({ ...STATIC_FILES, "stop_times.txt": "x".repeat(1000), "shapes.txt": "y" }, deflate);
      const files = (await unzipText(zip, names))!;
      expect([...files.keys()].sort()).toEqual([...names].sort());
      expect(files.get("trips.txt")).toBe(STATIC_FILES["trips.txt"]);
    }
  });

  it("is null when a file is missing or the bytes aren't a zip", async () => {
    expect(await unzipText(await makeZip({ "stops.txt": "a", "routes.txt": "b" }), names)).toBeNull();
    expect(await unzipText(new TextEncoder().encode("<html>Not found</html>"), names)).toBeNull();
    expect(await unzipText(new Uint8Array(0), names)).toBeNull();
    const zip = await makeZip(STATIC_FILES, true);
    expect(await unzipText(zip.subarray(0, 60), names)).toBeNull();
  });

  it("strips a byte order mark", async () => {
    const zip = await makeZip({ "stops.txt": "﻿stop_id\nA", "routes.txt": "r", "trips.txt": "t" });
    expect((await unzipText(zip, names))!.get("stops.txt")).toBe("stop_id\nA");
  });
});

describe("parseCsv", () => {
  it("reads rows by header, with quotes, doubled quotes, commas and line breaks inside quotes, and CRLF", () => {
    expect(parseCsv('a,b,c\r\n1,"x, y","say ""hi"""\r\n2,"line\nbreak",\r\n\r\n')).toEqual([
      { a: "1", b: "x, y", c: 'say "hi"' },
      { a: "2", b: "line\nbreak", c: "" },
    ]);
  });
  it("copes with no final newline, a short row and an empty file", () => {
    expect(parseCsv("a,b\n1")).toEqual([{ a: "1", b: "" }]);
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("a,b\n")).toEqual([]);
  });
});
