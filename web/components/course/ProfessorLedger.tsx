"use client";
import { useMemo, useState } from "react";
import type { Course, ExamProfile, Section } from "@/lib/types";
import { cisUrl, daysStr, fmtDate, fmtGpa, fmtInt, fmtPct, fmtTime, RMP_HOSTS, rmpRateUrl, termLabel, termRange, treLabel } from "@/lib/format";
import DataLink from "../ui/DataLink";
import { isGoodTag, profSummary, rmpReviewsFor } from "@/lib/reviews";
import { syllabusSummary } from "@/lib/syllabus";
import SyllabusFacts from "./SyllabusFacts";
import { usePublicReviews } from "../ReviewsHome";
import { profDomId, type ProfEntry } from "@/lib/sections";
import type { Scored } from "@/lib/rank";
import Link from "next/link";
import CopyButton from "../CopyButton";
import GradeBar from "../GradeBar";
import { Badge, Delta } from "../ui/Badge";
import Icon from "../ui/Icon";
import Info from "../ui/Info";
import RmpMeters from "./RmpMeters";
import ScoreBreakdown from "./ScoreBreakdown";

type Ctx = { course: Course; term: string | null; rmpStatus: string };

function rmpSearchUrl(name: string): string {
  return `https://www.ratemyprofessors.com/search/professors?q=${encodeURIComponent(name + " University of Illinois")}`;
}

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
              Quality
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
  const r = p.ins.rmp && p.ins.rmp.num_ratings > 0 ? p.ins.rmp : null;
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
        {r ? (
          <>
            <td className={TD}>
              <span className="block leading-tight">
                <span className="tnum text-lg font-semibold text-heading">{r.rating?.toFixed(1) ?? "–"}</span>
                <span className="block text-sm text-muted tnum">{fmtInt(r.num_ratings)} ratings</span>
              </span>
            </td>
            <td className={TD}>
              <span className="tnum">{r.difficulty?.toFixed(1) ?? "–"}</span>
            </td>
          </>
        ) : (
          <td className={TD} colSpan={2}>
            <span className="text-muted">{ctx.rmpStatus.startsWith("unavailable") ? "RMP unavailable in this build" : p.ins.rmp ? "On RMP, no ratings yet" : "No RMP match"}</span>
            {p.ins.rmp && (
              <DataLink href={rmpRateUrl(p.ins.rmp)} hosts={RMP_HOSTS} className="block text-sm font-semibold text-action underline" target="_blank" rel="noopener noreferrer" data-testid="rmp-rate">
                Be the first to rate
              </DataLink>
            )}
          </td>
        )}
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

