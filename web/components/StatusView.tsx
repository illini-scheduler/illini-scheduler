"use client";
import { useEffect, useState } from "react";
import {
  activeMaintenance,
  componentStates,
  dailyBars,
  openIncidents,
  overall,
  pastIncidents,
  upcomingMaintenance,
  type DayBar,
  type Incident,
  type Phase,
  type State,
  type Status,
} from "@/lib/status";
import { useLiveStatus } from "./useLiveStatus";

const RUNBOOK = "https://github.com/illini-scheduler/illini-scheduler/blob/main/docs/STATUS.md";
const DAYS = 90;

const SUMMARY: Record<State, string> = {
  operational: "Everything is working.",
  maintenance: "Maintenance is under way.",
  degraded: "Something isn't working fully.",
  outage: "Part of the site is down.",
};
const STATE: Record<State, { label: string; dot: string }> = {
  operational: { label: "Working", dot: "bg-up" },
  maintenance: { label: "Maintenance", dot: "bg-action" },
  degraded: { label: "Partly working", dot: "bg-restricted" },
  outage: { label: "Down", dot: "bg-down" },
};
const PHASE: Record<Phase, string> = {
  investigating: "Investigating",
  identified: "Cause found",
  monitoring: "Fixed, watching",
  resolved: "Resolved",
};

/** "Dec 5, 4:30 PM CT": every time on the page in Champaign's time, the same on the server and in the browser. */
function when(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  return `${t.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} CT`;
}
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

/** 90 bars, one a day, the last one today (D126.2). Hovering a bar names the day and what went wrong. */
function Bars({ bars, label }: { bars: DayBar[]; label: string }) {
  const bad = bars.filter((b) => b.state !== "operational").length;
  const summary = bad ? `${bad} ${bad === 1 ? "day" : "days"} with problems` : "No problems";
  return (
    <div className="mt-2">
      <div className="flex h-7 gap-px" role="img" aria-label={`${label}, the last ${bars.length} days: ${summary.toLowerCase()}`} data-testid="status-bars">
        {bars.map((b) => (
          <span
            key={b.day}
            data-state={b.state}
            title={`${dayLabel(b.day)}: ${STATE[b.state].label}${b.titles.length ? `. ${b.titles.join("; ")}` : ""}`}
            className={`min-w-0 flex-1 rounded-sm ${STATE[b.state].dot} ${b.state === "operational" ? "opacity-70" : ""}`}
          />
        ))}
      </div>
      <p className="mt-1 flex justify-between text-xs text-muted">
        <span>{bars.length} days ago</span>
        <span>{summary}</span>
        <span>Today</span>
      </p>
    </div>
  );
}

function IncidentCard({ i, names }: { i: Incident; names: Record<string, string> }) {
  return (
    <li className="border-t border-line py-4" data-testid="status-incident">
      <h3 className="font-semibold text-heading">{i.title}</h3>
      <p className="text-sm text-muted">
        {i.components.map((c) => names[c] ?? c).join(", ")}, from {when(i.started_at)}
        {i.resolved_at && <> to {when(i.resolved_at)}</>}
      </p>
      <ol className="mt-2 space-y-2">
        {i.updates.map((u, n) => (
          <li key={n} className="text-sm">
            <strong>{PHASE[u.status]}</strong> <span className="text-muted">{when(u.at)}</span>
            <p>{u.text}</p>
          </li>
        ))}
      </ol>
      {i.report && (
        <div className="mt-3 rounded bg-panel p-3 text-sm">
          <strong>What happened</strong>
          <p>{i.report}</p>
        </div>
      )}
    </li>
  );
}

/** The status page (D124, D126): each part of the site now with its last 90 days, open incidents and maintenance, and
 * the incidents of the last 90 days. */
export default function StatusView({ initial, notice }: { initial: Status | null; notice: string | null }) {
  const { status } = useLiveStatus(initial);
  // the build's time first, so the page the server wrote and the browser's first render agree; then the real time
  const [now, setNow] = useState(() => Date.parse(initial?.updated_at ?? "") || 0);
  useEffect(() => setNow(Date.now()), []);
  if (!status)
    return <p>The status file couldn&apos;t be read. If the site loads, it works; the course data notes below still apply.</p>;
  const states = componentStates(status, now);
  const names = Object.fromEntries(status.components.map((c) => [c.id, c.name]));
  const open = openIncidents(status);
  const maint = [...activeMaintenance(status, now), ...upcomingMaintenance(status, now)];
  const past = pastIncidents(status, now, DAYS);
  const all = overall(status, now);
  return (
    <div className="space-y-8">
      <p className="text-lg font-semibold text-heading" data-testid="status-overall" data-state={all}>
        {SUMMARY[all]}
      </p>
      {status.banner && (!status.banner.until || Date.parse(status.banner.until) > now) && (
        <p className="rounded bg-action-tint p-3 text-sm">{status.banner.text}</p>
      )}
      {notice && !open.some((i) => i.auto === "data-backup") && <p className="rounded bg-restricted-bg p-3 text-sm text-restricted">{notice}</p>}
      <section aria-labelledby="parts">
        <h2 id="parts" className="font-display text-lg font-semibold text-heading">
          Parts of the site
        </h2>
        <ul className="mt-2">
          {status.components.map((c) => (
            <li key={c.id} className="border-t border-line py-3" data-testid="status-component">
              <div className="flex items-baseline justify-between gap-4">
                <span>
                  <span className="font-semibold">{c.name}</span>
                  {c.about && <span className="block text-sm text-muted">{c.about}</span>}
                </span>
                <span className="flex shrink-0 items-center gap-2 text-sm">
                  <span aria-hidden className={`size-2.5 rounded-full ${STATE[states[c.id]].dot}`} />
                  {STATE[states[c.id]].label}
                </span>
              </div>
              <Bars bars={dailyBars(status, c.id, now, DAYS)} label={c.name} />
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="now">
        <h2 id="now" className="font-display text-lg font-semibold text-heading">
          Now
        </h2>
        {open.length || maint.length ? (
          <ul>
            {open.map((i) => (
              <IncidentCard key={i.id} i={i} names={names} />
            ))}
            {maint.map((m) => (
              <li key={m.id} className="border-t border-line py-4">
                <h3 className="font-semibold text-heading">{m.title}</h3>
                <p className="text-sm text-muted">
                  Maintenance, {when(m.starts_at)} to {when(m.ends_at)}
                </p>
                <p className="text-sm">{m.text}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">No incidents or maintenance.</p>
        )}
      </section>
      <section aria-labelledby="past">
        <h2 id="past" className="font-display text-lg font-semibold text-heading">
          The last {DAYS} days
        </h2>
        {past.length ? (
          <ul>
            {past.map((i) => (
              <IncidentCard key={i.id} i={i} names={names} />
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">Nothing went wrong.</p>
        )}
      </section>
      <p className="text-sm text-muted">
        Updated {when(status.updated_at)}. Checked every 30 minutes.{" "}
        <a className="text-action underline" href={RUNBOOK} target="_blank" rel="noopener noreferrer">
          How incidents are handled
        </a>
      </p>
    </div>
  );
}
