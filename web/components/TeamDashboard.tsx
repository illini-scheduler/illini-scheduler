"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "./ui/Icon";
import useSession from "./useSession";
import { API_URL, SUPABASE_URL } from "@/lib/backend";
import { fmtAgo, termLabel } from "@/lib/format";
import { loadTeam, type Answer } from "@/lib/session";
import { API_SOURCE, openIncidents, overall, parseStatus, STATUS_URL, type State, type Status } from "@/lib/status";
import { lastRun, SITE_DATA_META, WORKFLOWS, type LastRun, type TeamOverview } from "@/lib/team";
import type { Meta } from "@/lib/types";

const H2 = "font-display text-xl font-bold text-heading";
const LINK = "text-action underline hover:text-action-dark";
const CARD = "rounded border border-line bg-white p-4";
const PROJECT = new URL(SUPABASE_URL).hostname.split(".")[0];
const DASHBOARD = `https://supabase.com/dashboard/project/${PROJECT}`;
const DOC = (f: string) => `https://github.com/illini-scheduler/illini-scheduler/blob/main/docs/${f}`;

const STATE: Record<State, { label: string; dot: string }> = {
  operational: { label: "Working", dot: "bg-up" },
  maintenance: { label: "Maintenance", dot: "bg-action" },
  degraded: { label: "Partly working", dot: "bg-restricted" },
  outage: { label: "Down", dot: "bg-down" },
};
const RUN: Record<NonNullable<LastRun>["state"], { label: string; dot: string }> = {
  passed: { label: "Passed", dot: "bg-up" },
  failed: { label: "Failed", dot: "bg-down" },
  running: { label: "Running", dot: "bg-action" },
  other: { label: "Cancelled or skipped", dot: "bg-muted" },
};

/** "Dec 5, 4:30 PM CT" */
function when(iso: string | null | undefined): string {
  if (!iso) return "unknown";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  return `${t.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} CT`;
}

const Dot = ({ className }: { className: string }) => <span aria-hidden className={`inline-block size-2.5 shrink-0 rounded-full ${className}`} />;

/** Where each of the current and next term's sections came from. */
function Terms({ meta }: { meta: Pick<Meta, "current_term" | "next_term" | "terms"> }) {
  return (
    <ul className="mt-1 space-y-0.5">
      {[meta.current_term, meta.next_term].map((t) => {
        const term = meta.terms?.[t];
        const api = term?.source === API_SOURCE;
        return (
          <li key={t} className="flex items-center gap-2">
            <Dot className={api ? "bg-up" : "bg-restricted"} />
            {term?.label ?? termLabel(t)}: {api ? "Course Explorer API" : `backup copy (${term?.source ?? "unknown"})`}
          </li>
        );
      })}
    </ul>
  );
}

