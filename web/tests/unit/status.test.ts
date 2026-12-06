import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bannerFor, componentStates, dailyBars, dataNotice, overall, parseStatus, pastIncidents, type Incident, type Status } from "@/lib/status";

const NOW = Date.parse("2026-12-06T15:00:00Z");
const base = (): Status => ({
  version: 1,
  updated_at: "2026-12-06T00:00:00Z",
  banner: null,
  components: [
    { id: "site", name: "Website" },
    { id: "data", name: "Course data" },
  ],
  maintenance: [],
  incidents: [],
});
const inc = (over: Partial<Incident>): Incident => ({
  id: "i",
  title: "Broken",
  impact: "minor",
  components: ["data"],
  started_at: "2026-12-06T10:00:00Z",
  resolved_at: null,
  updates: [{ at: "2026-12-06T10:00:00Z", status: "investigating", text: "Looking." }],
  ...over,
});

describe("status file (D124)", () => {
  it("the committed status/status.json is one the site reads", () => {
    const file = JSON.parse(fs.readFileSync(path.join(process.cwd(), "..", "status", "status.json"), "utf8"));
    expect(parseStatus(file)).not.toBeNull();
  });

  it("refuses a file it doesn't understand instead of breaking a page", () => {
    expect(parseStatus(null)).toBeNull();
    expect(parseStatus({ ...base(), version: 2 })).toBeNull();
    expect(parseStatus({ ...base(), incidents: [inc({ impact: "huge" as never })] })).toBeNull();
    expect(parseStatus({ ...base(), banner: { level: "loud", text: "x" } })).toBeNull();
  });

  it("a component takes the worst of its open incidents and maintenance windows", () => {
    const s = { ...base(), incidents: [inc({}), inc({ id: "j", impact: "major", components: ["site"], resolved_at: "2026-12-06T11:00:00Z" })] };
    expect(componentStates(s, NOW)).toEqual({ site: "operational", data: "degraded" });
    expect(overall(s, NOW)).toBe("degraded");
    s.maintenance = [{ id: "m", title: "Move", components: ["site"], starts_at: "2026-12-06T14:00:00Z", ends_at: "2026-12-06T16:00:00Z", text: "t" }];
    expect(componentStates(s, NOW).site).toBe("maintenance");
    s.incidents.push(inc({ id: "k", impact: "major", components: ["site"] }));
    expect(overall(s, NOW)).toBe("outage");
    expect(pastIncidents(s, NOW).map((i) => i.id)).toEqual(["j"]);
  });

  it("the banner: one someone set, then maintenance, then the worst open incident, then the build's data notice", () => {
    const s = base();
    expect(bannerFor(s, null, NOW)).toBeNull();
    expect(bannerFor(s, "Backup data.", NOW)).toMatchObject({ level: "warning", text: "Backup data." });
    s.incidents = [inc({ title: "Minor" }), inc({ id: "big", title: "Major", impact: "major" }), inc({ id: "q", title: "Quiet", impact: "major", quiet: true })];
    expect(bannerFor(s, "Backup data.", NOW)).toMatchObject({ level: "outage", text: "Major.", key: "incident:big:major" });
    s.maintenance = [{ id: "m", title: "Move", components: ["site"], starts_at: "2026-12-06T14:00:00Z", ends_at: "2026-12-06T16:00:00Z", text: "Back soon." }];
    expect(bannerFor(s, null, NOW)).toMatchObject({ level: "maintenance", text: "Move. Back soon." });
    s.banner = { level: "info", text: "Hello", until: "2026-12-06T14:59:00Z" };
    expect(bannerFor(s, null, NOW)?.text).toBe("Move. Back soon."); // the banner ran out
    s.banner.until = null;
    expect(bannerFor(s, null, NOW)).toMatchObject({ level: "info", text: "Hello" });
  });

  it("the banner's key names the incident, not its updates, so Hide lasts until another incident or an outage (D129)", () => {
    const s = base();
    s.incidents = [inc({ id: "x", title: "Data" })];
    const first = bannerFor(s, null, NOW)!.key;
    s.incidents[0].updates = [...s.incidents[0].updates, { at: "2026-12-06T14:00:00Z", status: "monitoring", text: "Better." }];
    expect(bannerFor(s, null, NOW)!.key).toBe(first); // a new update doesn't bring a hidden banner back
    s.incidents[0].impact = "major";
    expect(bannerFor(s, null, NOW)).toMatchObject({ level: "outage" });
    expect(bannerFor(s, null, NOW)!.key).not.toBe(first); // turning into an outage does
    s.incidents.push(inc({ id: "y", title: "Other", impact: "major" }));
    expect(new Set(s.incidents.map((i) => bannerFor({ ...s, incidents: [i] }, null, NOW)!.key)).size).toBe(2);
  });

  it("a green Fixed banner for a day after an incident is resolved, saying what works again (D129)", () => {
    const s = base();
    const done = (at: string, quiet = false) =>
      inc({ id: `r${at}`, title: "Missing restrictions", resolved_at: at, quiet, updates: [{ at, status: "resolved", text: "Both terms come from Course Explorer again." }] });
    s.incidents = [done("2026-12-06T10:00:00Z")];
    expect(bannerFor(s, null, NOW)).toMatchObject({ level: "operational", text: "Both terms come from Course Explorer again.", key: "fixed:r2026-12-06T10:00:00Z" });
    expect(bannerFor(s, "Backup data.", NOW)).toMatchObject({ level: "warning" }); // anything still wrong comes first
    s.incidents = [done("2026-12-04T10:00:00Z")];
    expect(bannerFor(s, null, NOW)).toBeNull(); // over a day ago
    s.incidents = [done("2026-12-06T10:00:00Z", true)];
    expect(bannerFor(s, null, NOW)).toBeNull(); // quiet incidents never had a banner
  });

  it("dailyBars: 90 days in Central time, today last, each the worst state that day; quiet incidents don't count (D126.2)", () => {
    const s = {
      ...base(),
      incidents: [
        inc({ id: "a", started_at: "2026-12-03T15:00:00Z", resolved_at: "2026-12-04T15:00:00Z" }), // Dec 3 to Dec 4, partly
        inc({ id: "b", impact: "major", started_at: "2026-12-04T05:00:00Z", resolved_at: "2026-12-04T05:30:00Z" }), // Dec 3, 11pm CT: down
        inc({ id: "q", quiet: true, components: ["site"] }),
      ],
    };
    const bars = dailyBars(s, "data", NOW);
    expect(bars).toHaveLength(90);
    expect(bars.at(-1)?.day).toBe("2026-12-06");
    expect(bars[0].day).toBe("2026-09-08");
    const by = Object.fromEntries(bars.map((b) => [b.day, b.state]));
    expect([by["2026-12-02"], by["2026-12-03"], by["2026-12-04"], by["2026-12-05"]]).toEqual(["operational", "outage", "degraded", "operational"]);
    expect(bars.find((b) => b.day === "2026-12-03")?.titles).toEqual(["Broken", "Broken"]);
    expect(bars.find((b) => b.day === "2026-12-03")?.ids).toEqual(["a", "b"]); // the hover card's incidents (D130)
    expect(bars.find((b) => b.day === "2026-12-05")?.ids).toEqual([]);
    expect(dailyBars(s, "site", NOW).every((b) => b.state === "operational")).toBe(true);
  });

  it("dataNotice names the terms that came from the backup copy, and nothing when both came from the API", () => {
    const terms = { "2026-fa": { label: "Fall 2026", source: "cis-api" }, "2027-sp": { label: "Spring 2027", source: "cis-api" } };
    const meta = { current_term: "2026-fa", next_term: "2027-sp", terms };
    expect(dataNotice(meta as never)).toBeNull();
    expect(dataNotice(null)).toBeNull();
    const backup = { ...meta, terms: { ...terms, "2027-sp": { label: "Spring 2027", source: "wade-course-catalog" } } };
    expect(dataNotice(backup as never)).toMatch(/^Spring 2027 sections came from a backup copy: restrictions/);
  });
});
