"use client";
import { useMemo, useState } from "react";
import type { Course, ExamProfile, Section } from "@/lib/types";
import { cisUrl, daysStr, fmtGpa, fmtInt, fmtPct, fmtTime, rmpSearchUrl, termLabel, termRange, treLabel } from "@/lib/format";
import { NO_FILTER, profSummary, sortFilterReviews, type PublicReview } from "@/lib/reviews";
import { syllabusSummary } from "@/lib/syllabus";
import SyllabusFacts from "./SyllabusFacts";
import { TagChips } from "../ReviewFilters";
import { PublicCard } from "../ReviewsHome";
import { profDomId, type ProfEntry } from "@/lib/sections";
import type { Scored } from "@/lib/rank";
import Link from "next/link";
import CopyButton from "../CopyButton";
import GradeBar from "../GradeBar";
import { Badge, Delta } from "../ui/Badge";
import Icon from "../ui/Icon";
import Info from "../ui/Info";
import ScoreBreakdown from "./ScoreBreakdown";

/** `reviews`: the course's public reviews, read once by the page: undefined while loading, null when they can't be read. */
type Ctx = { course: Course; term: string | null; reviews: PublicReview[] | null | undefined };

function gpaSource(course: Course, p: ProfEntry): string {
  const g = p.ins.gpa!;
  return `UIUC GPA dataset: ${course.subject} ${course.number} with this professor, ${termRange(g.first_term, g.last_term)}, ${fmtInt(g.students)} graded students over ${g.n_terms} term${g.n_terms === 1 ? "" : "s"}. Recent (last 8 fall/spring terms): ${fmtGpa(g.recent)}.`;
}

const TH = "px-2 py-2 text-right align-bottom font-normal whitespace-nowrap";
const TD = "px-2 py-3 text-right align-middle";

/** Professors as a table (one `tbody` per professor: its row, then its details row), every column right-aligned. Wider
 * than a phone, it scrolls sideways inside its own box, never the page. */
export function ProfessorTable({ label, term, testId, children }: { label: string; term: string | null; testId?: string; children: React.ReactNode }) {
  return (
    // w-0 min-w-full: the box takes the column's width and never widens the page; the table scrolls inside it
    <div className="relative w-0 min-w-full overflow-x-auto" role="region" aria-label={label} tabIndex={0}>
      <table className="w-full min-w-[50rem] border-collapse text-right" data-testid={testId}>
        <caption className="sr-only">{label}. Open a professor for their sections, grades and reviews.</caption>
        <thead>
          <tr className="border-b border-line text-sm text-muted">
            <th scope="col" className={TH}>
              Professor
            </th>
            <th scope="col" className={TH}>
              Score
            </th>
            <th scope="col" className={TH}>
              GPA here
            </th>
            <th scope="col" className={TH}>
              vs course
            </th>
            <th scope="col" className={TH}>
              Grades
            </th>
            <th scope="col" className={TH}>
              <span className="inline-flex items-center">
                Quality
                <Info label="About quality and difficulty">
                  Averages of the reviews students posted on this site for this professor in this course, from 1 to 5. A few reviews can be far from typical.
                </Info>
              </span>
            </th>
            <th scope="col" className={TH}>
              Difficulty
            </th>
            <th scope="col" className={TH}>
              {term ? termLabel(term) : "Last taught"}
            </th>
            <th scope="col" className={`${TH} w-9`}>
              <span className="sr-only">Details</span>
            </th>
          </tr>
        </thead>
        {children}
      </table>
    </div>
  );
}

function TermLoad({ p, term }: { p: ProfEntry; term: string | null }) {
  if (!term || !p.sections.length) return <span className="text-muted">{p.ins.gpa ? `Last taught ${termLabel(p.ins.gpa.last_term)}` : "–"}</span>;
  const n = p.lectures || p.sections.length;
  const kind = p.lectures ? "lecture" : "section";
  return (
    <span className="block leading-tight">
      <span className="tnum">
        {n} {kind}
        {n === 1 ? "" : "s"}
      </span>
    </span>
  );
}