/** The status file now: the overall state and every open incident, linking to the status page. */
function StatusCard({ initial }: { initial: Status | null }) {
  const [status, setStatus] = useState(initial);
  useEffect(() => {
    let gone = false;
    fetch(STATUS_URL, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const s = parseStatus(j);
        if (s && !gone) setStatus(s);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, []);
  if (!status) return <p>The status file couldn&apos;t be read.</p>;
  const st = overall(status);
  const open = openIncidents(status);
  return (
    <div data-testid="team-status">
      <p className="flex items-center gap-2 font-semibold">
        <Dot className={STATE[st].dot} />
        {STATE[st].label}
      </p>
      {open.length ? (
        <ul className="mt-2 space-y-2">
          {open.map((i) => (
            <li key={i.id} className="text-sm">
              <strong>{i.title}</strong> ({i.impact}, since {when(i.started_at)}
              {i.auto ? `, check ${i.auto}` : ""}
              {i.quiet ? ", quiet" : ""})
              {i.updates[0] && <p className="text-muted">{i.updates[0].text}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm">No open incidents.</p>
      )}
      <p className="mt-2 text-sm">
        <Link className={LINK} href="/status/">
          Status page
        </Link>{" "}
        ·{" "}
        <a className={LINK} href={DOC("STATUS.md")}>
          Runbook
        </a>
      </p>
    </div>
  );
}

/** The data the site was built with, and the data repository's latest export, which the next deploy picks up. */
function DataCard({ built }: { built: Meta | null }) {
  const [latest, setLatest] = useState<Meta | null | "failed">(null);
  useEffect(() => {
    fetch(SITE_DATA_META, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: Meta) => setLatest(j))
      .catch(() => setLatest("failed"));
  }, []);
  return (
    <div className="grid gap-4 sm:grid-cols-2" data-testid="team-data">
      <div>
        <h3 className="font-semibold">On the site</h3>
        {built ? (
          <>
            <p className="text-sm">Built {when(built.built_at)}</p>
            <Terms meta={built} />
            <p className="mt-1 text-sm">
              {built.n_courses?.toLocaleString() ?? "?"} courses · Rate My Professors: {built.rmp_status}
            </p>
          </>
        ) : (
          <p className="text-sm">This build has no meta.json.</p>
        )}
      </div>
      <div>
        <h3 className="font-semibold">Latest export (site-data)</h3>
        {latest === null ? (
          <p className="text-sm">Reading…</p>
        ) : latest === "failed" ? (
          <p className="text-sm">The site-data branch couldn&apos;t be read.</p>
        ) : (
          <>
            <p className="text-sm">
              Built {when(latest.built_at)}
              {built && latest.built_at !== built.built_at ? ", not deployed yet" : ", deployed"}
            </p>
            <Terms meta={latest} />
          </>
        )}
      </div>
    </div>
  );
}

/** The last run of each workflow, from GitHub's public API. */
function Workflows() {
  const [runs, setRuns] = useState<Record<string, LastRun | "failed" | undefined>>({});
  useEffect(() => {
    for (const w of WORKFLOWS) {
      const key = `${w.repo}/${w.file}`;
      fetch(`https://api.github.com/repos/${w.repo}/actions/workflows/${w.file}/runs?per_page=1`, { headers: { Accept: "application/vnd.github+json" } })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((j) => setRuns((v) => ({ ...v, [key]: lastRun(j) })))
        .catch(() => setRuns((v) => ({ ...v, [key]: "failed" })));
    }
  }, []);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" data-testid="team-workflows">
        <thead>
          <tr className="border-b border-line">
            <th className="py-1 pr-3">Workflow</th>
            <th className="py-1 pr-3">Last run</th>
            <th className="py-1">When</th>
          </tr>
        </thead>
        <tbody>
          {WORKFLOWS.map((w) => {
            const key = `${w.repo}/${w.file}`;
            const r = runs[key];
            return (
              <tr key={key} className="border-b border-line align-top">
                <td className="py-1.5 pr-3">
                  <a className={LINK} href={`https://github.com/${w.repo}/actions/workflows/${w.file}`}>
                    {w.name}
                  </a>
                  <span className="block text-xs text-muted">{w.about}</span>
                </td>
                <td className="py-1.5 pr-3">
                  {r === undefined ? (
                    "Reading…"
                  ) : r === "failed" ? (
                    "Couldn't read"
                  ) : r === null ? (
                    "No runs"
                  ) : (
                    <a className="inline-flex items-center gap-2 underline" href={r.url}>
                      <Dot className={RUN[r.state].dot} />
                      {RUN[r.state].label}
                    </a>
                  )}
                </td>
                <td className="py-1.5 whitespace-nowrap">{r && r !== "failed" ? `${when(r.at)}${r.event ? ` (${r.event})` : ""}` : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The review database: counts and the queue of reported reviews, from GET /v1/team. */
function Reviews({ team }: { team: TeamOverview }) {
  const r = team.reviews;
  return (
    <div data-testid="team-reviews">
      <p>
        <strong>{r.approved.toLocaleString()}</strong> reviews show, on <strong>{r.courses.toLocaleString()}</strong> courses.{" "}
        <strong>{r.waiting}</strong> {r.waiting === 1 ? "review waits" : "reviews wait"} for a check.
      </p>
      {r.queue.length > 0 && (
        <ol className="mt-3 space-y-3" data-testid="team-queue">
          {r.queue.map((q) => (
            <li key={q.id} className="rounded border border-line p-3 text-sm">
              <p className="font-semibold">
                {q.subject} {q.number}, {termLabel(q.term)}
                {q.professor ? `, ${q.professor}` : ""} · {q.status === "hidden" ? "hidden" : "showing"} · {q.reports}{" "}
                {q.reports === 1 ? "report" : "reports"} since {when(q.first_reported)}
              </p>
              <p className="mt-1 whitespace-pre-wrap">{q.comment || "(no comment)"}</p>
              <p className="mt-1 text-muted">Reasons: {q.reasons.join("; ")}</p>
              <p className="mt-1 font-mono text-xs text-muted">{q.id}</p>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-sm">
        Decide with <code>public.decide_review(id, decision, reason, moderator)</code> in the{" "}
        <a className={LINK} href={`${DASHBOARD}/sql/new`}>
          SQL editor
        </a>{" "}
        (
        <a className={LINK} href={DOC("BACKEND.md")}>
          docs/BACKEND.md
        </a>
        , Moderating reviews).
      </p>
    </div>
  );
}

const LINKS: { href: string; label: string }[] = [
  { href: DASHBOARD, label: "Supabase project" },
  { href: `${DASHBOARD}/functions`, label: "Edge Function logs" },
  { href: `${DASHBOARD}/editor`, label: "Table editor" },
  { href: `${DASHBOARD}/auth/users`, label: "Sign-ins (Auth users)" },
  { href: "https://github.com/illini-scheduler/illini-scheduler/actions", label: "Site workflows" },
  { href: "https://github.com/illini-scheduler/data/actions", label: "Data workflows" },
  { href: "https://github.com/illini-scheduler/illini-scheduler/issues", label: "Issues" },
  { href: DOC("BACKEND.md"), label: "Backend docs" },
  { href: DOC("API.md"), label: "API docs" },
  { href: "https://github.com/illini-scheduler/illini-scheduler/blob/main/CONTRIBUTING.md", label: "Contributing" },
];

/**
 * The contributors' page (D127): the backend at a glance for a contributor signed in with their Illinois account. The
 * review database's counts and queue come from GET /v1/team, which checks the sign-in and the address itself; the
 * status, the data and the workflows are public, read here so they sit in one place.
 */
export default function TeamDashboard({ status, meta }: { status: Status | null; meta: Meta | null }) {
  const session = useSession();
  const [loaded, setLoaded] = useState(false);
  const [team, setTeam] = useState<Answer<TeamOverview> | null>(null);
  const token = session?.token ?? null;

  useEffect(() => setLoaded(true), []);
  useEffect(() => {
    setTeam(null);
    if (!token) return;
    let gone = false;
    loadTeam(token).then((a) => !gone && setTeam(a));
    return () => {
      gone = true;
    };
  }, [token]);

  if (!loaded) return <p>Loading…</p>;
  if (!session)
    return (
      <div className="space-y-3" data-testid="team-signed-out">
        <p>Sign in with your Illinois account to see the backend. Only contributors&apos; addresses can open this page.</p>
        <Link
          href={`/sign-in/?${new URLSearchParams({ back: "/contributors/" })}`}
          className="inline-flex min-h-10 items-center gap-2 rounded bg-action px-4 font-semibold text-white no-underline hover:bg-action-dark"
        >
          <Icon name="user" />
          Sign in
        </Link>
      </div>
    );
  if (!team) return <p>Checking your sign-in…</p>;
  if (!team.ok)
    return (
      <p role="alert" data-testid="team-refused">
        {team.message}
      </p>
    );

  return (
    <div className="space-y-6" data-testid="team-dashboard">
      <p className="text-sm text-muted">
        Signed in as {team.value.email}. API version {team.value.version} at <code className="break-all">{API_URL}</code>.
      </p>
      <section className={CARD}>
        <h2 className={H2}>Status</h2>
        <StatusCard initial={status} />
      </section>
      <section className={CARD}>
        <h2 className={H2}>Course data</h2>
        <DataCard built={meta} />
        <p className="mt-2 text-sm text-muted">
          Built {fmtAgo(meta?.built_at)}. The nightly read runs in Course Explorer&apos;s 3am to 7am Central window.
        </p>
      </section>
      <section className={CARD}>
        <h2 className={H2}>Reviews</h2>
        <Reviews team={team.value} />
      </section>
      <section className={CARD}>
        <h2 className={H2}>Workflows</h2>
        <Workflows />
      </section>
      <section className={CARD}>
        <h2 className={H2}>Links</h2>
        <ul className="mt-1 grid gap-1 sm:grid-cols-2">
          {LINKS.map((l) => (
            <li key={l.href}>
              <a className={`${LINK} inline-flex items-center gap-1`} href={l.href}>
                {l.label}
                <Icon name="external" className="size-3.5" />
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
