"use client";
import Link from "next/link";
import { writeCart } from "@/lib/cart";
import { fmtCredits } from "@/lib/credits";
import { courseHref, termLabel, termOrder } from "@/lib/format";
import { tabTerms } from "@/lib/terms";
import SearchBox from "../SearchBox";
import Icon from "../ui/Icon";
import { PlanFromCart } from "./PlanFromCart";
import { COMPONENT_NAMES, sectionLabel } from "./shared";
import type { Builder } from "./useBuilder";

export function CoursesPanel({ b }: { b: Builder }) {
  const { meta, cart, term, setTerm, termOptions, termNote, courses, loadErrors, ready, elig, colorOf, offered, cartHours, updateItem, remove } = b;
  return (
    <>
      <section aria-labelledby="cart-h" className="space-y-3 border-t-4 border-navy pt-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="cart-h" className="font-display text-xl font-bold text-heading">
            Your courses
          </h2>
          <select className="min-w-0 max-w-[11rem] rounded border border-line bg-white px-2 py-1.5" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Term">
            {termOptions.map((t) => (
              <option key={t} value={t}>
                {termLabel(t)}
              </option>
            ))}
            {tabTerms(meta.current_term)
              .filter((t) => termOrder(t) > termOrder(termOptions[termOptions.length - 1]))
              .map((t) => (
                <option key={t} value={t} disabled>
                  {termLabel(t)} (not out yet)
                </option>
              ))}
          </select>
        </div>
        {termNote && (
          <p className="flex items-start gap-2" role="status">
            <Icon name="alert" className="mt-1" />
            {termNote}
          </p>
        )}
        <SearchBox
          nextTerm={meta.next_term}
          withCart
          placeholder="Add a course or CRN: cs124, 31152…"
          onPick={(s, n, crn) =>
            writeCart(cart.some((c) => c.s === s && c.n === n) ? cart.map((c) => (crn && c.s === s && c.n === n ? { ...c, locked: [crn] } : c)) : [...cart, { s, n, locked: crn ? [crn] : [] }])
          }
        />
        {ready && !cart.length && <p className="text-muted">Your cart is empty. Search above (a CRN adds that exact section), or add courses from a course page or the gen-ed finder.</p>}
        {loadErrors.length > 0 && (
          <p className="flex items-start gap-2" role="alert">
            <Icon name="alert" className="mt-1" />
            Couldn&apos;t load {loadErrors.join(", ")}.
          </p>
        )}
        <ul className="border-t border-line" data-testid="cart">
          {cart.map((c) => {
            const key = `${c.s} ${c.n}`;
            const course = courses[key];
            const block = course?.terms[term];
            const comps = block ? [...new Set(block.sections.map((s) => s.component))].sort((a, b) => (a === "primary" ? -1 : b === "primary" ? 1 : a.localeCompare(b))) : [];
            const prim = block?.sections.filter((s) => s.component === "primary") ?? [];
            const lockedCodes = block ? block.sections.filter((s) => c.locked.includes(s.crn)).map((s) => s.code) : [];
            return (
              <li key={key} className={`course-swatch border-b border-l-4 border-b-line py-3 pl-3 ${colorOf(key)}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link href={courseHref(c.s, c.n)} className="font-semibold text-action hover:underline">
                      {key}
                    </Link>{" "}
                    <span>{course?.title ?? "…"}</span>
                    {course && (
                      <span className="block text-sm text-muted">
                        {course.credits.replace(" hours.", "")} credit hours
                      </span>
                    )}
                    {course && block && prim.length > 0 && prim.every((x) => elig.get(x.crn)?.status === "no") && (
                      <span className="mt-0.5 flex items-start gap-1 text-sm font-semibold" data-testid="cart-restricted">
                        <Icon name="alert" className="mt-1 shrink-0" />
                        <span>
                          Every lecture is restricted to students you aren&apos;t: {elig.get(prim[0].crn)!.because[0]}
                        </span>
                      </span>
                    )}
                    {course && (!block || !block.sections.length) && (
                      <span className="mt-0.5 flex items-center gap-1 text-sm font-semibold">
                        <Icon name="alert" />
                        Not offered in {termLabel(term)}
                      </span>
                    )}
                  </div>
                  <button
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded text-muted hover:bg-panel hover:text-action"
                    onClick={() => remove(c.s, c.n)}
                    aria-label={`Remove ${key}`}
                    title="Remove"
                  >
                    <Icon name="x" />
                  </button>
                </div>
                {block && block.sections.length > 0 && (
                  <>
                    {lockedCodes.length > 0 && (
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm" data-testid="cart-locked">
                        <span>
                          <Icon name="lock" className="mr-1 align-[-2px] text-heading" />
                          <span className="font-semibold text-heading">Locked:</span> {lockedCodes.join(", ")}
                        </span>
                        <button
                          type="button"
                          className="font-semibold text-action hover:underline"
                          onClick={() => updateItem(c.s, c.n, (it) => ({ ...it, locked: [] }))}
                          aria-label={`Unlock every section of ${key}`}
                        >
                          Unlock
                        </button>
                      </p>
                    )}
                    <details className="group mt-1" data-testid="pick-sections">
                      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-sm font-semibold text-action hover:underline [&::-webkit-details-marker]:hidden">
                        {lockedCodes.length ? "Change sections" : "Pick sections"}
                        <Icon name="chevronDown" className="transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                      </summary>
                      <div className="mt-2 space-y-1.5">
                        {comps.map((comp) => {
                      // once a lecture is locked, only offer sections from its link group
                      const lockedPrimary = block.sections.find((s) => s.component === "primary" && c.locked.includes(s.crn));
                      const opts = block.sections.filter(
                        (s) => s.component === comp && (comp === "primary" || !lockedPrimary || lockedPrimary.group === "*" || s.group === lockedPrimary.group),
                      );
                      const current = opts.find((s) => c.locked.includes(s.crn))?.crn ?? "";
                      const label = `${COMPONENT_NAMES[comp] ?? comp} for ${key}`;
                      return (
                        <select
                          key={comp}
                          className={`w-full rounded border bg-white px-2 py-1 text-sm ${current ? "border-action font-semibold" : "border-line"}`}
                          value={current}
                          aria-label={`Lock ${label}`}
                          onChange={(e) =>
                            updateItem(c.s, c.n, (it) => ({
                              ...it,
                              locked: [...it.locked.filter((x) => !opts.some((o) => o.crn === x)), ...(e.target.value ? [e.target.value] : [])],
                            }))
                          }
                        >
                          <option value="">{COMPONENT_NAMES[comp] ?? comp}: any section</option>
                          {opts.map((s) => (
                            <option key={s.crn} value={s.crn}>
                              {sectionLabel(s)}
                            </option>
                          ))}
                        </select>
                      );
                    })}
                      </div>
                    </details>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {offered.length > 0 && (
          <p className="mt-2 text-sm text-muted" data-testid="cart-hours">
            Total: <span className="font-semibold text-heading tnum">{fmtCredits(cartHours)}</span> credit hours in {termLabel(term)}
          </p>
        )}
        <PlanFromCart codes={cart.map((c) => `${c.s} ${c.n}`)} term={term} nextTerm={meta.next_term} />
      </section>

    </>
  );
}
