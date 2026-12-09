import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { schedules, BUILD_CACHE_MS, type Asker } from "../src/answers";
import { dataSource } from "../src/data";
import type { DataSource } from "../src/source";
import { BUILD_BUDGET_MS } from "../src/tools";

const FIXTURES = path.join(import.meta.dirname, "fixtures", "data");

/** A data source that counts how many course files were read, so a cached answer shows as no new reads. */
function counted(root: string): { src: DataSource; reads: () => number } {
  const src = dataSource(root);
  let n = 0;
  return {
    src: { ...src, read: <T>(p: string) => (p.startsWith("course/") && n++, src.read<T>(p)) },
    reads: () => n,
  };
}

describe("schedule builds on a shared server (#472)", () => {
  it("answers the same courses and rules from memory for 10 minutes", async () => {
    const { src, reads } = counted(FIXTURES);
    let t = 0;
    const a: Asker = { src, search: "search_courses" };
    const args = { courses: ["CS 124", "STAT 100"], no_classes_before: "10am" };
    const first = await schedules(a, args, () => t);
    expect(first.ok).toBe(true);
    const n = reads();
    expect(await schedules(a, args, () => t)).toEqual(first);
    expect(reads()).toBe(n);
    t += BUILD_CACHE_MS;
    expect(await schedules(a, args, () => t)).toEqual(first);
    expect(reads()).toBeGreaterThan(n);
    await schedules(a, { ...args, no_classes_before: "11am" }, () => t);
    expect(reads()).toBeGreaterThan(n + 2);
  });

  it("refuses a build when the caller is over the limit, before reading anything", async () => {
    const { src, reads } = counted(FIXTURES);
    const r = await schedules({ src, search: "search_courses", builds: () => false }, { courses: ["CS 124"] });
    expect(r).toEqual({ ok: false, status: 429, message: expect.stringMatching(/6 a minute/) });
    expect(reads()).toBe(0);
  });

  // The real export, after `make data`; skipped without it, as web/tests/unit/schedule.test.ts's real-data tests are.
  const REAL = path.join(import.meta.dirname, "..", "..", "web", "public", "data");
  const big = ["PHYS 211", "RHET 105", "CHEM 102", "MATH 231", "CS 124", "ECON 102", "CHEM 103", "MATH 221", "PSYC 100", "SPAN 122"];
  it.skipIf(!existsSync(path.join(REAL, "meta.json")))(`10 large courses from the real data stay within ${BUILD_BUDGET_MS} ms of search, plus 1 s for the rest`, async () => {
    const t0 = performance.now();
    const r = await schedules({ src: dataSource(REAL), search: "search_courses" }, { courses: big, limit: 10 });
    const ms = performance.now() - t0;
    expect(r.ok).toBe(true);
    expect(ms).toBeLessThan(BUILD_BUDGET_MS + 1000);
    const v = (r as { value: { search_stopped_early?: boolean; warnings?: string[] } }).value;
    if (v.search_stopped_early) expect(v.warnings).toEqual(expect.arrayContaining([expect.stringMatching(/^search: there are too many combinations/)]));
  });
});
