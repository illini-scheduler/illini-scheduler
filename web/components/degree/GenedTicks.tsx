"use client";
import Link from "next/link";
import type { Evaluation } from "@/lib/degree";
import type { MyState } from "@/lib/mycourses";
import { isFinished } from "./shared";

/**
 * The Gen-eds tab of "Add what you've taken" (#587): a box for each gen-ed requirement of the picked program. A tick
 * says the whole requirement is met; it's saved with the hand-checked requirements (MyState.ticked), so it reaches the
 * checklist, the four-year plan and the share link. One that courses already fill shows ticked and can't be unticked here.
 */
export function GenedTicks({ st, update, ev }: { st: MyState; update: (s: MyState) => void; ev: Evaluation | null }) {
  if (!st.program)
    return (
      <p className="text-sm">
        <Link href="/degree/" className="font-semibold text-action underline">
          Pick your program on the degree checklist
        </Link>{" "}
        to tick its gen-eds.
      </p>
    );
  if (!ev) return <p className="text-sm text-muted">Loading your program&hellip;</p>;
  const geneds = ev.results.filter((r) => r.group.kind === "gened");
  if (!geneds.length) return <p className="text-sm text-muted">Your program&apos;s checklist lists no gen-eds.</p>;
  return (
    <fieldset className="text-sm">
      <legend className="mb-2 text-muted">Tick the gen-eds you&apos;ve finished. A tick adds no credit hours, so add the courses too if you know them.</legend>
      <ul className="space-y-1">
        {geneds.map((r) => {
          const byCourses = !r.byHand && isFinished(r);
          return (
            <li key={r.group.id}>
              <label className="flex items-start gap-2 py-0.5">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-action"
                  checked={r.byHand || byCourses}
                  disabled={byCourses}
                  onChange={(e) => update({ ...st, ticked: e.target.checked ? [...st.ticked, r.group.id] : st.ticked.filter((t) => t !== r.group.id) })}
                />
                <span>
                  {r.group.name}
                  {byCourses && <span className="text-muted">, met by your courses</span>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