export function ExamList({ profile }: { profile: ExamProfile }) {
  const known = Object.entries(profile).filter(([, v]) => v.value !== "unknown");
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

function Reviews({ p, course }: { p: ProfEntry; course: Course }) {
  const [all, setAll] = useState(false);
  const rmp = p.ins.rmp;
  const here = `${course.subject} ${course.number}`;
  // Only this course's reviews, or their reviews for other courses when there are none (lib/reviews.ts rmpReviewsFor)
  const { reviews, others } = useMemo(() => rmpReviewsFor(rmp, course), [rmp, course]);
  if (!rmp) return null;
  const shown = all ? reviews : reviews.slice(0, 2);
  return (
    <div>
      {rmp.tags.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-1.5" aria-label="Most common Rate My Professors tags">
          {rmp.tags.map((t) => (
            <li key={t}>
              <Badge>{t}</Badge>
            </li>
          ))}
        </ul>
      )}
      {others && (
        <p className="mb-2 text-sm text-muted" data-testid="other-course-reviews">
          No written reviews for {here} yet. Their reviews for other courses:
        </p>
      )}
      {reviews.length ? (
        <ul className="space-y-3">
          {shown.map((r, i) => (
            <li key={i} className="max-w-prose">
              <p className="text-sm text-muted">
                {r.mine ? r.code : <span className="font-semibold text-ink">Written for {r.code || "another course"}</span>}
                {r.date ? `, ${fmtDate(r.date)}` : ""}
              </p>
              <blockquote className="mt-0.5 border-l-2 border-line pl-3">{r.text}</blockquote>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">No written reviews.</p>
      )}
      {reviews.length > 2 && (
        <button type="button" className="mt-2 font-semibold text-action hover:underline" onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? "Show fewer reviews" : `Show ${reviews.length - 2} more review${reviews.length - 2 === 1 ? "" : "s"}`}
        </button>
      )}
    </div>
  );
}

/** Students' reviews posted on this site that name this professor for this course (#155), kept apart from RMP. */
function HereSummary({ p, course }: { p: ProfEntry; course: Course }) {
  const list = usePublicReviews(course.subject, course.number);
  const sum = useMemo(() => (list ? profSummary(list, p.key) : null), [list, p.key]);
  const facts = useMemo(() => (list ? syllabusSummary(list, p.key) : null), [list, p.key]);
  if (!sum) return null;
  const href = `/reviews/?course=${course.subject}${course.number}&prof=${encodeURIComponent(p.key)}`;
  return (
    <div className="mb-5" data-testid="prof-here">
      <h4 className="font-semibold text-heading">Students on this site</h4>
      <p className="tnum">
        {sum.quality !== null && <>Quality {sum.quality.toFixed(1)} of 5, </>}
        {sum.againPercent}% would take again, difficulty {sum.difficulty.toFixed(1)} of 5, {sum.hours.toFixed(1)} hours a week, from {sum.reviews} review
        {sum.reviews === 1 ? "" : "s"} of {course.subject} {course.number}.
      </p>
      {sum.tags.length > 0 && (
        <ul className="mt-1 flex flex-wrap gap-1.5" aria-label="Tags students picked most">
          {sum.tags.map((t) => (
            <li key={t} className={`rounded-full border px-2 text-sm font-semibold ${isGoodTag(t) ? "border-up/40 bg-up/10 text-up" : "border-down/40 bg-down/10 text-down"}`}>
              {t}
            </li>
          ))}
        </ul>
      )}
      <Link href={href} className="mt-1 inline-block text-sm font-semibold text-action underline">
        Read them
      </Link>
      {facts && (
        <div className="mt-3">
          <h4 className="font-semibold text-heading">From the syllabus</h4>
          <SyllabusFacts sum={facts} />
        </div>
      )}
    </div>
  );
}

/** How many of a professor's sections their row shows before "Show more": lectures first. */
const SECTIONS_SHOWN = 4;

function ProfessorPanel({ p, ctx }: { p: ProfEntry; ctx: Ctx }) {
  const { course, term } = ctx;
  const g = p.ins.gpa;
  const rmp = p.ins.rmp;
  const [allSections, setAllSections] = useState(false);
  const ordered = useMemo(() => [...p.sections.filter((s) => s.component === "primary"), ...p.sections.filter((s) => s.component !== "primary")], [p.sections]);
  const more = ordered.length - SECTIONS_SHOWN;
  return (
    <div className="grid gap-x-8 gap-y-6 pt-2 lg:grid-cols-2">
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
        <HereSummary p={p} course={course} />
        <h4 className="font-semibold text-heading">Rate My Professors</h4>
        {rmp && rmp.num_ratings > 0 ? (
          <RmpMeters rmp={rmp} />
        ) : null}
        <div className="mt-2">
          <Reviews p={p} course={course} />
        </div>
        <p className="mt-3">
          {rmp ? (
            <span className="flex flex-wrap gap-x-5 gap-y-1">
              <DataLink href={rmp.url} hosts={RMP_HOSTS} className="inline-flex items-center gap-1 font-semibold text-action underline" target="_blank" rel="noopener noreferrer" data-testid="rmp-page">
                Rate My Professors page
                <Icon name="external" />
              </DataLink>
              <DataLink href={rmpRateUrl(rmp)} hosts={RMP_HOSTS} className="inline-flex items-center gap-1 font-semibold text-action underline" target="_blank" rel="noopener noreferrer" data-testid="rmp-rate">
                Took {course.subject} {course.number} with them? Rate them on RMP
                <Icon name="external" />
              </DataLink>
            </span>
          ) : (
            <>
              <span className="text-muted">{ctx.rmpStatus.startsWith("unavailable") ? "RMP unavailable in this build. " : "No confident RMP match. "}</span>
              <a href={rmpSearchUrl(p.ins.name)} className="inline-flex items-center gap-1 font-semibold text-action underline" target="_blank" rel="noopener noreferrer">
                Search Rate My Professors
                <Icon name="external" />
              </a>
            </>
          )}
        </p>
        {p.ins.exam && (
          <div className="mt-5">
            <h4 className="font-semibold text-heading">Exam and grading format</h4>
            <ExamList profile={p.ins.exam} />
          </div>
        )}
      </section>
    </div>
  );
}
