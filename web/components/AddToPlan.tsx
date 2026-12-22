"use client";
import Link from "next/link";
import { createContext, useEffect, useState } from "react";
import { termLabel } from "@/lib/format";
import { EMPTY, onMineChange, readMine, writeMine, type MyState } from "@/lib/mycourses";
import { addableTerms, moveToTerm, offeringWarning, type Plan, plannedIn } from "@/lib/plan";
import Icon from "./ui/Icon";

/** When each course usually runs (search.json `o`, by course code), provided by the degree checklist for its Add to plan menus. */
export const OfferingPatterns = createContext<Map<string, string | undefined>>(new Map());

/**
 * A course's Add to plan menu (#526): pick a term and the course goes into the four-year plan there, or moves there
 * when it's already planned. A course in My courses counts as done, so it offers no menu. `compact` (the degree
 * checklist's narrow action column) shows a shorter label; the accessible name stays the full action. With the
 * course's offering pattern (`o`), a term it doesn't usually run in is warned about under the button once chosen
 * (#116); the course still goes in, because the pattern is only a pattern.
 */
export function PlanPicker({
  code,
  plan,
  nextTerm,
  done,
  onPlace,
  pattern,
  compact = false,
  pageLink = false,
}: {
  code: string;
  plan: Plan;
  nextTerm: string;
  done: boolean;
  onPlace: (plan: Plan) => void;
  pattern?: string;
  compact?: boolean;
  pageLink?: boolean;
}) {
  const at = plannedIn(plan, code);
  if (done) return null;
  const terms = addableTerms(plan, nextTerm);
  const label = at ? `In plan: ${termLabel(at)}` : compact ? "Plan" : "Add to plan";
  const warning = at ? offeringWarning(pattern, at, termLabel(at)) : null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <label
        className={`relative inline-flex cursor-pointer items-center gap-1 rounded border font-semibold focus-within:ring-2 focus-within:ring-action ${at ? "border-heading bg-heading text-white" : "border-action bg-white text-action hover:bg-action-tint"} ${compact ? "px-2 py-1 text-sm" : "px-3 leading-9"}`}
        data-testid="add-to-plan"
        data-term={at ?? ""}
      >
        <Icon name={at ? "check" : "plus"} />
        {label}
        <select
          className="absolute inset-0 cursor-pointer opacity-0"
          value=""
          aria-label={at ? `${code} is planned for ${termLabel(at)}: move it to another term` : `Add ${code} to your four-year plan`}
          onChange={(e) => e.target.value && onPlace(moveToTerm(plan, code, e.target.value))}
        >
          <option value="">{at ? "Move to…" : "Add to…"}</option>
          {terms
            .filter((t) => t !== at)
            .map((t) => (
              <option key={t} value={t}>
                {termLabel(t)}
              </option>
            ))}
        </select>
      </label>
      {warning && (
        <span className="basis-full text-sm font-semibold text-ink" role="status" data-testid="offering-warning">
          {warning} You can keep it, but check Course Explorer before you plan around it.
        </span>
      )}
      {pageLink && at && (
        <Link href="/plan/" className="inline-flex items-center gap-1 font-semibold text-action underline-offset-2 hover:underline" data-testid="open-plan">
          Open four-year plan
          <Icon name="chevronRight" />
        </Link>
      )}
    </span>
  );
}

/** The course page's Add to plan: reads and writes the saved plan, so it shows up on /plan/ and in the checklist. */
export default function AddToPlan({ subject, number, nextTerm }: { subject: string; number: string; nextTerm: string }) {
  const [st, setSt] = useState<MyState | null>(null);
  useEffect(() => {
    const sync = () => setSt(readMine());
    sync();
    return onMineChange(sync);
  }, []);
  const code = `${subject} ${number}`;
  const mine = st ?? EMPTY;
  const done = mine.courses.some((c) => `${c.s} ${c.n}` === code);
  if (!st) return null;
  return <PlanPicker code={code} plan={mine.plan} nextTerm={nextTerm} done={done} onPlace={(plan) => writeMine({ ...readMine(), plan })} pageLink />;
}
