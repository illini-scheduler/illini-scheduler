"use client";
import { useEffect, useId, useRef, useState } from "react";
import { daysStr, fmtTime } from "@/lib/format";
import { MAX_NAME, MAX_PLANS, type Plan, type Plans } from "@/lib/plans";
import type { Schedule } from "@/lib/schedule";
import type { Section } from "@/lib/types";
import Icon from "../ui/Icon";

/** The plan switcher (#118). Each plan keeps its own courses, locks and must-haves, so its own share link and .ics. */
export function PlanBar({
  plans,
  plan,
  comparing,
  onCompare,
  onSwitch,
  onNew,
  onRename,
  onDelete,
}: {
  plans: Plans;
  plan: Plan;
  comparing: boolean;
  onCompare: () => void;
  onSwitch: (id: string) => void;
  onNew: (copy: boolean) => void;
  onRename: (name: string) => void;
  onDelete: () => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [open, setOpen] = useState(false); // one "Plan: name" control opens the rest (#240)
  const box = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useEffect(() => setRenaming(null), [plan.id]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const full = plans.plans.length >= MAX_PLANS;
  const fullNote = `${MAX_PLANS} plans is the most this browser keeps: delete one first`;
  const count = (p: Plan) => (p.cart ? p.cart.split(",").length : 0);
  const pick = (f: () => void) => () => {
    setOpen(false);
    f();
  };
  const item = "flex w-full items-center gap-2 rounded px-2 text-left leading-9 font-semibold text-action hover:bg-action-tint disabled:text-muted disabled:hover:bg-transparent";
  return (
    <section ref={box} aria-label="Plans" className="relative space-y-2" data-testid="plans">
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex max-w-full items-center gap-1.5 rounded border border-line bg-white px-3 leading-9 hover:border-action"
        data-testid="plan-menu-toggle"
      >
        <span className="text-muted">Plan:</span>
        <span className="truncate font-semibold text-heading">{plan.name}</span>
        {plans.plans.length > 1 && <span className="shrink-0 text-sm text-muted tnum">of {plans.plans.length}</span>}
        <Icon name="chevronDown" className={`shrink-0 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
      </button>
      <div
        id={menuId}
        hidden={!open}
        className="absolute left-0 z-30 w-80 max-w-[calc(100vw-2rem)] rounded border border-line bg-white p-1 shadow-lg"
        data-testid="plan-menu"
      >
        <div role="group" aria-label="Open a plan" className="border-b border-line pb-1">
          {plans.plans.map((p) => {
            const on = p.id === plan.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={pick(() => onSwitch(p.id))}
                className={`flex w-full items-center gap-2 rounded px-2 text-left leading-9 hover:bg-action-tint ${on ? "font-semibold text-heading" : "text-action"}`}
              >
                <Icon name="check" className={on ? "shrink-0 text-action" : "shrink-0 invisible"} />
                <span className="truncate">{p.name}</span>
                <span className="ml-auto shrink-0 text-sm text-muted tnum" aria-hidden>
                  {count(p)}
                </span>
                <span className="sr-only">
                  , {count(p)} course{count(p) === 1 ? "" : "s"}
                </span>
              </button>
            );
          })}
        </div>
        <div className="pt-1">
          <button type="button" className={item} disabled={full} title={full ? fullNote : "An empty plan: no courses, and the default must-haves and priorities"} onClick={pick(() => onNew(false))}>
            <Icon name="plus" />
            New plan
          </button>
          <button
            type="button"
            className={item}
            disabled={full}
            title={full ? fullNote : "A copy to change, like “Plan B if CS 225 fills”"}
            aria-label={`Duplicate ${plan.name}`}
            onClick={pick(() => onNew(true))}
          >
            <Icon name="copy" />
            Duplicate
          </button>
          <button type="button" className={item} aria-label={`Rename ${plan.name}`} onClick={pick(() => setRenaming(plan.name))}>
            <span aria-hidden className="w-4 shrink-0" />
            Rename
          </button>
          <button type="button" className={item} disabled={plans.plans.length < 2} aria-label={`Delete ${plan.name}`} onClick={pick(onDelete)}>
            <Icon name="x" />
            Delete
          </button>
          {plans.plans.length > 1 && (
            <button type="button" className={item} aria-pressed={comparing} onClick={pick(onCompare)}>
              <Icon name="table" />
              {comparing ? "Close the comparison" : "Compare plans"}
            </button>
          )}
        </div>
      </div>
      {renaming !== null && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onRename(renaming);
            setRenaming(null);
          }}
        >
          <label className="block">
            <span className="text-sm font-semibold text-heading">New name for {plan.name}</span>
            <input
              autoFocus
              value={renaming}
              maxLength={MAX_NAME}
              placeholder="Plan B if CS 225 fills"
              onChange={(e) => setRenaming(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setRenaming(null);
              }}
              className="mt-1 block w-72 max-w-full rounded border border-line bg-white px-2 py-1.5"
            />
          </label>
          <button type="submit" className="rounded bg-action px-3 leading-9 font-semibold text-white hover:bg-action-dark disabled:opacity-50" disabled={!renaming.trim()}>
            Save
          </button>
          <button type="button" className="leading-9 font-semibold text-action underline" onClick={() => setRenaming(null)}>
            Cancel
          </button>
        </form>
      )}
    </section>
  );
}

export type PlanBest = { plan: Plan; courses: string[]; best: Schedule | null; hours: [number, number]; note: string | null };

/** "MWF 2:00pm" for the first timed meeting of a course's sections (an online lecture's discussion still has a time). */
export const briefTime = (secs: Section[]) => {
  const m = secs.flatMap((s) => s.meetings).find((x) => x.s !== null);
  return m ? `${daysStr(m.d)} ${fmtTime(m.s)}` : "no set time";
};
