// Reading the few tables of MTD's static GTFS feed (https://mtd.dev/gtfs.zip) that name what the realtime feed only
// numbers: routes.txt (route colours and names), trips.txt (each trip's route and headsign) and stops.txt (each
// boarding point's name and place). The zip is read here, without a library, because the API runs where only the web
// platform is: a zip's directory is read for the three files and each is inflated with DecompressionStream. Nothing
// here imports Node.

const MAX_FILE_BYTES = 16 * 1024 * 1024;

/** The text of the named files in a zip (stored or deflated; not zip64), or null when one is missing or the zip isn't readable. */
export async function unzipText(zip: Uint8Array, names: string[]): Promise<Map<string, string> | null> {
  try {
    const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    let end = zip.length - 22;
    while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--; // end of central directory
    if (end < 0) return null;
    const count = v.getUint16(end + 10, true);
    let at = v.getUint32(end + 16, true);
    const found = new Map<string, string>();
    for (let i = 0; i < count; i++) {
      if (v.getUint32(at, true) !== 0x02014b50) return null;
      const method = v.getUint16(at + 10, true);
      const csize = v.getUint32(at + 20, true);
      const usize = v.getUint32(at + 24, true);
      const nameLen = v.getUint16(at + 28, true);
      const extraLen = v.getUint16(at + 30, true);
      const commentLen = v.getUint16(at + 32, true);
      const local = v.getUint32(at + 42, true);
      const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLen));
      at += 46 + nameLen + extraLen + commentLen;
      if (!names.includes(name)) continue;
      if (usize > MAX_FILE_BYTES || v.getUint32(local, true) !== 0x04034b50) return null;
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const raw = zip.subarray(start, start + csize);
      let bytes: Uint8Array;
      if (method === 0) bytes = raw;
      else if (method === 8) bytes = new Uint8Array(await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
      else return null;
      if (bytes.length > MAX_FILE_BYTES) return null;
      found.set(name, new TextDecoder().decode(bytes).replace(/^﻿/, ""));
    }
    return names.every((n) => found.has(n)) ? found : null;
  } catch {
    return null;
  }
}

/** A CSV file's rows as objects keyed by its header: quoted fields, "" for a quote and commas or line breaks inside quotes. */
export function parseCsv(csv: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (quoted) {
      if (c === '"' && csv[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && csv[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const [head, ...body] = rows;
  if (!head) return [];
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}
