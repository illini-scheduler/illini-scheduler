// Course reviews (#128), first step: the Reviews page's form. There's no backend for reviews yet (#89, #132), so a
// review is a draft kept in this browser (localStorage) and nothing is sent anywhere. The questions are provisional
// until Reviews 3 (#131) settles them (DECISIONS D84).

export type ReviewDraft = {
  /** subject and number, "CS" and "124" */
  s: string;
  n: string;
  /** the term the student took it, "2026-fa" */
  term: string;
  /** hours a week outside class, 0 to 40 */
  hours: number | null;
  /** 1 (easy) to 5 (hard) */
  difficulty: number | null;
  again: boolean | null;
  comment: string;
  /** when it was last saved, an ISO date */
  saved: string;
};

const KEY = "illini-scheduler:reviews:v1";
export const MAX_COMMENT = 1000;
export const MAX_HOURS = 40;
/** A few dozen drafts at most keeps the stored value small. */
export const MAX_DRAFTS = 50;

/** "cs 124", "CS124" or "cs-124" -> ["CS", "124"]; null when it isn't a course code. */
export function parseCode(text: string): [string, string] | null {
  const m = /^\s*([A-Za-z]{2,5})\s*-?\s*(\d{3})\s*$/.exec(text);
  return m ? [m[1].toUpperCase(), m[2]] : null;
}

const SEASONS = ["sp", "su", "fa"] as const;

/** The term the student is in and the ones before it, newest first: "2026-fa", "2026-su", "2026-sp", "2025-fa"... */
export function recentTerms(current: string, count: number): string[] {
  const m = /^(\d{4})-(sp|su|fa|wi)$/.exec(current);
  if (!m) return [];
  let year = Number(m[1]);
  // a winter term counts as the fall it follows
  let i = m[2] === "wi" ? 2 : SEASONS.indexOf(m[2] as (typeof SEASONS)[number]);
  const out: string[] = [];
  while (out.length < count) {
    out.push(`${year}-${SEASONS[i]}`);
    if (--i < 0) {
      i = SEASONS.length - 1;
      year--;
    }
  }
  return out;
}

/** What's missing before a draft can be saved, in the order the form asks; [] when it's complete. */
export function missing(d: Pick<ReviewDraft, "s" | "n" | "term" | "hours" | "difficulty" | "again" | "comment">): string[] {
  const out: string[] = [];
  if (!d.s || !d.n) out.push("the course");
  if (!d.term) out.push("the term you took it");
  if (d.hours === null || !Number.isInteger(d.hours) || d.hours < 0 || d.hours > MAX_HOURS) out.push(`hours a week (0 to ${MAX_HOURS})`);
  if (d.difficulty === null || d.difficulty < 1 || d.difficulty > 5) out.push("difficulty");
  if (d.again === null) out.push("whether you'd take it again");
  if (d.comment.length > MAX_COMMENT) out.push(`a comment under ${MAX_COMMENT} characters`);
  return out;
}

const valid = (d: unknown): d is ReviewDraft => {
  if (!d || typeof d !== "object") return false;
  const r = d as Record<string, unknown>;
  return (
    typeof r.s === "string" &&
    typeof r.n === "string" &&
    typeof r.term === "string" &&
    typeof r.comment === "string" &&
    typeof r.saved === "string" &&
    (r.hours === null || typeof r.hours === "number") &&
    (r.difficulty === null || typeof r.difficulty === "number") &&
    (r.again === null || typeof r.again === "boolean") &&
    missing(r as ReviewDraft).length === 0
  );
};

/** One draft per course and term, like the posted reviews will be (#132). */
export const draftKey = (d: Pick<ReviewDraft, "s" | "n" | "term">) => `${d.s} ${d.n}|${d.term}`;

export function readDrafts(): ReviewDraft[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(valid).slice(0, MAX_DRAFTS) : [];
  } catch {
    return [];
  }
}

function writeDrafts(drafts: ReviewDraft[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(drafts.slice(0, MAX_DRAFTS)));
  } catch {
    /* storage unavailable: the draft lives only while the page is open */
  }
}

/** Save a draft, replacing the one for the same course and term; newest first. Returns the new list. */
export function saveDraft(drafts: ReviewDraft[], d: ReviewDraft): ReviewDraft[] {
  const next = [d, ...drafts.filter((x) => draftKey(x) !== draftKey(d))].slice(0, MAX_DRAFTS);
  writeDrafts(next);
  return next;
}

export function deleteDraft(drafts: ReviewDraft[], key: string): ReviewDraft[] {
  const next = drafts.filter((x) => draftKey(x) !== key);
  writeDrafts(next);
  return next;
}
