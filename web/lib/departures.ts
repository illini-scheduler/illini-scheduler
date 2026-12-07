// Live bus departures (#97, DECISIONS D132). MTD's developer API gives the next buses at a stop, but needs a key that
// can't sit in a static page, so the API (GET /v1/departures) asks MTD with the key it keeps as the function secret
// MTD_API_KEY, and the site asks the API. MTD gives our key 100 requests an hour (read off its developer account
// 2026-12-06) and asks that a stop not be polled more than once a minute and that an app
// not fetch every stop, so each stop's answer is kept for DEPARTURE_CACHE_MS and nothing here runs on a schedule: a
// student presses a button for one stop. The site sends a stop's location from the timetable, never the student's
// position, home or classes, and nothing here logs a location or the key.
// Nothing here imports Node, so the API bundles it.
import { inPinArea, metres } from "./commute";

const MTD_API = "https://developer.mtd.org/api/v2.2/json";

/** How long one read of a stop answers for it: MTD says not to poll a stop more than once a minute, and a key has only 100 requests an hour, so 2 minutes: a stop costs 30 an hour at most. */
export const DEPARTURE_CACHE_MS = 120_000;
/** How long a stop's id is kept once found: stops hardly ever move. */
export const STOP_CACHE_MS = 24 * 3_600_000;
/** How long a failed read is kept, so a struggling MTD isn't asked again at once. */
export const FAILED_CACHE_MS = 60_000;
/** How long to wait for MTD before saying it's busy. */
export const DEPARTURE_TIMEOUT_MS = 6_000;
/** The stop MTD finds must be this close to the place asked about: the timetable's stops are MTD's own. */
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

export const MTD_CREDIT = "Data provided by Champaign-Urbana Mass Transit District";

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

/** `check(lat, lon, asker)`: the next buses at the MTD stop at that place, or the cached answer from the last minute. `asker` is the address the request came from, for MTD_CALLS_PER_ASKER_MINUTE only: it isn't kept past the minute or logged. */
export type DepartureChecker = (lat: number, lon: number, asker?: string) => Promise<DepartureCheck>;

export type DepartureCheckerOptions = {
  /** MTD's API key: sent only to MTD, never returned or logged */
  key: string;
  fetchFn?: typeof fetch;
  now?: () => number;
  userAgent?: string;
  timeoutMs?: number;
  /** told which step failed ("stops 403"), never a location, the key or MTD's address */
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

/** The stop points in a GetStopsByLatLon answer, or null when MTD didn't say 200. */
export function parseStopPoints(body: unknown): StopPoint[] | null {
  const b = obj(body);
  if (obj(b?.status)?.code !== 200 || !Array.isArray(b?.stops)) return null;
  const out: StopPoint[] = [];
  for (const s of b.stops) {
    const points = obj(s)?.stop_points;
    if (!Array.isArray(points)) continue;
    for (const p of points) {
      const o = obj(p);
      if (o && isStr(o.stop_id) && isNum(o.stop_lat) && isNum(o.stop_lon)) out.push({ id: o.stop_id, name: isStr(o.stop_name) ? o.stop_name : o.stop_id, lat: o.stop_lat, lon: o.stop_lon });
    }
  }
  return out;
}

/** The departures in a GetDeparturesByStop answer (soonest first), or null when MTD didn't say 200. */
export function parseDepartures(body: unknown): Departure[] | null {
  const b = obj(body);
  if (obj(b?.status)?.code !== 200 || !Array.isArray(b?.departures)) return null;
  const out: Departure[] = [];
  for (const d of b.departures) {
    const o = obj(d);
    const r = obj(o?.route);
    if (!o || !r || !isNum(o.expected_mins) || !isStr(o.expected)) continue;
    const route = [r.route_short_name, r.route_long_name].filter(isStr).join(" ").trim();
    if (!route) continue;
    out.push({
      route,
      color: hex(r.route_color),
      text_color: hex(r.route_text_color),
      headsign: isStr(o.headsign) ? o.headsign : "",
      minutes: Math.max(0, Math.round(o.expected_mins)),
      expected: o.expected,
      scheduled: isStr(o.scheduled) ? o.scheduled : o.expected,
      live: o.is_monitored === true,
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
  async function ask(method: string, params: Record<string, string>, asker: string): Promise<unknown | null | typeof OVER> {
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
    const url = `${MTD_API}/${method}?${new URLSearchParams({ key, ...params })}`;
    try {
      const res = await fetchFn(url, { headers: { "User-Agent": userAgent, Accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) {
        report(`${method} ${res.status}`);
        return null;
      }
      const body: unknown = await res.json();
      // MTD puts its own code in the body too (a bad key is HTTP 401 and code 401); a 200 with another code is reported the same way
      const code = obj(obj(body)?.status)?.code;
      if (code !== 200) report(`${method} status ${isNum(code) ? code : "missing"}`);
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

  const stops = new Map<string, Entry<StopPoint | "busy" | "over" | "missing">>();
  const reads = new Map<string, Entry<{ at: number; list: Departure[] | null; over?: boolean }>>();

  const findStop = (lat: number, lon: number, asker: string) =>
    memo(
      stops,
      `${lat},${lon}`,
      STOP_CACHE_MS,
      async (): Promise<StopPoint | "busy" | "over" | "missing"> => {
        const raw = await ask("getstopsbylatlon", { lat: String(lat), lon: String(lon), count: "3" }, asker);
        if (raw === OVER) return "over";
        const points = parseStopPoints(raw);
        if (!points) return "busy";
        let best: StopPoint | null = null;
        for (const p of points) if (!best || metres({ lat, lon }, p) < metres({ lat, lon }, best)) best = p;
        return best && metres({ lat, lon }, best) <= STOP_MATCH_M ? best : "missing";
      },
      (v) => (v === "over" ? "drop" : typeof v === "string" ? "failed" : "ok"),
    );

  return async (askedLat, askedLon, asker = "unknown") => {
    // about 11 m: the same place is one key, one lookup and one query, however many digits were sent
    const lat = Math.round(askedLat * 1e4) / 1e4;
    const lon = Math.round(askedLon * 1e4) / 1e4;
    if (!inPinArea(lat, lon)) return { ok: false, reason: "outside", message: "That's outside the Champaign-Urbana area MTD serves." };
    const stop = await findStop(lat, lon, asker);
    if (stop === "busy" || stop === "over") return busy;
    if (stop === "missing") return { ok: false, reason: "missing", message: "MTD has no stop there." };
    const read = await memo(
      reads,
      stop.id,
      DEPARTURE_CACHE_MS,
      async () => {
        const raw = await ask("getdeparturesbystop", { stop_id: stop.id, pt: String(DEPARTURE_LOOKAHEAD), count: String(DEPARTURE_COUNT) }, asker);
        return raw === OVER ? { at: now(), list: null, over: true } : { at: now(), list: parseDepartures(raw) };
      },
      (v) => (v.over ? "drop" : v.list === null ? "failed" : "ok"),
    );
    if (!read.list) return busy;
    return { ok: true, stop, read_at: new Date(read.at).toISOString(), departures: read.list };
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
