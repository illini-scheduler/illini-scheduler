// Check one course's seats when a student asks (#410, DECISIONS D115). Technology Services, who run Course Explorer,
// said an app may read one course's public Course Explorer page when a student asks about it, and may not keep
// thousands of sections in sync (#408). So nothing here runs on a schedule, polls or keeps a watch list: the API
// (GET /v1/seats/...) and the MCP server's check_seats read the page once, and answer the same course from a cache for
// SEAT_CACHE_MS. A browser can't read Course Explorer itself (no cross-origin headers, D14.2), so the site asks the API.
// Nothing here imports Node, so the API bundles it.
import { API_URL } from "./backend";
import { cisUrl } from "./format";

/** How long one read of a course's page answers for it: a busy course costs at most one read per this long. */
export const SEAT_CACHE_MS = 2 * 60_000;
/** How long a "busy" answer from Course Explorer is kept, so a busy site isn't asked again at once. */
export const BUSY_CACHE_MS = 60_000;
/** How long to wait for Course Explorer before saying it's busy. */
export const SEAT_TIMEOUT_MS = 8_000;

export const BUSY_MESSAGE = "Course Explorer is busy, try again in a minute.";

export type SectionSeats = { crn: string; availability: string };
export type SeatCheck =
  | { ok: true; term: string; course: string; url: string; read_at: string; sections: SectionSeats[] }
  | { ok: false; reason: "busy" | "missing"; url: string; message: string };

const CRN = /<div[^>]*>\s*(\d{5})\s*<\/div>/;
const AVAILABILITY = /<dt[^>]*>\s*Availability:?\s*<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/i;
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };

/** Text of an HTML fragment: tags dropped, the common entities decoded, whitespace collapsed. */
function text(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ENTITIES[e])
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
}

/**
 * CRN -> availability text ("Open", "Closed", "Open (Restricted)", "CrossListOpen", ...) from a Course Explorer course
 * page, in page order. Ported from illini-scheduler/data's `parse_availability` (pipeline/availability.py): each
 * table row whose first five-digit div is a CRN, and that row's "Availability:" term.
 */
export function parseAvailability(page: string): SectionSeats[] {
  const out: SectionSeats[] = [];
  for (const row of page.split(/<tr[\s>]/i).slice(1)) {
    const crn = CRN.exec(row)?.[1];
    if (!crn || out.some((s) => s.crn === crn)) continue;
    const status = text(AVAILABILITY.exec(row)?.[1] ?? "");
    if (status) out.push({ crn, availability: status });
  }
  return out;
}

export type SeatCheckerOptions = { fetchFn?: typeof fetch; now?: () => number; userAgent?: string; timeoutMs?: number };

/** `check(term, subject, number)`: one read of the course's page, or the cached answer from the last SEAT_CACHE_MS. */
export type SeatChecker = (term: string, subject: string, number: string) => Promise<SeatCheck>;

export function seatChecker({ fetchFn = fetch, now = Date.now, userAgent = "illini-scheduler", timeoutMs = SEAT_TIMEOUT_MS }: SeatCheckerOptions = {}): SeatChecker {
  // in flight or answered, by course; a burst of asks for one course shares one read
  const cache = new Map<string, { at: number; ttl: number; value: Promise<SeatCheck> }>();
  const read = async (term: string, subject: string, number: string): Promise<SeatCheck> => {
    const url = cisUrl(term, subject, number);
    const busy: SeatCheck = { ok: false, reason: "busy", url, message: `${BUSY_MESSAGE} Or see it in Course Explorer: ${url}` };
    let res: Response;
    try {
      res = await fetchFn(url, { headers: { "User-Agent": userAgent, Accept: "text/html" }, signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      return busy; // a timeout or a network error: never retried here
    }
    if (res.status === 404) return { ok: false, reason: "missing", url, message: `Course Explorer has no page for ${subject} ${number} in that term.` };
    // 202 is how Course Explorer says it's rate limiting; 429 and 5xx are busy too
    if (res.status !== 200) return busy;
    const sections = parseAvailability(await res.text());
    return { ok: true, term, course: `${subject} ${number}`, url, read_at: new Date(now()).toISOString(), sections };
  };
  return (term, subject, number) => {
    const key = `${term} ${subject} ${number}`;
    const hit = cache.get(key);
    if (hit && now() - hit.at < hit.ttl) return hit.value;
    for (const [k, v] of cache) if (now() - v.at >= v.ttl) cache.delete(k);
    const entry = { at: now(), ttl: SEAT_CACHE_MS, value: read(term, subject, number) };
    cache.set(key, entry);
    void entry.value.then((r) => {
      if (!r.ok && r.reason === "busy") entry.ttl = BUSY_CACHE_MS;
    });
    return entry.value;
  };
}

/** What GET /v1/seats/{term}/{SUBJ}/{NUM} answers. */
export type SeatAnswer = {
  term: string;
  course: string;
  read_at: string;
  course_explorer: string;
  sections: { crn: string; code: string | null; availability: string }[];
  note: string;
};

/** The site's "Check seats now": asks the API, which reads Course Explorer. Throws an Error with the API's message. */
export async function loadSeats(term: string, subject: string, number: string, fetchFn: typeof fetch = fetch): Promise<SeatAnswer> {
  let res: Response;
  try {
    res = await fetchFn(`${API_URL}/v1/seats/${encodeURIComponent(term)}/${encodeURIComponent(subject)}/${encodeURIComponent(number)}`);
  } catch {
    throw new Error("The seat check couldn't be reached. Try again in a minute.");
  }
  const body = (await res.json().catch(() => null)) as (SeatAnswer & { error?: { message?: string } }) | null;
  if (!res.ok || !body || !Array.isArray(body.sections)) throw new Error(body?.error?.message ?? `The seat check failed (HTTP ${res.status}). Try again in a minute.`);
  return body;
}
