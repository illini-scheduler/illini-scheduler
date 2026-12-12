"use client";
import { useId, useState } from "react";
import type { ApTable } from "@/lib/apcredit";
import { type Degree, type DegreeCourse, type Evaluation, type GroupResult, type GroupStatus, hydrate } from "@/lib/degree";
import { loadData } from "@/lib/load";
import type { MyState } from "@/lib/mycourses";
import { shortProgramName } from "@/lib/programs";
import type { CourseCols } from "../ui/CourseRow";
import Icon, { type IconName } from "../ui/Icon";

export const COLS: CourseCols = { score: true, gpa: true, best: true, rmp: true, next: true, action: true };
export const SHOW = 5;
// the arrows that step through a course's professors
export const STEP = "inline-flex size-7 items-center justify-center rounded border border-line bg-white text-action hover:border-action";

const STATUS: Record<GroupStatus, { label: string; icon: IconName; cls: string }> = {
  done: { label: "Done", icon: "check", cls: "bg-heading text-white" },
  in_progress: { label: "In progress", icon: "check", cls: "bg-action-tint text-heading" },
  partial: { label: "Partly done", icon: "minus", cls: "border border-heading text-heading" },
  open: { label: "Open", icon: "plus", cls: "border border-line text-ink" },
};

export function StatusBadge({ status }: { status: GroupStatus }) {
  const s = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded px-1.5 text-sm font-semibold whitespace-nowrap leading-6 ${s.cls}`}>
      <Icon name={s.icon} />
      {s.label}
    </span>
  );
}

// Gen-ed courses are the same for every program: one shared file.
export const loadDegree = (id: string): Promise<Degree> =>
  Promise.all([loadData<Degree>(`degrees/${id}.json`), loadData<Record<string, DegreeCourse>>("degrees/gened-courses.json")]).then(([deg, gened]) => hydrate(deg, gened));

// CITL's AP, IB and ACT/SAT credit tables (pipeline/ap_credit.py), one small file each with every entering year.
export const loadTable = (file: "ap-credit.json" | "ib-credit.json" | "test-credit.json"): Promise<ApTable> => loadData<ApTable>(file);

/** "AP", "IB and ACT/SAT", "AP, IB and ACT/SAT": the kinds named, in that order ("AP" when none is). */
function kindList(ap: unknown, ib: unknown, test: unknown): string {
  const k = [ap && "AP", ib && "IB", test && "ACT/SAT"].filter((x): x is string => !!x);
  return k.length > 1 ? `${k.slice(0, -1).join(", ")} and ${k[k.length - 1]}` : (k[0] ?? "AP");
}
export const examKinds = (st: MyState) => kindList(st.ap.length, st.ib.length, st.tests.length);

/** "AP credit", "IB credit", "ACT/SAT credit" or a mix, from the exam labels a course's credit came from. */
export function examCreditLabel(from: string): string {
  return `${kindList(/(^|; )AP /.test(from), /(^|; )IB /.test(from), /(^|; )(ACT|SAT) /.test(from))} credit`;
}


/**
 * One of the page's three steps (#243): a numbered heading that opens and closes its content, open to start with.
 * `summary` sits after the title, so a closed step still says what's in it (step 1: the program).
 */
export function Step({ n, title, summary, children }: { n: number; title: string; summary?: string; children: React.ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(true);
  return (
    <section aria-labelledby={`${id}-h`} className="min-w-0" data-testid={`step-${n}`}>
      <h2 id={`${id}-h`} className="mb-3 font-display text-2xl font-bold text-heading">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="group flex w-full items-center gap-2 text-left">
          <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-heading text-base text-white">
            {n}
          </span>
          <span className="min-w-0 group-hover:underline">
            {title}
            {summary && (
              <span className="ml-2 text-lg font-normal text-ink" data-testid={`step-${n}-summary`}>
                {summary}
              </span>
            )}
          </span>
          <Icon name="chevronDown" className={`ml-auto shrink-0 text-action transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
        </button>
      </h2>
      <div id={id} hidden={!open}>
        {children}
      </div>
    </section>
  );
}


/** Step 1's summary: "Major - Finance + Data Science, Minor - Business", or nothing before a major or minor is picked. */
export function programSummary(major: { program: string } | undefined, major2: { program: string } | undefined, minors: { program: string; type?: string }[]): string {
  const parts = [...(major ? [`Major - ${shortProgramName(major.program)}`] : []), ...(major2 ? [`Second major - ${shortProgramName(major2.program)}`] : []), ...minors.map((m) => `${m.type === "certificate" ? "Certificate" : "Minor"} - ${shortProgramName(m.program)}`)];
  return parts.join(", ");
}


export const listOf = (codes: string[]) => (codes.length > 1 ? `${codes.slice(0, -1).join(", ")} and ${codes[codes.length - 1]}` : (codes[0] ?? ""));


/** Courses that count toward two or more of the minors (with the minors' ids), in the order they're first used. */
export function sharedByMinors(evs: Map<string, Evaluation | null>): Map<string, string[]> {
  const by = new Map<string, string[]>();
  for (const [id, ev] of evs) for (const c of ev?.usedBy.keys() ?? []) by.set(c, [...(by.get(c) ?? []), id]);
  return new Map([...by].filter(([, ids]) => ids.length > 1));
}


export const isFinished = (r: GroupResult) => r.status === "done" || r.status === "in_progress";
