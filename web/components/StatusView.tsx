"use client";
import {
  activeMaintenance,
  componentStates,
  openIncidents,
  overall,
  pastIncidents,
  upcomingMaintenance,
  type Incident,
  type Phase,
  type State,
  type Status,
} from "@/lib/status";
import { useLiveStatus } from "./useLiveStatus";

const RUNBOOK = "https://github.com/illini-scheduler/illini-scheduler/blob/main/docs/STATUS.md";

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
            <strong>{PHASE[u.status]}</strong> <span className="text-muted">{when(u.at)}{u.by ? `, ${u.by}` : ""}</span>
            <p>{u.text}</p>
          </li>
        ))}
      </ol>
      {i.report && (
        <div className="mt-3 rounded bg-panel p-3 text-sm">
          <strong>What happened and what changed</strong>
          <p>{i.report}</p>
        </div>
      )}
    </li>
  );
}

/** The status page (D124): each part of the site, open incidents and maintenance, and the last 90 days. */
export default function StatusView({ initial, notice }: { initial: Status | null; notice: string | null }) {
  const { status } = useLiveStatus(initial);
  if (!status)
    return <p>The status file couldn&apos;t be read. If the site loads, it works; the course data notes below still apply.</p>;
  const states = componentStates(status);
  const names = Object.fromEntries(status.components.map((c) => [c.id, c.name]));
  const now = openIncidents(status);
  const maint = [...activeMaintenance(status), ...upcomingMaintenance(status)];
  const past = pastIncidents(status);
  const all = overall(status);
  return (
    <div className="space-y-8">
      <p className="text-lg font-semibold text-heading" data-testid="status-overall" data-state={all}>
        {SUMMARY[all]}
      </p>
      {status.banner && (!status.banner.until || Date.parse(status.banner.until) > Date.now()) && (
        <p className="rounded bg-action-tint p-3 text-sm">{status.banner.text}</p>
      )}
      {notice && !now.some((i) => i.auto === "data-backup") && <p className="rounded bg-restricted-bg p-3 text-sm text-restricted">{notice}</p>}
      <section aria-labelledby="parts">
        <h2 id="parts" className="font-display text-lg font-semibold text-heading">
          Parts of the site
        </h2>
        <ul className="mt-2">
          {status.components.map((c) => (
            <li key={c.id} className="flex items-baseline justify-between gap-4 border-t border-line py-2" data-testid="status-component">
              <span>
                <span className="font-semibold">{c.name}</span>
                {c.about && <span className="block text-sm text-muted">{c.about}</span>}
              </span>
              <span className="flex shrink-0 items-center gap-2 text-sm">
                <span aria-hidden className={`size-2.5 rounded-full ${STATE[states[c.id]].dot}`} />
                {STATE[states[c.id]].label}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="now">
        <h2 id="now" className="font-display text-lg font-semibold text-heading">
          Now
        </h2>
        {now.length || maint.length ? (
          <ul>
            {now.map((i) => (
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
          The last 90 days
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
        Updated {when(status.updated_at)}. A check looks at the site, the course data, the API and the last deploy every 30 minutes and posts here on its own;
        maintainers and the AI tools they use write the updates and the reports.{" "}
        <a className="text-action underline" href={RUNBOOK} target="_blank" rel="noopener noreferrer">
          How incidents are handled
        </a>
      </p>
    </div>
  );
}
