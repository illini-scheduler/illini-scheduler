// Live bus departures (#97, DECISIONS D132). MTD's developer API v3 (mtd.dev, in preview) gives the next buses at a
// stop, but needs a key that can't sit in a static page, so the API (GET /v1/departures) asks MTD with the key it keeps
// as the function secret MTD_API_KEY, sent in the X-ApiKey header, and the site asks the API. MTD gives our key 100
// requests an hour (its account page, 2026-12-06), so each stop's answer is kept for DEPARTURE_CACHE_MS, the list of
// stops is read once a day, and nothing here runs on a schedule: a student presses a button for one stop. The site
// sends a stop's location from the timetable, never the student's position, home or classes, and nothing here logs a
// location or the key.
// Nothing here imports Node, so the API bundles it.
import { inPinArea, metres } from "./commute";

const MTD_API = "https://api.mtd.dev";

/** How long one read of a stop answers for it: MTD says not to poll a stop more than once a minute, and a key has only 100 requests an hour, so 2 minutes: a stop costs 30 an hour at most. */
export const DEPARTURE_CACHE_MS = 120_000;
/** How long MTD's list of stops is kept: stops hardly ever move, and the list is one call. */
export const STOP_CACHE_MS = 24 * 3_600_000;
/** How long a failed read is kept, so a struggling MTD isn't asked again at once. */
export const FAILED_CACHE_MS = 60_000;
/** How long to wait for MTD before saying it's busy. */
export const DEPARTURE_TIMEOUT_MS = 6_000;
/** The stop found must be this close to the place asked about: the timetable's stops are MTD's own. */
export const STOP_MATCH_M = 150;
/** Most calls to MTD in any hour, from one server instance, whoever asks. MTD gives our key 100 an hour (the function secret MTD_CALLS_PER_HOUR raises it if MTD grants more), so this leaves 10 spare; past it the answer is "busy" and no crowd of askers can spend the allowance. */
export const MTD_CALLS_PER_HOUR = 90;
/** Most calls to MTD in any minute from one server instance, so a burst can't use the hour's allowance at once. */
export const MTD_CALLS_PER_MINUTE = 10;
/** Most of those one address can cause in a minute (a press is at most 2, and cached answers cost none) and in an hour, so one client can't use up everyone's share. */
export const MTD_CALLS_PER_ASKER_MINUTE = 4;
export const MTD_CALLS_PER_ASKER_HOUR = 15;
/** Most stops and stop reads each cache keeps; the oldest go first. */
export const CACHE_MAX = 500;
/** Departures returned, and how far ahead (minutes) MTD is asked to look. */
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
  /** ISO 8601 with MTD's offset */
  expected: string;
  scheduled: string;
  /** false: MTD isn't tracking the bus, so `expected` is the timetable's time */
  live: boolean;
};
export type DepartureCheck =
  | { ok: true; stop: StopPoint; read_at: string; departures: Departure[] }
  | { ok: false; reason: "busy" | "missing" | "outside"; message: string };

/** `check(lat, lon, asker)`: the next buses at the MTD stop at that place, or the cached answer from the last DEPARTURE_CACHE_MS. `asker` is the address the request came from, for MTD_CALLS_PER_ASKER_MINUTE only: it isn't kept past the minute or logged. */
export type DepartureChecker = (lat: number, lon: number, asker?: string) => Promise<DepartureCheck>;

export type DepartureCheckerOptions = {
  /** MTD's API key: sent only to MTD, never returned or logged */
  key: string;
  fetchFn?: typeof fetch;
  now?: () => number;
  userAgent?: string;
  timeoutMs?: number;
  /** told which step failed ("stops 401"), never a location, the key or MTD's address */
  report?: (what: string) => void;
  /** this server's calls to MTD an hour and a minute (default MTD_CALLS_PER_HOUR and MTD_CALLS_PER_MINUTE) */
  callsPerHour?: number;
  callsPerMinute?: number;
};

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isStr = (x: unknown): x is string => typeof x === "string";
const hex = (x: unknown) => (isStr(x) && /^[0-9a-f]{6}$/i.test(x) ? `#${x.toLowerCase()}` : "");

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : null);

