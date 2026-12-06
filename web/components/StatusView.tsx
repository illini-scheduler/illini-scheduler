"use client";
import { useEffect, useId, useRef, useState } from "react";
import {
  componentStates,
  dailyBars,
  openIncidents,
  overall,
  pastIncidents,
  upcomingMaintenance,
  type DayBar,
  type Incident,
  type Maintenance,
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

type Item = { kind: "incident"; i: Incident } | { kind: "maintenance"; m: Maintenance };

/** What touched one day: each incident with its updates and report, each maintenance window (D130). */
function DayCard({ bar, items, names }: { bar: DayBar; items: Item[]; names: Record<string, string> }) {
  return (
    <div className="max-h-96 overflow-y-auto rounded border border-line bg-white p-3 text-sm shadow-lg" data-testid="status-day">
      <p className="flex items-center gap-2 font-semibold text-heading">
        <span aria-hidden className={`size-2.5 rounded-full ${STATE[bar.state].dot}`} />
        {dayLabel(bar.day)}: {STATE[bar.state].label}
      </p>
      {items.length === 0 ? (
        <p className="mt-1 text-muted">No incidents.</p>
      ) : (
        <ul className="mt-2 space-y-3">
          {items.map((it) =>
            it.kind === "incident" ? (
              <li key={it.i.id} className="border-t border-line pt-2">
                <p className="font-semibold">{it.i.title}</p>
                <p className="text-muted">
                  {it.i.components.map((c) => names[c] ?? c).join(", ")}, {it.i.resolved_at ? `${when(it.i.started_at)} to ${when(it.i.resolved_at)}` : `since ${when(it.i.started_at)}`}
                </p>
                <ol className="mt-1 space-y-1">
                  {it.i.updates.map((u, n) => (
                    <li key={n}>
                      <strong>{PHASE[u.status]}</strong> <span className="text-muted">{when(u.at)}</span>
                      <p>{u.text}</p>
                    </li>
                  ))}
                </ol>
                {it.i.report && (
                  <div className="mt-2 rounded bg-panel p-2">
                    <strong>What happened</strong>
                    <p>{it.i.report}</p>
                  </div>
                )}
              </li>
            ) : (
              <li key={it.m.id} className="border-t border-line pt-2">
                <p className="font-semibold">{it.m.title}</p>
                <p className="text-muted">
                  Maintenance, {when(it.m.starts_at)} to {when(it.m.ends_at)}
                </p>
                <p>{it.m.text}</p>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * 90 bars, one a day, the last one today (D126.2). Hovering a bar shows that day's card under the bars: its incidents
 * with every update and the report, and maintenance (D130). A day with problems is a button, so a tap or Enter keeps
 * its card open and Escape or a tap elsewhere closes it; a day without problems isn't a tab stop.
 */
function Bars({ bars, label, status, names }: { bars: DayBar[]; label: string; status: Status; names: Record<string, string> }) {
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const cardId = useId();
  const active = pinned ?? hover;
  useEffect(() => {
    if (pinned === null) return;
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setPinned(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPinned(null);
        setHover(null);
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [pinned]);
  const bad = bars.filter((b) => b.state !== "operational").length;
  const summary = bad ? `${bad} ${bad === 1 ? "day" : "days"} with problems` : "No problems";
  const items = (bar: DayBar): Item[] =>
    [...new Set(bar.ids)].flatMap((id): Item[] => {
      const i = status.incidents.find((x) => x.id === id);
      if (i) return [{ kind: "incident", i }];
      const m = status.maintenance.find((x) => x.id === id);
      return m ? [{ kind: "maintenance", m }] : [];
    });
  const cls = (b: DayBar) => `min-w-0 flex-1 rounded-sm ${STATE[b.state].dot} ${b.state === "operational" ? "opacity-70" : ""}`;
  return (
    <div className="mt-2">
      <div className="relative" ref={box} onMouseLeave={() => setHover(null)}>
        <div className="flex h-7 gap-px" role="group" aria-label={`${label}, the last ${bars.length} days: ${summary.toLowerCase()}`} data-testid="status-bars">
          {bars.map((b, idx) =>
            b.ids.length ? (
              <button
                key={b.day}
                type="button"
                data-state={b.state}
                aria-label={`${dayLabel(b.day)}: ${STATE[b.state].label}. ${[...new Set(b.titles)].join("; ")}`}
                aria-expanded={active === idx}
                aria-controls={cardId}
                className={`${cls(b)} cursor-pointer hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2`}
                onMouseEnter={() => setHover(idx)}
                onFocus={() => setHover(idx)}
                onBlur={() => setHover(null)}
                onClick={() => setPinned((p) => (p === idx ? null : idx))}
              />
            ) : (
              <span key={b.day} data-state={b.state} className={cls(b)} onMouseEnter={() => setHover(idx)} />
            ),
          )}
        </div>
        {active !== null && bars[active] && (
          <div id={cardId} className="absolute top-full right-0 left-0 z-20 pt-2">
            <span
              aria-hidden
              className="absolute top-0.5 size-3 -translate-x-1/2 rotate-45 border-t border-l border-line bg-white"
              style={{ left: `${((active + 0.5) / bars.length) * 100}%` }}
            />
            <DayCard bar={bars[active]} items={items(bars[active])} names={names} />
          </div>
        )}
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

/** The status page (D124, D126, D130): each part of the site now with its last 90 days, each day's incidents on hover
 * or tap, maintenance coming up, and the incidents of the last 90 days. */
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
  const coming = upcomingMaintenance(status, now);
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
        <p className="mt-1 text-sm text-muted">Hover over or tap a day for what went wrong, every update and the report.</p>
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
              <Bars bars={dailyBars(status, c.id, now, DAYS)} label={c.name} status={status} names={names} />
            </li>
          ))}
        </ul>
      </section>
      {coming.length > 0 && (
        <section aria-labelledby="coming">
          <h2 id="coming" className="font-display text-lg font-semibold text-heading">
            Maintenance coming up
          </h2>
          <ul>
            {coming.map((m) => (
              <li key={m.id} className="border-t border-line py-4">
                <h3 className="font-semibold text-heading">{m.title}</h3>
                <p className="text-sm text-muted">
                  {when(m.starts_at)} to {when(m.ends_at)}
                </p>
                <p className="text-sm">{m.text}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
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
