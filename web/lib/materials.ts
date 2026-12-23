// What a course asks students to buy (#62), from `terms.<term>.materials` (docs/API.md, #61). The pipeline reads it from
// Course Explorer's section text and the official course pages in data/course-pages.csv, never from the bookstore.
import type { Material, Section } from "./types";
import { fmtDate } from "./format";

/** The bookstore's own page for a course's list: the final word, with the syllabus (#59). */
export const BOOKSTORE_URL = "https://bookstore.illinois.edu/buy_textbooks.asp";

const NEED: Record<string, string> = {
  required: "Required",
  recommended: "Recommended",
  optional: "Optional",
  "choose-one": "Choose one",
  none: "Not required",
};

/** The icon each kind shows (web/components/ui/Icon.tsx). */
export const KIND_ICON = {
  textbook: "book",
  "access-code": "book",
  day1access: "book",
  fee: "tag",
  iclicker: "clicker",
  "iclicker-remote": "clicker",
  "iclicker-subscription": "clicker",
  "lab-kit": "layers",
  laptop: "laptop",
  calculator: "calculator",
  platform: "laptop",
} as const;
export type KindIcon = (typeof KIND_ICON)[keyof typeof KIND_ICON];

export type MaterialRow = {
  item: Material;
  icon: KindIcon;
  /** "Required", "Choose one", ...; null when the source doesn't say */
  need: string | null;
  /** "$55.36, as of Dec 22, 2026", "Free, as of ..."; null with no price */
  price: string | null;
  /** "For sections AL1 and AL2"; null when it's for every section */
  sections: string | null;
};

export type MaterialsView = {
  rows: MaterialRow[];
  /** some items are for some sections only */
  sectionsDiffer: boolean;
  /** which iClicker option the course accepts, when it asks for iClicker at all */
  iclicker: string | null;
};

// "Y2" before "Y10", "AL1" before "AL2": the order Course Explorer lists sections in, not the CRNs
const byCode = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

const isClicker = (k: string) => k === "iclicker" || k.startsWith("iclicker-");

function list(words: string[]): string {
  return words.length < 3 ? words.join(" and ") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** Which iClicker option a course accepts, from its iClicker items: the remote, the app, either, or not stated. */
export function iclickerOption(items: Material[]): string | null {
  const kinds = new Set(items.map((m) => m.kind).filter(isClicker));
  if (!kinds.size) return null;
  const remote = kinds.has("iclicker-remote");
  const app = kinds.has("iclicker-subscription");
  if (remote && app) return "The iClicker remote or the iClicker Student app";
  if (remote) return "The iClicker remote";
  if (app) return "The iClicker Student app (a subscription)";
  return "The course doesn't say whether it's the remote or the app";
}

/** The rows to show for one term, items for every section first, then section by section, each in the export's order. */
export function materialsView(items: Material[] | undefined, sections: Section[]): MaterialsView | null {
  if (!items?.length) return null;
  const code = new Map(sections.map((s) => [s.crn, s.code]));
  const rows = items.map((item, i) => ({
    i,
    row: {
      item,
      icon: KIND_ICON[item.kind as keyof typeof KIND_ICON] ?? "book",
      need: item.need ? (NEED[item.need] ?? null) : null,
      price: item.price ? `${item.price === "free" ? "Free" : item.price}, as of ${fmtDate(item.read_on)}` : null,
      sections: item.crns?.length ? `For section${item.crns.length > 1 ? "s" : ""} ${list(item.crns.map((c) => code.get(c) ?? `CRN ${c}`).sort(byCode))}` : null,
    },
  }));
  rows.sort((a, b) => Number(!!a.row.sections) - Number(!!b.row.sections) || a.i - b.i);
  return { rows: rows.map((r) => r.row), sectionsDiffer: rows.some((r) => r.row.sections), iclicker: iclickerOption(items) };
}
