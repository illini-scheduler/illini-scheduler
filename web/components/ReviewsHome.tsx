"use client";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import CoursePicker from "./CoursePicker";
import ReviewForm, { DraftCard, useCourse } from "./ReviewForm";
import { loadIndex } from "./SearchBox";
import StudentReviews from "./course/StudentReviews";
import SyllabusFacts from "./course/SyllabusFacts";
import { syllabusSummary } from "@/lib/syllabus";
import { GradeSummary, ReviewFilterBar, Stars, TagChips, useReviewFilter } from "./ReviewFilters";
import Icon from "./ui/Icon";
import { courseHref, fmtDate, RMP_HOSTS, termLabel } from "@/lib/format";
import DataLink from "./ui/DataLink";
import {
  courseProfs,
  deleteDraft,
  draftKey,
  loadPublicReviews,
  matchProfs,
  parseCode,
  PROF_SEARCH_MIN,
  readDrafts,
  recentSince,
  beginSignIn,
  REPORT_REASONS,
  reportBackUrl,
  reportReview,
  takeSignIn,
  rmpReviewsFor,
  sortCourseTags,
  courseRunLine,
  sortFilterReviews,
  sortTags,
  type CourseProf,
  type PublicReview,
  type ReviewDraft,
  TA_LABEL,
} from "@/lib/reviews";
import { readSession, saveSession } from "@/lib/session";
import { CONTACT_EMAIL, removalMailto } from "@/lib/contact";
import type { Course, SearchIndex } from "@/lib/types";

type View = { write: boolean; code: string; prof: string; syllabus?: boolean };

/**
 * The page's state lives in its link: /reviews/?course=CS124&prof=challen|geoffrey, &write=1 for the form, and
 * &syllabus=1 with it to open the form at "From the syllabus" (#529).
 */
function readView(): View {
  const q = new URLSearchParams(window.location.search);
  const c = parseCode(q.get("course") ?? "");
  const write = q.get("write") === "1";
  return { write, code: c ? `${c[0]} ${c[1]}` : "", prof: q.get("prof") ?? "", syllabus: write && q.get("syllabus") === "1" };
}

function viewHref(v: View): string {
  const q = new URLSearchParams();
  if (v.write) q.set("write", "1");
  if (v.write && v.syllabus) q.set("syllabus", "1");
  const c = parseCode(v.code);
  if (c) q.set("course", `${c[0]}${c[1]}`);
  if (c && v.prof) q.set("prof", v.prof);
  const qs = q.toString();
  return `${window.location.pathname}${qs ? `?${qs}` : ""}`;
}

/** "EL1", "EL1 and EL2", "A, B and C" */
const andList = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** The professor's restricted sections, every term together (#371). */
const restrictedCodes = (p: CourseProf) => [...new Set(p.restricted.flatMap((r) => r.codes))];

const taught = (p: CourseProf) =>
  p.teaching.length ? `Teaching ${p.teaching.map(termLabel).join(" and ")}` : p.lastTerm ? `Last taught ${termLabel(p.lastTerm)}` : "Taught it before";

/**
 * The Reviews page (#128): first, both options, finding reviews and writing one. Finding goes course, then every review
 * of it (All professors, first and picked to start, #437), then a professor's reviews: students' approved reviews
 * posted here (#132) and Rate My Professors' written ones in one list, then your own.
 */