export function ProfessorRow({ p, ctx, open, onToggle, rank }: { p: Scored; ctx: Ctx; open: boolean; onToggle: () => void; rank?: number }) {
  const { course } = ctx;
  const g = p.ins.gpa;
  const sum = useMemo(() => profSummary(ctx.reviews ?? [], p.key), [ctx.reviews, p.key]);
  const panelId = `${profDomId(p.key)}-panel`;
  const none = <span className="text-muted">–</span>;
  return (
    <tbody id={profDomId(p.key)} className="scroll-mt-28 border-b border-line" data-testid="prof-row">
      <tr
        className={`cursor-pointer ${open ? "bg-panel" : "hover:bg-panel/60"}`}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button, a, [role=tooltip]")) return;
          onToggle();
        }}
      >
        <th scope="row" className={`${TD} font-normal`}>
          <button type="button" className="text-right text-lg font-semibold text-heading hover:underline" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
            {p.ins.name}
          </button>
          <span className="mt-1 flex flex-wrap items-center justify-end gap-1.5">
            {p.ins.tre.length > 0 && (
              <Badge icon="award" title={`Teaching awards from student ratings: ${p.ins.tre.map(treLabel).join("; ")}`}>
                Teaching award ×{p.ins.tre.length}
              </Badge>
            )}
            {g?.limited && <Badge title="Fewer than 60 graded students with this professor in this course">Limited data</Badge>}
            {!g && <Badge title="No grades on record for this professor in this course yet">No grade history</Badge>}
          </span>
        </th>
        <td className={TD}>
          {p.score.score !== null ? (
            <Info
              className="justify-end text-sm"
              label={`${rank === 0 ? "Best pick " : "Score "}${p.score.score}: how ${p.ins.name}'s score is worked out`}
              trigger={
                <span className={`tnum rounded px-1.5 font-semibold leading-6 whitespace-nowrap ${rank === 0 ? "bg-navy text-white" : "bg-action-tint text-heading"}`}>
                  {rank === 0 ? "Best pick " : ""}
                  {p.score.score}
                </span>
              }
            >
              <ScoreBreakdown result={p.score} />
            </Info>
          ) : (
            none
          )}
        </td>
        <td className={TD}>
          {g ? (
            <span className="inline-flex items-center justify-end">
              <span className="tnum text-lg font-semibold text-heading">{fmtGpa(g.avg)}</span>
              <Info label={`Source for ${p.ins.name}'s GPA`}>{gpaSource(course, p)}</Info>
            </span>
          ) : (
            none
          )}
        </td>
        <td className={TD}>
          {g ? (
            <span className="inline-flex items-center justify-end">
              <Delta value={g.delta} />
              <Info label="What vs course means">
                {p.ins.name}&apos;s GPA minus the {course.subject} {course.number} average in the same terms they taught (grade disparity), so
                grading trends over the years don&apos;t count against anyone. Green is higher, red is lower.
              </Info>
            </span>
          ) : (
            none
          )}
        </td>
        <td className={`${TD} w-32`}>{g ? <GradeBar pct={g.pct} source={gpaSource(course, p)} compact /> : none}</td>
        <td className={TD}>
          {sum ? (
            <span className="block leading-tight">
              <span className="tnum text-lg font-semibold text-heading">{sum.quality?.toFixed(1) ?? "–"}</span>
              <span className="block text-sm text-muted tnum">
                {sum.reviews} review{sum.reviews === 1 ? "" : "s"}
              </span>
            </span>
          ) : (
            none
          )}
        </td>
        <td className={TD}>{sum ? <span className="tnum">{sum.difficulty.toFixed(1)}</span> : none}</td>
        <td className={TD}>
          <TermLoad p={p} term={ctx.term} />
        </td>
        <td className={`${TD} w-9`}>
          <button type="button" className="inline-flex size-7 items-center justify-center rounded text-action" aria-label={`${open ? "Hide" : "Show"} details for ${p.ins.name}`} aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
            <Icon name="chevronDown" className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
          </button>
        </td>
      </tr>
      <tr id={panelId} hidden={!open} className="bg-panel">
        <td colSpan={9} className="px-2 pb-5 text-left">
          {/* on a phone the table scrolls sideways: the details stay in view, as wide as the screen */}
          <div className="sticky left-2 w-[calc(100vw-3rem)] md:static md:w-auto">{open && <ProfessorPanel p={p} ctx={ctx} />}</div>
        </td>
      </tr>
    </tbody>
  );
}

