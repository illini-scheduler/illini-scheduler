"use client";
import Link from "next/link";
import { useContext, useMemo, useState } from "react";
import { alsoCounts, type Degree, type DegreeCourse, type GroupResult, needText, options, rankCourse, type Ranked, rankTeachers } from "@/lib/degree";
import { courseHref, fmtGpa, fmtInt, termLabel } from "@/lib/format";
import { type MyState, STATUS_LABEL } from "@/lib/mycourses";
import { COURSE_DRAG, type FinishAt, planTerms } from "@/lib/plan";
import type { ScorePriors } from "@/lib/score";
import { useWeights } from "@/lib/weights";
import AddToCart from "../AddToCart";
import { OfferingPatterns, PlanPicker } from "../AddToPlan";
import { PrereqLine } from "../Prereq";
import ScoreBreakdown from "../course/ScoreBreakdown";
import { Badge } from "../ui/Badge";
import CourseRow, { CourseRowHeader } from "../ui/CourseRow";
import Expandable from "../ui/Expandable";
import Icon from "../ui/Icon";
import Info from "../ui/Info";
import { COLS, examCreditLabel, isFinished, SHOW, StatusBadge, STEP } from "./shared";

export function Requirement({
  r,
  results,
  deg,
  st,
  update,
  taken,
  meta,
  weights,
  tickPrefix,
  finishAt,
}: {
  r: GroupResult;
  results: GroupResult[];
  deg: Degree;
  st: MyState;
  update: (s: MyState) => void;
  taken: Set<string>;
  meta: { next_term: string; score_priors: ScorePriors | null };
  weights: ReturnType<typeof useWeights>;
  tickPrefix: string;
  finishAt?: FinishAt;
}) {
  const g = r.group;
  // course options can be dragged into the four-year plan once it has terms (#115)
  const plannable = planTerms(st.plan, meta.next_term).length > 0;
  const tick = tickPrefix + g.id;
  const finished = isFinished(r);
  const [showAll, setShowAll] = useState(false);
  const ranked = useMemo(() => {
    if (finished || g.rule === "manual") return [];
    return options(r, deg, taken)
      .filter((c) => deg.courses[c]?.page)
      .map((c) => rankCourse(c, deg.courses[c], meta.score_priors, weights))
      .sort((a, b) => (b.score?.score ?? -1) - (a.score?.score ?? -1) || (b.course.gpa ?? 0) - (a.course.gpa ?? 0));
  }, [finished, g.rule, r, deg, taken, meta.score_priors, weights]);
  const hidden = finished || g.rule === "manual" ? 0 : options(r, deg, taken).length - ranked.length;
  const shown = showAll ? ranked : ranked.slice(0, SHOW);
  const info = (
    <Info label={`Catalog notes for ${g.name}`}>
      {g.notes.length ? g.notes.map((n, i) => <span key={i} className="mb-1 block">{n}</span>) : <span className="block">From the catalog page.</span>}
      <span className="mt-1 block">Source: {g.source ?? deg.source}</span>
    </Info>
  );
  const head = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <StatusBadge status={r.status} />
      <span className="text-lg font-semibold text-heading">{g.name}</span>
      {info}
      <span className="text-muted">{needText(r)}</span>
      {!finished && finishAt !== undefined && finishAt !== "now" && (
        <span className={`rounded px-1.5 text-sm font-semibold ${finishAt ? "bg-action-tint text-heading" : "bg-panel text-muted"}`} data-testid="finish-term">
          {finishAt ? `Finished in ${termLabel(finishAt)} in your plan` : "Not finished in your plan"}
        </span>
      )}
    </div>
  );
  return (
    <li className={`border-b border-line ${finished ? "py-2" : "py-4"}`} data-status={r.status} data-group={g.id}>
      {finished ? (
        <Expandable summary={<span className="sr-only">Show what counts for {g.name}</span>} buttonClassName="float-right" className="">
          <UsedList r={r} />
        </Expandable>
      ) : null}
      {head}
      {g.rule === "manual" && !finished && (
        <div className="mt-2 max-w-3xl space-y-1" data-testid="catalog-words">
          {g.notes.map((n, i) => (
            <p key={i}>{n}</p>
          ))}
          {g.items.length > 0 && <ListedCourses items={g.items} deg={deg} taken={taken} />}
        </div>
      )}
      {g.rule === "manual" && g.id !== "track" ? (
        <label className="mt-2 flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-1 size-4 accent-action"
            checked={st.ticked.includes(tick)}
            onChange={(e) => update({ ...st, ticked: e.target.checked ? [...st.ticked, tick] : st.ticked.filter((x) => x !== tick) })}
          />
          <span>I&apos;ve met this requirement</span>
        </label>
      ) : null}
      {!finished && r.used.length > 0 && <UsedList r={r} />}
      {!finished && r.hoursCaveat && <p className="mt-1 text-sm text-muted">A variable-credit course is counted at its minimum hours; check your transcript.</p>}
      {r.blocked.length > 0 && !finished && (
        <ul className="mt-2 space-y-1 text-sm">
          {r.blocked.map((b) => {
            const other = deg.groups.find((x) => x.id === b.other)!;
            return (
              <li key={b.code + b.other} className="flex items-start gap-1.5">
                <Icon name="info" className="mt-0.5 text-muted" />
                <span>
                  <span className="font-semibold">{b.code}</span> already counts for {other.name}.{" "}
                  {b.verdict.allow === "unclear" ? "The catalog doesn't say whether it can count here too, so it isn't counted twice. Ask your advisor." : `It can't count here too: "${b.verdict.why}"`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {!finished && g.rule !== "manual" && (
        <div className="mt-3">
          {ranked.length ? (
            <>
              <div className="rounded border border-line" role="table" aria-label={`Courses for ${g.name}`} data-testid="options-table">
                <CourseRowHeader
                  cols={COLS}
                  table
                  labels={{
                    score: (
                      <span className="inline-flex items-center justify-end">
                        Score
                        <Info label="About the score">
                          Best pick score of the course with the {termLabel(meta.next_term)} professor shown (the best one first; the arrows go through the
                          others): course GPA, that professor&apos;s GPA difference, RMP and open seats, small samples pulled toward an average. Open a
                          score&apos;s (i) for its parts.
                        </Info>
                      </span>
                    ),
                    gpa: (
                      <span className="inline-flex items-center justify-end">
                        GPA
                        <Info label="About the GPA">
                          The professor shown: their average GPA in this course over the recent terms. When they have no grade history, the course&apos;s recent
                          average.
                        </Info>
                      </span>
                    ),
                    best: "Professor",
                    rmp: "RMP",
                    next: "Open lectures",
                  }}
                />
                <ul role="rowgroup">
                  {shown.map((x) => (
                    <OptionRow key={x.code} x={x} r={r} results={results} deg={deg} taken={taken} nextTerm={meta.next_term} plannable={plannable} priors={meta.score_priors} weights={weights} st={st} update={update} />
                  ))}
                </ul>
              </div>
              {ranked.length > SHOW && (
                <button type="button" className="mt-2 font-semibold text-action hover:underline" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
                  {showAll ? "Show fewer" : `Show all ${ranked.length} options`}
                </button>
              )}
              {hidden > 0 && <p className="mt-1 text-sm text-muted">{hidden} more listed in the catalog but not offered recently.</p>}
            </>
          ) : (
            <p className="text-muted">No options offered recently; see the catalog page.</p>
          )}
        </div>
      )}
    </li>
  );
}

function UsedList({ r }: { r: GroupResult }) {
  if (!r.used.length) return <p className="mt-1 text-sm text-muted">{r.group.rule === "manual" ? "Marked as done." : ""}</p>;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-1.5">
      <span className="text-sm text-muted">Counted:</span>
      {r.used.map((u) => (
        <Badge key={u.code} icon={u.status === "in_progress" ? "calendar" : u.ap ? "award" : "check"} title={u.ap ?? STATUS_LABEL[u.status]}>
          {u.code}
          {u.status !== "done" ? <span className="text-muted">, {u.ap ? examCreditLabel(u.ap) : u.status === "credit" ? "credit" : "in progress"}</span> : null}
        </Badge>
      ))}
    </p>
  );
}

function OptionRow({
  x,
  r,
  results,
  deg,
  taken,
  nextTerm,
  plannable,
  priors,
  weights,
  st,
  update,
}: {
  x: Ranked<DegreeCourse>;
  r: GroupResult;
  results: GroupResult[];
  deg: Degree;
  taken: Set<string>;
  nextTerm: string;
  plannable: boolean;
  priors: ScorePriors | null;
  weights: ReturnType<typeof useWeights>;
  st: MyState;
  update: (s: MyState) => void;
}) {
  const [s, n] = x.code.split(" ");
  const c = x.course;
  const patterns = useContext(OfferingPatterns);
  const marks = alsoCounts(x.code, r.group, results, deg);
  const unclear = marks.filter((m) => m.verdict.allow === "unclear");
  const no = marks.filter((m) => m.verdict.allow === false);
  // every next-term professor, best first: the arrows step through them and the row's numbers follow
  const teachers = useMemo(() => rankTeachers(x.code, c, priors, weights), [x.code, c, priors, weights]);
  const [picked, setPicked] = useState<string | null>(null);
  const at = Math.max(0, teachers.findIndex((t) => t.best?.k === picked));
  const pick = teachers[at] ?? null;
  const prof = pick?.best ?? null;
  const score = pick?.score ?? x.score;
  const step = (by: number) => setPicked(teachers[(at + by + teachers.length) % teachers.length].best!.k);
  const theirGpa = prof?.g != null;
  return (
    <CourseRow
      subject={s}
      number={n}
      title={c.t}
      cols={COLS}
      table
      data-code={x.code}
      {...(plannable && {
        draggable: true,
        style: { cursor: "grab" },
        onDragStart: (e: React.DragEvent) => {
          e.dataTransfer.setData(COURSE_DRAG, x.code);
          e.dataTransfer.setData("text/plain", x.code);
          e.dataTransfer.effectAllowed = "copyMove";
        },
      })}
      note={
        unclear.length || no.length || c.pre?.trim() ? (
          <span className="block space-y-0.5">
            {unclear.length > 0 && <span className="block">Also matches {unclear.map((m) => m.group.name).join(", ")}; the catalog doesn&apos;t say it can count for both.</span>}
            {no.length > 0 && <span className="block">Matches {no.map((m) => m.group.name).join(", ")} too, but can count for only one.</span>}
            <PrereqLine text={c.pre} taken={taken} />
          </span>
        ) : undefined
      }
      slots={{
        score: {
          label: "Score",
          value:
            score && score.score !== null ? (
              <span className="inline-flex items-center">
                <span className="tnum text-lg font-semibold text-heading">{score.score}</span>
                <Info label={`How ${x.code}'s score is worked out${prof ? ` with ${prof.name}` : ""}`}>
                  <ScoreBreakdown result={score} />
                </Info>
              </span>
            ) : undefined,
        },
        gpa: {
          label: "GPA",
          value: theirGpa ? (
            <span className="tnum font-semibold">{fmtGpa(prof!.g!)}</span>
          ) : c.gpa != null ? (
            <span className="tnum font-semibold">{fmtGpa(c.gpa)}</span>
          ) : (
            <span className="text-muted">No data</span>
          ),
          sub: theirGpa ? `${fmtInt(prof!.dn)} students` : c.gpa != null ? `${fmtInt(c.gn ?? 0)} students` : undefined,
        },
        best: {
          label: "Professor",
          value: prof ? <span className="font-semibold">{prof.name}</span> : undefined,
          sub: prof ? (
            <>
              <span className="block">{prof.d !== null ? `${prof.d >= 0 ? "+" : "−"}${Math.abs(prof.d).toFixed(2)} vs course` : "No grade history"}</span>
              {teachers.length > 1 && (
                <span className="mt-1 flex items-center gap-1.5" role="group" aria-label={`${x.code} professors`} data-testid="prof-stepper">
                  <button type="button" className={STEP} aria-label={`Previous professor for ${x.code}`} onClick={() => step(-1)}>
                    <Icon name="chevronRight" className="rotate-180" />
                  </button>
                  <span aria-live="polite">
                    {at + 1} of {teachers.length}
                    <span className="sr-only">: {prof.name}</span>
                  </span>
                  <button type="button" className={STEP} aria-label={`Next professor for ${x.code}`} onClick={() => step(1)}>
                    <Icon name="chevronRight" />
                  </button>
                </span>
              )}
            </>
          ) : undefined,
        },
        rmp: { label: "RMP", value: prof?.rmp && prof.rmp[0] !== null ? <span className="tnum">{prof.rmp[0].toFixed(1)}</span> : undefined, sub: prof?.rmp ? `${prof.rmp[3]} ratings` : undefined },
        next: {
          label: "Open lectures",
          value: !c.nx ? (
            <span className="text-muted">Not offered</span>
          ) : prof?.open ? (
            <span className="tnum">
              {prof.open[0]} of {prof.open[1]}
            </span>
          ) : (
            <span className="tnum">{c.known ? `${c.nOpen ?? 0} of ${c.nSec}` : `${c.nSec} listed`}</span>
          ),
          sub: prof?.open ? (
            <>
              <span className="block">theirs</span>
              <span className="block">{termLabel(nextTerm)}</span>
            </>
          ) : (
            termLabel(nextTerm)
          ),
        },
      }}
      action={
        <span className="flex flex-col items-start gap-1">
          {c.nx ? <AddToCart subject={s} number={n} small /> : null}
          <PlanPicker code={x.code} plan={st.plan} nextTerm={nextTerm} done={taken.has(x.code)} onPlace={(plan) => update({ ...st, plan })} pattern={patterns.get(x.code)} compact />
        </span>
      }
    />
  );
}

/** The courses the catalog lists under a requirement it states in words (shown as links; nothing is counted). */
function ListedCourses({ items, deg, taken }: { items: string[][][]; deg: Degree; taken: Set<string> }) {
  const [all, setAll] = useState(false);
  const codes = [...new Set(items.flat(2))];
  const shown = all ? codes : codes.slice(0, 24);
  return (
    <div>
      <p className="text-sm text-muted">Courses the catalog lists here ({codes.length}):</p>
      <ul className="mt-1 flex flex-wrap gap-1.5">
        {shown.map((c) => {
          const [s, n] = c.split(" ");
          const page = deg.courses[c]?.page;
          return (
            <li key={c}>
              {page ? (
                <Link href={courseHref(s, n)} className={`inline-flex rounded border px-1.5 text-sm leading-6 ${taken.has(c) ? "border-heading bg-heading text-white" : "border-line bg-white text-action hover:underline"}`} title={deg.courses[c]?.t}>
                  {c}
                </Link>
              ) : (
                <span className="inline-flex rounded border border-line px-1.5 text-sm leading-6 text-muted" title="Not offered in the terms this site loads">
                  {c}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {codes.length > 24 && (
        <button type="button" className="mt-1 text-sm font-semibold text-action hover:underline" onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? "Show fewer" : `Show all ${codes.length}`}
        </button>
      )}
    </div>
  );
}
