import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BUSY_CACHE_MS, loadSeats, parseAvailability, SEAT_CACHE_MS, seatChecker } from "@/lib/seats";

// Saved from Course Explorer by illini-scheduler/data (fixtures/course-explorer-web/2026-fa_CS124.html, 2026-11-16);
// the same page its parse_availability tests read, so the two parsers agree.
const PAGE = readFileSync(path.join(import.meta.dirname, "fixtures", "course-explorer-2026-fa_CS124.html"), "utf8");

describe("parseAvailability (ported from pipeline/availability.py)", () => {
  it("reads every section of the saved CS 124 page, as the Python parser does", () => {
    const d = Object.fromEntries(parseAvailability(PAGE).map((s) => [s.crn, s.availability]));
    expect(Object.keys(d)).toHaveLength(17);
    expect(d["74481"]).toBe("Open"); // QBA lab-discussion
    expect(d["76898"]).toBe("Closed"); // WWC
    expect(new Set(Object.values(d))).toEqual(new Set(["Open", "Closed", "CrossListOpen (Restricted)"]));
  });

  it("ignores rows without a CRN, and a CRN without an availability", () => {
    expect(parseAvailability("<table><tr><td><dt>Availability:</dt><dd>Open</dd></td></tr></table>")).toEqual([]);
    expect(parseAvailability("<table><tr><td><div>12345</div></td></tr></table>")).toEqual([]);
  });

  it("collapses whitespace and decodes entities in the availability", () => {
    const row = "<table><tr><td><div> 12345 </div></td><td><dl><dt>Availability:</dt><dd>\n  Open &amp;\n <b>Restricted</b> </dd></dl></td></tr></table>";
    expect(parseAvailability(row)).toEqual([{ crn: "12345", availability: "Open & Restricted" }]);
  });
});

/** A fake Course Explorer: answers each read with the next status, and counts the reads. */
function fake(statuses: (number | "timeout")[], body = PAGE) {
  const calls: string[] = [];
  const fetchFn = (async (url: string) => {
    calls.push(url);
    const s = statuses[Math.min(calls.length - 1, statuses.length - 1)];
    if (s === "timeout") throw new DOMException("The operation timed out.", "TimeoutError");
    return new Response(s === 200 ? body : "", { status: s });
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}

describe("seatChecker", () => {
  it("reads the course's Course Explorer page and answers from the parser", async () => {
    const { calls, fetchFn } = fake([200]);
    const r = await seatChecker({ fetchFn, now: () => Date.parse("2026-12-04T15:00:00Z") })("2026-fa", "CS", "124");
    expect(calls).toEqual(["https://courses.illinois.edu/schedule/2026/fall/CS/124"]);
    expect(r).toMatchObject({ ok: true, course: "CS 124", read_at: "2026-12-04T15:00:00.000Z" });
    expect(r.ok && r.sections).toHaveLength(17);
  });

  it("answers the same course from the cache for 2 minutes, then reads it again", async () => {
    let t = 0;
    const { calls, fetchFn } = fake([200]);
    const check = seatChecker({ fetchFn, now: () => t });
    await Promise.all([check("2026-fa", "CS", "124"), check("2026-fa", "CS", "124")]); // a burst shares one read
    t = SEAT_CACHE_MS - 1;
    await check("2026-fa", "CS", "124");
    expect(calls).toHaveLength(1);
    await check("2026-fa", "MATH", "221"); // another course is its own read
    expect(calls).toHaveLength(2);
    t = SEAT_CACHE_MS;
    await check("2026-fa", "CS", "124");
    expect(calls).toHaveLength(3);
  });

  it.each([202, 429, 503, "timeout"] as const)("says Course Explorer is busy on %s, without retrying", async (status) => {
    const { calls, fetchFn } = fake([status]);
    const r = await seatChecker({ fetchFn })("2026-fa", "CS", "124");
    expect(r).toMatchObject({ ok: false, reason: "busy", url: "https://courses.illinois.edu/schedule/2026/fall/CS/124" });
    expect(!r.ok && r.message).toMatch(/busy, try again in a minute/);
    expect(calls).toHaveLength(1);
  });

  it("keeps a busy answer for a minute, not two", async () => {
    let t = 0;
    const { calls, fetchFn } = fake([202, 200]);
    const check = seatChecker({ fetchFn, now: () => t });
    expect((await check("2026-fa", "CS", "124")).ok).toBe(false);
    t = BUSY_CACHE_MS - 1;
    expect((await check("2026-fa", "CS", "124")).ok).toBe(false);
    expect(calls).toHaveLength(1);
    t = BUSY_CACHE_MS;
    expect((await check("2026-fa", "CS", "124")).ok).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it("says when Course Explorer has no page", async () => {
    const r = await seatChecker({ fetchFn: fake([404]).fetchFn })("2026-fa", "CS", "999");
    expect(r).toMatchObject({ ok: false, reason: "missing" });
  });
});

describe("loadSeats (the site's button)", () => {
  const answer = { term: "2027-sp", course: "CS 124", read_at: "2026-12-04T15:00:00Z", course_explorer: "x", sections: [], note: "" };
  it("asks the API for one course", async () => {
    const urls: string[] = [];
    const f = (async (u: string) => (urls.push(u), Response.json(answer))) as unknown as typeof fetch;
    expect(await loadSeats("2027-sp", "CS", "124", f)).toEqual(answer);
    expect(urls[0]).toMatch(/\/functions\/v1\/api\/v1\/seats\/2027-sp\/CS\/124$/);
  });

  it("throws the API's message when Course Explorer is busy", async () => {
    const f = (async () => Response.json({ error: { status: 503, message: "Course Explorer is busy, try again in a minute." } }, { status: 503 })) as unknown as typeof fetch;
    await expect(loadSeats("2027-sp", "CS", "124", f)).rejects.toThrow(/busy, try again in a minute/);
  });

  it("throws a plain message when the API can't be reached", async () => {
    const f = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    await expect(loadSeats("2027-sp", "CS", "124", f)).rejects.toThrow(/couldn't be reached/);
  });
});
