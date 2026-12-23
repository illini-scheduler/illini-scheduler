// Shapes of the JSON written by pipeline/export.py.

export type Pct = { A: number | null; B: number | null; C: number | null; DF: number | null; W: number | null };

type Meeting = { d: number; s: number | null; e: number | null; b: string; r: string };

export type Section = {
  crn: string;
  code: string;
  type: string;
  type_name: string;
  component: string; // "primary" or the secondary type (DIS, LAB, ...)
  group: string; // link group; "*" = pairs with any
  part: string; // part of term: "1" full, "A" first half, "B" second half
  status_code: string;
  credits: string;
  title: string;
  text: string;
  meetings: Meeting[];
  instructors: string[];
  instructors_raw: string[];
  special: string; // non-empty = looks restricted / special-program (reason)
  /** final exams: [date YYYY-MM-DD, start, end (minutes), type]; type "Conflict" = the official make-up slot */
  fx?: [string, number | null, number | null, string][];
};

export type TermBlock = {
  label: string;
  checked_at: string;
  source: string;
  n_primary: number;
  sections: Section[];
  /** what to buy (#61): left out when nothing was found, which doesn't mean nothing to buy */
  materials?: Material[];
};

/** One thing to buy, from `terms.<term>.materials` (docs/API.md) */
export type Material = {
  kind: string;
  title: string;
  /** required, recommended, optional, choose-one or none; missing when the source doesn't say */
  need?: string;
  /** as the source writes it, "$89.40" or "free" */
  price?: string;
  /** the sections it's for; missing when it's for every section */
  crns?: string[];
  source: string;
  /** the sentence it was found in */
  quote: string;
  url?: string;
  /** date the source was read, 2026-11-27 */
  read_on: string;
};

type GpaBlock = {
  avg: number | null;
  recent: number | null;
  students: number;
  recent_students: number;
  terms_covered: number;
  first_term: string;
  last_term: string;
  recent_terms: string[];
  pct: Pct;
  /** `as`: the course's old number in that term, when it was renumbered since (#29) */
  by_term: { term: string; gpa: number | null; students: number; pct: Pct; as?: string }[];
};

type InstructorGpa = {
  avg: number | null;
  recent: number | null;
  students: number;
  n_terms: number;
  first_term: string;
  last_term: string;
  delta: number | null;
  limited: boolean;
  pct: Pct;
  /** their GPA here term by term, oldest first; missing until the data repository exports it (docs/API.md) */
  by_term?: { term: string; gpa: number | null; students: number }[];
};

export type Rmp = {
  id: string;
  url: string;
  rating: number | null;
  difficulty: number | null;
  would_take_again: number | null;
  num_ratings: number;
  tags: string[];
  reviews: { text: string; course: string; date: string }[];
  fetched_at: string;
};

type ExamField = {
  value: string | number | string[];
  agree: number;
  total: number;
  evidence: { source: string; quote: string }[];
};
export type ExamProfile = Record<string, ExamField>;

export type Instructor = {
  name: string;
  teaching: string[];
  gpa: InstructorGpa | null;
  rmp: Rmp | null;
  exam: ExamProfile | null;
  tre: string[];
  in_gpa_dataset: boolean;
};

type Change = { term: string; field: string; summary: string };

export type Course = {
  subject: string;
  number: string;
  title: string;
  subject_name: string;
  credits: string;
  credit_range: [number, number];
  description: string;
  prereq: string;
  section_info: string;
  schedule_info: string;
  latest_term: string | null;
  geneds: { codes: string[]; categories: string[] };
  gpa: GpaBlock | null;
  pattern: { label: string; target: string; likelihood: string; reason: string } | null;
  history: { term: string; n_sections: number; online_share: number | null; instructors: string[]; as?: string }[];
  /** old numbers this course had (data/renumbered.csv): code, last term the data has under it, source */
  formerly?: { code: string; until: string | null; source: string }[];
  terms: Record<string, TermBlock>;
  instructors: Record<string, Instructor>;
  changes: Change[];
  biggest_change: Change | null;
  exam_course: ExamProfile | null;
  notes: { instructor: string; term: string; text: string; source: string }[];
};

/** `f`: the course's old numbers ("FR 103"), so searching an old number finds it (#29). */
/** `o`: when it usually runs (docs/API.md), read by the four-year plan's warnings (lib/plan.ts usuallyOffered). */
export type SearchCourse = { s: string; n: string; t: string; c: string; g: string[]; gpa: number | null; nx: number; cu: number; f?: string[]; o?: string };
export type SearchInstructor = { name: string; k: string; c: string[] };
export type SearchIndex = { courses: SearchCourse[]; instructors: SearchInstructor[] };

export type GenedRow = {
  s: string;
  n: string;
  t: string;
  codes: string[];
  cats: string[];
  cr: [number, number];
  gpa: number | null;
  gpaN: number;
  pctA: number | null;
  /** share of withdrawals; missing in older builds (docs/API.md) */
  pctW?: number | null;
  nSec: number;
  nOpen: number | null;
  statusKnown: boolean;
  best: { key: string; name: string; gpa: number; students: number } | null;
  rmp: number | null;
  /** 1 when next term has an online section; missing otherwise and in older builds (docs/API.md) */
  onl?: 1;
  /** each way to take the course: [earliest start, latest end, day mask, flags] (pipeline/export.py bundle_opts) */
  opts: [number, number, number, number][];
  profs?: import("./rank").DegreeProf[]; // next-term lecturers' best-pick score inputs
};

export type Meta = {
  /** data format version (docs/API.md); missing in older builds */
  format_version?: number;
  built_at: string;
  current_term: string;
  next_term: string;
  /** terms students can plan now, oldest first (D158); missing in older builds */
  open_terms?: string[];
  terms: Record<string, { label: string; source: string; checked_at: string }>;
  gpa: { window: string[]; recent: string[]; snapshot: string };
  geneds_snapshot: string;
  rmp_status: string;
  match_report: Record<string, unknown>;
  repo_url: string;
  n_courses: number;
  history_terms: string[];
  /** each live term's instruction dates, read from the Registrar's calendar by the nightly build (D131); missing in older builds */
  term_dates?: Record<string, import("./terms").ExportedTermDates>;
  /** averages the "best pick" score shrinks small samples toward (pipeline/export.py score_priors) */
  score_priors?: import("./score").ScorePriors | null;
  /** the campus iClicker rules, word for word from the campus guide (#61) */
  iclicker_notes?: { text: string; url: string }[];
};
