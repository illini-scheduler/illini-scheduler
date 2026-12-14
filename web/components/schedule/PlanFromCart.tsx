"use client";
import Link from "next/link";
import { useState } from "react";
import { termLabel } from "@/lib/format";
import { readMine, writeMine } from "@/lib/mycourses";
import { addCourses, termIndex } from "@/lib/plan";
import Icon from "../ui/Icon";

/**
 * The builder's "Add to four-year plan" (#526): the cart's courses go into the plan's term the builder is on. Only for
 * terms ahead: what a student takes now belongs in My courses as in progress, which the plan counts as done.
 */
export function PlanFromCart({ codes, term, nextTerm }: { codes: string[]; term: string; nextTerm: string }) {
  const [said, say] = useState<string | null>(null);
  if (!codes.length || !(termIndex(term) >= termIndex(nextTerm))) return null;
  const add = () => {
    const st = readMine();
    const r = addCourses(st.plan, term, codes, new Set(st.courses.map((c) => `${c.s} ${c.n}`)));
    if (r.added.length) writeMine({ ...st, plan: r.plan });
    const parts = [
      r.added.length ? `Added ${r.added.join(", ")} to ${termLabel(term)}.` : `Nothing new to add to ${termLabel(term)}.`,
      ...r.elsewhere.map(([c, t]) => `${c} is already planned for ${termLabel(t)}.`),
      r.done.length ? `${r.done.join(", ")} ${r.done.length === 1 ? "is" : "are"} in My courses.` : "",
    ];
    say(parts.filter(Boolean).join(" "));
  };
  return (
    <div className="mt-2 text-sm">
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded border border-action bg-white px-2 py-1 font-semibold text-action hover:bg-action-tint"
        onClick={add}
        data-testid="plan-from-cart"
      >
        <Icon name="plus" />
        Add to four-year plan
      </button>
      {said && (
        <p className="mt-1" role="status" data-testid="plan-from-cart-said">
          {said}{" "}
          <Link href="/plan/" className="font-semibold text-action underline hover:text-action-dark">
            Open four-year plan
          </Link>
        </p>
      )}
    </div>
  );
}
