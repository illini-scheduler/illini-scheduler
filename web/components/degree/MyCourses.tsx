"use client";
import Link from "next/link";
import { useState } from "react";
import type { ApSummary, ApYear } from "@/lib/apcredit";
import type { Degree } from "@/lib/degree";
import { courseHref } from "@/lib/format";
import { type CourseStatus, type MyState, STATUS_LABEL } from "@/lib/mycourses";
import type { SearchIndex } from "@/lib/types";
import CoursePicker from "../CoursePicker";
import Icon from "../ui/Icon";
import { ApCredits } from "./ApCredits";
import { ShareLink } from "./Checklist";

export type MineProps = { st: MyState; update: (s: MyState) => void; deg: Degree | null; index: SearchIndex | null };
const STATUSES: CourseStatus[] = ["done", "credit", "in_progress"];
export const titleIn = (deg: Degree | null, index: SearchIndex | null, code: string) =>
  deg?.courses[code]?.t ?? index?.courses.find((c) => `${c.s} ${c.n}` === code)?.t ?? "";

export function AddCourse({ st, update, deg, index }: MineProps) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState<CourseStatus>("done");
  const [msg, setMsg] = useState<string | null>(null);
  const add = () => {
    const m = /^\s*([A-Za-z]{2,5})\s*-?\s*(\d{3})\s*$/.exec(text);
    if (!m) return setMsg("Type a course code like STAT 107, or pick one from the list.");
    const code = `${m[1].toUpperCase()} ${m[2]}`;
    if (!titleIn(deg, index, code)) return setMsg(`${code} isn't in the course data this site has. Check the code.`);
    const rest = st.courses.filter((c) => `${c.s} ${c.n}` !== code);
    update({ ...st, courses: [...rest, { s: m[1].toUpperCase(), n: m[2], status }] });
    setText("");
    setMsg(null);
  };
  return (
    <form
      className="space-y-2"
      aria-labelledby="add-h"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <h4 id="add-h" className="sr-only">
        Add a course you&apos;ve taken
      </h4>
      <CoursePicker id="add-course" index={index} value={text} onChange={setText} label="Course code" closeOnExact />
      <div className="flex gap-2">
        <select className="min-w-0 flex-1 rounded border border-line bg-white px-2 py-1.5" value={status} onChange={(e) => setStatus(e.target.value as CourseStatus)} aria-label="Status">
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={!deg && !index}
          title={!deg && !index ? "Loading the course list…" : undefined}
          className="inline-flex items-center gap-1.5 rounded bg-action px-3 font-semibold text-white hover:bg-action-dark disabled:opacity-50"
        >
          <Icon name="plus" />
          Add
        </button>
      </div>
      {msg && (
        <p className="text-sm" role="alert">
          {msg}
        </p>
      )}
    </form>
  );
}

export type ExamSums = { year: ApYear; sum: ApSummary | null; ibYear: ApYear | null; ibSum: ApSummary | null; ibLoaded: boolean; testYear: ApYear | null; testSum: ApSummary | null };

/** Past this many courses the list keeps a set height and scrolls, with Show all (#548). */
const COMPACT_AT = 20;

export function MyCourseList({ st, update, deg, index, exams }: MineProps & { exams: ExamSums | null }) {
  const [all, setAll] = useState(false);
  const boxed = st.courses.length > COMPACT_AT && !all;
  const empty = !st.courses.length && !st.ap.length && !st.ib.length && !st.tests.length;
  return (
    <div aria-labelledby="mine-h" role="group">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="mine-h" className="font-display text-xl font-bold text-heading">
          My courses
        </h3>
        {!empty && <ShareLink />}
      </div>
      {empty ? (
        <p className="mt-2 text-muted">None yet. Add what you&apos;ve finished, your AP, IB, ACT and SAT scores, transfer credit, and what you&apos;re taking now.</p>
      ) : (
        <div className="mt-2 space-y-3" data-testid="my-courses">
          {/* one compact section: a tidy grid of chips by status, in a box of 15rem that scrolls past 20 courses, so
              "What's left" stays close; Show all opens it to its full length (#548) */}
          <div
            id="my-course-groups"
            className={boxed ? "max-h-60 space-y-3 overflow-y-auto rounded border border-line p-2" : "space-y-3"}
            data-testid="my-course-groups"
            {...(boxed ? { role: "region", "aria-label": "Courses you've taken", tabIndex: 0 } : {})}
          >
            {STATUSES.map((s) => {
              const list = st.courses.filter((c) => c.status === s);
              if (!list.length) return null;
              return (
                <div key={s}>
                  <h3 className="text-sm text-muted">
                    {STATUS_LABEL[s]} ({list.length})
                  </h3>
                  <ul className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-1.5">
                    {list.map((c) => {
                      const code = `${c.s} ${c.n}`;
                      return (
                        <li key={code} className="inline-flex items-center justify-between rounded border border-line bg-white pl-2" title={titleIn(deg, index, code)}>
                          {s === "done" ? (
                            <Link href={`${courseHref(c.s, c.n)}#professors`} className="font-semibold text-action hover:underline">
                              {code}
                            </Link>
                          ) : (
                            <span className="font-semibold">{code}</span>
                          )}
                          <button
                            type="button"
                            className="inline-flex size-8 items-center justify-center rounded text-muted hover:text-action"
                            aria-label={`Remove ${code}`}
                            onClick={() => update({ ...st, courses: st.courses.filter((x) => `${x.s} ${x.n}` !== code) })}
                          >
                            <Icon name="x" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {s === "done" && (
                    <p className="mt-1 text-sm text-muted" data-testid="rate-hint">
                      Open a finished course to rate your professor on Rate My Professors.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          {st.courses.length > COMPACT_AT && (
            <button type="button" className="text-sm font-semibold text-action underline" aria-expanded={all} aria-controls="my-course-groups" onClick={() => setAll(!all)}>
              {all ? "Show fewer" : `Show all ${st.courses.length} courses`}
            </button>
          )}
          {st.ap.length + st.ib.length + st.tests.length > 0 && (exams ? <ApCredits st={st} update={update} exams={exams} /> : <p className="text-muted">Loading the credit tables…</p>)}
        </div>
      )}
    </div>
  );
}
