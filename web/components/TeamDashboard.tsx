"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "./ui/Icon";
import useSession from "./useSession";
import { API_URL, PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/backend";
import { fmtAgo, termLabel } from "@/lib/format";
import { decideFacts, decideReview, loadTeam, setFactsMode, type Answer } from "@/lib/session";
import { factLines, syllabusHref, weightLabel } from "@/lib/syllabus";
import { API_SOURCE, openIncidents, overall, parseStatus, STATUS_URL, type State, type Status } from "@/lib/status";
import {
  apiCheck,
  authCheck,
  canModerate,
  checksOf,
  githubJson,
  lastRun,
  nightlyCheck,
  REPOS,
  signals,
  signInCheck,
  SITE_DATA_META,
  span,
  tabStore,
  URGENT,
  urgentIssues,
  waitingPulls,
  WORKFLOWS,
  type Check,
  type Checks,
  type Decision,
  type FactsMode,
  type LastRun,
  type QueuedReview,
  type WaitingFacts,
  type TeamOverview,
  type UrgentIssue,
  type WaitingPull,
} from "@/lib/team";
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

const CHECK: Record<Check["state"], string> = { ok: "bg-up", bad: "bg-down", unknown: "bg-muted" };
const PAST: Record<Decision["decision"], string> = { approve: "Approved", hide: "Hidden", delete: "Deleted", approve_facts: "Approved syllabus facts", reject_facts: "Rejected syllabus facts" };
const BUTTON = "inline-flex min-h-10 items-center rounded border px-3 font-semibold disabled:opacity-50";

/** What fails without noise (#459): the nightly starter, the sign-in cleanup, Supabase Auth's settings and the API. */
function Health({ team, siteVersion }: { team: TeamOverview; siteVersion: string }) {
  const [auth, setAuth] = useState<Check>({ state: "unknown", text: "Reading Auth settings…" });
  useEffect(() => {
    fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: PUBLISHABLE_KEY }, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setAuth(authCheck(j)))
      .catch(() => setAuth(authCheck(null)));
  }, []);
  const rows: { name: string; check: Check; fix: string }[] = [
    { name: "Nightly starter", check: nightlyCheck(team.health.starts), fix: "docs/BACKEND.md, Starting the nightly runs: replace github_actions_token in Vault" },
    { name: "Sign-in cleanup", check: signInCheck(team.health.old_sign_ins), fix: "Check the forget-old-sign-ins job in Supabase's Cron page" },
    { name: "Auth settings", check: auth, fix: "Turn email, phone and anonymous sign-in off in Supabase Auth (#463)" },
    { name: "API", check: apiCheck(team.version, siteVersion), fix: "Check the last API workflow run: it deploys on every push to main" },
  ];
  return (
    <ul className="space-y-2" data-testid="team-health">
      {rows.map((r) => (
        <li key={r.name} className="text-sm" data-state={r.check.state}>
          <p>
            <Dot className={`mr-2 ${CHECK[r.check.state]}`} />
            <strong>{r.name}:</strong> {r.check.text}
            {r.check.at ? `, ${when(r.check.at)}` : ""}
          </p>
          {r.check.state === "bad" && <p className="ml-4.5 text-muted">{r.fix}.</p>}
        </li>
      ))}
    </ul>
  );
}

