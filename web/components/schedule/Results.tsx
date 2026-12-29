"use client";
import { scheduleSummary } from "@/lib/askai";
import { parseAt } from "@/lib/cart";
import { fmtCredits } from "@/lib/credits";
import { examConflicts, finalsOf } from "@/lib/finals";
import { daysStr, fmtGpa, fmtTime, SELF_SERVICE_URL, termLabel } from "@/lib/format";
import { buildIcs } from "@/lib/ics";
import { day1Confirmed, day1Mismatches, materialsCost } from "@/lib/materials";
import { icsFileName } from "@/lib/plans";

import { breakNames } from "@/lib/terms";
import AskAi from "../AskAi";
import CopyButton from "../CopyButton";
import GettingThere from "../GettingThere";
import WeekCalendar from "../WeekCalendar";
import { Badge } from "../ui/Badge";
import Icon from "../ui/Icon";
import Info from "../ui/Info";
import { FinalsWeek } from "./FinalsWeek";
import { BackupLine, CompareTop, CostInfo, costText, ProfBadge, RestrictionBadge, SaveMenu } from "./parts";
import ShareButton from "../ShareButton";
import type { Builder } from "./useBuilder";

export function Results({ b }: { b: Builder }) {
  const { meta, cart, term, courses, prefs, result, blame, busy, auto, idx, setIdx, shared, icsError, setIcsError, view, setView, icsFinals, setIcsFinals, plan, profRanks, elig, inputs, run, colorOf, sched, warns, backups, swapBackup, hoursRange, hourWarns, isLockedSec, toggleLock, lockAll, unlockCourse, atOf, hasAt, toggleAt, dates, missing, clashes, lockedCourses, must } = b;
  const cost = sched && materialsCost(sched.bundles.map((x) => ({ course: x.course, crns: x.crns, items: courses[x.course]?.terms[term]?.materials })));
  const mismatches = (sched?.bundles ?? []).flatMap((x) => {
    const block = courses[x.course]?.terms[term];
    return block ? day1Mismatches(x.course, term, block.materials, block.sections, x.crns).map((t) => `${x.course}: ${t}`) : [];
  });
  // the courses whose Day1Access price, for the sections in this schedule, the bookstore's list has too
  const confirmed = (sched?.bundles ?? []).flatMap((x) => {
    const block = courses[x.course]?.terms[term];
    const day1 = (block?.materials ?? []).filter((m) => m.kind === "day1access" && (!m.crns?.length || m.crns.some((c) => x.crns.includes(c))));
    return block && day1.length && day1.every((m) => day1Confirmed(x.course, term, m, block.sections, x.crns)) ? [x.course] : [];
  });
  return (
    <>
      <section aria-labelledby="results-h" className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-4 border-navy pt-3">
          <h2 id="results-h" className="font-display text-xl font-bold text-heading">
            Schedules for {termLabel(term)}
          </h2>
          <span className="flex items-center gap-3">
            {auto && (
              <span className="text-sm text-muted" aria-live="polite">
                {busy ? "Updating…" : "Updates as you change things"}
              </span>
            )}
            <button type="button" onClick={() => run(0)} disabled={!inputs.length || busy} className="inline-flex items-center gap-1.5 rounded bg-action px-4 py-2 font-semibold text-white hover:bg-action-dark disabled:opacity-50">
              <Icon name={auto ? "refresh" : "calendar"} />
              {busy && !auto ? "Generating…" : "Generate schedules"}
            </button>
          </span>
        </div>
        {warns.length + hourWarns.length > 0 && (
          <ul className="space-y-1 rounded bg-panel p-3" data-testid="warnings">
            {hourWarns.map((w) => (
              <li key={w.kind} className="flex items-start gap-2" data-testid="hour-warning" data-kind={w.kind}>
                <Icon name="alert" className="mt-1 shrink-0 text-heading" />
                <span>
                  {w.text}{" "}
                  <a href={w.href} target="_blank" rel="noreferrer" className="text-action underline">
                    Registrar&apos;s limits
                  </a>
                </span>
              </li>
            ))}
            {warns.map((w) => (
              <li key={w} className="flex items-start gap-2">
                <Icon name="alert" className="mt-1 text-heading" />
                {w}
              </li>
            ))}
          </ul>
        )}
        {!result && (
          <div className="rounded border border-dashed border-line p-6 text-center">
            <Icon name="calendar" className="size-6 text-muted" />
            <p className="mt-2 font-semibold text-heading">{inputs.length ? "Ready when you are" : "Add courses to get started"}</p>
            <p className="mt-1 text-muted">
              {inputs.length
                ? `${inputs.length} course${inputs.length > 1 ? "s" : ""} loaded. Set your must-haves and priorities, then press “Generate schedules”.`
                : "Search on the left for a course code, title, professor or CRN."}
            </p>
          </div>
        )}
        {missing.length > 0 && (
          <div className="rounded border-l-4 border-heading bg-panel p-3" role="alert" data-testid="missing">
            {missing.map((m) => (
              <p key={m.key}>
                <strong>{m.key} can&apos;t be scheduled:</strong> {m.why}.
              </p>
            ))}
            {result && result.schedules.length > 0 && <p className="mt-1">The schedules below are incomplete: they leave {missing.length > 1 ? "these courses" : "it"} out.</p>}
          </div>
        )}
        {result && !result.schedules.length && (
          <div className="rounded border-l-4 border-heading bg-panel p-3" role="alert" data-testid="no-schedule">
            <p className="font-semibold">No conflict-free schedule exists for these courses and must-haves.</p>
            {clashes.length > 0 && (
              <ul className="mt-1 list-disc pl-5">
                {clashes.map((c) => (
                  <li key={c.text}>
                    {c.text}. {c.locked ? "Unlock a section, drop one of the courses or pick another." : "Drop one of them or pick another course."}
                  </li>
                ))}
              </ul>
            )}
            {blame && (blame.each.length > 0 || blame.all) ? (
              <div className="mt-2" data-testid="lock-blame">
                <p>
                  {blame.each.length === 1
                    ? `Your locked ${blame.each[0]} section is what rules every schedule out: unlock it and schedules fit again.`
                    : blame.each.length > 1
                      ? `Your locked sections are what rule every schedule out: unlocking ${blame.each.length === 2 ? `either ${blame.each.join(" or ")}` : `any one of ${blame.each.slice(0, -1).join(", ")} or ${blame.each.at(-1)}`} lets schedules fit again.`
                      : "Your locked sections together rule every schedule out: no single unlock is enough, but unlocking all of them lets schedules fit again."}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(blame.each.length ? blame.each : lockedCourses).map((k) => (
                    <button key={k} type="button" className="inline-flex items-center gap-1.5 rounded border border-action bg-white px-2.5 py-1 text-sm font-semibold text-action hover:bg-action-tint" onClick={() => unlockCourse(k)}>
                      <Icon name="unlock" />
                      Unlock {k}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              clashes.length === 0 && (
                <p className="mt-1">
                  Every pair of courses can fit, but not all of them at once{prefs.lunch ? " with a lunch break" : ""}.{" "}
                  {lockedCourses.length ? "Unlocking sections wouldn't help on its own: try removing a must-have or a course." : "Try removing a must-have or a course."}
                </p>
              )
            )}
          </div>
        )}
        {sched && result && (
          <div className="space-y-4" data-testid="schedule-result">
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="inline-flex size-9 items-center justify-center rounded border border-action text-action hover:bg-action-tint disabled:border-line disabled:text-muted"
                onClick={() => setIdx((i) => i - 1)}
                disabled={idx === 0}
                aria-label="Previous schedule"
              >
                <Icon name="chevronRight" className="rotate-180" />
              </button>
              <span className="font-semibold tnum" aria-live="polite">
                Schedule {idx + 1} of {result.schedules.length}
              </span>
              <button
                className="inline-flex size-9 items-center justify-center rounded border border-action text-action hover:bg-action-tint disabled:border-line disabled:text-muted"
                onClick={() => setIdx((i) => i + 1)}
                disabled={idx >= result.schedules.length - 1}
                aria-label="Next schedule"
              >
                <Icon name="chevronRight" />
              </button>
              <span className="text-sm text-muted">
                {result.schedules.length === 50 ? "top 50 shown, " : ""}ranked from {result.total.toLocaleString()} conflict-free combinations
                {result.truncated ? " (search stopped early to stay fast)" : ""}
              </span>
            </div>
            {sched.stats.walks.length > 0 && (
              <ul className="space-y-0.5 text-sm" data-testid="rushed-walks" aria-label="Rushed walks">
                {sched.stats.walks.map((w, k) => (
                  <li key={k}>
                    <span className="font-semibold text-heading">{w.day}:</span> {w.fromCourse} in {w.from} to {w.toCourse} in {w.to},{" "}
                    {w.walk === null ? `another part of campus with ${w.gap} min between` : `${w.walk} min walk, ${w.gap} min gap`}
                  </li>
                ))}
              </ul>
            )}
            <dl className="grid grid-cols-2 gap-y-3 border-y border-line py-3 sm:grid-cols-5 sm:divide-x sm:divide-line" data-testid="schedule-stats">
              {(
                [
                  ["Expected GPA", sched.stats.expectedGpa === null ? "–" : fmtGpa(sched.stats.expectedGpa)],
                  ["Credit hours", fmtCredits(hoursRange)],
                  ["Days off", sched.stats.daysOff.length ? sched.stats.daysOff.join(", ") : "none"],
                  ["Day span", sched.stats.earliest === null ? "–" : `${fmtTime(sched.stats.earliest)}–${fmtTime(sched.stats.latest)}`.replace(/:00/g, "")],
                  ["Est. materials", cost ? costText(cost) : "–"],
                ] as [string, string][]
              ).map(([l, v]) => (
                <div key={l} className="flex flex-col sm:px-3 sm:first:pl-0">
                  <dt className="inline-flex items-center text-sm text-muted">
                    {l}
                    {l === "Expected GPA" && (
                      <Info label="How Expected GPA and the calendar dates are worked out">
                        Expected GPA uses each section&apos;s instructor GPA for that course (GPA dataset), else the course average:{" "}
                        {sched.bundles.map((b) => `${b.course} ${b.gpa === null ? "no data" : fmtGpa(b.gpa)}`).join(", ")}.
                        {dates &&
                          (dates.estimated
                            ? ` Calendar dates are estimates (${dates.start} to ${dates.end}); the Registrar hasn't published this term's calendar yet.`
                            : ` Calendar export: ${dates.start} to ${dates.end}, skipping ${breakNames(dates)}, from the Registrar's academic calendar.`)}{" "}
                        Seats and restrictions: confirm in Self-Service.
                      </Info>
                    )}
                    {l === "Est. materials" && cost && <CostInfo cost={cost} mismatches={mismatches} confirmed={confirmed} />}
                  </dt>
                  <dd className="order-first font-semibold text-heading tnum">{v}</dd>
                </div>
              ))}
            </dl>
            <div role="tablist" aria-label="Calendar view" className="flex gap-1 border-b border-line">
              {(
                [
                  ["week", "Week", "calendar"],
                  ["finals", "Finals week", "clock"],
                  ["travel", "Getting there", "bus"],
                ] as const
              ).map(([v, label, icon]) => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={view === v}
                  onClick={() => setView(v)}
                  className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-1.5 font-semibold ${view === v ? "border-action text-action" : "border-transparent text-muted hover:text-action"}`}
                >
                  <Icon name={icon} />
                  {label}
                  {v === "finals" && examConflicts(sched).some((c) => c.kind !== "exactly-24h") && <Icon name="alert" className="text-heading" />}
                </button>
              ))}
            </div>
            {view === "week" ? (
              <WeekCalendar schedule={sched} term={term} colorOf={colorOf} blocked={prefs.blocked} daysOff={prefs.daysOff} isLocked={isLockedSec} onToggleLock={toggleLock} />
            ) : view === "finals" ? (
              <FinalsWeek schedule={sched} colorOf={colorOf} termName={termLabel(term)} />
            ) : (
              <GettingThere schedule={sched} termName={termLabel(term)} dates={dates} />
            )}
            <ul className="border-t border-line" data-testid="schedule-sections">
              {sched.bundles.flatMap((b) =>
                b.sections.map((s, si) => {
                  const locked = isLockedSec(b.course, s.crn);
                  const e = elig.get(s.crn);
                  const problem = !!e && (e.status === "no" || e.status === "maybe");
                  const info = backups.find((x) => x.section.crn === s.crn);
                  const at = atOf(b.course, s);
                  const alts = si === 0 ? b.alternatives.filter((alt) => alt.map((x) => x.crn).join() !== b.crns.join()) : [];
                  return (
                    <li key={s.crn} className="border-b border-line py-2" data-start={Math.min(...s.meetings.map((m) => m.s ?? 9999))} data-testid="schedule-row">
                      {/* the row: course, section, times, Copy CRN and Lock; a restricted section says so here too */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className={`course-swatch inline-block size-3 rounded-sm border-l-[12px] ${colorOf(b.course)}`} aria-hidden />
                        <span className="w-24 font-semibold">{b.course}</span>
                        <span className="w-24">
                          {s.code} {s.type}
                        </span>
                        <span className="min-w-[9rem] flex-1 tnum">{s.meetings.map((m) => (m.s === null ? "No set time" : `${daysStr(m.d)} ${fmtTime(m.s)}–${fmtTime(m.e)}`)).join("; ")}</span>
                        <CopyButton text={s.crn} />
                        <button
                          type="button"
                          aria-pressed={locked}
                          aria-label={`Lock ${b.course} ${s.code}`}
                          title={locked ? "Locked: every schedule keeps this section. Press again to unlock it." : "Keep this section in every schedule and build the others around it"}
                          onClick={() => toggleLock(b.course, s)}
                          className={`inline-flex items-center gap-1 rounded border px-2 text-sm leading-7 font-semibold ${locked ? "border-action bg-action text-white" : "border-line bg-white text-action hover:border-action"}`}
                        >
                          <Icon name={locked ? "lock" : "unlock"} />
                          Lock
                        </button>
                        {problem && <RestrictionBadge e={e} />}
                      </div>
                      {/* everything else waits in the row's details (#239) */}
                      <details className="mt-1 text-sm" data-testid="section-details">
                        <summary className="cursor-pointer text-action">Professor, backup and more</summary>
                        <div className="mt-1 space-y-1.5 border-l-2 border-line pl-3">
                          <p className="flex flex-wrap items-center gap-2">
                            <span>{s.instructors_raw.join("; ") || "Professor TBA"}</span>
                            {b.prof && s.component === "primary" && s.instructors.includes(b.prof.key) && (
                              <ProfBadge name={inputs.find((x) => x.key === b.course)?.course.instructors[b.prof.key]?.name ?? ""} score={b.prof.score} best={profRanks[b.course]?.best === b.prof.key} />
                            )}
                            {e && !problem && <RestrictionBadge e={e} />}
                          </p>
                          {s.special && (
                            <p>
                              <Badge icon="alert">Special section: {s.special}</Badge>
                            </p>
                          )}
                          {at &&
                            (() => {
                              const t = parseAt(at)!;
                              const on = hasAt(b.course, at);
                              return (
                                <button
                                  type="button"
                                  aria-pressed={on}
                                  aria-label={`Keep ${b.course} at ${fmtTime(t.s)} ${daysStr(t.d)}, any section`}
                                  title={on ? "Every schedule has this course at this time, in any section that meets then. Press again to remove." : "Keep this time in every schedule, whichever section meets then"}
                                  onClick={() => toggleAt(b.course, at)}
                                  className={`inline-flex items-center gap-1 rounded border px-2 text-sm leading-7 font-semibold ${on ? "border-action bg-action text-white" : "border-line bg-white text-action hover:border-action"}`}
                                >
                                  <Icon name={on ? "lock" : "clock"} />
                                  Keep {fmtTime(t.s).replace(":00", "")} {daysStr(t.d)}, any section
                                </button>
                              );
                            })()}
                          {alts.length > 0 && (
                            <p data-testid="same-time">
                              <span className="font-semibold text-heading">Same time and area:</span> {alts.map((alt) => alt.map((x) => `${x.code} (${x.crn})`).join(" + ")).join("; ")}
                            </p>
                          )}
                          <BackupLine info={info} onUse={(x) => swapBackup(b.course, x)} />
                        </div>
                      </details>
                    </li>
                  );
                }),
              )}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <a href={SELF_SERVICE_URL} className="inline-flex items-center gap-1.5 rounded bg-action px-3 font-semibold leading-9 text-white hover:bg-action-dark" target="_blank" rel="noopener noreferrer">
                Register in Self-Service
                <Icon name="external" />
              </a>
              <CopyButton text={sched.bundles.flatMap((b) => b.crns).join(", ")} label="Copy all CRNs" className="!px-3 !leading-9" />
              <SaveMenu>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded px-2 text-left leading-9 font-semibold text-action hover:bg-action-tint"
                  onClick={() => {
                    try {
                      setIcsError(null);
                      const ics = buildIcs(sched, term, termLabel(term), new Date(), { finals: icsFinals, termDates: meta.termDates });
                      const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = icsFileName(term, shared && !shared.rules ? null : (plan?.name ?? null));
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(url), 1000);
                    } catch (err) {
                      setIcsError((err as Error).message);
                    }
                  }}
                >
                  <Icon name="calendar" className="text-muted" />
                  Download .ics
                </button>
                {finalsOf(sched).length > 0 && (
                  <label className="flex items-center gap-1.5 px-2 pb-1 text-sm">
                    <input type="checkbox" checked={icsFinals} onChange={(e) => setIcsFinals(e.target.checked)} />
                    Include final exams in the .ics
                  </label>
                )}
                <div className="border-t border-line px-2 py-1.5">
                  <ShareButton />
                </div>
                <div className="border-t border-line px-2 py-1.5">
                  <AskAi text={scheduleSummary(sched, term, must, courses)} what="this schedule" />
                </div>
              </SaveMenu>
              {!sched.bundles.every((b) => b.crns.every((crn) => isLockedSec(b.course, crn))) && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded border border-line bg-white px-3 font-semibold leading-9 hover:border-action hover:text-action"
                  title="Keep every section of this schedule, so changing the rules can't swap them out"
                  onClick={() => lockAll(true)}
                >
                  <Icon name="lock" />
                  Lock this schedule
                </button>
              )}
              {cart.some((c) => c.locked.length || c.at?.length) && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded border border-line bg-white px-3 font-semibold leading-9 hover:border-action hover:text-action"
                  onClick={() => lockAll(false)}
                >
                  <Icon name="unlock" />
                  Unlock all
                </button>
              )}
            </div>
            {icsError && (
              <p className="flex items-start gap-2" role="alert">
                <Icon name="alert" className="mt-1" />
                {icsError}
              </p>
            )}
            {result.schedules.length > 1 && <CompareTop schedules={result.schedules} idx={idx} onPick={setIdx} />}
          </div>
        )}
      </section>
    </>
  );
}
