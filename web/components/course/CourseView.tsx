"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Course } from "@/lib/types";
import { fmtGpa, fmtInt, termLabel, termOrder, termRange } from "@/lib/format";
import { loadData } from "@/lib/load";
import { professorsFor, profDomId } from "@/lib/sections";
import { openTerms, tabTerms } from "@/lib/terms";
import { rankProfs } from "@/lib/rank";
import type { ScorePriors } from "@/lib/score";
import { reviewStats } from "@/lib/reviews";
import { useWeights } from "@/lib/weights";
import GradeBar from "../GradeBar";
import Expandable from "../ui/Expandable";
import Icon from "../ui/Icon";
import Info from "../ui/Info";
import SectionHeader from "../ui/SectionHeader";
import CompareTable from "./CompareTable";
import Materials from "./Materials";
import { ExamList, ProfessorRow, ProfessorTable } from "./ProfessorLedger";
import SectionsList from "./SectionsList";
import StudentReviews from "./StudentReviews";
import { usePublicReviews } from "../ReviewsHome";

export type CourseMeta = {
  next_term: string;
  current_term: string;
  rmp_status: string;
  repo_url: string;
  score_priors?: ScorePriors | null;
  /** terms Course Explorer has published (meta.json `terms`); others are greyed out (#140) */
  published?: string[];
  /** terms students can plan now (meta.json `open_terms`, D158): each gets a tab, summer and winter included */
  open_terms?: string[];
  /** this course's line from summer.json (#122), shown on the summer tab instead of sections */
  summer?: { term: string; line: string | null } | null;
  /** this course's line from winter.json, only when it ran last winter: adds a winter tab showing the line */
  winter?: { term: string; line: string } | null;
  /** the campus iClicker rules (meta.json `iclicker_notes`), behind the What you'll need to buy block's iClicker line */
  iclicker_notes?: { text: string; url: string }[];
};

type Tab = { term: string; state: "open" | "none" | "summer" | "winter" | "unpublished" };

// Professors and Sections are two views of the page, switched in place by the tabs in the sticky bar (no scrolling).
const NAV = [
  ["professors", "Professors"],
  ["sections", "Sections"],
] as const;
type Panel = (typeof NAV)[number][0];