/** One review in the queue, with its signals and, for a maintainer or owner, the decision buttons (#458). */
function QueueItem({ q, decide }: { q: QueuedReview; decide: (q: QueuedReview, decision: Decision["decision"], reason: string) => Promise<string | null> }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const sig = signals(q);
  const go = async (d: Decision["decision"]) => {
    if (d === "delete" && !sure) return setSure(true);
    setBusy(true);
    setProblem(await decide(q, d, reason.trim()));
    setBusy(false);
    setSure(false);
  };
  const id = `reason-${q.id}`;
  return (
    <li className="rounded border border-line p-3 text-sm" data-testid="queue-item">
      <p className="font-semibold">
        {q.subject} {q.number}, {termLabel(q.term)}
        {q.professor ? `, ${q.professor}` : ""} · {q.status === "hidden" ? "hidden" : "showing"}
      </p>
      <p className="mt-1 whitespace-pre-wrap">{q.comment || "(no comment)"}</p>
      <p className="mt-1 text-muted">
        Waited {span(sig.waitedMs)} · {q.reports} {q.reports === 1 ? "report" : "reports"}, the first {when(q.first_reported)} · Reasons: {q.reasons.join("; ")}
      </p>
      {sig.burst && (
        <p className="mt-1 font-semibold text-down" data-testid="burst">
          All {q.reports} reports came within an hour: check for mass reporting before you hide it.
        </p>
      )}
      <label htmlFor={id} className="mt-2 block font-semibold">
        Reason
      </label>
      <textarea id={id} className="mt-1 w-full rounded border border-line p-2" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={`${BUTTON} border-line`} disabled={busy || !reason.trim()} onClick={() => go("approve")}>
          Approve
        </button>
        <button type="button" className={`${BUTTON} border-line`} disabled={busy || !reason.trim()} onClick={() => go("hide")}>
          Hide
        </button>
        <button type="button" className={`${BUTTON} border-down text-down`} disabled={busy || !reason.trim()} onClick={() => go("delete")}>
          {sure ? "Confirm delete" : "Delete"}
        </button>
        {sure && (
          <button type="button" className={`${BUTTON} border-line`} onClick={() => setSure(false)}>
            Cancel
          </button>
        )}
      </div>
      {sure && <p className="mt-1 text-muted">Deleting can&apos;t be undone, and the student can&apos;t post a review of this course and term again.</p>}
      {problem && (
        <p role="alert" className="mt-1 text-down">
          {problem}
        </p>
      )}
      <p className="mt-1 font-mono text-xs text-muted">{q.id}</p>
    </li>
  );
}

