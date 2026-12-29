// Formatting helpers shared by server and client components.

const SEASON: Record<string, string> = { sp: "Spring", su: "Summer", fa: "Fall", wi: "Winter" };

export function termLabel(term: string | null | undefined): string {
  if (!term) return "";
  const [y, s] = term.split("-");
  return `${SEASON[s] ?? s} ${y}`;
}

export function termRange(a?: string, b?: string): string {
  if (!a) return "";
  if (!b || a === b) return termLabel(a);
  return `${termLabel(a)} to ${termLabel(b)}`;
}

export function termOrder(term: string): number {
  const [y, s] = term.split("-");
  return Number(y) * 10 + ({ wi: 0, sp: 1, su: 2, fa: 3 } as Record<string, number>)[s];
}

export function fmtTime(min: number | null | undefined): string {
  if (min === null || min === undefined) return "";
  const h = Math.floor(min / 60);
  const m = min % 60;
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
}

const DAY_LETTERS: [string, number][] = [
  ["M", 1],
  ["T", 2],
  ["W", 4],
  ["R", 8],
  ["F", 16],
  ["S", 32],
  ["U", 64],
];

export function daysStr(mask: number): string {
  return DAY_LETTERS.filter(([, b]) => mask & b)
    .map(([l]) => l)
    .join("");
}

export function fmtGpa(x: number | null | undefined): string {
  return x === null || x === undefined || Number.isNaN(x) ? "–" : x.toFixed(2);
}

export function fmtPct(x: number | null | undefined, digits = 0): string {
  return x === null || x === undefined || Number.isNaN(x) ? "–" : `${(x * 100).toFixed(digits)}%`;
}

export function fmtInt(n: number | null | undefined): string {
  return n === null || n === undefined ? "–" : n.toLocaleString("en-US");
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "unknown date";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  // A bare date ("2026-11-16") is a calendar day, not UTC midnight: don't shift it into Chicago's previous evening.
  const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso.trim());
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: dayOnly ? "UTC" : "America/Chicago" });
}

export const GENED_NAMES: Record<string, string> = {
  ACP: "Advanced Composition",
  COMP1: "Composition I",
  US: "US Minority Cultures",
  WCC: "Western Cultures",
  NW: "Non-Western Cultures",
  HP: "Humanities: Hist & Phil",
  LA: "Humanities: Lit & Arts",
  PS: "Physical Sciences",
  LS: "Life Sciences",
  QR1: "Quantitative Reasoning I",
  QR2: "Quantitative Reasoning II",
  SS: "Social Sciences",
  BSC: "Behavioral Sciences",
};

/** Short names for tight spots (the gen-ed finder's chips and its "Counts for" column); GENED_NAMES has the full ones. */
export const GENED_SHORT: Record<string, string> = {
  ACP: "Adv Comp",
  COMP1: "Comp I",
  US: "US Minority",
  WCC: "Western",
  NW: "Non-Western",
  HP: "Hist & Phil",
  LA: "Lit & Arts",
  PS: "Physical Sci",
  LS: "Life Sci",
  QR1: "Quant I",
  QR2: "Quant II",
  SS: "Social Sci",
  BSC: "Behavioral",
};

export function basePath(): string {
  return process.env.NEXT_PUBLIC_BASE_PATH ?? "";
}

/** A data file's URL, under this site's own /data. */
export function dataUrl(path: string): string {
  return `${basePath()}/data/${path}`;
}

/**
 * `s` without the slashes at its end, keeping at least `keep` characters (1 keeps a lone "/" path). A loop, not
 * `/\/+$/`: that regex takes quadratic time on many slashes followed by anything else, and the API runs this on
 * request paths (CodeQL js/polynomial-redos).
 */
export function trimTrailingSlashes(s: string, keep = 0): string {
  let end = s.length;
  while (end > keep && s.charCodeAt(end - 1) === 47) end--;
  return s.slice(0, end);
}

export function courseHref(subject: string, number: string): string {
  return `/course/${subject}/${number}/`;
}

/** Where links from the data may go (#473, D151.3): `.x` allows any subdomain of x. */
export const ILLINOIS_HOSTS = ["illinois.edu", ".illinois.edu"] as const;
export const RMP_HOSTS = ["www.ratemyprofessors.com"] as const;
export const GITHUB_HOSTS = ["github.com"] as const;

/**
 * A link from the data, or null: only an `https:` address on one of `hosts`, with no user name or password, so a
 * `javascript:`, `data:` or lookalike address in a scraped field can't run on the site or send a student elsewhere.
 */
export function safeHref(url: unknown, hosts: readonly string[]): string | null {
  if (typeof url !== "string") return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  return hosts.some((h) => (h.startsWith(".") ? host.endsWith(h) : host === h)) ? url : null;
}

/** Short link words for a requirement's source page (#594): the catalog and gen-ed sites by name, any other by its host. */
export function sourceLabel(url: string): string {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return url;
  }
  if (host === "catalog.illinois.edu") return "Academic Catalog";
  if (host === "gened.illinois.edu") return "Gen-ed requirements";
  return host;
}

/** RMP's "add a rating" page for a matched professor. It takes RMP's numeric (legacy) id; anything else gets the profile page. */
export function rmpRateUrl(rmp: { id: string; url: string }): string {
  return /^\d+$/.test(rmp.id) ? `https://www.ratemyprofessors.com/add/professor-rating/${rmp.id}` : rmp.url;
}

export function cisUrl(term: string, subject: string, number: string, crn?: string): string {
  const [y, s] = term.split("-");
  const season = { sp: "spring", su: "summer", fa: "fall", wi: "winter" }[s] ?? s;
  const base = `https://courses.illinois.edu/schedule/${y}/${season}/${subject}/${number}`;
  return crn ? `${base}?sectionId=${crn}` : base;
}

export const SELF_SERVICE_URL = "https://banner.apps.uillinois.edu/StudentRegistrationSSB/";

/** "today", "yesterday", "3 days ago", or a date. */
export function fmtAgo(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const days = Math.floor((now.getTime() - d.getTime()) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return fmtDate(iso);
}

/** Teaching award label: "2024-fa Excellent" -> "Fall 2024, Excellent"; "2025-fa ISG FLEX Award" -> "Fall 2025, ISG FLEX
 * Award" (the Teachers Ranked as Excellent list ended with Summer 2025, #267). */
export function treLabel(s: string): string {
  const m = /^(\d{4}-(?:sp|su|fa|wi))\s+(.+)$/.exec(s.trim());
  return m ? `${termLabel(m[1])}, ${m[2]}` : s;
}

/** Wade Fagen-Ulmschneider's GPA dataset, and its table of where each term came from (#193). */
export const GPA_DATASET = "https://github.com/wadefagen/datasets/tree/main/gpa";
export const GPA_SOURCES = `${GPA_DATASET}#data-source`;

/** What released a run of terms: FOIA requests before Spring 2025, Urbana Senate item EP.25.072 from Spring 2025 on. */
export function gpaRelease(first?: string, last?: string): string {
  if (!first) return "";
  const cut = termOrder("2025-sp");
  const early = termOrder(first) < cut;
  const late = termOrder(last ?? first) >= cut;
  if (early && late) return "released through FOIA requests before Spring 2025 and under Senate item EP.25.072 from Spring 2025";
  return late ? "released under Senate item EP.25.072" : "released through FOIA requests";
}
