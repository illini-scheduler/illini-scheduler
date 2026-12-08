// Live bus departures (#97, DECISIONS D133). The next buses at a stop come from MTD's public GTFS-realtime feed of trip
// updates (https://gtfs-rt.mtd.org/trip-updates), which needs no key and has no hourly budget: it says when each tracked
// bus will reach each of its remaining stops, for the whole system in one 40 KB message that MTD itself caches for 10
// seconds. The names, colours and headsigns the feed leaves out come from MTD's static GTFS zip (https://mtd.dev/gtfs.zip),
// read once a day. Both are kept here for a few seconds and a day, so MTD is asked about 4 times a minute however many
// students ask, and nothing runs on a schedule: a student presses a button for one stop. The site sends a stop's
// location from the timetable, never the student's position, home or classes, and nothing here logs a location.
// Nothing here imports Node, so the API bundles it.
import { inPinArea, metres } from "./commute";
import { parseCsv, unzipText } from "./gtfs";
import { parseTripUpdates, type TripFeed } from "./gtfsrt";

const FEED_URL = "https://gtfs-rt.mtd.org/trip-updates";
const GTFS_URL = "https://mtd.dev/gtfs.zip";

/** How long one read of the feed answers for: MTD caches it for 10 seconds, so asking more often only gets the same bytes. */
export const DEPARTURE_CACHE_MS = 15_000;
/** How long MTD's static tables are kept: routes, trips and stops change with a new timetable, a few times a year. */
export const STATIC_CACHE_MS = 24 * 3_600_000;
/** How long a failed read of the feed is kept, and of the static tables (a 2.7 MB download), so a struggling MTD isn't asked again at once. */
export const FAILED_CACHE_MS = 15_000;
export const STATIC_FAILED_CACHE_MS = 60_000;
/** How long to wait for the feed, and for the static zip, before saying it's busy. */
export const DEPARTURE_TIMEOUT_MS = 8_000;
export const STATIC_TIMEOUT_MS = 25_000;
/** A feed MTD made longer ago than this is stale (its buses aren't being tracked), so the answer is "busy" rather than old times. */
export const FEED_MAX_AGE_S = 120;
/** The stop found must be this close to the place asked about: the timetable's stops are MTD's own. */
export const STOP_MATCH_M = 150;
/** Departures returned, and how far ahead (minutes) they're taken from. */
export const DEPARTURE_COUNT = 6;
export const DEPARTURE_LOOKAHEAD = 60;

/** The line MTD's license (mtd.dev/license, Identification of MTD and MTD Data) says to show next to its data. */
export const MTD_CREDIT = "Data provided by MTD. Illini Scheduler not affiliated with MTD";

export type StopPoint = { id: string; name: string; lat: number; lon: number };
export type Departure = {
  /** "22 Illini" */
  route: string;
  /** "#5a1d5a", or "" when MTD gave none */
  color: string;
  text_color: string;
  headsign: string;
  /** minutes until it leaves the stop, 0 when it's due */
  minutes: number;
  /** ISO 8601, UTC: when MTD expects it to leave */
  expected: string;
};
export type DepartureCheck =
  | { ok: true; stop: StopPoint; read_at: string; departures: Departure[] }
  | { ok: false; reason: "busy" | "missing" | "outside"; message: string };

/** `check(lat, lon)`: the next tracked buses at the MTD stop at that place, from the feed as it was in the last DEPARTURE_CACHE_MS. */
export type DepartureChecker = (lat: number, lon: number) => Promise<DepartureCheck>;

export type DepartureCheckerOptions = {
  fetchFn?: typeof fetch;
  now?: () => number;
  userAgent?: string;
  /** told which step failed ("feed 500"), never a location */
  report?: (what: string) => void;
  /** asked before each read of MTD; false skips the read as busy (the API's cap across instances, #467) */
  allow?: () => Promise<boolean>;
};

