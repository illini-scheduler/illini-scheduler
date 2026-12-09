"use client";
import { Fragment, useEffect, useState } from "react";
import type { Course, TermBlock } from "@/lib/types";
import { daysStr, fmtDate, fmtTime, termLabel } from "@/lib/format";
import { eligibility } from "@/lib/restrictions";
import { groupSections } from "@/lib/sections";
import { useAboutYou } from "@/lib/useAboutYou";
import AddToCart from "../AddToCart";
import CopyButton from "../CopyButton";
import { Badge, SeatStatus } from "../ui/Badge";
import Info from "../ui/Info";

const TH = "px-2 py-2 text-left align-bottom font-normal whitespace-nowrap";
const TD = "px-2 py-3 text-left align-top";

/** A term's sections as one table: CRN, section, time, room, professor, seats (only when the data has them), Add. A
 * course with lectures paired to their own discussions gets a heading row for each group. */
export default function SectionsList({
  course,
  term,
  block,
  onPickProf,
  focusCrn = null,
}: {
  course: Course;
  term: string;
  block: TermBlock;
  onPickProf: (key: string) => void;
  /** A CRN to scroll to and highlight (a #crn-12345 link from search). */
  focusCrn?: string | null;
}) {
  const { me } = useAboutYou();
  const groups = groupSections(block.sections);
  const flat = groups.flatMap((g) => g.sections);
  const focusAt = focusCrn ? flat.findIndex((s) => s.crn === focusCrn) : -1;
  const [showAll, setShowAll] = useState(focusAt >= 40);
  const total = block.sections.length;
  const seats = block.status_known;
  const cols = seats ? 7 : 6;
  useEffect(() => {
    if (focusAt < 0) return;
    if (focusAt >= 40) setShowAll(true);
    const t = setTimeout(() => document.getElementById(`crn-${focusCrn}`)?.scrollIntoView({ block: "center" }), 50);
    return () => clearTimeout(t);
  }, [focusAt, focusCrn]);
  let budget = showAll ? Infinity : 40;
  return (
    <div>
      {/* w-0 min-w-full: the box takes the column's width and never widens the page; the table scrolls inside it */}
      <div className="relative w-0 min-w-full overflow-x-auto" role="region" aria-label={`Sections in ${termLabel(term)}`} tabIndex={0}>
        <table className="w-full min-w-[48rem] border-collapse" data-testid="sections-table">
          <thead>
            <tr className="border-b border-line text-sm text-muted">
              <th scope="col" className={TH}>CRN</th>
              <th scope="col" className={TH}>Section</th>
              <th scope="col" className={TH}>Time</th>
              <th scope="col" className={TH}>Room</th>
              <th scope="col" className={TH}>Professor</th>
              {seats && <th scope="col" className={`${TH} text-right`}>Seats</th>}
              <th scope="col" className={`${TH} w-20`}>
                <span className="sr-only">Add</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              if (budget <= 0) return null;
              const secs = g.sections.slice(0, budget);
              budget -= secs.length;
              return (
                <Fragment key={g.key}>
                  {g.title && groups.length > 1 && (
                    <tr data-testid="section-group">
                      <th scope="colgroup" colSpan={cols} className="px-2 pt-4 pb-1 text-left font-normal">
                        <span className="font-semibold text-heading">{g.title}</span>
                        {g.hint && <span className="ml-3 text-sm text-muted">{g.hint}</span>}
                      </th>
                    </tr>
                  )}
                  {secs.map((s) => (
                    <tr
                      key={s.crn}
                      id={`crn-${s.crn}`}
                      className={`scroll-mt-20 border-b border-line ${s.crn === focusCrn ? "bg-action-tint outline-2 outline-action" : ""}`}
                      data-testid="section-row"
                      aria-current={s.crn === focusCrn ? "true" : undefined}
                    >
                      <td className={TD}>
                        <CopyButton text={s.crn} label={s.crn} />
                      </td>
                      <td className={TD}>
                        <span className="font-semibold">{s.code}</span> <span className="text-sm text-muted">{s.type_name || s.type}</span>
                        {s.text && <Info label={`Notes for ${s.code}`}>{s.text}</Info>}
                        {(
                          <span className="mt-0.5 flex flex-wrap gap-1 empty:hidden">
                            {s.part !== "1" && <Badge title="Part of term">{s.part === "A" ? "First half" : s.part === "B" ? "Second half" : `Part ${s.part}`}</Badge>}
                            {s.special && (
                              <Badge icon="alert" title={s.special}>
                                special
                              </Badge>
                            )}
                            <SectionRestriction text={s.text} status={s.status} me={me} />
                          </span>
                        )}
                      </td>
                      <td className={`${TD} tnum`}>
                        {s.meetings.length ? (
                          s.meetings.map((m, i) => (
                            <span key={i} className="block whitespace-nowrap">
                              {m.s === null ? (s.type.startsWith("O") || s.type === "ONL" ? "Online, no set time" : "Arranged") : `${daysStr(m.d)} ${fmtTime(m.s)}–${fmtTime(m.e)}`}
                            </span>
                          ))
                        ) : (
                          <span className="text-muted">No meeting listed</span>
                        )}
                        {(s.fx ?? [])
                          .filter(([, st, , type]) => st !== null && !/conflict/i.test(type))
                          .map(([date, st, en]) => (
                            <span key={date + st} className="block text-sm text-muted">
                              Final {new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })},{" "}
                              {fmtTime(st)}–{fmtTime(en)}
                            </span>
                          ))}
                      </td>
                      <td className={`${TD} text-muted`}>
                        {s.meetings.length
                          ? s.meetings.map((m, i) => (
                              <span key={i} className="block">
                                {m.b ? `${m.r} ${m.b}`.trim() : "–"}
                              </span>
                            ))
                          : "–"}
                      </td>
                      <td className={TD}>
                        {s.instructors.length ? (
                          s.instructors.map((k, i) =>
                            course.instructors[k] ? (
                              <button key={k} type="button" className="block text-left font-semibold text-action hover:underline" onClick={() => onPickProf(k)} data-testid="section-prof">
                                {course.instructors[k].name}
                              </button>
                            ) : (
                              <span key={k} className="block">
                                {s.instructors_raw[i] ?? k}
                              </span>
                            ),
                          )
                        ) : (
                          <span className="text-muted">Professor TBA</span>
                        )}
                      </td>
                      {seats && (
                        <td className={`${TD} text-right`}>
                          <SeatStatus
                            status={s.status}
                            title={s.status_at ? `Checked ${fmtDate(s.status_at)}${s.status_since ? `; ${s.status} since ${fmtDate(s.status_since)}` : ""}` : undefined}
                          />
                        </td>
                      )}
                      <td className={`${TD} text-right`}>
                        <AddToCart subject={course.subject} number={course.number} lock={s.crn} small short />
                      </td>
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {total > 40 && (
        <button type="button" className="mt-3 font-semibold text-action hover:underline" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
          {showAll ? "Show fewer sections" : `Show all ${total} sections in ${termLabel(term)}`}
        </button>
      )}
    </div>
  );
}

/** Whether this student can take a restricted section (#81), from About you; the full text is in the section's (i). */
function SectionRestriction({ text, status, me }: { text: string; status: string; me: import("@/lib/restrictions").AboutYou }) {
  const e = eligibility(text, status, me);
  if (e.status === "open") return null;
  const label = e.status === "no" ? "not for you" : e.status === "maybe" ? "restricted" : "restricted: you qualify";
  return (
    <span data-testid="restriction" data-status={e.status}>
      <Badge icon={e.status === "ok" ? "check" : "alert"} title={e.because.join(" ")}>
        {label}
      </Badge>
    </span>
  );
}