function SectionMini({ s, course, term }: { s: Section; course: Course; term: string }) {
  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <CopyButton text={s.crn} label={s.crn} />
        <span className="min-w-0 flex-1">
          <span className="font-semibold">{s.code}</span> <span className="text-sm text-muted">{s.type_name || s.type}</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <a className="inline-flex items-center gap-1 text-sm text-action underline" href={cisUrl(term, course.subject, course.number, s.crn)} target="_blank" rel="noopener noreferrer">
            Seats in Course Explorer
            <Icon name="external" />
          </a>
        </span>
      </div>
      <div className="mt-1 tnum">
        {s.meetings.length
          ? s.meetings.map((m, i) => (
              <span key={i} className="block">
                {m.s === null ? "Online or arranged" : `${daysStr(m.d)} ${fmtTime(m.s)}–${fmtTime(m.e)}`}
                {m.b ? <span className="text-muted">, {`${m.r} ${m.b}`.trim()}</span> : null}
              </span>
            ))
          : <span className="text-muted">No meeting listed</span>}
      </div>
    </li>
  );
}

const EXAM_LABELS: Record<string, string> = {
  n_midterms: "Midterms",
  has_final: "Final exam",
  exam_mode: "Exam format",
  curve: "Curve",
  attendance_required: "Attendance required",
  homework_platform: "Homework platform",
  group_projects: "Group projects",
  textbook_required: "Textbook required",
};

/** The known facts, without any quoted from Rate My Professors, which exports built before #281 still hold. */
const examFacts = (profile: ExamProfile) =>
  Object.entries(profile).filter(([, v]) => v.value !== "unknown" && !v.evidence.some((e) => e.source.startsWith("RMP ")));

