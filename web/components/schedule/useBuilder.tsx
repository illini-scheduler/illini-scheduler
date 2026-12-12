"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Backup, backupsFor } from "@/lib/backups";
import { type CartItem, decodeCart, encodeCart, onCartChange, parseAt, readCart, writeCart } from "@/lib/cart";
import { hourWarnings, totalHours } from "@/lib/credits";
import { fmtTime, termLabel, termOrder } from "@/lib/format";
import { courseInput, type InputContext, profScoresFor } from "@/lib/inputs";
import { onLinkStateChange, readLinkState, writeLinkState } from "@/lib/linkstate";
import { loadData } from "@/lib/load";
import { activePlan, onPlansChange, openLink, type Plans, readPlans, switchPlan } from "@/lib/plans";
import { hasPrefParams, loadPrefs, prefsFromParams, prefsToParams, PRESETS, savePrefs } from "@/lib/prefs";
import { eligibility, type Eligibility } from "@/lib/restrictions";
import { clashingPairs, type CourseInput, DEFAULT_PREFS, explainEmpty, generate, type GenerateResult, type LockBlame, locksToBlame, type Prefs, warnings } from "@/lib/schedule";
import { openTerms, termDates } from "@/lib/terms";
import type { Section } from "@/lib/types";
import { useAboutYou } from "@/lib/useAboutYou";
import { type Point, setBuildings } from "@/lib/walk";
import { useWeights } from "@/lib/weights";
import { COURSE_COLORS } from "../WeekCalendar";
import { useCourses } from "./useCourses";
import { aboutSummary, crnKey, LEVEL, type MetaLite, mustSummary, type Notice, type W } from "./shared";