type Route = { name: string; color: string; text: string };
type Static = { stops: StopPoint[]; trips: Map<string, { route: string; headsign: string }>; routes: Map<string, Route> };
type Feed = { read: number; byStop: Map<string, { time: number; tripId: string; routeId: string }[]> };

const hex = (x: string | undefined) => (x && /^[0-9a-f]{6}$/i.test(x) ? `#${x.toLowerCase()}` : "");

/** The stops (boarding points), trips and routes MTD's static tables hold, or null when a table is unreadable. */
export function parseStatic(files: Map<string, string>): Static | null {
  const stops: StopPoint[] = [];
  const rows = parseCsv(files.get("stops.txt") ?? "");
  const parents = new Set(rows.map((r) => r.parent_station).filter(Boolean)); // a stop group, however it is marked, isn't somewhere a bus stops
  for (const r of rows) {
    const lat = Number(r.stop_lat);
    const lon = Number(r.stop_lon);
    if (r.stop_id && r.location_type !== "1" && !parents.has(r.stop_id) && r.stop_lat !== "" && r.stop_lon !== "" && Number.isFinite(lat) && Number.isFinite(lon)) stops.push({ id: r.stop_id, name: r.stop_name || r.stop_id, lat, lon });
  }
  const routes = new Map<string, Route>();
  for (const r of parseCsv(files.get("routes.txt") ?? "")) {
    const name = [r.route_short_name, r.route_long_name].filter(Boolean).join(" ").trim();
    if (r.route_id && name) routes.set(r.route_id, { name, color: hex(r.route_color), text: hex(r.route_text_color) });
  }
  const trips = new Map<string, { route: string; headsign: string }>();
  for (const r of parseCsv(files.get("trips.txt") ?? "")) if (r.trip_id && r.route_id) trips.set(r.trip_id, { route: r.route_id, headsign: r.trip_headsign ?? "" });
  return stops.length && routes.size && trips.size ? { stops, trips, routes } : null;
}

