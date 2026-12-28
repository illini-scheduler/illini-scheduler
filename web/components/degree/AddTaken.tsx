"use client";
import { useId, useState } from "react";
import type { ApTable } from "@/lib/apcredit";
import type { Evaluation } from "@/lib/degree";
import type { MyCourse } from "@/lib/mycourses";
import ScorePaste from "../ScorePaste";
import TranscriptPaste from "../TranscriptPaste";
import { ApForm } from "./ApCredits";
import { GenedTicks } from "./GenedTicks";
import { AddCourse, type MineProps } from "./MyCourses";

const TAKEN_TABS = [
  ["course", "Type a course"],
  ["transcript", "Transcript"],
  ["exams", "Exam scores"],
  ["geneds", "Gen-eds"],
] as const;
export type TakenTab = (typeof TAKEN_TABS)[number][0];


/** "Add what you've taken" (#243): typing a course, pasting a transcript, exam scores and ticking off gen-eds, as tabs in one box. */
export function AddTaken({
  apTable,
  ibTable,
  testTable,
  tableError,
  estimated,
  ev,
  ...mine
}: MineProps & { apTable: ApTable | null; ibTable: ApTable | null; testTable: ApTable | null; tableError: boolean; estimated: MyCourse[]; ev: Evaluation | null }) {
  const [tab, setTab] = useState<TakenTab>("course");
  const id = useId();
  const { st, update } = mine;
  // arrow keys, Home and End move between the tabs (the tablist pattern), selecting as they go
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const i = TAKEN_TABS.findIndex(([k]) => k === tab);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TAKEN_TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = TAKEN_TABS[(to + TAKEN_TABS.length) % TAKEN_TABS.length][0];
    setTab(next);
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-tab="${next}"]`)?.focus();
  };
  return (
    <div className="min-w-0 rounded bg-panel p-4 lg:self-start" role="group" aria-labelledby={`${id}-h`} data-testid="add-taken">
      <h3 id={`${id}-h`} className="font-semibold text-heading">
        Add what you&apos;ve taken
      </h3>
      <div role="tablist" aria-label="How to add courses" className="mt-2 flex flex-wrap justify-between gap-x-1 border-b border-line" onKeyDown={onKey}>
        {TAKEN_TABS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            id={`${id}-${k}`}
            data-tab={k}
            aria-selected={tab === k}
            aria-controls={`${id}-panel`}
            tabIndex={tab === k ? 0 : -1}
            onClick={() => setTab(k)}
            className={`-mb-px shrink-0 border-b-2 px-0.5 py-1.5 text-sm font-semibold whitespace-nowrap ${tab === k ? "border-heading text-heading" : "border-transparent text-action hover:border-line"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} className="pt-3">
        {tab === "course" && <AddCourse {...mine} />}
        {tab === "geneds" && <GenedTicks st={st} update={update} ev={ev} />}
        {tab === "transcript" && <TranscriptPaste st={st} update={update} estimated={estimated} />}
        {tab === "exams" && (
          <div className="space-y-4">
            <ApForm st={st} update={update} table={apTable} ibTable={ibTable} testTable={testTable} error={tableError} />
            <ScorePaste st={st} update={update} table={apTable} ibTable={ibTable} />
          </div>
        )}
      </div>
    </div>
  );
}
