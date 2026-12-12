"use client";
import { examConflicts, examDay, examTime, finalsByDay, finalsPending, STUDENT_CODE_EXAMS } from "@/lib/finals";
import type { Schedule } from "@/lib/schedule";

import Icon from "../ui/Icon";

/** Finals week for one schedule (#85): each day's exams, the Student Code conflicts, and courses with no final listed. */
export function FinalsWeek({ schedule, colorOf, termName }: { schedule: Schedule; colorOf: (course: string) => string; termName: string }) {
  const days = finalsByDay(schedule);
  const conflicts = examConflicts(schedule);
  const pending = finalsPending(schedule);
  const inConflict = (crn: string, date: string, s: number) =>
    conflicts.some((c) => c.kind !== "exactly-24h" && c.exams.some((x) => x.crn === crn && x.date === date && x.s === s));
  if (!days.length)
    return (
      <p className="rounded border border-dashed border-line p-4 text-center" data-testid="finals-week">
        No final exams are listed for {termName} yet. The Registrar usually publishes the final exam schedule around the middle of the
        term; check back then.
      </p>
    );
  return (
    <div className="space-y-3" data-testid="finals-week">
      {conflicts.length > 0 && (
        <ul className="space-y-1 rounded bg-panel p-3" data-testid="exam-conflicts">
          {conflicts.map((c) => (
            <li key={c.text} className="flex items-start gap-2" data-kind={c.kind}>
              <Icon name="alert" className="mt-1 shrink-0 text-heading" />
              <span>
                {c.text}{" "}
                <a href={STUDENT_CODE_EXAMS} target="_blank" rel="noreferrer" className="text-action underline">
                  Student Code § 3-201
                </a>
              </span>
            </li>
          ))}
        </ul>
      )}
      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {days.map((d) => (
          <li key={d.date} className="rounded border border-line p-2" data-date={d.date}>
            <h4 className="font-semibold text-heading">
              {examDay(d)}
              {d.exams.length > 1 && <span className="font-normal text-muted"> · {d.exams.length} finals</span>}
            </h4>
            <ul className="mt-1 space-y-1">
              {d.exams.map((x) => (
                <li
                  key={`${x.crn}-${x.s}`}
                  className={`course-swatch border-l-4 pl-2 ${colorOf(x.course)} ${inConflict(x.crn, x.date, x.s) ? "font-semibold" : ""}`}
                  data-conflict={inConflict(x.crn, x.date, x.s) || undefined}
                >
                  <span className="block">
                    {x.course} <span className="text-sm text-muted">{x.code}</span>
                    {inConflict(x.crn, x.date, x.s) && <Icon name="alert" className="ml-1 inline text-heading" />}
                  </span>
                  <span className="block text-sm tnum">{examTime(x)}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {pending.length > 0 && (
        <p className="text-sm text-muted">
          No final listed for {pending.join(", ")}: not scheduled yet, scheduled by the department, or no final. Check the syllabus.
        </p>
      )}
      <p className="text-sm text-muted">From Course Explorer&apos;s final exam schedule. Times and rooms can change; check the course page before finals week.</p>
    </div>
  );
}
