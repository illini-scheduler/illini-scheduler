// What a course asks students to buy (#62), from `terms.<term>.materials` (docs/API.md, #61). The pipeline reads it from
// Course Explorer's section text and the official course pages in data/course-pages.csv, never from the bookstore. The
// bookstore's Day1Access prices, to confirm or question those, are in bookstore-day1.json, copied by hand (D177.5, D177.6).
import bookstore from "./bookstore-day1.json";
import type { Material, Section } from "./types";
import { fmtDate } from "./format";

/** The bookstore's own page for a course's list: the final word, with the syllabus (#59). */
export const BOOKSTORE_URL = "https://bookstore.illinois.edu/buy_textbooks.asp";
/** The bookstore's Day1Access price list. Never read by a program: its terms allow only web browsers (D177.5). */
export const DAY1ACCESS_LIST_URL = "https://bookstore.illinois.edu/site_Day1Courses.asp";

const NEED: Record<string, string> = {
  required: "Required",
  recommended: "Recommended",
  optional: "Optional",
  "choose-one": "Choose one",
  none: "Not required",
};

/** The icon each kind shows (web/components/ui/Icon.tsx). */
const KIND_ICON = {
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
type KindIcon = (typeof KIND_ICON)[keyof typeof KIND_ICON];

type MaterialRow = {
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

/** One course on the bookstore's list: `price` null when the list doesn't have it, no `sections` when it names none. */
type BookstoreRow = { price: string | null; sections: string[] };
const BOOKSTORE_TERMS: Record<string, Record<string, BookstoreRow[]>> = bookstore.terms;

/**
 * Where the bookstore's Day1Access list and Course Explorer disagree on a course, both prices in a sentence (D177.5).
 * A row Course Explorer has since come to agree with says nothing. `crns` keeps to the sections in a schedule.
 */
export function day1Mismatches(course: string, term: string, items: Material[] | undefined, sections: Section[], crns?: string[]): string[] {
  const rows = BOOKSTORE_TERMS[term]?.[course] ?? [];
  const codes = (list: string[]) => sections.filter((s) => list.includes(s.crn)).map((s) => s.code);
  const picked = crns && codes(crns);
  const day1 = (items ?? []).filter((m) => m.kind === "day1access" && m.price && (!crns || !m.crns?.length || m.crns.some((c) => crns.includes(c))));
  return rows.flatMap((row) => {
    if (picked && row.sections.length && !row.sections.some((s) => picked.includes(s))) return [];
    const ours = day1.filter((m) => !row.sections.length || !m.crns?.length || codes(m.crns).some((c) => row.sections.includes(c)));
    const explorer = [...new Set(ours.map((m) => m.price))].join(" or ");
    if (row.price === null) return explorer ? [`Course Explorer says ${explorer}. The bookstore's list doesn't have this course.`] : [];
    if (ours.length && ours.every((m) => amountOf(m.price)?.toFixed(2) === amountOf(row.price!)?.toFixed(2))) return [];
    const where = row.sections.length ? ` for section${row.sections.length > 1 ? "s" : ""} ${list(row.sections)}` : "";
    return [`Course Explorer says ${explorer || "nothing"}. The bookstore's list says ${row.price}${where}.`];
  });
}

/**
 * Whether the bookstore's list has this Day1Access price too, for every section the item covers (D177.6). `crns` keeps
 * to the sections in a schedule.
 */
export function day1Confirmed(course: string, term: string, item: Material, sections: Section[], crns?: string[]): boolean {
  if (item.kind !== "day1access" || !item.price) return false;
  const amount = amountOf(item.price)?.toFixed(2);
  const rows = (BOOKSTORE_TERMS[term]?.[course] ?? []).filter((r) => r.price && amountOf(r.price)?.toFixed(2) === amount);
  const mine = sections.filter((s) => (!item.crns?.length || item.crns.includes(s.crn)) && (!crns || crns.includes(s.crn)));
  return rows.length > 0 && mine.length > 0 && mine.every((s) => rows.some((r) => !r.sections.length || r.sections.includes(s.code)));
}

/** When the bookstore's prices were copied. */
export const BOOKSTORE_COPIED = bookstore.copied_on;

/** One purchase in a schedule: `price` as the source writes it and `amount` its sum, both null with no price listed. */
type CostLine = { courses: string[]; title: string; price: string | null; amount: number | null; readOn: string; day1access: boolean };

export type MaterialsCost = {
  /** the sum of the listed prices; null when nothing has one */
  total: number | null;
  lines: CostLine[];
  /** courses with nothing to count, which doesn't mean nothing to buy */
  unlisted: string[];
};

/** "$45.88 and $61.00" names two items, so it's their sum; "free" is 0; null when there's no price to read. */
function amountOf(price: string | undefined): number | null {
  if (price === "free") return 0;
  const found = price?.match(/\$[\d,]+(?:\.\d+)?/g);
  return found ? found.reduce((n, p) => n + Number(p.slice(1).replace(/,/g, "")), 0) : null;
}

/** The line for a set of options a student buys one of: the cheapest priced one, or null when one is free. */
function costLine(courses: string[], options: Material[]): CostLine | null {
  const priced = options.flatMap((item) => {
    const amount = amountOf(item.price);
    return amount === null ? [] : [{ item, amount }];
  });
  priced.sort((a, b) => a.amount - b.amount);
  const best = priced[0];
  if (best?.amount === 0) return null;
  return {
    courses,
    title: best?.item.title ?? [...new Set(options.map((m) => m.title))].join(" or "),
    price: best?.item.price ?? null,
    amount: best?.amount ?? null,
    readOn: (best?.item ?? options[0]).read_on,
    day1access: options[0].kind === "day1access",
  };
}

/** Bought once however many courses ask for it. */
const ONCE = ["laptop", "calculator"];

/**
 * What a schedule's required materials cost (#63, D177): the items for its sections that the source calls required,
 * the cheapest of "choose one", and Day1Access, which is charged unless the student opts out. iClicker, a laptop and a
 * calculator are counted once for all courses.
 */
export function materialsCost(picked: { course: string; crns: string[]; items: Material[] | undefined }[]): MaterialsCost {
  const lines: CostLine[] = [];
  const add = (line: CostLine | null) => line && lines.push(line);
  const shared = new Map<string, { courses: string[]; options: Material[] }>();
  const share = (key: string, course: string, options: Material[]) => {
    const s = shared.get(key) ?? { courses: [], options: [] };
    if (!s.courses.includes(course)) s.courses.push(course);
    s.options.push(...options);
    shared.set(key, s);
  };
  // courses that take either iClicker option, or don't say which: a remote or app another course needs covers them
  const anyClicker: { course: string; options: Material[] }[] = [];

  for (const { course, crns, items } of picked) {
    const mine = (items ?? []).filter((m) => !m.crns?.length || m.crns.some((c) => crns.includes(c)));
    const must = mine.filter((m) => m.need === "required" || m.need === "choose-one");

    const clickers = must.filter((m) => isClicker(m.kind));
    const kinds = new Set(clickers.map((m) => m.kind));
    if (kinds.size === 1 && !kinds.has("iclicker")) share([...kinds][0], course, clickers);
    else if (kinds.size) anyClicker.push({ course, options: clickers });

    const rest = must.filter((m) => !isClicker(m.kind));
    const choose = rest.filter((m) => m.need === "choose-one");
    if (choose.length) add(costLine([course], choose));
    for (const m of rest.filter((x) => x.need === "required")) {
      if (ONCE.includes(m.kind)) share(m.kind, course, [m]);
      else add(costLine([course], [m]));
    }

    // a lecture and its discussion can each print the charge for the same materials, a few cents apart: count the higher
    const day1 = mine.filter((m) => m.kind === "day1access" && !m.need).sort((a, b) => (amountOf(b.price) ?? 0) - (amountOf(a.price) ?? 0));
    if (day1.length) add(costLine([course], [day1[0]]));
  }

  // the course that names both options first, so the line reads "remote or app" when no course needs a certain one
  for (const { course, options } of anyClicker.sort((a, b) => b.options.length - a.options.length)) {
    const key = ["iclicker-remote", "iclicker-subscription", "iclicker"].find((k) => shared.has(k));
    share(key ?? "iclicker", course, key ? [] : options);
  }
  for (const { courses, options } of shared.values()) add(costLine(courses, options));

  const amounts = lines.flatMap((l) => (l.amount === null ? [] : [l.amount]));
  const listed = new Set(lines.flatMap((l) => l.courses));
  return {
    total: amounts.length ? amounts.reduce((a, b) => a + b, 0) : null,
    lines,
    unlisted: picked.map((p) => p.course).filter((c) => !listed.has(c)),
  };
}