/** The review database: counts, the queue with its signals and decisions, and the last decisions, from GET /v1/team. */
function Reviews({ team, token, owner }: { team: TeamOverview; token: string; owner: boolean }) {
  const r = team.reviews;
  const moderate = canModerate(team.role);
  const [queue, setQueue] = useState(r.queue);
  const [decisions, setDecisions] = useState(r.decisions);
  const [done, setDone] = useState<string | null>(null);
  const waiting = moderate ? queue.length : r.waiting;
  const oldest = queue[0] ? span(signals(queue[0]).waitedMs) : null;
  const decide = async (q: QueuedReview, decision: Decision["decision"], reason: string) => {
    const a = await decideReview(token, q.id, decision, reason);
    if (!a.ok) return a.message;
    setQueue((v) => v.filter((x) => x.id !== q.id));
    setDecisions((v) => [{ subject: q.subject, number: q.number, term: q.term, decision, reason, moderator: team.handle, reports: q.reports, decided_at: new Date().toISOString() }, ...v].slice(0, 50));
    setDone(`${PAST[decision]}: ${q.subject} ${q.number}, ${termLabel(q.term)}.`);
    return null;
  };
  return (
    <div data-testid="team-reviews">
      <p>
        <strong>{r.approved.toLocaleString()}</strong> reviews show, on <strong>{r.courses.toLocaleString()}</strong> courses.{" "}
        <strong>{waiting}</strong> {waiting === 1 ? "review waits" : "reviews wait"} for a check{oldest ? `; the oldest has waited ${oldest}` : ""}.
      </p>
      <p role="status" className="mt-2 font-semibold" data-testid="decided">
        {done}
      </p>
      {!moderate ? (
        <p className="mt-2 text-sm text-muted" data-testid="viewer-note">
          You&apos;re a viewer, so the reviews&apos; text and the decisions aren&apos;t sent to you. Ask the owner for the maintainer role to moderate.
        </p>
      ) : (
        <>
          {queue.length > 0 && (
            <ol className="mt-3 space-y-3" data-testid="team-queue">
              {queue.map((q) => (
                <QueueItem key={q.id} q={q} decide={decide} />
              ))}
            </ol>
          )}
          <h3 className="mt-4 font-semibold">Last decisions</h3>
          {decisions.length ? (
            <ol className="mt-1 space-y-1 text-sm" data-testid="team-decisions">
              {decisions.map((d, i) => (
                <li key={`${d.decided_at}-${i}`}>
                  <strong>{PAST[d.decision]}</strong> {d.subject} {d.number}, {termLabel(d.term)} by {d.moderator}, {when(d.decided_at)} ({d.reports}{" "}
                  {d.reports === 1 ? "report" : "reports"}): {d.reason}
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-1 text-sm">No decisions yet.</p>
          )}
          <p className="mt-3 text-sm text-muted">
            If the page can&apos;t decide, use <code>public.decide_review(id, decision, reason, moderator)</code> in the{" "}
            {owner ? (
              <a className={LINK} href={`${DASHBOARD}/sql/new`}>
                SQL editor
              </a>
            ) : (
              "SQL editor"
            )}{" "}
            (
            <a className={LINK} href={DOC("BACKEND.md")}>
              docs/BACKEND.md
            </a>
            , Moderating reviews).
          </p>
        </>
      )}
    </div>
  );
}

/** One review's syllabus facts: waiting for a check (#529, D162.3) with Approve and Reject, or `shown` with Remove (#563). */
function FactsItem({ f, shown = false, decide }: { f: WaitingFacts; shown?: boolean; decide: (f: WaitingFacts, decision: "approve" | "reject", reason: string) => Promise<string | null> }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const go = async (d: "approve" | "reject") => {
    setBusy(true);
    setProblem(await decide(f, d, reason.trim()));
    setBusy(false);
  };
  const id = `facts-reason-${f.id}`;
  const total = f.syllabus.weights.reduce((t, w) => t + w.pct, 0);
  return (
    <li className="rounded border border-line p-3 text-sm" data-testid={shown ? "facts-shown-item" : "facts-item"}>
      <p className="font-semibold">
        {f.subject} {f.number}, {termLabel(f.term)}
        {f.ta ? ", a teaching assistant" : f.professor ? `, ${f.professor}` : ""} · posted {when(f.posted_at)}
      </p>
      {f.syllabus.weights.length > 0 && (
        <p className="mt-1">
          Grade: {f.syllabus.weights.map(weightLabel).join(", ")} ({total}%)
        </p>
      )}
      {factLines(f.syllabus).map((l) => (
        <p key={l} className="mt-1">
          {l}
        </p>
      ))}
      {f.syllabus.link && (
        <p className="mt-1">
          {shown ? "Link:" : "Link, check it opens without a sign-in:"}{" "}
          <a className={`${LINK} break-all`} href={syllabusHref(f.syllabus.link) ?? "#"} rel="noopener noreferrer nofollow" target="_blank">
            {f.syllabus.link}
          </a>
        </p>
      )}
      <label htmlFor={id} className="mt-2 block font-semibold">
        Reason
      </label>
      <textarea id={id} className="mt-1 w-full rounded border border-line p-2" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="mt-2 flex flex-wrap gap-2">
        {!shown && (
          <button type="button" className={`${BUTTON} border-line`} disabled={busy || !reason.trim()} onClick={() => go("approve")}>
            Approve
          </button>
        )}
        <button type="button" className={`${BUTTON} border-down text-down`} disabled={busy || !reason.trim()} onClick={() => go("reject")}>
          {shown ? "Remove" : "Reject"}
        </button>
      </div>
      {problem && (
        <p role="alert" className="mt-1 text-down">
          {problem}
        </p>
      )}
      <p className="mt-1 font-mono text-xs text-muted">{f.id}</p>
    </li>
  );
}

const MODES: [FactsMode, string][] = [
  ["auto", "Automatic"],
  ["manual", "Manual"],
];

/**
 * Syllabus facts (#529, D162.3): the switch between showing new ones at once and checking each first (#563, D185), the
 * ones waiting (every set with a link does), and the ones showing, to remove. A viewer sees only the setting and how
 * many wait.
 */
function SyllabusFactsCard({ team, token }: { team: TeamOverview; token: string }) {
  const moderate = canModerate(team.role);
  // an API from before #529 sends neither field
  const [list, setList] = useState(team.reviews.facts ?? []);
  const [done, setDone] = useState<string | null>(null);
  const [shown, setShown] = useState(team.reviews.facts_shown ?? []);
  const [mode, setMode] = useState(team.reviews.facts_mode);
  const [busy, setBusy] = useState(false);
  const waiting = moderate ? list.length : (team.reviews.facts_waiting ?? 0);
  const change = async (m: FactsMode) => {
    setBusy(true);
    const a = await setFactsMode(token, m);
    setBusy(false);
    if (a.ok) setMode(a.value.mode);
    setDone(a.ok ? (m === "auto" ? "New syllabus facts now show right away." : "New syllabus facts now wait for a check.") : a.message);
  };
  const decide = async (f: WaitingFacts, decision: "approve" | "reject", reason: string) => {
    const a = await decideFacts(token, f.id, decision, reason);
    if (!a.ok) return a.message;
    const showed = shown.some((x) => x.id === f.id);
    setList((v) => v.filter((x) => x.id !== f.id));
    setShown((v) => [...(decision === "approve" ? [f] : []), ...v.filter((x) => x.id !== f.id)]);
    setDone(`${decision === "approve" ? "Approved" : showed ? "Removed" : "Rejected"}: the syllabus facts on ${f.subject} ${f.number}, ${termLabel(f.term)}.`);
    return null;
  };
  return (
    <div data-testid="team-syllabus">
      {mode && moderate && (
        <div role="group" aria-label="Approve new syllabus facts" className="mb-3 flex flex-wrap items-center gap-2" data-testid="facts-mode">
          <span className="font-semibold">Approve new facts:</span>
          {MODES.map(([m, label]) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              className={`${BUTTON} ${mode === m ? "border-action bg-action text-white" : "border-line"}`}
              disabled={busy}
              onClick={() => mode !== m && change(m)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <p>
        {mode === "auto"
          ? "New facts show right away. One with a link waits for a check."
          : "New facts wait for a check, unless another student's grade split for the same course, term and professor matches within 2 points. One with a link always waits."}
      </p>
      <p className="mt-2">
        <strong>{waiting}</strong> {waiting === 1 ? "set of syllabus facts waits" : "sets of syllabus facts wait"} for a check.
      </p>
      <p role="status" className="mt-2 font-semibold" data-testid="facts-decided">
        {done}
      </p>
      {moderate && list.length > 0 && (
        <ol className="mt-3 space-y-3" data-testid="facts-queue">
          {list.map((f) => (
            <FactsItem key={f.id} f={f} decide={decide} />
          ))}
        </ol>
      )}
      {moderate && shown.length > 0 && (
        <details className="mt-3" data-testid="facts-shown">
          <summary className="cursor-pointer font-semibold">Showing now ({shown.length === 100 ? "the last 100" : shown.length})</summary>
          <ol className="mt-3 space-y-3">
            {shown.map((f) => (
              <FactsItem key={f.id} f={f} shown decide={decide} />
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

type Work = { issues: UrgentIssue[]; pulls: (WaitingPull & { checks: Checks })[]; main: LastRun; refused: boolean; failed: boolean };
const CHECKS: Record<Checks, { label: string; dot: string }> = {
  passed: { label: "checks passed", dot: "bg-up" },
  failed: { label: "checks failed", dot: "bg-down" },
  running: { label: "checks running", dot: "bg-action" },
  none: { label: "no checks", dot: "bg-muted" },
};

/** What waits on someone (#461): urgent issues, pull requests that aren't drafts, and main's last CI run. */
function WorkCard() {
  const [work, setWork] = useState<Work | null>(null);
  useEffect(() => {
    let gone = false;
    const store = tabStore();
    const get = (url: string) => githubJson(url, fetch, store);
    const api = "https://api.github.com/repos";
    (async () => {
      const answers = await Promise.all([
        ...REPOS.flatMap((repo) => URGENT.map(async (label) => ({ repo, label, a: await get(`${api}/${repo}/issues?state=open&per_page=50&labels=${encodeURIComponent(label)}`) }))),
      ]);
      const pullAnswers = await Promise.all(REPOS.map(async (repo) => ({ repo, a: await get(`${api}/${repo}/pulls?state=open&per_page=30&sort=created&direction=asc`) })));
      const mainRun = await get(`${api}/illini-scheduler/illini-scheduler/actions/workflows/ci.yml/runs?branch=main&per_page=1`);
      const all = [...answers.map((x) => x.a), ...pullAnswers.map((x) => x.a), mainRun];
      const pulls = pullAnswers.flatMap((x) => (x.a.ok ? waitingPulls(x.repo, x.a.body) : [])).slice(0, 10);
      const checks = await Promise.all(pulls.map((p) => (p.sha ? get(`${api}/${p.repo}/commits/${p.sha}/check-runs?per_page=50`) : Promise.resolve(null))));
      if (gone) return;
      setWork({
        issues: answers.flatMap((x) => (x.a.ok ? urgentIssues(x.repo, x.label, x.a.body) : [])).sort((a, b) => a.created_at.localeCompare(b.created_at)),
        pulls: pulls.map((p, i) => ({ ...p, checks: checks[i]?.ok ? checksOf(checks[i].body) : "none" })),
        main: mainRun.ok ? lastRun(mainRun.body) : null,
        refused: [...all, ...checks].some((a) => a && !a.ok && a.refused),
        failed: all.some((a) => !a.ok),
      });
    })();
    return () => {
      gone = true;
    };
  }, []);
  if (!work) return <p className="text-sm">Reading GitHub…</p>;
  const age = (iso: string) => span(Date.now() - Date.parse(iso));
  return (
    <div className="space-y-3 text-sm" data-testid="team-work">
      {work.refused ? (
        <p role="alert" className="text-down" data-testid="work-refused">
          GitHub refused some requests: it allows 60 an hour from one address without signing in. Answers are kept for 10 minutes; try again later.
        </p>
      ) : (
        work.failed && <p className="text-down">Some of GitHub&apos;s answers couldn&apos;t be read.</p>
      )}
      <p className="flex items-center gap-2" data-testid="work-main">
        <Dot className={work.main ? RUN[work.main.state].dot : "bg-muted"} />
        <strong>main:</strong>{" "}
        {work.main ? (
          <a className={LINK} href={work.main.url}>
            CI {RUN[work.main.state].label.toLowerCase()}, {when(work.main.at)}
          </a>
        ) : (
          "CI's last run couldn't be read"
        )}
      </p>
      <div>
        <h3 className="font-semibold">Urgent issues</h3>
        {work.issues.length ? (
          <ul className="mt-1 space-y-1" data-testid="work-issues">
            {work.issues.map((i) => (
              <li key={i.url}>
                <a className={LINK} href={i.url}>
                  {i.repo.split("/")[1]}#{i.number} {i.title}
                </a>{" "}
                <span className="text-muted">
                  ({i.priority.replace("priority: ", "")}, open {age(i.created_at)})
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1">No open critical or high priority issues.</p>
        )}
      </div>
      <div>
        <h3 className="font-semibold">Pull requests waiting</h3>
        {work.pulls.length ? (
          <ul className="mt-1 space-y-1" data-testid="work-pulls">
            {work.pulls.map((p) => (
              <li key={p.url} className="flex items-start gap-2">
                <Dot className={`mt-1.5 ${CHECKS[p.checks].dot}`} />
                <span>
                  <a className={LINK} href={p.url}>
                    {p.repo.split("/")[1]}#{p.number} {p.title}
                  </a>{" "}
                  <span className="text-muted">
                    ({CHECKS[p.checks].label}, open {age(p.created_at)})
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1">No open pull requests waiting.</p>
        )}
      </div>
    </div>
  );
}

/** Only the owner gets these (#460): the Supabase dashboard is for the project account. */
const SUPABASE_LINKS: { href: string; label: string }[] = [
  { href: DASHBOARD, label: "Supabase project" },
  { href: `${DASHBOARD}/functions`, label: "Edge Function logs" },
  { href: `${DASHBOARD}/editor`, label: "Table editor" },
  { href: `${DASHBOARD}/auth/users`, label: "Sign-ins (Auth users)" },
];
const LINKS: { href: string; label: string }[] = [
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
export default function TeamDashboard({ status, meta, siteVersion }: { status: Status | null; meta: Meta | null; siteVersion: string }) {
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

  const owner = team.value.role === "owner";
  const links = owner ? [...SUPABASE_LINKS, ...LINKS] : LINKS;
  return (
    <div className="space-y-6" data-testid="team-dashboard">
      <p className="text-sm text-muted" data-testid="team-who">
        Signed in as {team.value.email} ({team.value.handle}, {team.value.role}). API version {team.value.version} at <code className="break-all">{API_URL}</code>.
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
        <Reviews team={team.value} token={token!} owner={owner} />
      </section>
      <section className={CARD}>
        <h2 className={H2}>Syllabus facts</h2>
        <SyllabusFactsCard team={team.value} token={token!} />
      </section>
      <section className={CARD}>
        <h2 className={H2}>Health</h2>
        <Health team={team.value} siteVersion={siteVersion} />
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className={CARD}>
          <h2 className={H2}>Workflows</h2>
          <Workflows />
        </section>
        <section className={CARD}>
          <h2 className={H2}>Work</h2>
          <WorkCard />
        </section>
      </div>
      <section className={CARD}>
        <h2 className={H2}>Links</h2>
        <ul className="mt-1 grid gap-1 sm:grid-cols-2">
          {links.map((l) => (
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