/** The boarding points in a GET /stops answer ({ result: [stop groups with boardingPoints], error }), or null when MTD gave an error. */
export function parseStopPoints(body: unknown): StopPoint[] | null {
  const b = obj(body);
  if (!b || b.error !== null && b.error !== undefined || !Array.isArray(b.result)) return null;
  const out: StopPoint[] = [];
  const add = (o: Obj | null) => {
    const at = obj(o?.location);
    if (o && isStr(o.stopId) && isStr(o.name) && at && isNum(at.latitude) && isNum(at.longitude)) out.push({ id: o.stopId, name: o.name, lat: at.latitude, lon: at.longitude });
  };
  for (const s of b.result) {
    const g = obj(s);
    if (Array.isArray(g?.boardingPoints) && g.boardingPoints.length) for (const p of g.boardingPoints) add(obj(p));
    else if (g?.type === 1) add(g); // a boarding point listed on its own
  }
  return out;
}

const stopLike = /^[A-Z0-9]+:\d+$/i;

/** The departures in a GET /stops/{id}/departures answer ({ result: [...], error }), soonest first, or null when MTD gave an error. */
export function parseDepartures(body: unknown): Departure[] | null {
  const b = obj(body);
  if (!b || b.error !== null && b.error !== undefined || !Array.isArray(b.result)) return null;
  const out: Departure[] = [];
  for (const d of b.result) {
    const o = obj(d);
    const r = obj(o?.route);
    const expected = isStr(o?.estimatedDeparture) ? o.estimatedDeparture : isStr(o?.scheduledDeparture) ? o.scheduledDeparture : null;
    if (!o || !r || !isNum(o.minutesTillDeparture) || !expected) continue;
    const route = [r.shortName, r.longName].filter(isStr).join(" ").trim();
    if (!route) continue;
    out.push({
      route,
      color: hex(r.color),
      text_color: hex(r.textColor),
      // MTD's headsign is its code ("50E GREEN LSQ"); the destination is the name when it is one, not a stop's id
      headsign: isStr(o.destination) && o.destination && !stopLike.test(o.destination) ? o.destination : isStr(o.headsign) ? o.headsign : "",
      minutes: Math.max(0, Math.round(o.minutesTillDeparture)),
      expected,
      scheduled: isStr(o.scheduledDeparture) ? o.scheduledDeparture : expected,
      live: o.isRealTime === true,
    });
  }
  return out.sort((x, y) => x.minutes - y.minutes).slice(0, DEPARTURE_COUNT);
}

