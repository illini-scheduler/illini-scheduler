// A reader for the one GTFS-realtime message the live buses need: MTD's trip updates (https://gtfs-rt.mtd.org/trip-updates,
// protobuf; the field numbers are the GTFS-realtime specification's, gtfs.org/documentation/realtime/reference). It reads
// just the stops each trip will reach and when, not vehicle positions or alerts, and it throws away the rest, so the
// API needs no protobuf library. Nothing here imports Node.

export type StopTime = { stopId: string; /** seconds since 1970 */ time: number };
export type TripUpdate = { tripId: string; routeId: string; stops: StopTime[] };
export type TripFeed = {
  /** when MTD made the feed, seconds since 1970 (0 when it didn't say) */
  timestamp: number;
  trips: TripUpdate[];
};

type Field = { no: number; wire: number; num: number; bytes: Uint8Array };

/** The fields of one protobuf message; throws when the bytes aren't one. */
function* fields(b: Uint8Array): Generator<Field> {
  let i = 0;
  const varint = (): number => {
    let r = 0;
    for (let shift = 0; shift < 64; shift += 7) {
      if (i >= b.length) throw new Error("cut off");
      const x = b[i++];
      r += (x & 0x7f) * 2 ** shift; // not <<: times are past 31 bits
      if (x < 0x80) return r;
    }
    throw new Error("varint too long");
  };
  const none = new Uint8Array(0);
  while (i < b.length) {
    const key = varint();
    const no = Math.floor(key / 8);
    const wire = key % 8;
    if (wire === 0) yield { no, wire, num: varint(), bytes: none };
    else if (wire === 2) {
      const n = varint();
      if (i + n > b.length) throw new Error("cut off");
      yield { no, wire, num: 0, bytes: b.subarray(i, i + n) };
      i += n;
    } else if (wire === 1 || wire === 5) {
      const n = wire === 1 ? 8 : 4;
      if (i + n > b.length) throw new Error("cut off");
      i += n; // fixed-size fields aren't used here
      yield { no, wire, num: 0, bytes: none };
    } else throw new Error(`wire type ${wire}`);
  }
}

const text = (b: Uint8Array) => new TextDecoder().decode(b);

/** The time of a StopTimeEvent (arrival or departure): its field 2, seconds since 1970. */
const eventTime = (b: Uint8Array): number | null => {
  for (const f of fields(b)) if (f.no === 2 && f.wire === 0) return f.num;
  return null;
};

/**
 * The trips in a GTFS-realtime FeedMessage and the stops each will reach, or null when the bytes aren't one. A stop
 * the feed says is skipped or has no data, and a cancelled or deleted trip, are left out. A stop's time is its
 * departure, else its arrival.
 */
export function parseTripUpdates(bytes: Uint8Array): TripFeed | null {
  try {
    let timestamp = 0;
    const trips: TripUpdate[] = [];
    let sawHeader = false;
    for (const top of fields(bytes)) {
      if (top.no === 1 && top.wire === 2) {
        sawHeader = true;
        for (const h of fields(top.bytes)) if (h.no === 3 && h.wire === 0) timestamp = h.num;
      } else if (top.no === 2 && top.wire === 2) {
        let deleted = false;
        let update: Uint8Array | null = null;
        for (const e of fields(top.bytes)) {
          if (e.no === 2 && e.wire === 0 && e.num === 1) deleted = true;
          else if (e.no === 3 && e.wire === 2) update = e.bytes;
        }
        if (deleted || !update) continue;
        let tripId = "";
        let routeId = "";
        let cancelled = false;
        const stops: StopTime[] = [];
        for (const u of fields(update)) {
          if (u.no === 1 && u.wire === 2) {
            for (const t of fields(u.bytes)) {
              if (t.no === 1 && t.wire === 2) tripId = text(t.bytes);
              else if (t.no === 5 && t.wire === 2) routeId = text(t.bytes);
              else if (t.no === 4 && t.wire === 0 && t.num === 3) cancelled = true; // CANCELED
            }
          } else if (u.no === 2 && u.wire === 2) {
            let stopId = "";
            let arrival: number | null = null;
            let departure: number | null = null;
            let skipped = false;
            for (const s of fields(u.bytes)) {
              if (s.no === 4 && s.wire === 2) stopId = text(s.bytes);
              else if (s.no === 2 && s.wire === 2) arrival = eventTime(s.bytes);
              else if (s.no === 3 && s.wire === 2) departure = eventTime(s.bytes);
              else if (s.no === 5 && s.wire === 0 && s.num !== 0) skipped = true; // SKIPPED or NO_DATA
            }
            const time = departure ?? arrival;
            if (stopId && time !== null && !skipped) stops.push({ stopId, time });
          }
        }
        if (tripId && !cancelled && stops.length) trips.push({ tripId, routeId, stops });
      }
    }
    return sawHeader ? { timestamp, trips } : null;
  } catch {
    return null;
  }
}
