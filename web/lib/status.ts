// The status page and banner (DECISIONS D124). One JSON file, status/status.json in the repository, holds the
// components, incidents (each a timeline of updates: investigating, identified, monitoring, resolved), maintenance
// windows and an optional banner. People and AI agents write it with tools/status.py or the status.yml workflow
// (docs/STATUS.md); the site reads the copy from its build and, in the browser, the live one on GitHub, so an update
// shows within minutes without a deploy. The same model as Atlassian Statuspage or run-lamp, without a server.

import type { Meta } from "./types";

export const STATUS_URL = "https://raw.githubusercontent.com/illini-scheduler/illini-scheduler/main/status/status.json";

export type Impact = "minor" | "major" | "maintenance";
export type Phase = "investigating" | "identified" | "monitoring" | "resolved";
/** The banner's colour (D129): operational green, warning yellow, outage red; info and maintenance blue. */
export type Level = "info" | "operational" | "maintenance" | "warning" | "outage";
export type Component = { id: string; name: string; about?: string };
/** What's wrong and what to do, never who wrote it (D126.1). */
export type Update = { at: string; status: Phase; text: string };
export type Incident = {
  id: string;
  title: string;
  impact: Impact;
  components: string[];
  started_at: string;
  resolved_at: string | null;
  /** the check (tools/status.py check) this incident belongs to, which resolves it when the check passes again */
  auto?: string | null;
  /** on the status page only, not in the banner (site updates paused: the site still works) */
  quiet?: boolean;
  /** newest first */
  updates: Update[];
  /** what happened and what changed, after it's resolved */
  report?: string | null;
};
export type Maintenance = { id: string; title: string; components: string[]; starts_at: string; ends_at: string; text: string };
export type Banner = { level: Level; text: string; until?: string | null };
export type Status = {
  version: 1;
  updated_at: string;
  banner: Banner | null;
  components: Component[];
  maintenance: Maintenance[];
  incidents: Incident[];
};
export type State = "operational" | "maintenance" | "degraded" | "outage";

const PHASES: Phase[] = ["investigating", "identified", "monitoring", "resolved"];
const IMPACTS: Impact[] = ["minor", "major", "maintenance"];
const LEVELS: Level[] = ["info", "operational", "maintenance", "warning", "outage"];

/** The parsed file, or null when it isn't a status file this code understands (a bad edit never breaks a page). */
export function parseStatus(x: unknown): Status | null {
  if (!x || typeof x !== "object") return null;
  const s = x as Partial<Status>;
  if (s.version !== 1 || !Array.isArray(s.components) || !Array.isArray(s.incidents) || !Array.isArray(s.maintenance)) return null;
  const okIncident = (i: Incident) =>
    typeof i?.id === "string" &&
    typeof i.title === "string" &&
    IMPACTS.includes(i.impact) &&
    Array.isArray(i.components) &&
    Array.isArray(i.updates) &&
    i.updates.every((u) => PHASES.includes(u?.status) && typeof u.text === "string" && !Number.isNaN(Date.parse(u.at)));
  if (!s.incidents.every(okIncident)) return null;
  if (s.banner && (!LEVELS.includes(s.banner.level) || typeof s.banner.text !== "string")) return null;
  return s as Status;
}

const isOpen = (i: Incident) => !i.resolved_at;
const inWindow = (m: Maintenance, now: number) => Date.parse(m.starts_at) <= now && now < Date.parse(m.ends_at);

/** Each component's state now: the worst of its open incidents, or maintenance while a window covers it. */
export function componentStates(s: Status, now = Date.now()): Record<string, State> {
  const rank: Record<State, number> = { operational: 0, maintenance: 1, degraded: 2, outage: 3 };
  const out: Record<string, State> = Object.fromEntries(s.components.map((c) => [c.id, "operational" as State]));
  const raise = (id: string, st: State) => {
    if (id in out && rank[st] > rank[out[id]]) out[id] = st;
  };
  for (const m of s.maintenance) if (inWindow(m, now)) m.components.forEach((c) => raise(c, "maintenance"));
  for (const i of s.incidents.filter(isOpen))
    i.components.forEach((c) => raise(c, i.impact === "major" ? "outage" : i.impact === "maintenance" ? "maintenance" : "degraded"));
  return out;
}

/** The whole site's state: the worst component's. */
export function overall(s: Status, now = Date.now()): State {
  const states = Object.values(componentStates(s, now));
  return (["outage", "degraded", "maintenance"] as State[]).find((st) => states.includes(st)) ?? "operational";
}

export const openIncidents = (s: Status) => s.incidents.filter(isOpen);
export const activeMaintenance = (s: Status, now = Date.now()) => s.maintenance.filter((m) => inWindow(m, now));
export const upcomingMaintenance = (s: Status, now = Date.now()) => s.maintenance.filter((m) => Date.parse(m.starts_at) > now);
/** Resolved incidents from the last `days` days, newest first. */
export function pastIncidents(s: Status, now = Date.now(), days = 90): Incident[] {
  return s.incidents
    .filter((i) => i.resolved_at && now - Date.parse(i.resolved_at) < days * 86400000)
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
}

