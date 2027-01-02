// What each question answers, read from the data the same way for the MCP server (server.ts turns an answer into a tool
// result) and the HTTP API (api/ turns it into a JSON response). Nothing here imports Node, so the API bundles it.
import { parseCode } from "../../web/lib/search";
import { BUSY_MESSAGE, type SeatAnswer, type SeatChecker } from "../../web/lib/seats";
import type { Course, GenedRow, Meta, SearchIndex } from "../../web/lib/types";
import { setBuildings, type Point } from "../../web/lib/walk";
import { NotFound, type DataSource } from "./source";
import { buildSchedules, data, findGeneds, getCourse, searchCourses, termInfo, type BuildArgs, type CourseArgs, type GenedArgs, type Loaded, type SearchArgs } from "./tools";

/**
 * 400: the question can't be answered as asked; 404: no such course; 429: too many schedule builds from one address; 502:
 * the data couldn't be read; 503: Course Explorer is busy (check_seats only).
 */
export type Answer = { ok: true; value: unknown } | { ok: false; status: 400 | 404 | 429 | 502 | 503; message: string };

/**
 * Where the data comes from, and how to search in this interface ("search_courses", "GET /v1/courses?q="), for
 * messages. `seats` reads Course Explorer for check_seats (web/lib/seats.ts); without it, check_seats says it's off.
 * `builds` says whether the caller may build schedules now (#472); without it, every build is allowed.
 */
export type Asker = { src: DataSource; search: string; seats?: SeatChecker; builds?: () => boolean };

/** Schedule builds allowed per address a minute on the hosted API and MCP server (#472, D151.2). */
export const BUILDS_PER_MINUTE = 6;
/** The same courses and rules are answered from memory for 10 minutes, or until the data's build changes. */
export const BUILD_CACHE_MS = 600_000;
const BUILD_CACHE_SIZE = 50;
const built = new Map<string, { at: number; answer: Answer }>();

const ok = (value: unknown): Answer => ({ ok: true, value });
const fail = (status: 400 | 404 | 429 | 502 | 503, message: string): Answer => ({ ok: false, status, message });

async function guarded({ src, search }: Asker, run: () => Promise<Answer>): Promise<Answer> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof NotFound) return fail(404, `Not in the data: ${e.message}. Use ${search} to find the right code.`);
    return fail(502, `Couldn't read Illini Scheduler's data from ${src.root}: ${(e as Error).message}`);
  }
}

/** A course by code, following a renumbering (renumbered.json); null when the data doesn't have it. */
async function readCourse(src: DataSource, code: { subject: string; number: string }): Promise<{ course: Course; renamed: string | null } | null> {
  try {
    return { course: await src.read<Course>(`course/${code.subject}/${code.number}.json`), renamed: null };
  } catch (e) {
    if (!(e instanceof NotFound)) throw e;
    const moved = (await src.read<Record<string, string>>("renumbered.json").catch(() => ({}) as Record<string, string>))[`${code.subject} ${code.number}`];
    if (!moved) return null;
    const [s, n] = moved.split(" ");
    return { course: await src.read<Course>(`course/${s}/${n}.json`), renamed: `${code.subject} ${code.number} is now ${moved}` };
  }
}

export function terms(a: Asker): Promise<Answer> {
  return guarded(a, async () => ok(termInfo(await a.src.read<Meta>("meta.json"), a.src.site)));
}

export function search(a: Asker, args: SearchArgs): Promise<Answer> {
  return guarded(a, async () => {
    const [index, meta] = await Promise.all([a.src.read<SearchIndex>("search.json"), a.src.read<Meta>("meta.json")]);
    return ok(searchCourses(index, meta, a.src.site, args));
  });
}

export function course(a: Asker, args: CourseArgs & { course: string }): Promise<Answer> {
  return guarded(a, async () => {
    const code = parseCode(args.course);
    if (!code) return fail(400, `'${args.course}' isn't a course code. Use a code like 'CS 124', or ${a.search}.`);
    const [meta, found] = await Promise.all([a.src.read<Meta>("meta.json"), readCourse(a.src, code)]);
    if (!found) return fail(404, `No course ${code.subject} ${code.number} in the data (it isn't offered this term or next and has no recent grades). Use ${a.search}.`);
    return ok({ ...(found.renamed ? { renumbered: found.renamed } : {}), ...getCourse(found.course, meta, a.src.site, args) });
  });
}

export function geneds(a: Asker, args: GenedArgs): Promise<Answer> {
  return guarded(a, async () => {
    const [rows, meta] = await Promise.all([a.src.read<GenedRow[]>("geneds.json"), a.src.read<Meta>("meta.json")]);
    return ok(findGeneds(rows, meta, a.src.site, args));
  });
}

export function schedules(a: Asker, args: BuildArgs, now: () => number = Date.now): Promise<Answer> {
  return guarded(a, async () => {
    if (a.builds && !a.builds())
      return fail(429, `Too many schedule builds: each address gets ${BUILDS_PER_MINUTE} a minute. Wait a minute, or build schedules on the site, which runs in your browser.`);
    const meta = await a.src.read<Meta>("meta.json");
    const key = JSON.stringify([meta.built_at, a.src.site, args]);
    const hit = built.get(key);
    if (hit && now() - hit.at < BUILD_CACHE_MS) return hit.answer;
    const answer = await buildFresh(a, args, meta);
    built.delete(key);
    if (built.size >= BUILD_CACHE_SIZE) built.delete(built.keys().next().value!);
    if (answer.ok) built.set(key, { at: now(), answer });
    return answer;
  });
}