export default function CourseView({ subject, number, meta }: { subject: string; number: string; meta: CourseMeta }) {
  const [course, setCourse] = useState<Course | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [term, setTerm] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [view, setView] = useState<"rows" | "compare">("rows");
  const [showPast, setShowPast] = useState(false);
  const [showAssistants, setShowAssistants] = useState(false);
  const [scrollTo, setScrollTo] = useState<string | null>(null);
  const [focusCrn, setFocusCrn] = useState<string | null>(null);
  // Which view shows: Professors, or Sections (a #sections or #crn-12345 link opens Sections).
  const [panel, setPanel] = useState<Panel>("professors");
  const views = useRef<HTMLDivElement>(null);
  const weights = useWeights();
  // This site's reviews count toward each professor's likeability (lib/score.ts); the list is read once per page.
  const ours = usePublicReviews(subject, number);
  const stats = useMemo(() => reviewStats(ours), [ours]);
  const hashRead = useRef(false);

  useEffect(() => {
    loadData<Course>(`course/${subject}/${number}.json`)
      .then((c) => {
        setCourse(c);
        const terms = Object.keys(c.terms);
        // A #crn-12345 link (search by CRN) opens the term that section is in.
        const crn = /^#crn-(\d{5})$/.exec(window.location.hash)?.[1];
        const crnTerm = crn ? terms.find((t) => c.terms[t].sections.some((s) => s.crn === crn)) : undefined;
        if (crnTerm) {
          setFocusCrn(crn!);
          setPanel("sections");
        }
        if (window.location.hash === "#sections") setPanel("sections");
        setTerm(crnTerm ?? (terms.includes(meta.next_term) && c.terms[meta.next_term].sections.length ? meta.next_term : (terms.sort((a, b) => termOrder(b) - termOrder(a))[0] ?? null)));
      })
      .catch((e: Error) => setError(e.message));
  }, [subject, number, meta.next_term]);

  const groups = useMemo(() => (course ? professorsFor(course, term) : null), [course, term]);
  const scored = useMemo(() => {
    if (!course || !groups) return null;
    return {
      profs: rankProfs(course, groups.profs, meta.score_priors, weights, stats),
      assistants: rankProfs(course, groups.assistants, meta.score_priors, weights, stats),
      past: rankProfs(course, groups.past, meta.score_priors, weights, stats),
    };
  }, [course, groups, meta.score_priors, weights, stats]);

  // Open a professor's row and bring it into view (from a section row or the compare table).
  const pickProf = useCallback(
    (key: string) => {
      if (!scored) return;
      setPanel("professors");
      setView("rows");
      if (scored.assistants.some((p) => p.key === key)) setShowAssistants(true);
      if (scored.past.some((p) => p.key === key)) setShowPast(true);
      setOpenKey(key);
      setScrollTo(key);
    },
    [scored],
  );
  useEffect(() => {
    if (!scrollTo) return;
    const el = document.getElementById(profDomId(scrollTo));
    if (el) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      el.querySelector<HTMLButtonElement>("button[aria-expanded]")?.focus({ preventScroll: true });
    }
    setScrollTo(null);
  }, [scrollTo, view, showPast, showAssistants]);

  // Each term opens with its top professor's row open, unless a #prof-... link names one (below).
  const openedFor = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!scored || openedFor.current === term) return;
    openedFor.current = term;
    if (window.location.hash.startsWith("#prof-")) return;
    setOpenKey(scored.profs[0]?.key ?? null);
  }, [scored, term]);

  // A #prof-... link (the header's best pick, or a shared URL) opens that professor's row.
  useEffect(() => {
    if (!scored) return;
    const all = [...scored.profs, ...scored.assistants, ...scored.past];
    const fromHash = () => {
      const h = window.location.hash;
      if (h === "#sections" || h === "#professors") return setPanel(h.slice(1) as Panel);
      const hit = all.find((p) => `#${profDomId(p.key)}` === h);
      if (hit) pickProf(hit.key);
    };
    if (!hashRead.current) {
      hashRead.current = true;
      fromHash();
    }
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, [scored, pickProf]);

  if (error)
    return (
      <p className="flex items-start gap-2 rounded border border-line p-3" role="alert">
        <Icon name="alert" className="mt-1 text-down" />
        <span>Couldn&apos;t load section and professor details ({error}). The summary above is still accurate; reload to try again.</span>
      </p>
    );
  // Reserve a screen of height while loading so the footer doesn't jump into view (layout shift).
  if (!course || !scored) return <p className="min-h-screen text-muted">Loading sections and professors…</p>;

  // The same tabs on every course page (#140): this term, next term, and the next summer and fall, plus any other term
  // this course's file has, and the winter for a course that runs in winter. A term not published yet is disabled; one
  // with no sections for this course is greyed.
  const published = [...(meta.published ?? Object.keys(course.terms)), ...(meta.open_terms ?? [])];
  const extra = (t: string) => (meta.summer?.term === t ? meta.summer.line : meta.winter?.term === t ? meta.winter.line : null);
  const tabs: Tab[] = [...new Set([...tabTerms(meta.current_term), ...openTerms(meta), ...Object.keys(course.terms), ...(meta.winter ? [meta.winter.term] : [])])]
    .sort((a, b) => termOrder(a) - termOrder(b))
    .map((t) => ({
      term: t,
      state: course.terms[t]?.sections.length
        ? "open"
        : published.includes(t)
          ? "none"
          : meta.summer?.term === t
            ? meta.summer.line
              ? "summer"
              : "none"
            : meta.winter?.term === t
              ? "winter"
              : "unpublished",
    }));
  const openable = tabs.filter((x) => x.state !== "unpublished");
  const pick = (t: string) => {
    setTerm(t);
    setOpenKey(null);
  };
  const block = term ? course.terms[term] : null;
  const tabNote = (x: Tab) =>
    x.state === "unpublished"
      ? `${termLabel(x.term)} sections aren't out yet`
      : x.state === "none"
        ? `Not offered in ${termLabel(x.term)}`
        : null;
  const ctx = { course, term, rmpStatus: meta.rmp_status };
  const toggle = (k: string) => setOpenKey((o) => (o === k ? null : k));
  const g = course.gpa;
  // The term switch sits in the sticky bar on wider screens and in the Professors heading on phones.
  // Arrow keys, Home and End move between the tabs that can be opened (the tablist pattern), selecting as they go.
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const i = openable.findIndex((x) => x.term === term);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: openable.length - 1 }[e.key];
    if (to === undefined || !openable.length) return;
    e.preventDefault();
    const next = openable[(to + openable.length) % openable.length].term;
    pick(next);
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-term="${next}"]`)?.focus();
  };
  const termTabs = (cls: string) =>
    tabs.length > 0 && (
      <div className={`gap-1 overflow-x-auto ${cls}`} role="tablist" aria-label="Term" onKeyDown={onKey}>
        {tabs.map((x) => {
          const off = x.state === "unpublished";
          return (
            <button
              key={x.term}
              role="tab"
              type="button"
              data-term={x.term}
              data-state={x.state}
              aria-selected={x.term === term}
              aria-disabled={off || undefined}
              tabIndex={x.term === term ? 0 : -1}
              title={tabNote(x) ?? undefined}
              onClick={() => !off && pick(x.term)}
              className={`shrink-0 rounded px-2.5 py-1 text-sm font-semibold whitespace-nowrap ${
                x.term === term ? "bg-navy text-white" : off ? "cursor-not-allowed text-muted opacity-60" : x.state === "open" ? "text-action hover:bg-action-tint" : "text-muted hover:bg-action-tint"
              }`}
            >
              {termLabel(x.term)}
            </button>
          );
        })}
      </div>
    );
  // Switch view in place; if the bar is stuck (the views start above the screen), bring the new view's top into sight.
  const show = (id: Panel) => {
    setPanel(id);
    history.replaceState(null, "", `#${id}`);
    const top = views.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) views.current?.scrollIntoView({ block: "start" });
  };

  return (
    <div>
      <nav aria-label="On this page" className="sticky top-[var(--site-header,0px)] z-30 -mx-4 transition-[top] duration-200 ease-out motion-reduce:transition-none mb-6 border-b border-line bg-white/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-white/85">
        <div className="flex items-center gap-x-4 overflow-x-auto py-2 sm:gap-x-6">
          <div className="flex shrink-0 gap-x-1" role="tablist" aria-label="View">
            {NAV.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`${id}-tab`}
                aria-selected={panel === id}
                aria-controls={id}
                onClick={() => show(id)}
                className={`rounded px-3 py-1 text-sm font-semibold whitespace-nowrap sm:text-base ${panel === id ? "bg-navy text-white" : "text-action hover:bg-action-tint"}`}
              >
                {label}
              </button>
            ))}
          </div>
          {termTabs("ml-auto hidden shrink-0 sm:flex")}
        </div>
      </nav>
      <div ref={views} className="scroll-mt-28">
        <section id="professors" role="tabpanel" aria-labelledby="professors-h" hidden={panel !== "professors"}>
          <SectionHeader
            id="professors-h"
            title={term ? `Professors in ${termLabel(term)}` : "Professors"}
            actions={
              <>
                {termTabs("flex max-w-full sm:hidden")}
                {scored.profs.length > 1 ? (
                  <div className="inline-flex rounded border border-line p-0.5" role="group" aria-label="Layout">
                    {(
                      [
                        ["rows", "Rows", "rows"],
                        ["compare", "Compare", "table"],
                      ] as const
                    ).map(([v, label, icon]) => (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={view === v}
                        onClick={() => setView(v)}
                        className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-sm font-semibold ${view === v ? "bg-navy text-white" : "text-action hover:bg-action-tint"}`}
                      >
                        <Icon name={icon} />
                        {label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            }
            lead={
              g ? (
                <span>
                  All-time course average <span className="tnum font-semibold text-ink">{fmtGpa(g.avg)}</span>
                  <Info label="Source for the course average">
                    UIUC GPA dataset, {course.subject} {course.number}, {termRange(g.first_term, g.last_term)}, {fmtInt(g.students)} graded students. Each
                    professor&apos;s &ldquo;vs course&rdquo; compares them with the course in the same terms they taught.
                  </Info>
                  {scored.profs.some((p) => p.score.score !== null) ? " Professors are sorted by best pick score, highest first." : ""}
                </span>
              ) : (
                "No grade data for this course, so professors are compared on ratings only."
              )
            }
          />
          {g && (
            <div className="mb-4 max-w-md">
              <GradeBar pct={g.pct} source={`UIUC GPA dataset, ${termRange(g.first_term, g.last_term)}, ${fmtInt(g.students)} students`} />
            </div>
          )}
          {!scored.profs.length ? (
            <p className="text-muted">No professors listed{term ? ` for ${termLabel(term)}` : ""} yet.</p>
          ) : view === "compare" ? (
            <CompareTable rows={scored.profs} onPick={pickProf} />
          ) : (
            <ProfessorTable label="Professors" term={ctx.term} testId="professors">
              {scored.profs.map((p, i) => (
                <ProfessorRow key={p.key} p={p} ctx={ctx} open={openKey === p.key} onToggle={() => toggle(p.key)} rank={scored.profs.length > 1 && p.score.score !== null ? i : undefined} />
              ))}
            </ProfessorTable>
          )}
          <div className="mt-4 space-y-3">
            {scored.assistants.length > 0 && (
              <Expandable
                open={showAssistants}
                onToggle={setShowAssistants}
                summary={`Discussion and lab instructors (${scored.assistants.length})`}
              >
                <ProfessorTable label="Discussion and lab instructors" term={ctx.term}>
                  {scored.assistants.map((p) => (
                    <ProfessorRow key={p.key} p={p} ctx={ctx} open={openKey === p.key} onToggle={() => toggle(p.key)} />
                  ))}
                </ProfessorTable>
              </Expandable>
            )}
            {scored.past.length > 0 && (
              <Expandable open={showPast} onToggle={setShowPast} summary={`Show past professors (${scored.past.length})`}>
                <ProfessorTable label="Past professors" term={null}>
                  {scored.past.map((p) => (
                    <ProfessorRow key={p.key} p={p} ctx={{ ...ctx, term: null }} open={openKey === p.key} onToggle={() => toggle(p.key)} />
                  ))}
                </ProfessorTable>
              </Expandable>
            )}
          </div>
          <StudentReviews course={course} />
          <CourseNotes course={course} />
          {course.exam_course && (
            <div className="mt-6 max-w-3xl">
              <h3 className="text-lg font-semibold text-heading">Course format, from the catalog description</h3>
              <ExamList profile={course.exam_course} />
            </div>
          )}
        </section>

        <section id="sections" role="tabpanel" aria-labelledby="sections-h" hidden={panel !== "sections"}>
          <SectionHeader id="sections-h" title={term ? `Sections in ${termLabel(term)}` : "Sections"} actions={termTabs("flex max-w-full sm:hidden")} />
          {term && extra(term) && !block?.sections.length ? (
            <p data-testid={term.endsWith("-wi") ? "winter-tab" : "summer-tab"}>{extra(term)}</p>
          ) : !block || !block.sections.length ? (
            <p className="text-muted">
              Not offered in {termLabel(term ?? meta.next_term)}.{course.pattern ? ` Usual pattern: ${course.pattern.label}.` : ""}
            </p>
          ) : (
            <>
              <Materials term={term!} items={block.materials} sections={block.sections} iclickerNotes={meta.iclicker_notes} />
              <SectionsList course={course} term={term!} block={block} onPickProf={pickProf} focusCrn={focusCrn} />
            </>
          )}
        </section>
      </div>
    </div>
  );
}

/** Professors' notes on the course, under Professors. Rating a professor is in their row (Rate them on RMP). */
function CourseNotes({ course }: { course: Course }) {
  if (!course.notes.length) return null;
  return (
    <ul className="mt-6 max-w-3xl space-y-3" data-testid="course-notes">
      {course.notes.map((n, i) => (
        <li key={i}>
          <p className="text-sm text-muted">
            {n.instructor}
            {n.term ? `, ${termLabel(n.term)}` : ""}
          </p>
          <blockquote className="border-l-2 border-line pl-3">{n.text}</blockquote>
        </li>
      ))}
    </ul>
  );
}
