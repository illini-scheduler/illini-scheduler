// Builders for the tests of the live buses (#97): a GTFS-realtime trip-updates message and a GTFS zip, in the shapes
// MTD's feed (gtfs-rt.mtd.org/trip-updates) and zip (mtd.dev/gtfs.zip) have. The real feed is also read, from
// fixtures/mtd-trip-updates.pb, so a mistake made the same way in both the builder and the reader can't pass.

const varint = (n: number): number[] => {
  const out: number[] = [];
  while (n >= 0x80) {
    out.push((n % 128) | 0x80);
    n = Math.floor(n / 128);
  }
  out.push(n);
  return out;
};
const tag = (no: number, wire: number) => varint(no * 8 + wire);
const num = (no: number, n: number) => [...tag(no, 0), ...varint(n)];
const bytes = (no: number, b: number[]) => [...tag(no, 2), ...varint(b.length), ...b];
const str = (no: number, s: string) => bytes(no, [...new TextEncoder().encode(s)]);

export type FakeStop = { stop: string; departure?: number; arrival?: number; relationship?: number };
export type FakeTrip = { id: string; route: string; stops: FakeStop[]; cancelled?: boolean; deleted?: boolean };

/** The trips with a last stop added after each one's others, as MTD's feed has (it lists every stop to a trip's end). */
export const withTerminus = (trips: FakeTrip[]): FakeTrip[] =>
  trips.map((t) => {
    const lastTime = Math.max(0, ...t.stops.map((s) => s.departure ?? s.arrival ?? 0));
    return { ...t, stops: [...t.stops, { stop: "END:1", arrival: lastTime + 600, departure: lastTime + 600 }] };
  });

/** A FeedMessage made at `timestamp` (seconds since 1970) with these trips' updates. */
export function encodeFeed(timestamp: number, trips: FakeTrip[]): Uint8Array {
  const header = [...str(1, "2.0"), ...num(2, 0), ...num(3, timestamp)];
  const out = [...bytes(1, header)];
  trips.forEach((t, i) => {
    const descriptor = [...str(1, t.id), ...str(5, t.route), ...(t.cancelled ? num(4, 3) : [])];
    const updates = t.stops.flatMap((s) => {
      const u = [...(s.arrival !== undefined ? bytes(2, num(2, s.arrival)) : []), ...(s.departure !== undefined ? bytes(3, num(2, s.departure)) : []), ...str(4, s.stop), ...(s.relationship ? num(5, s.relationship) : [])];
      return bytes(2, u);
    });
    out.push(...bytes(2, [...str(1, String(i)), ...(t.deleted ? num(2, 1) : []), ...bytes(3, [...bytes(1, descriptor), ...updates])]));
  });
  return new Uint8Array(out);
}

const u16 = (n: number) => [n & 255, (n >> 8) & 255];
const u32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];

/** A zip of these text files, stored or deflated (the CRC isn't checked by the reader, so it's left 0). */
export async function makeZip(files: Record<string, string>, deflate = false): Promise<Uint8Array> {
  const out: number[] = [];
  const central: number[] = [];
  let count = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = new TextEncoder().encode(text);
    const data = deflate ? new Uint8Array(await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()) : raw;
    const nameBytes = [...new TextEncoder().encode(name)];
    const method = deflate ? 8 : 0;
    const local = out.length;
    out.push(...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(method), ...u16(0), ...u16(0), ...u32(0), ...u32(data.length), ...u32(raw.length), ...u16(nameBytes.length), ...u16(0), ...nameBytes, ...data);
    central.push(...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(method), ...u16(0), ...u16(0), ...u32(0), ...u32(data.length), ...u32(raw.length), ...u16(nameBytes.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(local), ...nameBytes);
    count++;
  }
  const start = out.length;
  out.push(...central, ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(count), ...u16(count), ...u32(central.length), ...u32(start), ...u16(0));
  return new Uint8Array(out);
}

/** Small versions of the three static tables the buses need, in MTD's columns. */
export const STATIC_FILES = {
  "stops.txt": [
    "stop_id,stop_code,stop_name,stop_desc,stop_lat,stop_lon,zone_id,stop_url,location_type,parent_station",
    "IU:1,2405,Illini Union (Northwest Corner),,40.109,-88.2272,,,0,IU",
    "IU:2,2405,Illini Union (Southeast Corner),,40.1092,-88.2262,,,0,IU",
    "IU,2405,Illini Union,,40.1091,-88.2267,,,1,",
    "NOWHERE:1,1,No coordinates,,,,,,0,",
  ].join("\n"),
  "routes.txt": [
    "route_id,agency_id,route_short_name,route_long_name,route_desc,route_type,route_url,route_color,route_text_color,route_sort_order",
    "SILVER,CUMTD,13,Silver,,3,,cccccc,000000,1",
    "TEAL,CUMTD,12,Teal,,3,,006991,ffffff,2",
    "ODD,CUMTD,99,\"Odd, \"\"quoted\"\"\",,3,,javascript,,3",
  ].join("\r\n"),
  "trips.txt": [
    "route_id,service_id,trip_id,trip_headsign,trip_short_name,direction_id",
    "SILVER,MF,s1,North to Lincoln Square,,0",
    "SILVER,MF,s2,North to Lincoln Square,,0",
    "TEAL,MF,t1,\"East to Orchard Downs, Urbana\",,0",
    "ODD,MF,o1,Somewhere,,0",
    "SILVER,MF,s3,North to Lincoln Square,,0",
    "SILVER,MF,s4,North to Lincoln Square,,0",
    "SILVER,MF,s5,North to Lincoln Square,,0",
    "SILVER,MF,s6,North to Lincoln Square,,0",
    "SILVER,MF,s9,North to Lincoln Square,,0",
  ].join("\n"),
};
