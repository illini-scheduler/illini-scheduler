"use client";
import { encodeCart, writeCart } from "@/lib/cart";
import { createPlan, deletePlan, MAX_PLANS, readPlans, renamePlan, restorePlan, switchPlan } from "@/lib/plans";
import { loadPrefs } from "@/lib/prefs";
import { DEFAULT_PREFS } from "@/lib/schedule";
import Toast from "../ui/Toast";
import { PlanBar } from "./PlanBar";
import { PlanCompare } from "./PlanCompare";
import { BANNER, BTN_MAIN, BTN_SECOND, mustSummary, prefsParams } from "./shared";
import type { Builder } from "./useBuilder";

export function Banners({ b }: { b: Builder }) {
  const { cart, setCart, term, prefs, setPrefs, result, setResult, shared, setShared, plans, setPlans, notice, setNotice, comparing, setComparing, plan, afterSwitch, switchTo, ctx, inputs, generateNow, must } = b;
  return (
    <>
      {plans && plan && (
        <PlanBar
          plans={plans}
          plan={plan}
          comparing={comparing}
          onCompare={() => setComparing((c) => !c)}
          onSwitch={(id) => switchTo(id)}
          onNew={(copy) => {
            setNotice(null);
            // a new plan starts blank: no courses and the default must-haves and priorities; Duplicate copies (D40.3)
            if (createPlan(copy ? { copyOf: plan.id } : {})) afterSwitch(false);
          }}
          onRename={(name) => setPlans(renamePlan(plan.id, name))}
          onDelete={() => {
            const r = deletePlan(plan.id);
            if (!r) return;
            afterSwitch(false);
            setNotice({ kind: "deleted", deleted: r.deleted });
          }}
        />
      )}
      {/* one shared-link banner at a time, with at most two actions; short notices are toasts (#240) */}
      {notice?.kind === "created" ? (
        <div className={BANNER} role="status" data-testid="link-banner" data-kind="created">
          <p>
            You opened a shared schedule, so it&apos;s a new plan, &ldquo;{notice.name}&rdquo;. Your other plans are unchanged.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={BTN_MAIN} onClick={() => switchTo(notice.from.id)}>
              Back to {notice.from.name}
            </button>
            <button
              type="button"
              className={BTN_SECOND}
              onClick={() => {
                deletePlan(notice.id);
                setNotice(null);
                if (readPlans().active !== notice.from.id) switchPlan(notice.from.id);
                afterSwitch(false);
              }}
            >
              Don&apos;t keep it
            </button>
          </div>
        </div>
      ) : shared?.rules && plan ? (
        <div className={BANNER} role="status" data-testid="link-banner" data-kind="rules">
          <p>
            This link has the same courses as your plan &ldquo;{plan.name}&rdquo; with different must-haves or priorities. They&apos;re used below but
            aren&apos;t saved until you choose.
          </p>
          <details className="mt-1 text-sm">
            <summary className="cursor-pointer text-action">How they differ</summary>
            <p className="mt-1">
              The link&apos;s must-haves: {must.join(", ") || "none"}. {plan.name}&apos;s: {mustSummary(loadPrefs() ?? DEFAULT_PREFS).join(", ") || "none"}.
            </p>
          </details>
          <div className="mt-2 flex flex-wrap gap-2">
            {plans && plans.plans.length >= MAX_PLANS ? (
              // no room for another plan: the link's rules can still go into this one
              <button type="button" className={BTN_MAIN} onClick={() => setShared(null)}>
                Use them in {plan.name}
              </button>
            ) : (
              <button
                type="button"
                className={BTN_MAIN}
                onClick={() => {
                  if (createPlan({ name: shared.rules?.name ?? "Shared plan", cart: encodeCart(cart), prefs: prefsParams(prefs) })) afterSwitch(true);
                }}
              >
                Save as a new plan
              </button>
            )}
            <button
              type="button"
              className={BTN_SECOND}
              onClick={() => {
                setPrefs(loadPrefs() ?? DEFAULT_PREFS);
                setShared(null);
              }}
            >
              Keep {plan.name}&apos;s
            </button>
          </div>
        </div>
      ) : shared && !shared.rules ? (
        <div className={BANNER} role="status" data-testid="link-banner" data-kind="full">
          <p>You opened a shared schedule. You already have {MAX_PLANS} plans, the most this browser keeps, so it isn&apos;t saved as a new plan.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className={BTN_MAIN}
              onClick={() => {
                writeCart(cart);
                setShared(null);
              }}
            >
              Replace {plan ? `“${plan.name}”` : "my plan"} with it
            </button>
            <button
              type="button"
              className={BTN_SECOND}
              onClick={() => {
                setCart(shared.mine);
                setPrefs(loadPrefs() ?? DEFAULT_PREFS);
                setShared(null);
                setResult(null);
              }}
            >
              Back to my plan
            </button>
          </div>
        </div>
      ) : null}
      {notice?.kind === "switched" && (
        <Toast key={`switched-${notice.name}`} onDone={() => setNotice(null)}>
          This link is your plan &ldquo;{notice.name}&rdquo;, so that plan is open.
        </Toast>
      )}
      {notice?.kind === "deleted" && (
        <Toast key={`deleted-${notice.deleted.plan.id}`} ms={8000} onDone={() => setNotice(null)}>
          <span>Deleted &ldquo;{notice.deleted.plan.name}&rdquo;.</span>
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => {
              if (restorePlan(notice.deleted)) afterSwitch(false);
              setNotice(null);
            }}
          >
            Undo
          </button>
        </Toast>
      )}
      {comparing && plans && plans.plans.length > 1 && (
        <PlanCompare
          term={term}
          ctx={ctx}
          activeId={plans.active}
          live={{ cart: encodeCart(cart), prefs: prefsParams(prefs), names: plans.plans.map((p) => `${p.id}:${p.name}`).join() }}
          onPick={(id) => {
            setComparing(false);
            if (id === plan?.id) {
              if (!result && inputs.length) generateNow();
            } else switchTo(id, true);
          }}
          onClose={() => setComparing(false)}
        />
      )}
    </>
  );
}