/** How long a fixed incident shows as a green banner after it's resolved (D129). */
export const FIXED_MS = 24 * 3600000;

/**
 * What the banner at the top of every page says, if anything: the banner someone set (until it runs out), else a
 * maintenance window in progress, else the worst open incident (its title only: the updates are on the status page),
 * else the build's own data notice (dataNotice), else a green "Fixed" for an incident resolved in the last day.
 * `key` names the message, not its wording or its updates (D129): Hide keeps it hidden for good, and only another
 * incident, the same one turning into an outage, or a new message shows a banner again.
 */
export function bannerFor(s: Status | null, notice: string | null, now = Date.now()): { level: Level; text: string; key: string } | null {
  if (s?.banner && (!s.banner.until || Date.parse(s.banner.until) > now)) return { ...s.banner, key: `banner:${s.banner.text}` };
  const m = s ? activeMaintenance(s, now)[0] : undefined;
  if (m) return { level: "maintenance", text: `${m.title}. ${m.text}`, key: `maintenance:${m.id}` };
  const open = s ? openIncidents(s).filter((i) => !i.quiet).sort((a, b) => (a.impact === "major" ? -1 : 0) - (b.impact === "major" ? -1 : 0)) : [];
  if (open[0]) return { level: open[0].impact === "major" ? "outage" : "warning", text: `${open[0].title}.`, key: `incident:${open[0].id}:${open[0].impact}` };
  if (notice) return { level: "warning", text: notice, key: `notice:${notice}` };
  const fixed = s?.incidents
    .filter((i) => !i.quiet && i.resolved_at && now - Date.parse(i.resolved_at) < FIXED_MS && Date.parse(i.resolved_at) <= now)
    .sort((a, b) => Date.parse(b.resolved_at!) - Date.parse(a.resolved_at!))[0];
  // the resolving update says what works again ("Both terms come from Course Explorer again..."); else the title
  const said = fixed?.updates.find((u) => u.status === "resolved")?.text;
  if (fixed) return { level: "operational", text: said ?? `${fixed.title}.`, key: `fixed:${fixed.id}` };
  return null;
}

/** A day in Champaign's time zone, "2026-12-05": the status page's bars count days the way students live them. */
export function centralDay(t: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
}

/** `ids`: the incidents and maintenance windows that touched the day, which its hover card shows (D130). */
export type DayBar = { day: string; state: State; titles: string[]; ids: string[] };

/**
 * One bar a day for a part of the site, oldest first, the last one today (D126.2): the worst state an incident or a
 * maintenance window gave it that day, with their titles. Quiet incidents (site updates paused, the site still
 * working) don't colour a day.
 */
export function dailyBars(s: Status, component: string, now = Date.now(), days = 90): DayBar[] {
  const rank: Record<State, number> = { operational: 0, maintenance: 1, degraded: 2, outage: 3 };
  const [y, m, d] = centralDay(now).split("-").map(Number);
  const bars: DayBar[] = Array.from({ length: days }, (_, i) => ({
    day: new Date(Date.UTC(y, m - 1, d - (days - 1 - i))).toISOString().slice(0, 10),
    state: "operational" as State,
    titles: [],
    ids: [],
  }));
  const mark = (from: number, to: number, st: State, title: string, id: string) => {
    if (Number.isNaN(from)) return;
    const a = centralDay(from);
    const b = centralDay(Math.min(Number.isNaN(to) ? now : to, now));
    for (const bar of bars)
      if (bar.day >= a && bar.day <= b) {
        if (rank[st] > rank[bar.state]) bar.state = st;
        bar.titles.push(title);
        bar.ids.push(id);
      }
  };
  for (const i of s.incidents)
    if (!i.quiet && i.components.includes(component))
      mark(Date.parse(i.started_at), i.resolved_at ? Date.parse(i.resolved_at) : now, i.impact === "major" ? "outage" : i.impact === "maintenance" ? "maintenance" : "degraded", i.title, i.id);
  for (const w of s.maintenance)
    if (w.components.includes(component) && Date.parse(w.starts_at) <= now) mark(Date.parse(w.starts_at), Date.parse(w.ends_at), "maintenance", w.title, w.id);
  return bars;
}

/** The source label the data repository gives a term read from the Course Explorer API (its tools/check_export.py). */
export const API_SOURCE = "cis-api";

/**
 * The build's own warning about its data (D124.2): when the current or next term didn't come from the Course Explorer
 * API (the nightly ran outside its window and used the backup copy), section notes, so restrictions, and some
 * professors are missing. Null when both terms came from the API, or for a build with no meta.json.
 */
export function dataNotice(meta: Pick<Meta, "current_term" | "next_term" | "terms"> | null): string | null {
  if (!meta?.terms) return null;
  const terms = meta.terms as Record<string, { label?: string; source?: string }>;
  const backup = [meta.current_term, meta.next_term].filter((t) => terms[t] && terms[t].source !== API_SOURCE);
  if (!backup.length) return null;
  const names = backup.map((t) => terms[t].label ?? t).join(" and ");
  return `${names} sections came from a backup copy: restrictions and some professors are missing. Check Course Explorer before registering.`;
}