export function departureChecker({
  key,
  fetchFn = fetch,
  now = Date.now,
  userAgent = "illini-scheduler",
  timeoutMs = DEPARTURE_TIMEOUT_MS,
  report = () => {},
  callsPerHour = MTD_CALLS_PER_HOUR,
  callsPerMinute = MTD_CALLS_PER_MINUTE,
}: DepartureCheckerOptions): DepartureChecker {
  const busy: DepartureCheck = { ok: false, reason: "busy", message: "MTD's live times aren't available right now. Try again in a minute." };

  // when this server and each address called MTD, in the last hour
  const calls: number[] = [];
  const byAsker = new Map<string, number[]>();
  /** Its own limits, not MTD's failing: told apart so they're never kept as a failed read. */
  const OVER = Symbol("over the call limit");
  const HOUR = 3_600_000;
  const recent = (list: number[]) => {
    while (list.length && now() - list[0] >= HOUR) list.shift();
    return list;
  };
  /** How many of the (ascending) times are within the last `ms`. */
  const within = (list: number[], ms: number) => {
    let n = 0;
    for (let i = list.length - 1; i >= 0 && now() - list[i] < ms; i--) n++;
    return n;
  };

  /** One call to MTD: its JSON, null when it failed (and which step failed told to `report`), or OVER when this server's own limits stopped it. */
  async function ask(method: string, path: string, asker: string): Promise<unknown | null | typeof OVER> {
    const mine = recent(byAsker.get(asker) ?? []);
    if (
      within(mine, 60_000) >= MTD_CALLS_PER_ASKER_MINUTE ||
      mine.length >= MTD_CALLS_PER_ASKER_HOUR ||
      within(recent(calls), 60_000) >= callsPerMinute ||
      calls.length >= callsPerHour
    ) {
      report(`${method} over this server's call limits`);
      return OVER;
    }
    calls.push(now());
    mine.push(now());
    byAsker.delete(asker); // re-added last: the map's oldest asker is the one longest quiet
    byAsker.set(asker, mine);
    for (const [a, list] of byAsker) {
      if (byAsker.size <= CACHE_MAX && recent(list).length) break;
      byAsker.delete(a);
    }
    try {
      const res = await fetchFn(`${MTD_API}${path}`, { headers: { "X-ApiKey": key, "User-Agent": userAgent, Accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) {
        report(`${method} ${res.status}`); // a bad key is 401, a spent hour's budget is 429
        return null;
      }
      const body: unknown = await res.json();
      if (obj(body)?.error) report(`${method} error`); // a 200 that carries MTD's error object
      return body;
    } catch {
      report(`${method} failed`); // a timeout, a network error or text that isn't JSON; never retried here
      return null;
    }
  }

  // answered or in flight, by stop; a burst of asks for one stop shares one read
  type Entry<T> = { at: number; ttl: number; value: Promise<T> };
  /** After a read: "failed" keeps it only FAILED_CACHE_MS, "drop" not at all (our own limit said no: the next ask may try). */
  const memo = <T>(cache: Map<string, Entry<T>>, k: string, ttl: number, run: () => Promise<T>, outcome: (v: T) => "ok" | "failed" | "drop"): Promise<T> => {
    const hit = cache.get(k);
    if (hit && now() - hit.at < hit.ttl) return hit.value;
    for (const [other, v] of cache) if (now() - v.at >= v.ttl) cache.delete(other);
    while (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!); // the oldest first, never everything
    const entry: Entry<T> = { at: now(), ttl, value: run() };
    cache.set(k, entry);
    void entry.value.then((v) => {
      const o = outcome(v);
      if (o === "failed") entry.ttl = FAILED_CACHE_MS;
      else if (o === "drop" && cache.get(k) === entry) cache.delete(k);
    });
    return entry.value;
  };

  const stops = new Map<string, Entry<StopPoint[] | "busy" | "over">>();
  const reads = new Map<string, Entry<{ at: number; list: Departure[] | null; over?: boolean }>>();

  /** MTD's boarding points: one call, kept for STOP_CACHE_MS, so the stop at a place is found here without asking MTD. */
  const allStops = (asker: string) =>
    memo(
      stops,
      "all",
      STOP_CACHE_MS,
      async (): Promise<StopPoint[] | "busy" | "over"> => {
        const raw = await ask("stops", "/stops", asker);
        if (raw === OVER) return "over";
        const points = parseStopPoints(raw);
        return points?.length ? points : "busy";
      },
      (v) => (v === "over" ? "drop" : typeof v === "string" ? "failed" : "ok"),
    );

  return async (askedLat, askedLon, asker = "unknown") => {
    // about 11 m: the same place is one key, one lookup and one query, however many digits were sent
    const lat = Math.round(askedLat * 1e4) / 1e4;
    const lon = Math.round(askedLon * 1e4) / 1e4;
    if (!inPinArea(lat, lon)) return { ok: false, reason: "outside", message: "That's outside the Champaign-Urbana area MTD serves." };
    const all = await allStops(asker);
    if (typeof all === "string") return busy;
    let stop: StopPoint | null = null;
    for (const p of all) if (!stop || metres({ lat, lon }, p) < metres({ lat, lon }, stop)) stop = p;
    if (!stop || metres({ lat, lon }, stop) > STOP_MATCH_M) return { ok: false, reason: "missing", message: "MTD has no stop there." };
    const found = stop;
    const read = await memo(
      reads,
      found.id,
      DEPARTURE_CACHE_MS,
      async () => {
        const raw = await ask("departures", `/stops/${encodeURIComponent(found.id)}/departures?time=${DEPARTURE_LOOKAHEAD}`, asker);
        return raw === OVER ? { at: now(), list: null, over: true } : { at: now(), list: parseDepartures(raw) };
      },
      (v) => (v.over ? "drop" : v.list === null ? "failed" : "ok"),
    );
    if (!read.list) return busy;
    return { ok: true, stop: found, read_at: new Date(read.at).toISOString(), departures: read.list };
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