export function departureChecker({ fetchFn = fetch, now = Date.now, userAgent = "illini-scheduler", report = () => {}, allow }: DepartureCheckerOptions = {}): DepartureChecker {
  const busy: DepartureCheck = { ok: false, reason: "busy", message: "MTD's live times aren't available right now. Try again in a minute." };
  const headers = { "User-Agent": userAgent };

  /**
   * One read at a time, shared by every ask in its life; a failed read is kept `failedMs`. With `keepLast`, once there are
   * tables they are served at once and a read that has run out is made behind the ask, so a slow download or a failed
   * one never makes a student wait or see "busy" for tables already in hand. Without it, an ask waits for the read.
   */
  function cached<T>(load: () => Promise<T | null>, okMs: number, failedMs: number, keepLast: boolean): () => Promise<T | null> {
    type Entry = { at: number; ttl: number; done: boolean; value: Promise<T | null> };
    let current: Entry | null = null;
    let last: T | null = null;
    const start = (): Entry => {
      const e: Entry = {
        at: now(),
        ttl: okMs,
        done: false,
        value: Promise.resolve()
          .then(load)
          .catch(() => {
            report("unexpected error"); // a bug here must not keep every ask failing for a day
            return null;
          })
          .then((v) => {
            e.done = true;
            e.at = now(); // kept from when it finished, so a slow download isn't half spent
            if (v !== null) {
              last = v;
              return v;
            }
            e.ttl = failedMs;
            return keepLast ? last : null;
          }),
      };
      current = e;
      return e;
    };
    return () => {
      const haveLast = keepLast && last !== null;
      if (current && (!current.done || now() - current.at < current.ttl)) return !current.done && haveLast ? Promise.resolve(last) : current.value;
      if (haveLast) {
        start();
        return Promise.resolve(last);
      }
      return start().value;
    };
  }

  async function getBytes(what: string, url: string, timeoutMs: number): Promise<Uint8Array | null> {
    if (allow && !(await allow())) {
      report(`${what} capped`);
      return null;
    }
    try {
      const res = await fetchFn(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) {
        report(`${what} ${res.status}`);
        return null;
      }
      return new Uint8Array(await res.arrayBuffer());
    } catch {
      report(`${what} failed`); // a timeout or a network error; never retried here
      return null;
    }
  }

  const getStatic = cached<Static>(
    async () => {
      const zip = await getBytes("gtfs", GTFS_URL, STATIC_TIMEOUT_MS);
      const files = zip && (await unzipText(zip, ["stops.txt", "routes.txt", "trips.txt"]));
      const parsed = files && parseStatic(files);
      if (zip && !parsed) report("gtfs unreadable");
      return parsed || null;
    },
    STATIC_CACHE_MS,
    STATIC_FAILED_CACHE_MS,
    true,
  );

  const getFeed = cached<Feed>(
    async () => {
      const bytes = await getBytes("feed", FEED_URL, DEPARTURE_TIMEOUT_MS);
      if (!bytes) return null;
      const parsed: TripFeed | null = parseTripUpdates(bytes);
      if (!parsed) {
        report("feed unreadable");
        return null;
      }
      if (now() / 1000 - parsed.timestamp > FEED_MAX_AGE_S) {
        report("feed stale"); // MTD has stopped updating it
        return null;
      }
      const byStop = new Map<string, { time: number; tripId: string; routeId: string }[]>();
      for (const t of parsed.trips)
        for (const s of t.stops.slice(0, -1)) {
          // not the last: the feed gives a trip's final stop a departure too, but nobody boards a bus that is ending its trip there
          const list = byStop.get(s.stopId);
          const item = { time: s.time, tripId: t.tripId, routeId: t.routeId };
          if (list) list.push(item);
          else byStop.set(s.stopId, [item]);
        }
      return { read: parsed.timestamp, byStop };
    },
    DEPARTURE_CACHE_MS,
    FAILED_CACHE_MS,
    false,
  );

  return async (askedLat, askedLon) => {
    // about 11 m: the same place is the same stop however many digits were sent
    const lat = Math.round(askedLat * 1e4) / 1e4;
    const lon = Math.round(askedLon * 1e4) / 1e4;
    if (!inPinArea(lat, lon)) return { ok: false, reason: "outside", message: "That's outside the Champaign-Urbana area MTD serves." };
    const [table, feed] = await Promise.all([getStatic(), getFeed()]);
    if (!table || !feed) return busy;
    let stop: StopPoint | null = null;
    let best = Infinity;
    for (const p of table.stops) {
      const d = metres({ lat, lon }, p);
      if (d < best) {
        best = d;
        stop = p;
      }
    }
    if (!stop || best > STOP_MATCH_M) return { ok: false, reason: "missing", message: "MTD has no stop there." };
    const at = now();
    const list: Departure[] = [];
    for (const u of feed.byStop.get(stop.id) ?? []) {
      const ms = u.time * 1000 - at;
      if (ms < -30_000 || ms > DEPARTURE_LOOKAHEAD * 60_000) continue; // already gone, or not for an hour
      const trip = table.trips.get(u.tripId);
      const route = table.routes.get(trip?.route ?? u.routeId);
      if (!trip || !route) continue; // a trip MTD hasn't put in its timetable yet
      list.push({ route: route.name, color: route.color, text_color: route.text, headsign: trip.headsign, minutes: Math.max(0, Math.floor(ms / 60_000)), expected: new Date(u.time * 1000).toISOString() });
    }
    list.sort((x, y) => x.expected.localeCompare(y.expected));
    return { ok: true, stop, read_at: new Date(feed.read * 1000).toISOString(), departures: list.slice(0, DEPARTURE_COUNT) };
  };
}

/** What GET /v1/departures answers. */
export type DepartureAnswer = {
  stop: StopPoint;
  read_at: string;
  departures: Departure[];
  credit: string;
  note: string;
};