export function ExamList({ profile }: { profile: ExamProfile }) {
  const known = examFacts(profile);
  if (!known.length) return null;
  return (
    <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
      {known.map(([k, v]) => (
        <div key={k} className="flex items-center justify-between gap-2 border-b border-line py-1">
          <dt className="text-muted">{EXAM_LABELS[k] ?? k}</dt>
          <dd className="inline-flex items-center font-semibold">
            {Array.isArray(v.value) ? v.value.join(", ") : String(v.value)}
            <Info label={`Evidence for ${EXAM_LABELS[k] ?? k}`}>
              {v.agree} of {v.total} source{v.total === 1 ? "" : "s"} agree.{" "}
              {v.evidence.map((e, i) => (
                <span key={i} className="mt-1 block">
                  {e.source}: &ldquo;{e.quote}&rdquo;
                </span>
              ))}
            </Info>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** How many of a professor's reviews their row shows before "Show more". */
const REVIEWS_SHOWN = 2;

/** Students' reviews posted on this site that name this professor for this course (#155): the averages, then each review (#281). */
function ProfessorReviews({ p, ctx }: { p: ProfEntry; ctx: Ctx }) {
  const { course, reviews } = ctx;
  const [all, setAll] = useState(false);
  const here = `${course.subject} ${course.number}`;
  const query = `course=${course.subject}${course.number}&prof=${encodeURIComponent(p.key)}`;
  const mine = useMemo(() => sortFilterReviews((reviews ?? []).filter((r) => r.professor === p.key), NO_FILTER), [reviews, p.key]);
  const sum = useMemo(() => profSummary(mine, p.key), [mine, p.key]);
  const facts = useMemo(() => syllabusSummary(mine, p.key), [mine, p.key]);
  const more = mine.length - REVIEWS_SHOWN;
  return (
    <div data-testid="prof-here">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h4 className="font-semibold text-heading">Student reviews{mine.length ? ` (${mine.length})` : ""}</h4>
        <Link href={`/reviews/?write=1&${query}`} className="text-sm font-semibold text-action underline">
          Write a review
        </Link>
      </div>
      {reviews === undefined ? (
        <p className="text-sm text-muted">Loading reviews...</p>
      ) : reviews === null ? (
        <p className="text-sm text-muted">Reviews couldn&apos;t be loaded right now.</p>
      ) : !sum ? (
        <p className="text-muted">
          No reviews of {p.ins.name} for {here} yet.
        </p>
      ) : (
        <>
          <p className="tnum">
            {sum.quality !== null && <>Quality {sum.quality.toFixed(1)} of 5, </>}
            {sum.againPercent}% would take again, difficulty {sum.difficulty.toFixed(1)} of 5, {sum.hours.toFixed(1)} hours a week.
          </p>
          <div className="mt-1">
            <TagChips tags={sum.tags} label="Tags students picked most" />
          </div>
          <ul className="mt-2 space-y-2">
            {(all ? mine : mine.slice(0, REVIEWS_SHOWN)).map((r) => (
              <PublicCard key={r.id} r={r} />
            ))}
          </ul>
          {more > 0 && (
            <button type="button" className="mt-2 font-semibold text-action hover:underline" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? "Show fewer reviews" : `Show ${more} more review${more === 1 ? "" : "s"}`}
            </button>
          )}
          {facts && (
            <div className="mt-3">
              <h4 className="font-semibold text-heading">From the syllabus</h4>
              <SyllabusFacts sum={facts} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** How many of a professor's sections their row shows before "Show more": lectures first. */
const SECTIONS_SHOWN = 4;

function ProfessorPanel({ p, ctx }: { p: ProfEntry; ctx: Ctx }) {
  const { course, term } = ctx;
  const g = p.ins.gpa;
  const [allSections, setAllSections] = useState(false);
  const ordered = useMemo(() => [...p.sections.filter((s) => s.component === "primary"), ...p.sections.filter((s) => s.component !== "primary")], [p.sections]);
  const more = ordered.length - SECTIONS_SHOWN;
  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-6 pt-2 lg:grid-cols-2">
      <section aria-label={`${p.ins.name}: sections`}>
        <h4 className="font-semibold text-heading">{term ? `Sections in ${termLabel(term)}` : "Sections"}</h4>
        {term && p.sections.length ? (
          <>
            <ul className="divide-y divide-line" data-testid="prof-sections">
              {(allSections ? ordered : ordered.slice(0, SECTIONS_SHOWN)).map((s) => (
                <SectionMini key={s.crn} s={s} course={course} term={term} />
              ))}
            </ul>
            {more > 0 && (
              <button type="button" className="mt-1 font-semibold text-action hover:underline" onClick={() => setAllSections((v) => !v)} aria-expanded={allSections}>
                {allSections ? "Show fewer" : `Show ${more} more`}
              </button>
            )}
          </>
        ) : (
          <p className="text-muted">Not teaching {term ? termLabel(term) : "this term"}.</p>
        )}
        {g && (
          <div className="mt-4">
            <h4 className="font-semibold text-heading">Grades in {course.subject} {course.number}</h4>
            <p className="tnum">
              GPA {fmtGpa(g.avg)} over {fmtInt(g.students)} students, {termRange(g.first_term, g.last_term)}
              {g.recent !== null ? `; recent ${fmtGpa(g.recent)}` : ""}. W rate {fmtPct(g.pct.W, 1)}.
            </p>
            <div className="mt-2 max-w-sm">
              <GradeBar pct={g.pct} source={gpaSource(course, p)} />
            </div>
          </div>
        )}
        {p.ins.tre.length > 0 && (
          <p className="mt-4">
            <span className="font-semibold text-heading">Teaching awards</span> (campus lists from student ratings: Teachers Ranked as Excellent to Summer 2025, then the ISG FLEX Award): {p.ins.tre.map(treLabel).join("; ")}.
          </p>
        )}
      </section>
      <section aria-label={`${p.ins.name}: reviews and format`}>
        <ProfessorReviews p={p} ctx={ctx} />
        <p className="mt-3">
          <a href={rmpSearchUrl(p.ins.name)} className="inline-flex items-center gap-1 font-semibold text-action underline" target="_blank" rel="noopener noreferrer" data-testid="rmp-search">
            Look up {p.ins.name} on Rate My Professors
            <Icon name="external" />
          </a>
        </p>
        {p.ins.exam && examFacts(p.ins.exam).length > 0 && (
          <div className="mt-5">
            <h4 className="font-semibold text-heading">Exam and grading format</h4>
            <ExamList profile={p.ins.exam} />
          </div>
        )}
      </section>
    </div>
  );
}
