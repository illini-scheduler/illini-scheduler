// Builder rules/weights <-> URL params and localStorage, so share links reproduce the same schedules.
// Only what differs from DEFAULT_PREFS is written. Links from before v0.4.0 (nf=1, 6-digit weights) still open, and
// links with 8-digit weights (before Best professor) keep its default. "oo=1" (Open sections only) and the "open" weight
// are still read from old links, but nothing uses them since seat status stopped being tracked (#409). A lunch break
// ("lu", "lf", "lt", "lm"), no rushed walks ("nw"), the early and late times ("se", "sl") and weights that aren't one of
// PRESETS are ignored too: no control shows them any more (#610, D183).
import { fmtTime } from "./format";
import { DEFAULT_PREFS, type Prefs } from "./schedule";

/** The active plan's must-haves and priorities (lib/plans.ts keeps the other plans). */
export const PREFS_KEY = "illini-scheduler:prefs:v1";
/** The digits of "w" in order. null was the Rate My Professors weight (#281): still written, as 0, so the digits after it
 * keep their places, and ignored in old links. */
const W_ORDER: (keyof Prefs["weights"] | null)[] = ["gpa", null, "early", "daysOff", "compact", "walking", "late", "open", "prof"];
const PARAMS = ["e", "l", "do", "nf", "lu", "lf", "lt", "lm", "oo", "sp", "eo", "nw", "b", "w", "se", "sl"];

const minutes = (v: string | null, lo = 0, hi = 1440): number | null => {
  if (v === null || v === "" || !/^\d+$/.test(v)) return null;
  const n = Number(v);
  return n >= lo && n <= hi ? n : null;
};

export function prefsToParams(p: Prefs, params: URLSearchParams): void {
  for (const k of PARAMS) params.delete(k);
  if (p.earliest !== null) params.set("e", String(p.earliest));
  if (p.latest !== null) params.set("l", String(p.latest));
  if (p.daysOff) params.set("do", String(p.daysOff));
  if (p.includeSpecial) params.set("sp", "1");
  if (!p.eligibleOnly) params.set("eo", "0");
  if (p.blocked.length) params.set("b", p.blocked.map((b) => `${b.d}-${b.s}-${b.e}`).join("."));
  const digits = (w: Prefs["weights"]) => W_ORDER.map((k) => (k ? w[k] : 0)).join("");
  if (digits(p.weights) !== digits(DEFAULT_PREFS.weights)) params.set("w", digits(p.weights));
}

/** Saved or linked rules in one canonical form ("" for the defaults), to tell whether two plans have the same rules. */
export function normPrefs(raw: string | null | undefined): string {
  const params = new URLSearchParams();
  prefsToParams(prefsFromParams(new URLSearchParams(raw ?? "")), params);
  return params.toString();
}

export function hasPrefParams(params: URLSearchParams): boolean {
  return PARAMS.some((k) => params.has(k));
}

export function prefsFromParams(params: URLSearchParams): Prefs {
  const p: Prefs = { ...DEFAULT_PREFS, weights: { ...DEFAULT_PREFS.weights }, blocked: [] };
  p.earliest = minutes(params.get("e"), 0, 1439);
  p.latest = minutes(params.get("l"), 1, 1440);
  p.daysOff = (minutes(params.get("do"), 0, 31) ?? 0) | (params.get("nf") === "1" ? 16 : 0);
  p.includeSpecial = params.get("sp") === "1";
  p.eligibleOnly = params.get("eo") !== "0";
  for (const part of (params.get("b") ?? "").split(".")) {
    const [d, s, en] = part.split("-").map(Number);
    if (d > 0 && d < 128 && s >= 0 && en > s && en <= 1440) p.blocked.push({ d, s, e: en });
  }
  const w = params.get("w");
  if (w && /^[0-3]{6}([0-3]{2}[0-3]?)?$/.test(w)) {
    const linked = { ...DEFAULT_PREFS.weights };
    W_ORDER.forEach((k, i) => k && i < w.length && (linked[k] = Number(w[i])));
    p.weights = { ...(presetOf(linked) ?? PRESETS[0]).weights };
  }
  return p;
}

export function savePrefs(p: Prefs): void {
  try {
    const params = new URLSearchParams();
    prefsToParams(p, params);
    window.localStorage.setItem(PREFS_KEY, params.toString());
  } catch {
    /* ignore */
  }
}

/** Calls `fn` when the saved rules change in another tab (the schedule builder open next to the gen-ed finder). */
export function onPrefsChange(fn: () => void): () => void {
  const h = (e: StorageEvent) => {
    if (e.key === PREFS_KEY || e.key === null) fn();
  };
  window.addEventListener("storage", h);
  return () => window.removeEventListener("storage", h);
}

const DAY_NAMES: [number, string][] = [
  [1, "Mon"],
  [2, "Tue"],
  [4, "Wed"],
  [8, "Thu"],
  [16, "Fri"],
];

/** The start time, end time and days off in plain words: "start 10:00am or later", "done by 5:00pm", "Mon, Fri off". */
export function timeRulesSummary(p: Pick<Prefs, "earliest" | "latest" | "daysOff">): string[] {
  const out: string[] = [];
  if (p.earliest !== null) out.push(`start ${fmtTime(p.earliest)} or later`);
  if (p.latest !== null) out.push(`done by ${fmtTime(p.latest)}`);
  if (p.daysOff) out.push(`${DAY_NAMES.filter(([b]) => p.daysOff & b).map(([, n]) => n).join(", ")} off`);
  return out;
}

export function loadPrefs(): Prefs | null {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    return raw === null ? null : prefsFromParams(new URLSearchParams(raw));
  } catch {
    return null;
  }
}

/** The choices under "What matters to you". */
export const PRESETS: { id: string; label: string; weights: Prefs["weights"] }[] = [
  { id: "balanced", label: "Balanced", weights: DEFAULT_PREFS.weights },
  { id: "gpa", label: "Best grades", weights: { gpa: 3, early: 0, late: 0, daysOff: 0, compact: 0, walking: 1, open: 1, prof: 2 } },
  { id: "prof", label: "Best professors", weights: { gpa: 1, early: 0, late: 0, daysOff: 0, compact: 0, walking: 1, open: 1, prof: 3 } },
  { id: "sleep", label: "Sleep in", weights: { gpa: 1, early: 3, late: 0, daysOff: 1, compact: 1, walking: 1, open: 1, prof: 1 } },
  { id: "compact", label: "Fewer days on campus", weights: { gpa: 1, early: 0, late: 0, daysOff: 3, compact: 2, walking: 1, open: 1, prof: 1 } },
];

/** The preset these weights are, if any. */
export const presetOf = (w: Prefs["weights"]) => PRESETS.find((p) => W_ORDER.every((k) => !k || p.weights[k] === w[k]));
