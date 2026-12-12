"use client";
import { useEffect, useId, useState } from "react";
import { decodeCart } from "@/lib/cart";
import { fmtCredits, totalHours } from "@/lib/credits";
import { finalsSummary } from "@/lib/finals";
import { fmtGpa, fmtTime, termLabel } from "@/lib/format";
import { courseInput, type InputContext } from "@/lib/inputs";
import { planDifferences, readPlans } from "@/lib/plans";
import { prefsFromParams } from "@/lib/prefs";
import { explainEmpty, generate } from "@/lib/schedule";
import Icon from "../ui/Icon";
import { briefTime, type PlanBest } from "./PlanBar";
import { fmtHours, loadCourse } from "./shared";

/**
 * Each plan's best schedule side by side (#119), each ranked by that plan's own must-haves and priorities, with what it
 * does differently from the plan that's open. The open plan comes from the builder as it is now (`live`).
 */
export function PlanCompare({
  activeId,
  live,
  term,
  ctx,
  onPick,
  onClose,
}: {
  activeId: string;
  live: { cart: string; prefs: string; names: string };
  term: string;
  ctx: InputContext;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [rows, setRows] = useState<PlanBest[] | null>(null);
  useEffect(() => {
    let alive = true;
    setRows(null);
    const list = readPlans().plans.map((p) => (p.id === activeId ? { ...p, cart: live.cart, prefs: live.prefs } : p));
    (async () => {
      const out: PlanBest[] = [];
      for (const p of list) {
        const items = decodeCart(p.cart);
        const got = await Promise.allSettled(items.map((c) => loadCourse(c.s, c.n)));
        await new Promise((r) => setTimeout(r, 0)); // one plan at a time, so the page stays responsive
        if (!alive) return;
        const inputs = items.flatMap((c, i) => {
          const r = got[i];
          return r.status === "fulfilled" ? [courseInput(`${c.s} ${c.n}`, r.value, c.locked, term, ctx)] : [];
        });
        const prefs = prefsFromParams(new URLSearchParams(p.prefs ?? ""));
        const res = inputs.length ? generate(inputs, term, prefs) : null;
        const best = res?.schedules[0] ?? null;
        const counted = inputs.filter((i) => i.course.terms[term]?.sections.length && (!best || best.bundles.some((b) => b.course === i.key)));
        const left = res?.emptyCourses ?? [];
        out.push({
          plan: p,
          courses: items.map((c) => `${c.s} ${c.n}`),
          best,
          hours: totalHours(counted.map((i) => i.course.credit_range)),
          note: !items.length
            ? "No courses yet."
            : !best
              ? "No schedule fits this plan's courses and must-haves."
              : left.length
                ? `Leaves out ${left.join(", ")}: ${explainEmpty(inputs.find((x) => x.key === left[0])!, term, prefs)}.`
                : null,
        });
      }
      setRows(out);
    })();
    return () => {
      alive = false;
    };
  }, [activeId, live.cart, live.prefs, live.names, term, ctx]);
  const open = rows?.find((r) => r.plan.id === activeId);
  const metrics = (r: PlanBest): Record<string, string> =>
    r.best
      ? {
          gpa: r.best.stats.expectedGpa === null ? "–" : fmtGpa(r.best.stats.expectedGpa),
          hours: fmtCredits(r.hours),
          off: r.best.stats.daysOff.join(", ") || "none",
          span: r.best.stats.earliest === null ? "–" : `${fmtTime(r.best.stats.earliest)}–${fmtTime(r.best.stats.latest)}`.replace(/:00/g, ""),
          gaps: fmtHours(r.best.stats.gapMinutes),
          finals: finalsSummary(r.best),
        }
      : {};
  const ROWS: [string, string][] = [
    ["gpa", "Expected GPA"],
    ["hours", "Credit hours"],
    ["off", "Days off"],
    ["span", "Day span"],
    ["gaps", "Gaps a week"],
    ["finals", "Finals"],
  ];
  const cell = "px-2 py-1.5 align-top";
  return (
    <section aria-labelledby={id} className="space-y-2 border-t-4 border-navy pt-3" data-testid="plan-compare">
      <div className="flex items-center justify-between gap-2">
        <h2 id={id} className="font-display text-xl font-bold text-heading">
          Compare your plans
        </h2>
        <button type="button" onClick={onClose} aria-label="Close the comparison" className="inline-flex size-8 items-center justify-center rounded text-muted hover:bg-panel hover:text-action">
          <Icon name="x" />
        </button>
      </div>
      <p className="text-sm text-muted">
        The best schedule of each plan for {termLabel(term)}, ranked by that plan&apos;s own must-haves and priorities. Values in bold differ from the plan
        that&apos;s open.
      </p>
      {!rows ? (
        <p role="status">Building each plan&apos;s best schedule…</p>
      ) : (
        <div className="overflow-x-auto rounded border border-line" role="region" aria-labelledby={id} tabIndex={0}>
          <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
            <thead className="bg-panel text-heading">
              <tr>
                <td className={cell} />
                {rows.map((r) => (
                  <th key={r.plan.id} scope="col" className={cell} data-plan={r.plan.name}>
                    <span className="block font-semibold">{r.plan.name}</span>
                    {r.plan.id === activeId ? (
                      <span className="font-normal text-muted">Open now</span>
                    ) : (
                      <button type="button" className="font-semibold text-action underline" onClick={() => onPick(r.plan.id)}>
                        Open {r.plan.name}
                      </button>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-line">
                <th scope="row" className={`${cell} font-semibold whitespace-nowrap text-heading`}>
                  Courses
                </th>
                {rows.map((r) => (
                  <td key={r.plan.id} className={cell}>
                    {r.courses.join(", ") || "none"}
                  </td>
                ))}
              </tr>
              {ROWS.map(([k, label]) => (
                <tr key={k} className="border-t border-line">
                  <th scope="row" className={`${cell} font-semibold whitespace-nowrap text-heading`}>
                    {label}
                  </th>
                  {rows.map((r) => {
                    const v = metrics(r)[k];
                    const differs = !!open?.best && r !== open && v !== undefined && v !== metrics(open)[k];
                    return (
                      <td key={r.plan.id} className={`${cell} tnum ${differs ? "font-semibold text-heading" : ""}`} data-differs={differs || undefined}>
                        {v ?? "–"}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="border-t border-line">
                <th scope="row" className={`${cell} font-semibold whitespace-nowrap text-heading`}>
                  Sections
                </th>
                {rows.map((r) => (
                  <td key={r.plan.id} className={cell}>
                    {r.best && (
                      <ul className="space-y-0.5">
                        {r.best.bundles.map((b) => (
                          <li key={b.course}>
                            {b.course} {b.sections.map((s) => s.code).join(" + ")} <span className="text-muted tnum">{briefTime(b.sections)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {r.note && <p className={r.best ? "mt-1 text-muted" : ""}>{r.note}</p>}
                  </td>
                ))}
              </tr>
              <tr className="border-t border-line">
                <th scope="row" className={`${cell} font-semibold text-heading`}>
                  Different from the open plan
                </th>
                {rows.map((r) => (
                  <td key={r.plan.id} className={`${cell} font-semibold text-heading`} data-testid="plan-diff">
                    {r === open ? <span className="font-normal text-muted">This is the open plan</span> : r.best && open?.best ? planDifferences(open.best, r.best).join(", ") || "Same schedule" : "–"}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
