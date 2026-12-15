"use client";
import { useEffect, useState } from "react";
import { type Degree, type GroupResult, type GroupStatus, type HoursSoFar, planLinks, trackSlug } from "@/lib/degree";
import { fmtDate, ILLINOIS_HOSTS } from "@/lib/format";
import { type MyState, setTrack } from "@/lib/mycourses";
import type { FinishAt } from "@/lib/plan";
import type { ScorePriors } from "@/lib/score";
import { useWeights } from "@/lib/weights";
import CopyButton from "../CopyButton";
import { NextCourses } from "../Prereq";
import WeightsControl from "../WeightsControl";
import DataLink from "../ui/DataLink";
import Icon from "../ui/Icon";
import Info from "../ui/Info";
import { Requirement } from "./Requirement";
import { examKinds, isFinished } from "./shared";

export function ShareLink() {
  const [href, setHref] = useState("");
  useEffect(() => {
    const update = () => setHref(window.location.href);
    update();
    const t = setInterval(update, 500);
    return () => clearInterval(t);
  }, []);
  return (
    <p className="flex flex-wrap items-center gap-1">
      <CopyButton text={href} label="Copy share link" className="!px-3 !leading-9" />
      <Info label="About sharing">
        The link carries your program, your course list and any AP scores you added, so an advisor or a friend sees the same checklist. Nothing is saved on a
        server.
      </Info>
    </p>
  );
}