async function buildFresh(a: Asker, args: BuildArgs, meta: Meta): Promise<Answer> {
  const codes = args.courses.map((raw) => ({ raw, code: parseCode(raw) }));
  const read = await Promise.all(codes.map(({ code }) => (code ? readCourse(a.src, code) : null)));
  const found: Loaded[] = [];
  const missing: string[] = [];
  codes.forEach(({ raw, code }, i) => {
    const r = read[i];
    if (!code) missing.push(`courses: '${raw}' isn't a course code, so it's left out. Use ${a.search} to find the code.`);
    else if (!r) missing.push(`courses: there's no ${code.subject} ${code.number} in the data, so it's left out. Use ${a.search}.`);
    else if (!found.some((f) => f.course.subject === r.course.subject && f.course.number === r.course.number))
      found.push({ course: r.course, ...(r.renamed ? { renumbered: r.renamed } : {}) });
  });
  if (!found.length) return fail(400, `None of the courses could be read. ${missing.join(" ")}`);
  // walking times between buildings, as the builder uses them (#94); without them walks fall back to campus areas
  setBuildings((await a.src.read<{ buildings: Record<string, Point> }>("buildings.json").catch(() => null))?.buildings);
  return ok(buildSchedules(found, missing, meta, a.src.site, args));
}

/**
 * One course's seats, read from its Course Explorer page now (#410, D115): only when asked, and the same course is
 * answered from a 2-minute cache. Only a term the data lists sections for, so nothing else is ever read.
 */
export function seats(a: Asker, args: { course: string; term?: string }): Promise<Answer> {
  return guarded(a, async () => {
    const code = parseCode(args.course);
    if (!code) return fail(400, `'${args.course}' isn't a course code. Use a code like 'MATH 220', or ${a.search}.`);
    if (!a.seats) return fail(503, "Checking seats isn't set up on this server. See the course in Course Explorer.");
    const [meta, found] = await Promise.all([a.src.read<Meta>("meta.json"), readCourse(a.src, code)]);
    if (!found) return fail(404, `No course ${code.subject} ${code.number} in the data. Use ${a.search}.`);
    const { course } = found;
    const term = args.term ?? meta.next_term;
    const block = course.terms[term];
    if (!/^\d{4}-(sp|su|fa|wi)$/.test(term) || !block?.sections.length)
      return fail(404, `${course.subject} ${course.number} has no sections in ${term} in the data, so there's nothing to check. Give a term it's offered in (get_course lists them).`);
    const r = await a.seats(term, course.subject, course.number);
    if (!r.ok) return fail(r.reason === "busy" ? 503 : 404, r.reason === "busy" ? `${BUSY_MESSAGE} Or see it in Course Explorer: ${r.url}` : r.message);
    const known = new Map(block.sections.map((s) => [s.crn, s]));
    const value: SeatAnswer = {
      term,
      course: `${course.subject} ${course.number}`,
      read_at: r.read_at,
      course_explorer: r.url,
      // the type, as get_course gives it, so an app doesn't call an open lab an open lecture
      sections: r.sections.map(({ crn, availability }) => {
        const s = known.get(crn);
        return { crn, code: s?.code ?? null, type: s ? s.type_name || s.type : null, availability };
      }),
      note: "Read from Course Explorer when asked; the same course is answered from this read for 2 minutes. Exact seats and waitlists are only in Self-Service.",
    };
    return ok(value);
  });
}

/** Who a free source behind the API is, where its terms are, and what to show with its data (#159, docs/API.md). */
type SourceNote = { name: string; url: string; terms: string; credit: string };
const OSM_SOURCE: SourceNote = {
  name: "OpenStreetMap",
  url: "https://www.openstreetmap.org/",
  terms: "https://www.openstreetmap.org/copyright",
  credit: "© OpenStreetMap contributors, under the Open Database License (ODbL)",
};
const MTD_SOURCE: SourceNote = {
  name: "Champaign-Urbana Mass Transit District (MTD)",
  url: "https://developer.mtd.org/",
  terms: "https://developer.mtd.org/",
  credit: "Data provided by Champaign-Urbana Mass Transit District",
};

type BuildingsFile = { credit?: string; osm_base?: string | null; buildings: Record<string, { name: string; short: string | null; lat: number; lon: number }> };

/**
 * Where each building in the section data is (buildings.json, #159), from OpenStreetMap: `building` is the name as a
 * section's meetings have it. `read_at` is when OpenStreetMap's data was current.
 */
export function buildings(a: Asker): Promise<Answer> {
  return guarded(a, async () => {
    const [file, meta] = await Promise.all([a.src.read<BuildingsFile>("buildings.json"), a.src.read<Meta>("meta.json")]);
    const list = Object.entries(file.buildings)
      .map(([building, b]) => ({ building, name: b.name, short: b.short, lat: b.lat, lon: b.lon }))
      .sort((x, y) => x.building.localeCompare(y.building));
    return ok({ count: list.length, buildings: list, source: { ...OSM_SOURCE, read_at: file.osm_base ?? null }, data: data(meta) });
  });
}

type TransitFile = { credit?: string; feed?: { version: string; start: string; end: string }; stops: [string, number, number][] };

/**
 * MTD's timetable stops near class buildings and places to live (transit.json, #159). `read_at` is the timetable's version; it covers `feed_start` to `feed_end`.
 */
export function stops(a: Asker): Promise<Answer> {
  return guarded(a, async () => {
    const [file, meta] = await Promise.all([a.src.read<TransitFile>("transit.json"), a.src.read<Meta>("meta.json")]);
    const list = file.stops.map(([name, lat, lon]) => ({ name, lat, lon }));
    return ok({
      count: list.length,
      stops: list,
      source: { ...MTD_SOURCE, read_at: file.feed?.version ?? null, feed_start: file.feed?.start ?? null, feed_end: file.feed?.end ?? null },
      data: data(meta),
    });
  });
}