export default function ReviewsHome({ currentTerm }: { currentTerm: string }) {
  const id = useId();
  const [view, setView] = useState<View | null>(null);
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [drafts, setDrafts] = useState<ReviewDraft[]>([]);

  useEffect(() => {
    setView(readView());
    setDrafts(readDrafts());
    loadIndex().then(setIndex).catch(() => setIndex(null));
    const onPop = () => {
      setView(readView());
      setDrafts(readDrafts());
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  /** Change what's shown; `push` adds a history entry, so Back returns to the step before. */
  const go = useCallback((v: View, push: boolean) => {
    setView(v);
    setDrafts(readDrafts()); // the form may have saved one
    window.history[push ? "pushState" : "replaceState"](null, "", viewHref(v));
    if (push) window.scrollTo({ top: 0 });
  }, []);

  const code = view?.code ?? "";
  const course = useCourse(code);
  const keep = view?.prof ?? "";
  const profs = useMemo(() => (course ? courseProfs(course, currentTerm, keep) : []), [course, currentTerm, keep]);
  // the professor search (#360) starts empty for each class
  const [profQuery, setProfQuery] = useState("");
  useEffect(() => setProfQuery(""), [code]);
  const shownProfs = useMemo(() => matchProfs(profs, profQuery), [profs, profQuery]);

  if (!view) return null;

  if (view.write) {
    return (
      <div>
        <button type="button" className="mb-3 inline-flex items-center gap-1 font-semibold text-action hover:underline" onClick={() => go({ ...view, write: false }, true)}>
          Back to reviews
        </button>
        <ReviewForm key={`${view.code}|${view.prof}`} currentTerm={currentTerm} initialCode={view.code} initialProf={view.prof} openSyllabus={view.syllabus} />
      </div>
    );
  }

  const prof = profs.find((p) => p.key === view.prof) ?? null;
  const exact = !!course;

  return (
    <div className="space-y-6">
      <ReturnedReport />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-labelledby={`${id}-find`} className="rounded bg-panel p-4">
          <h2 id={`${id}-find`} className="font-display text-xl font-bold text-heading">
            Find reviews
          </h2>
          <p className="mt-1 mb-2 text-sm text-muted">Search a class to see what students say, then pick a professor to narrow it down.</p>
          <CoursePicker id={`${id}-search`} index={index} label="Class" value={view.code} onChange={(c) => go({ write: false, code: c, prof: "" }, false)} />
        </section>
        <div className="flex flex-col gap-4">
        <section aria-labelledby={`${id}-write`} className="flex flex-col rounded bg-panel p-4">
          <h2 id={`${id}-write`} className="font-display text-xl font-bold text-heading">
            Write a review
          </h2>
          <p className="mt-1 mb-3 text-sm text-muted">Took a class? Rate the workload, the difficulty and the professor.</p>
          <button
            type="button"
            className="mt-auto inline-flex min-h-10 items-center justify-center gap-1.5 self-start rounded bg-action px-4 font-semibold text-white hover:bg-action-dark"
            onClick={() => go({ write: true, code: exact ? view.code : "", prof: exact ? view.prof : "" }, true)}
          >
            <Icon name="plus" />
            Write a review
          </button>
        </section>
        <section aria-labelledby={`${id}-syllabus`} className="flex flex-col rounded bg-panel p-4" data-testid="syllabus-card">
          <h2 id={`${id}-syllabus`} className="font-display text-xl font-bold text-heading">
            Syllabus facts
          </h2>
          <p className="mt-1 mb-3 text-sm text-muted">
            How each professor splits the grade, the exams, drops and late work, from students who took the class. Pick a class to see them. No syllabus files
            are taken.
          </p>
          <button
            type="button"
            className="mt-auto inline-flex min-h-10 items-center justify-center gap-1.5 self-start rounded border border-action px-4 font-semibold text-action hover:bg-action-tint"
            onClick={() => go({ write: true, code: exact ? view.code : "", prof: exact ? view.prof : "", syllabus: true }, true)}
          >
            <Icon name="plus" />
            Add what&apos;s in the syllabus
          </button>
        </section>
        </div>
      </div>

      {exact && course && (
        <section aria-labelledby={`${id}-course`} data-testid="review-course-results">
          <h2 id={`${id}-course`} className="font-display text-xl font-bold text-heading">
            <Link href={courseHref(course.subject, course.number)} className="underline decoration-line underline-offset-4 hover:decoration-action">
              {course.subject} {course.number}
            </Link>{" "}
            <span className="font-normal">{course.title}</span>
          </h2>
          {!profs.length ? (
            <>
              <p className="mt-2 text-muted">
                {Object.keys(course.instructors).length
                  ? `No one has taught this class since ${termLabel(recentSince(currentTerm))}, and no one is teaching it next.`
                  : "No professors on record for this class yet."}
              </p>
              <StudentReviews course={course} className="mt-2" onWrite={() => go({ write: true, code: view.code, prof: "" }, true)} />
            </>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
              <div>
                <h3 className="text-sm font-semibold" id={`${id}-profs`}>
                  Professors ({profs.length})
                </h3>
                <p className="text-sm text-muted">Teaching it, or taught it since {termLabel(recentSince(currentTerm))}</p>
                {profs.length > PROF_SEARCH_MIN && (
                  <div className="mt-2">
                    <label htmlFor={`${id}-prof-search`} className="sr-only">
                      Find a professor
                    </label>
                    <input
                      id={`${id}-prof-search`}
                      type="search"
                      autoComplete="off"
                      spellCheck={false}
                      className="w-full rounded border border-line bg-white px-3 py-1.5 placeholder:text-muted focus:border-action focus:outline-none"
                      placeholder="Find a professor by name"
                      value={profQuery}
                      onChange={(e) => setProfQuery(e.target.value)}
                    />
                    {profQuery.trim() !== "" && (
                      <p className="mt-1 text-sm text-muted" role="status" data-testid="prof-search-count">
                        {shownProfs.length
                          ? `${shownProfs.length} of ${profs.length} match`
                          : `No professor matches \u201c${profQuery.trim()}\u201d.`}
                      </p>
                    )}
                  </div>
                )}
                {/* every review of the class, first and picked to start (#437); pr-1 lines it up with the list's scroll gutter */}
                <div className="mt-2 pr-1">
                  <button
                    type="button"
                    aria-pressed={!prof}
                    onClick={() => go({ ...view, prof: "" }, true)}
                    className={`w-full rounded border px-3 py-2 text-left ${!prof ? "border-action bg-action-tint" : "border-line bg-white hover:border-action"}`}
                    data-testid="review-all-profs"
                  >
                    <span className="block font-semibold text-heading">All professors</span>
                    <span className="block text-sm text-muted">Every review of {course.subject} {course.number}</span>
                  </button>
                </div>
                <ul className="mt-1 max-h-[28rem] space-y-1 overflow-y-auto pr-1" aria-labelledby={`${id}-profs`} data-testid="review-profs">
                  {shownProfs.map((p) => {
                    const mine = drafts.filter((d) => d.s === course.subject && d.n === course.number && d.prof === p.key).length;
                    const on = p.key === view.prof;
                    return (
                      <li key={p.key}>
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => go({ ...view, prof: p.key }, true)}
                          className={`w-full rounded border px-3 py-2 text-left ${on ? "border-action bg-action-tint" : "border-line bg-white hover:border-action"}`}
                        >
                          <span className="block font-semibold text-heading">{p.name}</span>
                          <span className="block text-sm text-muted">
                            {taught(p)}
                            {p.restricted.length > 0 && `, restricted section${restrictedCodes(p).length === 1 ? "" : "s"} ${andList(restrictedCodes(p))}`}
                            {mine > 0 && `, ${mine} of yours`}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
              {prof ? (
                <ProfReviews
                  key={`${course.subject} ${course.number}|${prof.key}`}
                  course={course}
                  prof={prof}
                  drafts={drafts.filter((d) => d.s === course.subject && d.n === course.number && d.prof === prof.key)}
                  onDelete={(k) => setDrafts(deleteDraft(drafts, k))}
                  onWrite={() => go({ write: true, code: view.code, prof: prof.key }, true)}
                  onSyllabus={() => go({ write: true, code: view.code, prof: prof.key, syllabus: true }, true)}
                />
              ) : (
                <div className="min-w-0 space-y-5">
                  <CourseSyllabi profs={profs} course={course} onPick={(key) => go({ ...view, prof: key }, true)} />
                  <StudentReviews course={course} className="min-w-0" onWrite={() => go({ write: true, code: view.code, prof: "" }, true)} />
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * Back from signing in to report a review (on the Reviews page or a course page, #383): keeps the sign-in for the tab
 * and asks the reader to confirm, since a link alone can't make someone report (D100.5). Renders nothing otherwise.
 * It reads the address once, before the Reviews page's form could; a sign-in for posting has no `report` and is left
 * for the form.
 */
export function ReturnedReport() {
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; reason: string; token: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const [report, reason] = [q.get("report"), q.get("reason")];
    if (!report) return;
    const back = takeSignIn(window.location, window.history);
    const after = new URLSearchParams(window.location.search);
    after.delete("report");
    after.delete("reason");
    const qs = after.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    if (back && "error" in back) setNotice(`Signing in didn't work: ${back.error}.`);
    else if (back) saveSession(back.token);
    if (back && "token" in back && reason) setConfirm({ id: report, reason, token: back.token });
  }, []);
  // on a course page the reviews are far down: bring the question into view
  useEffect(() => {
    if (confirm || notice) box.current?.scrollIntoView({ block: "center" });
  }, [confirm, notice]);
  if (!notice && !confirm) return null;
  return (
    <div ref={box} className="space-y-2">
      {notice && (
        <p className="rounded border border-line bg-panel p-3" role="status" data-testid="review-notice">
          {notice}
        </p>
      )}
      {confirm && (
        <div className="flex flex-wrap items-center gap-2 rounded border border-line bg-panel p-3" role="group" aria-label="Confirm the report" data-testid="review-confirm">
          <span>Report this review as &ldquo;{confirm.reason}&rdquo;?</span>
          <button
            type="button"
            className="rounded bg-action px-3 py-1 font-semibold text-white hover:bg-action-dark"
            onClick={() => {
              const c = confirm;
              setConfirm(null);
              void reportReview(c.id, c.reason, c.token).then((ok) => setNotice(ok ? "Reported. Thanks." : "Couldn't send the report. Try again later."));
            }}
          >
            Report it
          </button>
          <button type="button" className="font-semibold text-action underline" onClick={() => setConfirm(null)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * One approved review from the public view: its quality and tags first (the course's, then the professor's), then the
 * answers and the comment. Never a grade: grades only show as totals (GradeSummary, D134).
 */
export function PublicCard({ r, profName: named = null }: { r: PublicReview; profName?: string | null }) {
  // a review taken with a teaching assistant says so where a professor's name would be (D137)
  const profName = named ?? (r.ta ? TA_LABEL : null);
  return (
    <li className="space-y-1 rounded border border-line bg-white p-3" data-testid="public-review">
      {(profName || typeof r.quality === "number") && (
        <p className={`flex flex-wrap items-center gap-x-3 text-sm ${profName ? "justify-between" : ""}`}>
          {profName && <span className="font-semibold">{profName}</span>}
          {typeof r.quality === "number" && <Stars n={r.quality} />}
        </p>
      )}
      <TagChips tags={sortCourseTags(r.course_tags ?? [])} label="The course" />
      <TagChips tags={sortTags(r.tags)} label="The professor" />
      {courseRunLine(r) && (
        <p className="text-sm" data-testid="course-run">
          {courseRunLine(r)}
        </p>
      )}
      <p className="text-sm">
        {r.hours} hours a week, difficulty {r.difficulty} of 5, {r.again ? "would take it again" : "wouldn't take it again"}. {r.major ? "For their major" : "Not for their major"}, attendance{" "}
        {r.attendance === "required" ? "required" : "not required"}.
      </p>
      {r.comment && <p className="mt-1 text-sm whitespace-pre-line">{r.comment}</p>}
      {r.term && <p className="mt-1 text-sm text-muted">Took it {termLabel(r.term)}</p>}
      <div className="flex flex-wrap items-start gap-x-4">
        <Report id={r.id} />
        {/* no sign-in or GitHub account needed: a professor can email (#394); the address shows for browsers without an email app */}
        <p className="mt-1 text-sm text-muted">
          <a className="underline hover:text-action" href={removalMailto(r.id)} data-testid="removal-email">
            Ask for removal
          </a>
          : <span className="break-all">{CONTACT_EMAIL}</span>
        </p>
      </div>
    </li>
  );
}

/**
 * Report a review: pick a reason, sign in with an Illinois account, and the report is sent on the way back.
 * Every report goes to a maintainer's queue; reports from three students also hide it until then (D100, D107).
 */
function Report({ id }: { id: string }) {
  const [state, setState] = useState<"closed" | "open" | "sending" | "off" | "failed" | "sent">("closed");
  if (state === "off") return <p className="mt-1 text-sm text-muted">Reporting opens once sign-in is set up.</p>;
  if (state === "sent")
    return (
      <p className="mt-1 text-sm text-muted" role="status">
        Reported. Thanks.
      </p>
    );
  if (state === "closed")
    return (
      <button type="button" className="mt-1 text-sm text-muted underline hover:text-action" onClick={() => setState("open")}>
        Report
      </button>
    );
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm" role="group" aria-label="Why report it?">
      <span className="text-muted">{readSession() ? "Why?" : "Why? You'll sign in with your Illinois account."}</span>
      {REPORT_REASONS.map((reason) => (
        <button
          key={reason}
          type="button"
          disabled={state === "sending"}
          className="rounded border border-line px-2 py-0.5 font-semibold text-action hover:bg-action-tint disabled:opacity-60"
          onClick={async () => {
            setState("sending");
            // signed in already in this tab: the reader picked the reason here, so it's sent without the confirm step (D100.5)
            const s = readSession();
            if (s) return setState((await reportReview(id, reason, s.token)) ? "sent" : "failed");
            const r = await beginSignIn(reportBackUrl(window.location, id, reason));
            if (r !== "left") setState(r);
          }}
        >
          {reason}
        </button>
      ))}
      <button type="button" className="text-muted underline" onClick={() => setState("closed")}>
        Cancel
      </button>
      {state === "failed" && <span role="alert">Couldn&apos;t send it. Try again.</span>}
    </div>
  );
}

/** A course's approved reviews from Supabase: undefined while loading, null when they can't be read. */
export function usePublicReviews(s: string, n: string): PublicReview[] | null | undefined {
  const [list, setList] = useState<PublicReview[] | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setList(undefined);
    loadPublicReviews(s, n).then((x) => live && setList(x));
    return () => {
      live = false;
    };
  }, [s, n]);
  return list;
}

/** One professor's reviews for a course, by source: students' reviews here, your own, then Rate My Professors. */
/** Every professor's syllabus facts for the class (#529), one short block each, for the All professors view. */
function CourseSyllabi({ profs, course, onPick }: { profs: CourseProf[]; course: Course; onPick: (key: string) => void }) {
  const ours = usePublicReviews(course.subject, course.number);
  const rows = useMemo(() => profs.map((p) => ({ p, sum: ours ? syllabusSummary(ours, p.key) : null })).filter((r) => r.sum), [profs, ours]);
  if (!rows.length) return null;
  return (
    <section aria-label="Syllabus facts by professor" data-testid="course-syllabi">
      <h3 className="font-semibold">From the syllabus</h3>
      <ul className="mt-1 space-y-3">
        {rows.map(({ p, sum }) => (
          <li key={p.key}>
            <button type="button" className="font-semibold text-action underline" onClick={() => onPick(p.key)}>
              {p.name}
            </button>
            <SyllabusFacts sum={sum!} testId="course-syllabus" />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProfReviews({
  course,
  prof,
  drafts,
  onDelete,
  onWrite,
  onSyllabus,
}: {
  course: Course;
  prof: CourseProf;
  drafts: ReviewDraft[];
  onDelete: (key: string) => void;
  onWrite: () => void;
  onSyllabus: () => void;
}) {
  const here = `${course.subject} ${course.number}`;
  const { reviews, others } = useMemo(() => rmpReviewsFor(prof.rmp, course), [prof.rmp, course]);
  const [all, setAll] = useState(false);
  const shown = all ? reviews : reviews.slice(0, 4);
  const ours = usePublicReviews(course.subject, course.number);
  const [filter, setFilter] = useReviewFilter();
  const forProfAll = (ours ?? []).filter((r) => r.professor === prof.key);
  const forProf = sortFilterReviews(forProfAll, { ...filter, prof: "" });
  const rest = (ours ?? []).filter((r) => r.professor !== prof.key);
  const facts = useMemo(() => (ours ? syllabusSummary(ours, prof.key) : null), [ours, prof.key]);
  const [showRest, setShowRest] = useState(false);
  return (
    <section aria-label={`Reviews of ${prof.name}`} className="min-w-0 space-y-5" data-testid="prof-reviews">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-display text-lg font-bold text-heading">
          {prof.name}, {here}
        </h3>
        <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded border border-action px-3 text-sm font-semibold text-action hover:bg-action-tint" onClick={onWrite}>
          <Icon name="plus" />
          Review {prof.name}
        </button>
      </div>

      {prof.restricted.length > 0 && (
        <div className="flex gap-2 rounded border border-line bg-panel p-3 text-sm" data-testid="prof-restricted">
          <Icon name="info" className="mt-0.5 shrink-0 text-muted" />
          <div className="space-y-1">
            {prof.restricted.map((r) => (
              <p key={r.term}>
                In {termLabel(r.term)}, {prof.name} teaches only {here} {andList(r.codes)}, which Course Explorer says are:{" "}
                {r.notes.map((n, i) => (
                  <span key={i}>
                    {i > 0 && " "}
                    <q className="italic">{n}</q>
                  </span>
                ))}
              </p>
            ))}
            <p className="text-muted">Other sections of {here} have no such restriction, so reviews of {prof.name} may come mostly from those students.</p>
          </div>
        </div>
      )}

      {ours && (
        <div data-testid="prof-syllabus">
          <h4 className="font-semibold">From the syllabus</h4>
          {facts ? <SyllabusFacts sum={facts} /> : <p className="text-sm text-muted">No student has added {prof.name}&apos;s syllabus facts for {here} yet.</p>}
          <button type="button" className="mt-1 text-sm font-semibold text-action underline" onClick={onSyllabus}>
            Add what&apos;s in the syllabus
          </button>
        </div>
      )}

      <div data-testid="our-reviews">
        <h4 className="font-semibold">Reviews</h4>
        {ours === undefined ? (
          <p className="text-sm text-muted">Loading students&apos; reviews...</p>
        ) : ours === null ? (
          <p className="text-sm text-muted">Students&apos; reviews on Illini Scheduler couldn&apos;t be loaded right now. Try again later.</p>
        ) : (
          ours.length > 0 && (
            <>
              <GradeSummary subject={course.subject} number={course.number} professor={prof.key} />
              {forProfAll.length > 1 && <ReviewFilterBar list={forProfAll} shown={forProf.length} value={{ ...filter, prof: "" }} onChange={setFilter} />}
              {forProfAll.length > 0 && !forProf.length && <p className="mt-2 text-sm text-muted">No reviews of {prof.name} match these filters.</p>}
            </>
          )
        )}
        {others && reviews.length > 0 && <p className="mt-2 text-sm text-muted">Rate My Professors has no written reviews of {prof.name} for {here} yet, so theirs for other courses follow.</p>}
        {forProf.length || reviews.length ? (
          <ul className="mt-2 grid grid-cols-1 gap-2 xl:grid-cols-2" data-testid="prof-review-list">
            {forProf.map((r) => (
              <PublicCard key={r.id} r={r} />
            ))}
            {shown.map((r, i) => (
              <li key={`rmp-${i}`} className="space-y-1 rounded border border-line bg-white p-3" data-testid="rmp-review">
                <p className="text-sm text-muted">
                  Rate My Professors, {r.mine ? r.code : <span className="font-semibold text-ink">written for {r.code || "another course"}</span>}
                  {r.date ? `, ${fmtDate(r.date)}` : ""}
                </p>
                <blockquote>{r.text}</blockquote>
                {/* the data keeps the first 200 characters of each review (D3.5): the rest is on Rate My Professors */}
                {prof.rmp && r.text.endsWith("…") && (
                  <DataLink href={prof.rmp.url} hosts={RMP_HOSTS} className="text-sm font-semibold text-action underline" target="_blank" rel="noopener noreferrer" data-testid="rmp-read-all">
                    Read all of it on Rate My Professors
                  </DataLink>
                )}
              </li>
            ))}
          </ul>
        ) : (
          ours !== undefined && <p className="text-sm text-muted">No reviews of {prof.name} for {here} yet.</p>
        )}
        {reviews.length > 4 && (
          <button type="button" className="mt-2 font-semibold text-action hover:underline" onClick={() => setAll((v) => !v)} aria-expanded={all}>
            {all ? "Show fewer Rate My Professors reviews" : `Show ${reviews.length - 4} more from Rate My Professors`}
          </button>
        )}
        <p className="mt-2 text-sm" data-testid="prof-rmp">
          {prof.rmp ? (
            <DataLink href={prof.rmp.url} hosts={RMP_HOSTS} className="font-semibold text-action underline" target="_blank" rel="noopener noreferrer">
              Their Rate My Professors page
            </DataLink>
          ) : (
            <span className="text-muted">No Rate My Professors profile matched to {prof.name}.</span>
          )}
        </p>
        {rest.length > 0 && (
          <div className="mt-2">
            <button type="button" className="font-semibold text-action hover:underline" aria-expanded={showRest} onClick={() => setShowRest((v) => !v)}>
              {showRest ? "Hide" : "Show"} {rest.length} other {rest.length === 1 ? "review" : "reviews"} of {here}
            </button>
            {showRest && (
              <ul className="mt-1 grid grid-cols-1 gap-2 xl:grid-cols-2">
                {rest.map((r) => (
                  <PublicCard key={r.id} r={r} />
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {drafts.length > 0 && (
        <div>
          <h4 className="font-semibold">Your reviews</h4>
          <p className="text-sm text-muted">Only you can see these.</p>
          <ul className="mt-1 grid grid-cols-1 gap-2 xl:grid-cols-2" data-testid="prof-drafts">
            {drafts.map((d) => (
              <DraftCard key={draftKey(d)} d={d} onDelete={() => onDelete(draftKey(d))} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