export function Checklist({
  deg,
  results,
  st,
  update,
  taken,
  meta,
  weights,
  hours,
  apHours,
  tickPrefix,
  finish,
  second = false,
  geneds = false,
}: {
  deg: Degree;
  results: GroupResult[];
  st: MyState;
  update: (s: MyState) => void;
  taken: Set<string>;
  meta: { next_term: string; score_priors: ScorePriors | null };
  weights: ReturnType<typeof useWeights>;
  hours: HoursSoFar | null;
  apHours: number;
  tickPrefix: string; // "" for the major, minorTick(id) for a minor
  finish: Map<string, FinishAt> | null; // the term the four-year plan finishes each requirement in
  second?: boolean; // the second major: its own header and progress, without the weights box that the first major's checklist already has
  geneds?: boolean; // list the gen-ed requirements here; they're otherwise left to the one GenedSection after every program
}) {
  const minor = deg.type === "minor" || deg.type === "certificate";
  const kind = deg.type === "certificate" ? "certificate" : "minor";
  const counts = (s: GroupStatus) => results.filter((r) => r.status === s).length;
  const total = results.length;
  const listed = geneds ? results : results.filter((r) => r.group.kind !== "gened");
  const sections = [...new Set(listed.map((r) => r.group.section || "Requirements"))];
  const plan = planLinks(deg);
  return (
    <div>
      <header className="border-b border-line pb-5">
        <p className="text-muted">
          {deg.college}, {deg.catalog_year} catalog{" "}
          <DataLink href={deg.source} hosts={ILLINOIS_HOSTS} className="inline-flex items-center gap-1 font-semibold text-action underline" target="_blank" rel="noopener noreferrer">
            {deg.type === "certificate" ? "Program page" : "Catalog page"}
            <Icon name="external" />
          </DataLink>
          {plan.sequence && (
            <>
              {" · "}
              <DataLink href={plan.sequence.url} hosts={ILLINOIS_HOSTS} className="inline-flex items-center gap-1 font-semibold text-action underline" target="_blank" rel="noopener noreferrer" data-testid="sample-sequence-link">
                Sample sequence
                <Icon name="external" />
              </DataLink>
            </>
          )}
          {plan.map && (
            <>
              {" · "}
              <DataLink href={plan.map.url} hosts={ILLINOIS_HOSTS} title={plan.map.label} className="inline-flex items-center gap-1 font-semibold text-action underline" target="_blank" rel="noopener noreferrer" data-testid="course-map-link">
                Course map
                <Icon name="external" />
              </DataLink>
            </>
          )}
          <span className="block text-sm">
            Read {fmtDate(deg.read_on)}.{" "}
            {minor ? (deg.total_hours ? `At least ${deg.total_hours} hours for the ${kind}.` : "") : `Minimum ${deg.total_hours ?? "–"} hours to graduate.`}
          </span>
          {hours && (hours.done > 0 || hours.inProgress > 0) && (
            <span className="block text-sm" data-testid="hours-so-far">
              <span className="font-semibold text-ink tnum">{hours.done}</span> hours in My courses
              {apHours > 0 && (
                <>
                  {" "}
                  ({apHours} from {examKinds(st)} credit)
                </>
              )}
              {hours.inProgress > 0 && <>, {hours.inProgress} more in progress</>}.{hours.variable && " Variable-credit courses count at their minimum."}
              {hours.unknown.length > 0 && <> Not counted (hours unknown): {hours.unknown.join(", ")}.</>}
            </span>
          )}
        </p>
        <h3 className="mt-2 font-display text-xl font-bold text-heading">
          {(minor || second) && <span className="mr-2 align-middle text-sm font-semibold tracking-wide text-muted uppercase">{second ? "second major" : kind} </span>}
          {deg.program}
        </h3>
        {deg.tracks?.length ? (
          <label className="mt-3 block max-w-md" data-testid="track-picker">
            <span className="font-semibold text-heading">Track</span>
            <select
              className="mt-1 w-full rounded border border-line bg-white px-2 py-1.5"
              value={deg.track ? trackSlug(deg.track) : ""}
              onChange={(e) => update({ ...st, tracks: setTrack(st.tracks, deg.id, e.target.value) })}
            >
              <option value="">Pick a track</option>
              {deg.tracks.map((t) => (
                <option key={t} value={trackSlug(t)}>
                  {t}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-sm text-muted">
              {deg.track
                ? `Only the ${deg.track} is shown; the other ${deg.tracks.length - 1} stay in this list if you switch.`
                : `This ${minor ? kind : "program"} has ${deg.tracks.length} tracks. Pick one to see its requirements.`}
            </span>
          </label>
        ) : null}
        <p className="mt-3 text-lg" data-testid={minor ? "minor-progress" : second ? "major2-progress" : "degree-progress"}>
          <span className="font-semibold text-heading tnum">
            {counts("done")} of {total}
          </span>{" "}
          requirements done
          {counts("in_progress") ? <>, {counts("in_progress")} in progress</> : null}
          {counts("partial") ? <>, {counts("partial")} partly done</> : null}.
        </p>
        <div className="mt-2 flex h-3 w-full overflow-hidden rounded bg-panel" role="img" aria-label={`${counts("done")} of ${total} requirements done, ${counts("in_progress")} in progress, ${counts("partial")} partly done`}>
          <div className="bg-heading" style={{ width: `${(100 * counts("done")) / total}%` }} />
          <div className="bg-heading/45" style={{ width: `${(100 * counts("in_progress")) / total}%` }} />
          <div className="bg-heading/15" style={{ width: `${(100 * counts("partial")) / total}%` }} />
        </div>
        {deg.unknown.length > 0 && <p className="mt-2 text-sm text-muted">Not in this site&apos;s course data, so not shown as options: {deg.unknown.join(", ")}.</p>}
        {meta.score_priors && !minor && !second && <WeightsControl className="mt-4" />}
        {!minor && <NextCourses results={results} deg={deg} taken={taken} nextTerm={meta.next_term} priors={meta.score_priors} weights={weights} />}
      </header>

      {sections.map((sec) => (
        <section key={sec} className="mt-8" aria-labelledby={`sec-${deg.id}-${sec}`}>
          <h4 id={`sec-${deg.id}-${sec}`} className="font-display text-lg font-bold text-heading">
            {sec}
          </h4>
          <ul className="mt-2" data-testid="requirements">
            {listed
              .filter((r) => (r.group.section || "Requirements") === sec)
              // what's left first, in catalog order; finished requirements follow as one line each (#243)
              .sort((a, b) => Number(isFinished(a)) - Number(isFinished(b)))
              .map((r) => (
                <Requirement key={r.group.id} r={r} results={results} deg={deg} st={st} update={update} taken={taken} meta={meta} weights={weights} tickPrefix={tickPrefix} finishAt={finish?.get(r.group.id)} />
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The gen-ed requirements, once for every program the student has: each is the same for all of them. */
export function GenedSection(props: Omit<Parameters<typeof Checklist>[0], "second" | "geneds" | "hours" | "apHours" | "finish"> & { finish: Map<string, FinishAt> | null }) {
  const { deg, results, st, update, taken, meta, weights, tickPrefix, finish } = props;
  const list = results.filter((r) => r.group.kind === "gened");
  if (!list.length) return null;
  return (
    <section aria-labelledby="sec-gened" className="min-w-0 border-t-4 border-heading pt-6" data-testid="gened-checklist">
      <h3 id="sec-gened" className="font-display text-xl font-bold text-heading">
        General education
      </h3>
      <p className="mt-1 text-sm text-muted">Every student needs these, so they are listed once, whatever majors and minors you pick.</p>
      <ul className="mt-2" data-testid="requirements">
        {list
          .sort((a, b) => Number(isFinished(a)) - Number(isFinished(b)))
          .map((r) => (
            <Requirement key={r.group.id} r={r} results={results} deg={deg} st={st} update={update} taken={taken} meta={meta} weights={weights} tickPrefix={tickPrefix} finishAt={finish?.get(r.group.id)} />
          ))}
      </ul>
    </section>
  );
}