/** Every piece of the schedule builder's state and what changes it (#510); the panels in this folder show it. */
export function useBuilder(meta: MetaLite) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [term, setTerm] = useState(meta.next_term);
  const termOptions = useMemo(() => openTerms(meta), [meta]);
  const [termNote, setTermNote] = useState<string | null>(null); // a link's term that isn't open: we open next_term
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [result, setResult] = useState<GenerateResult | null>(null);
  const [blame, setBlame] = useState<LockBlame | null>(null); // when nothing fits: the locks that rule every schedule out
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(false); // after the first run, results follow every change
  const [idx, setIdx] = useState(0);
  const [ready, setReady] = useState(false);
  // a link shown without being saved: past MAX_PLANS (`mine` is your list), or your plan's courses with other rules
  const [shared, setShared] = useState<{ mine: CartItem[]; rules?: { plan: string; name: string | null } } | null>(null);
  const [blockForm, setBlockForm] = useState({ days: 0, s: "17:00", e: "19:00" });
  const [icsError, setIcsError] = useState<string | null>(null);
  const [view, setView] = useState<"week" | "finals" | "travel">("week");
  const [icsFinals, setIcsFinals] = useState(true);
  const [panels, setPanels] = useState({ must: true, soft: true });
  const [moreOpen, setMoreOpen] = useState(false); // must-haves beyond the first three (#238)
  const [customOpen, setCustomOpen] = useState(false); // the priority sliders behind the presets (#238)
  const { me, about, setAbout: setAboutField } = useAboutYou(); // #80
  const autoRun = useRef<number | null>(null); // schedule index to open once a shared link's courses load
  const keepOpen = useRef<string | null>(null); // after a lock from the results, the CRNs of the schedule to stay on
  const [plans, setPlans] = useState<Plans | null>(null); // named schedules (#117)
  const [notice, setNotice] = useState<Notice | null>(null);
  const [comparing, setComparing] = useState(false);
  const activeId = useRef<string | null>(null);
  const plan = plans ? activePlan(plans) : null;
  activeId.current = plan?.id ?? null;

  // Initial state. A share link never overwrites a saved plan (#117): it's one of your plans, fills an empty one, or
  // opens as a new plan. With your plan's courses but other rules, or past MAX_PLANS, it's shown without being saved
  // and you choose what happens to it (D40.2).
  useEffect(() => {
    const params = readLinkState(window.location);
    const t = params.get("t");
    if (t && /^\d{4}-(sp|su|fa|wi)$/.test(t)) {
      if (termOptions.includes(t)) setTerm(t);
      else
        setTermNote(
          termOrder(t) < termOrder(meta.next_term)
            ? `${termLabel(t)} has ended, so this opens in ${termLabel(meta.next_term)}. Your courses are still here.`
            : `${termLabel(t)} isn't out yet, so this opens in ${termLabel(meta.next_term)}. Your courses are still here.`,
        );
    }
    const linkRules = hasPrefParams(params) ? params.toString() : null;
    if (params.has("c")) {
      const fromUrl = decodeCart(params.get("c"));
      const out = openLink(fromUrl, linkRules, params.get("pn"));
      if (out.kind === "full") setShared({ mine: readCart() });
      else if (out.kind === "rules") setShared({ mine: readCart(), rules: { plan: out.plan.name, name: params.get("pn") } });
      else if (out.kind === "created") setNotice({ kind: "created", name: out.plan.name, id: out.plan.id, from: out.from });
      else if (out.kind === "switched") setNotice({ kind: "switched", name: out.plan.name });
      setCart(out.kind === "full" ? fromUrl : readCart());
      // a link with rules, or to one schedule of the list (`i`, as build_schedules in the MCP server gives), opens it
      if (linkRules !== null || params.has("i")) autoRun.current = Math.max(0, Number(params.get("i") ?? 0) || 0);
    } else setCart(readCart());
    if (linkRules !== null) setPrefs(prefsFromParams(params));
    else setPrefs(loadPrefs() ?? DEFAULT_PREFS);
    setPlans(readPlans());
    // On a phone the rules fold away so the results are closer; they stay open on a wide screen.
    if (!window.matchMedia("(min-width: 1024px)").matches) setPanels({ must: false, soft: false });
    setReady(true);
    const offCart = onCartChange(() => {
      setShared((s) => (s?.rules ? s : null)); // the link's rules wait for an answer; a shared list is now yours
      setCart(readCart());
      setPlans(readPlans());
    });
    // another tab switched plans: follow it, so this tab doesn't write one plan's rules into another
    const offPlans = onPlansChange(() => {
      const p = readPlans();
      setPlans(p);
      if (activeId.current && p.active !== activeId.current) {
        setCart(readCart());
        setPrefs(loadPrefs() ?? DEFAULT_PREFS);
        setResult(null);
      }
    });
    return () => {
      offCart();
      offPlans();
    };
  }, [meta.next_term, termOptions]); // once: meta comes from the build

  // Keep the URL shareable (courses + term + rules + which schedule + the plan's name) and remember rules locally.
  const written = useRef<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    // after `#`, which is never sent to a server (#475); an old `?` link moves there
    const params = new URLSearchParams();
    params.set("t", term);
    if (cart.length) params.set("c", encodeCart(cart));
    prefsToParams(prefs, params);
    if (result && idx > 0) params.set("i", String(idx));
    const name = shared ? readLinkState(window.location).get("pn") : plan && plan.name !== "Plan A" ? plan.name : null;
    if (name) params.set("pn", name);
    written.current = writeLinkState(params);
    if (!shared) savePrefs(prefs);
  }, [cart, term, prefs, ready, idx, result, shared, plan]);
  useEffect(() => onLinkStateChange(() => written.current), []);

  /** After the active plan changed: show its courses and rules, and its schedules when `show` (or results were on). */
  const afterSwitch = (show: boolean) => {
    setShared(null);
    setResult(null);
    setBlame(null);
    setIdx(0);
    keepOpen.current = null;
    lastRun.current = null;
    setCart(readCart());
    setPrefs(loadPrefs() ?? DEFAULT_PREFS);
    setPlans(readPlans());
    autoRun.current = show || auto ? 0 : null;
    if (!show && !auto) setAuto(false);
  };
  const switchTo = (id: string, show = false) => {
    if (id === plan?.id) return;
    setNotice(null);
    switchPlan(id);
    afterSwitch(show);
  };

  const { courses, loadErrors } = useCourses(cart);

  // Each lecturer's best-pick score for the chosen term, exactly as the course page ranks them (#49).
  const scoreWeights = useWeights();
  const ctx = useMemo<InputContext>(
    () => ({ rmpPrior: meta.rmpPrior ?? null, priors: meta.scorePriors ?? null, weights: scoreWeights, me, termDates: meta.termDates }),
    [meta.rmpPrior, meta.scorePriors, scoreWeights, me, meta.termDates],
  );
  const profRanks = useMemo(() => {
    const out: Record<string, { scores: Record<string, number | null>; best: string | null }> = {};
    for (const [key, course] of Object.entries(courses)) {
      const r = profScoresFor(course, term, ctx.priors, ctx.weights);
      if (r) out[key] = r;
    }
    return out;
  }, [courses, term, ctx]);
  /** Each section's eligibility for this student (#81), by CRN, for the courses in the cart. */
  const elig = useMemo(() => {
    const m = new Map<string, Eligibility>();
    for (const c of Object.values(courses)) for (const x of c.terms[term]?.sections ?? []) m.set(x.crn, eligibility(x.text, me));
    return m;
  }, [courses, term, me]);
  const inputs: CourseInput[] = useMemo(
    () =>
      cart
        .filter((c) => courses[`${c.s} ${c.n}`])
        .map((c) => {
          const key = `${c.s} ${c.n}`;
          const at = (c.at ?? []).flatMap((v) => parseAt(v) ?? []);
          return { ...courseInput(key, courses[key], c.locked, term, ctx, profRanks[key]?.scores), ...(at.length ? { at } : {}) };
        }),
    [cart, courses, profRanks, term, ctx],
  );
  const loaded = inputs.length + loadErrors.length >= cart.length;

  // Building locations for walking times (#94); every run waits for them, and without them rushed walks fall back
  // to campus areas.
  const buildings = useRef<Promise<void> | null>(null);
  useEffect(() => {
    buildings.current = loadData<{ buildings: Record<string, Point> }>("buildings.json")
      .then((d) => setBuildings(d.buildings))
      .catch(() => setBuildings(null));
  }, []);

  const lastRun = useRef<{ inputs: CourseInput[]; term: string; prefs: Prefs } | null>(null);
  const run = useCallback(
    (openIndex = 0) => {
      lastRun.current = { inputs, term, prefs };
      setBusy(true);
      setAuto(true);
      void (buildings.current ?? Promise.resolve()).then(() => setTimeout(() => {
        const r = generate(inputs, term, prefs);
        setResult(r);
        setBlame(r.schedules.length ? null : locksToBlame(inputs, term, prefs));
        // locking a section of the schedule on screen keeps it on screen: it is still in the (smaller) top list
        const kept = keepOpen.current === null ? -1 : r.schedules.findIndex((x) => crnKey(x) === keepOpen.current);
        keepOpen.current = null;
        setIdx(kept >= 0 ? kept : Math.min(openIndex, Math.max(0, r.schedules.length - 1)));
        setBusy(false);
      }, 10));
    },
    [inputs, term, prefs],
  );

  // Shared link with rules: regenerate the same schedules once every course has loaded.
  useEffect(() => {
    if (autoRun.current === null || !cart.length || !loaded) return;
    const i = autoRun.current;
    autoRun.current = null;
    run(i);
  }, [loaded, cart.length, run]);

  // Once schedules have been generated, they follow every change to the courses, term, rules and priorities.
  useEffect(() => {
    if (!auto || autoRun.current !== null || !loaded) return;
    const last = lastRun.current;
    if (last && last.inputs === inputs && last.term === term && last.prefs === prefs) return; // already shown
    if (!inputs.length) {
      setResult(null);
      return;
    }
    const t = setTimeout(() => run(0), 250);
    return () => clearTimeout(t);
  }, [auto, loaded, inputs, term, prefs, run]);

  const colorOf = useCallback((course: string) => COURSE_COLORS[Math.max(0, cart.findIndex((c) => `${c.s} ${c.n}` === course)) % COURSE_COLORS.length], [cart]);
  const sched = result?.schedules[idx] ?? null;
  const warns = warnings(inputs, term, sched, termLabel(term), (course, s) => {
    const e = elig.get(s.crn);
    if (!e || e.status === "open" || e.status === "ok") return null;
    const locked = cart.find((c) => `${c.s} ${c.n}` === course)?.locked.includes(s.crn); // itemOf is declared below
    if (e.status === "no") return `${course} ${s.code} (CRN ${s.crn}) ${locked ? "is locked, but its restriction leaves you out" : "is restricted to students you aren't"}: ${e.because.join(" ")}`;
    return `${course} ${s.code} (CRN ${s.crn}) may be restricted: ${e.because.join(" ")}${aboutSummary(me) ? "" : " Fill in About you to check."}`;
  });
  const backups = useMemo(() => (sched ? backupsFor(sched, inputs, term, prefs) : []), [sched, inputs, term, prefs]);
  /** Swap a backup in (#76): lock its sections, and stay on the schedule that has it with everything else unchanged. */
  const swapBackup = (course: string, bk: Backup) => {
    const it = itemOf(course);
    if (!it || !sched) return;
    keepOpen.current = crnKey({ ...sched, bundles: sched.bundles.map((b) => (b.course === course ? bk.bundle : b)) });
    updateItem(it.s, it.n, (c) => ({ ...c, locked: bk.bundle.crns }));
  };
  // credit hours (#82): the generated schedule's courses once there is one, else what's in the cart and offered this term
  const offered = inputs.filter((i) => i.course.terms[term]?.sections.length);
  const counted = sched ? offered.filter((i) => sched.bundles.some((b) => b.course === i.key)) : offered;
  const hoursRange = totalHours(counted.map((i) => i.course.credit_range));
  const cartHours = totalHours(offered.map((i) => i.course.credit_range));
  const hourWarns = hourWarnings(
    hoursRange,
    counted.length,
    term,
    termLabel(term),
    counted.filter((i) => i.course.credit_range[0] && i.course.credit_range[0] !== i.course.credit_range[1]).map((i) => i.key),
    !!sched,
  );
  const updateItem = (s: string, n: string, f: (c: CartItem) => CartItem) => writeCart(cart.map((c) => (c.s === s && c.n === n ? f(c) : c)));
  const remove = (s: string, n: string) => writeCart(cart.filter((c) => !(c.s === s && c.n === n)));
  const itemOf = (course: string) => cart.find((c) => `${c.s} ${c.n}` === course);
  const isLockedSec = (course: string, crn: string) => !!itemOf(course)?.locked.includes(crn);
  /** Lock a section of the schedule on screen (#67): every schedule from now on has it. Unlocking frees it again. */
  const toggleLock = (course: string, sec: Section) => {
    const it = itemOf(course);
    if (!it) return;
    const block = courses[course]?.terms[term];
    const sameComponent = (crn: string) => block?.sections.some((x) => x.crn === crn && x.component === sec.component) ?? false;
    if (sched) keepOpen.current = crnKey(sched);
    updateItem(it.s, it.n, (c) => ({ ...c, locked: c.locked.includes(sec.crn) ? c.locked.filter((x) => x !== sec.crn) : [...c.locked.filter((x) => !sameComponent(x)), sec.crn] }));
  };
  /** Lock every section of the schedule on screen (#138), or free every course again. One write, so the URL updates once. */
  const lockAll = (on: boolean) => {
    if (on && sched) keepOpen.current = crnKey(sched);
    writeCart(cart.map((c) => (on ? { ...c, locked: sched?.bundles.find((b) => b.course === `${c.s} ${c.n}`)?.crns ?? c.locked } : { ...c, locked: [], at: [] })));
  };
  const unlockCourse = (course: string) => {
    const it = itemOf(course);
    if (it) updateItem(it.s, it.n, (c) => ({ ...c, locked: [], at: [] }));
  };
  /** A section's first timed meeting as a time lock ("21-660"), when another section of its kind meets then too (#139). */
  const atOf = (course: string, sec: Section): string | null => {
    const m = sec.meetings.find((x) => x.s !== null);
    if (!m) return null;
    const same = courses[course]?.terms[term]?.sections.filter((x) => x.component === sec.component && x.meetings.some((y) => y.d === m.d && y.s === m.s)) ?? [];
    return same.length > 1 ? `${m.d}-${m.s}` : null;
  };
  const hasAt = (course: string, at: string) => !!itemOf(course)?.at?.includes(at);
  /** Keep the course at this time in every schedule, in any section that meets then (#139). */
  const toggleAt = (course: string, at: string) => {
    const it = itemOf(course);
    if (!it) return;
    if (sched) keepOpen.current = crnKey(sched);
    updateItem(it.s, it.n, (c) => ({ ...c, at: c.at?.includes(at) ? c.at.filter((x) => x !== at) : [...(c.at ?? []), at] }));
  };
  const set = <K extends keyof Prefs>(k: K, v: Prefs[K]) => setPrefs((p) => ({ ...p, [k]: v }));
  const setW = (k: W, v: number) => setPrefs((p) => ({ ...p, weights: { ...p.weights, [k]: v } }));
  const dates = termDates(term, meta.termDates);
  const missing = result ? result.emptyCourses.map((k) => ({ key: k, why: explainEmpty(inputs.find((x) => x.key === k)!, term, prefs) })) : [];
  const clashes = result && !result.schedules.length ? clashingPairs(inputs, term, prefs) : [];
  const lockedCourses = inputs.filter((i) => i.locked.some((crn) => i.course.terms[term]?.sections.some((s) => s.crn === crn))).map((i) => i.key);
  const must = mustSummary(prefs);
  const wKeys = Object.keys(DEFAULT_PREFS.weights) as W[];
  const preset = PRESETS.find((p) => wKeys.every((k) => p.weights[k] === prefs.weights[k]));
  const softChanged = wKeys.some((k) => prefs.weights[k] !== DEFAULT_PREFS.weights[k]) || prefs.softEarly !== DEFAULT_PREFS.softEarly || prefs.softLate !== DEFAULT_PREFS.softLate;
  const mustDefault = must.length === 0;
  // the rules under More options that differ from a fresh visit, so a folded "More options" still says they're on (#238)
  const moreOn = [prefs.lunch, prefs.blocked.length > 0, prefs.noRushedWalks, prefs.includeSpecial, !prefs.eligibleOnly].filter(Boolean).length;

  const weightRow = (k: W, label: React.ReactNode, ariaLabel: string, disabled = false, note?: string) => (
    <div key={k} className={`grid grid-cols-[minmax(0,1fr)_6.5rem_3.75rem] items-center gap-x-2 ${disabled ? "opacity-50" : ""}`}>
      <span>
        {label}
        {note && <span className="block text-sm text-muted">{note}</span>}
      </span>
      <input
        type="range"
        min={0}
        max={3}
        step={1}
        value={disabled ? 0 : prefs.weights[k]}
        disabled={disabled}
        onChange={(e) => setW(k, Number(e.target.value))}
        aria-label={ariaLabel}
        aria-valuetext={LEVEL[prefs.weights[k]]}
        className="w-full accent-action"
      />
      <span className={`text-sm ${prefs.weights[k] ? "font-semibold text-heading" : "text-muted"}`}>{disabled ? "Off" : LEVEL[prefs.weights[k]]}</span>
    </div>
  );
  const timeSelect = (value: number, options: number[], onChange: (v: number) => void, label: string) => (
    <select className="rounded border border-line bg-white px-1 py-0.5 text-sm" value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label}>
      {options.map((t) => (
        <option key={t} value={t}>
          {fmtTime(t)}
        </option>
      ))}
    </select>
  );

  return { meta, cart, setCart, term, setTerm, termOptions, termNote, courses, loadErrors, prefs, setPrefs, result, setResult, blame, busy, auto, idx, setIdx, ready, shared, setShared, blockForm, setBlockForm, icsError, setIcsError, view, setView, icsFinals, setIcsFinals, panels, setPanels, moreOpen, setMoreOpen, customOpen, setCustomOpen, me, about, setAboutField, plans, setPlans, notice, setNotice, comparing, setComparing, plan, afterSwitch, switchTo, ctx, profRanks, elig, inputs, run, colorOf, sched, warns, backups, swapBackup, offered, hoursRange, cartHours, hourWarns, updateItem, remove, isLockedSec, toggleLock, lockAll, unlockCourse, atOf, hasAt, toggleAt, set, dates, missing, clashes, lockedCourses, must, preset, softChanged, mustDefault, moreOn, weightRow, timeSelect };
}

export type Builder = ReturnType<typeof useBuilder>;
