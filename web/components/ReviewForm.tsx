"use client";
import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import CoursePicker from "./CoursePicker";
import { loadIndex } from "./SearchBox";
import Icon from "./ui/Icon";
import { Choices, choice } from "./Choices";
import SyllabusStep, { factsFromForm, NO_SYLLABUS_FORM, syllabusFormFrom, type SyllabusForm } from "./SyllabusStep";
import { syllabusProblems, type SyllabusFacts } from "@/lib/syllabus";
import Info from "./ui/Info";
import { filterComment } from "@/lib/wordfilter";
import { fmtDate, termLabel } from "@/lib/format";
import ReviewCard from "./ReviewCard";
import {
  ATTENDANCE,
  COURSE_TAGS,
  courseProfs,
  deleteDraft,
  draftKey,
  FINAL_FORMATS,
  MAX_FINAL_TEXT,
  MIDTERM_COUNTS,
  MIDTERM_WHERE,
  gradeLabel,
  GRADES,
  isGoodTag,
  loadCourse,
  MAX_COMMENT,
  MAX_HOURS,
  MAX_PLATFORM_TEXT,
  MAX_PLATFORMS,
  MAX_TAGS,
  missing,
  PLATFORMS,
  reviewContactProblem,
  TA_LABEL,
  backUrl,
  beginSignIn,
  googleSignInOn,
  forgetPublicReviews,
  parseCode,
  postReview,
  takeSignIn,
  readDrafts,
  recentTerms,
  QUALITY,
  saveDraft,
  sortCourseTags,
  sortPlatforms,
  sortTags,
  TAGS,
  TEXTBOOKS,
  type Attendance,
  type FinalFormat,
  type MidtermWhere,
  type Grade,
  type ReviewDraft,
  type Textbook,
} from "@/lib/reviews";
import { clearSession, deleteMyReview, loadMyData, readSession, saveSession } from "@/lib/session";
import type { Course, SearchIndex } from "@/lib/types";

const DIFFICULTY = ["Very easy", "Easy", "Average", "Hard", "Very hard"];
/**
 * Answers a review needs: course, term, quality, hours, major, attendance, difficulty and would-take-again
 * (lib/reviews.ts missing), and the professor when the course lists any (D134.7).
 */
const REQUIRED = 8;
/** The Professor list's value for "A teaching assistant (TA)" (D137): no professor key looks like it. */
const TA_OPTION = "__ta";

type Form = {
  code: string;
  term: string;
  prof: string;
  hours: string;
  major: boolean | null;
  attendance: Attendance | null;
  difficulty: number | null;
  again: boolean | null;
  quality: number | null;
  /** "" for rather not say */
  grade: Grade | "";
  courseTags: string[];
  /** how the course is run (#456): the final, the listed platforms picked, Other's box and its text, the textbook */
  finalFormat: FinalFormat | null;
  /** the final as typed when it's Other, and the midterms (#535) */
  finalOther: string;
  midterms: number | null;
  midtermWhere: MidtermWhere | null;
  platforms: string[];
  other: boolean;
  otherText: string;
  textbook: Textbook | null;
  /** what the syllabus said (#529), as typed */
  syllabus: SyllabusForm;
  tags: string[];
  comment: string;
};
const EMPTY: Form = {
  code: "",
  term: "",
  prof: "",
  hours: "",
  major: null,
  attendance: null,
  difficulty: null,
  again: null,
  quality: null,
  grade: "",
  courseTags: [],
  finalFormat: null,
  finalOther: "",
  midterms: null,
  midtermWhere: null,
  platforms: [],
  other: false,
  otherText: "",
  textbook: null,
  syllabus: NO_SYLLABUS_FORM,
  tags: [],
  comment: "",
};

/** The platforms a form's answers give: the listed ones picked, then Other's text when its box is open and filled. */
/** Facts with each typed grade part starred like the comment (#529), so the draft matches what the API stores. */
const starParts = (f: SyllabusFacts | null): SyllabusFacts | null => f && { ...f, weights: f.weights.map((w) => ({ ...w, part: filterComment(w.part).text })) };

/** A draft's step 3 answers as a posted review names them (#535). */
const draftRun = (d: ReviewDraft) => ({
  final_format: d.finalFormat,
  final_other: d.finalOther,
  midterms: d.midterms,
  midterm_where: d.midtermWhere,
  platforms: d.platforms,
  textbook: d.textbook,
});

const formPlatforms = (f: Pick<Form, "platforms" | "other" | "otherText">) => sortPlatforms([...f.platforms, ...(f.other && f.otherText.trim() ? [f.otherText.trim()] : [])]);

const good = "border-up/40 bg-up/10 text-up hover:border-up";
const bad = "border-down/40 bg-down/10 text-down hover:border-down";
const tagClass = (t: string) => `inline-flex min-h-7 items-center gap-1 rounded-full border px-2.5 text-sm font-semibold ${isGoodTag(t) ? good : bad}`;
/**
 * A numbered step of the form; its number turns into a tick once the step's answers are in. With `onToggle` it's
 * optional and folds away: its title is a button that shows or hides the questions (#456, D148.3).
 */
function Step({ n, title, done, open = true, onToggle, children }: { n: number; title: string; done: boolean; open?: boolean; onToggle?: () => void; children: React.ReactNode }) {
  const bodyId = useId();
  const badge = (
    <span className={`inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs ${done ? "bg-up text-white" : "bg-navy text-white"}`} aria-hidden>
      {done ? <Icon name="check" /> : n}
    </span>
  );
  return (
    <section className="space-y-2" aria-label={`Step ${n}: ${title}`}>
      <h3 className="flex items-center gap-2 border-b border-line pb-1 font-semibold text-heading">
        {onToggle ? (
          <button type="button" className="flex flex-1 items-center gap-2 text-left hover:text-action" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
            {badge}
            {title}
            <span className="font-normal text-muted">(optional)</span>
            {done && <span className="sr-only">(done)</span>}
            <Icon name={open ? "chevronUp" : "chevronDown"} className="ml-auto" />
          </button>
        ) : (
          <>
            {badge}
            {title}
            {done && <span className="sr-only">(done)</span>}
          </>
        )}
      </h3>
      {open && (
        <div id={bodyId} className="space-y-2">
          {children}
        </div>
      )}
    </section>
  );
}

/** The course file for the code in a box, once the code is exact; null while loading or when there's none. */
export function useCourse(code: string): Course | null {
  const c = parseCode(code);
  const k = c ? `${c[0]} ${c[1]}` : "";
  const [course, setCourse] = useState<Course | null>(null);
  useEffect(() => {
    setCourse(null);
    if (!c) return;
    let live = true;
    loadCourse(c[0], c[1]).then((x) => live && setCourse(x));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k]);
  return course && `${course.subject} ${course.number}` === k ? course : null;
}

/** One of your reviews: the course, term and professor, then its tags first so the gist comes before the details. */
export function DraftCard({ d, onEdit, onDelete, onPost, posting = false }: { d: ReviewDraft; onEdit?: () => void; onDelete: () => void; onPost?: () => void; posting?: boolean }) {
  const edit = onEdit && !d.posted && (
    <button type="button" className="font-semibold text-action underline" onClick={onEdit}>
      Edit
    </button>
  );
  return (
    <li className="flex">
      {/* the same card as everyone's reviews (#544), with the student's own grade in Details */}
      <ReviewCard
        className="w-full"
        r={{ ...draftRun(d), subject: d.s, number: d.n, term: d.term, quality: d.quality, difficulty: d.difficulty, hours: d.hours, major: d.major, attendance: d.attendance, again: d.again, course_tags: d.courseTags, tags: d.tags, comment: d.comment, syllabus: d.syllabus }}
        profName={d.profName}
        grade={d.grade ? gradeLabel(d.grade) : null}
        top={
          <button
            type="button"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded text-muted hover:text-action"
            aria-label={d.posted ? `Delete your review of ${d.s} ${d.n}, ${termLabel(d.term)}, from the site` : `Delete the draft for ${d.s} ${d.n}, ${termLabel(d.term)}`}
            title={d.posted ? "Deletes it from the site and this browser." : undefined}
            onClick={onDelete}
          >
            <Icon name="x" />
          </button>
        }
        detailsFooter={edit}
        footer={
          <>
            {edit}
            {d.posted ? (
              <span className="text-muted" data-testid="review-status">
                Posted {fmtDate(d.posted)}
              </span>
            ) : (
              <span className="flex flex-wrap items-baseline gap-x-2 text-muted" data-testid="review-status">
                Saved {fmtDate(d.saved)}, not posted.
                {onPost && (
                  <button type="button" className="font-semibold text-action underline disabled:opacity-60" onClick={onPost} disabled={posting}>
                    {posting ? "Posting..." : "Post it"}
                  </button>
                )}
              </span>
            )}
          </>
        }
      />
    </li>
  );
}

/**
 * The Reviews page (#128): a course, the term it was taken, a few one-tap questions, tags for the professor's teaching
 * and a comment, laid out to fit one screen at 1280px. "Post review" keeps it in this browser, sends the student to sign
 * in with their Illinois account, and posts it when they come back (#132, D100). Each sign-in posts one review.
 */
/**
 * `mine` (the My reviews page, /reviews/mine/): only the student's reviews, with the form opening when they edit one.
 */
export default function ReviewForm({
  currentTerm,
  initialCode = "",
  initialProf = "",
  mine = false,
  openSyllabus = false,
}: {
  currentTerm: string;
  initialCode?: string;
  initialProf?: string;
  mine?: boolean;
  /** open at the syllabus step: the Resources tab's "Add what's in the syllabus" (#529) */
  openSyllabus?: boolean;
}) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [form, setForm] = useState<Form>({ ...EMPTY, code: initialCode, prof: initialProf });
  // how the course is run (#456) starts folded, so the form still fits one screen at 1280 by 800 (D148.3)
  const [runOpen, setRunOpen] = useState(false);
  // and so does the syllabus step (#529), unless the student came to add one
  const [syllabusOpen, setSyllabusOpen] = useState(openSyllabus);
  const starred = useMemo(() => {
    const f = filterComment(form.comment);
    return f.curses + f.slurs;
  }, [form.comment]);
  const [drafts, setDrafts] = useState<ReviewDraft[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [posting, setPosting] = useState<string | null>(null);
  // whether "Sign in with Google" is on for the project; null until known
  const [signInOn, setSignInOn] = useState<boolean | null>(null);
  const terms = recentTerms(currentTerm, 9);

  useEffect(() => {
    loadIndex().then(setIndex).catch(() => setIndex(null));
    const list = readDrafts();
    setDrafts(list);
    googleSignInOn().then(setSignInOn);
    // back from signing in: post the review named in ?post=, with the token Supabase put after the #
    const back = takeSignIn(window.location, window.history);
    const want = new URLSearchParams(window.location.search).get("post");
    if (back && "error" in back) setMsg(`Signing in didn't work: ${back.error}. Your review is saved under Your reviews.`);
    // keep the sign-in for this tab, so the header shows it and the next post doesn't ask again (#379)
    if (back && "token" in back) saveSession(back.token);
    const d = want ? list.find((x) => draftKey(x) === want && !x.posted) : undefined;
    if (back && "token" in back && d) void send(d, list, back.token);
    // or delete the posted review named in ?delete=: the sign-in ends after each post, so a delete usually signs in first
    const del = new URLSearchParams(window.location.search).get("delete");
    const dd = del ? list.find((x) => draftKey(x) === del && x.posted) : undefined;
    if (back && "token" in back && dd) void removePosted(dd, list, back.token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const course = useCourse(form.code);
  const profs = useMemo(() => (course ? courseProfs(course, currentTerm, form.prof) : []), [course, currentTerm, form.prof]);

  const set = (p: Partial<Form>) => {
    setForm((f) => ({ ...f, ...p }));
    setSaved(null);
  };
  const toggleTag = (t: string) => set({ tags: form.tags.includes(t) ? form.tags.filter((x) => x !== t) : form.tags.length < MAX_TAGS ? [...form.tags, t] : form.tags });
  const toggleCourseTag = (t: string) =>
    set({ courseTags: form.courseTags.includes(t) ? form.courseTags.filter((x) => x !== t) : form.courseTags.length < MAX_TAGS ? [...form.courseTags, t] : form.courseTags });
  // up to MAX_PLATFORMS, Other counting as one once its box is open
  const platformsPicked = form.platforms.length + (form.other ? 1 : 0);
  const togglePlatform = (p: string) =>
    set({ platforms: form.platforms.includes(p) ? form.platforms.filter((x) => x !== p) : platformsPicked < MAX_PLATFORMS ? [...form.platforms, p] : form.platforms });

  /**
   * Deletes a posted review from the database (DELETE /v1/me/reviews/{id}), then from this browser. The browser's copy
   * holds no server id, so it finds the student's row by course and term in GET /v1/me. Without a sign-in it goes to
   * sign in first; the browser's copy stays until the server has deleted it, so the two never disagree.
   */
  const removePosted = async (d: ReviewDraft, list: ReviewDraft[], given?: string) => {
    const what = `${d.s} ${d.n}, ${termLabel(d.term)}`;
    setMsg(null);
    setSaved(null);
    const token = given ?? readSession()?.token;
    const q = new URLSearchParams(window.location.search);
    if (!token) {
      q.set("delete", draftKey(d));
      const r = await beginSignIn(`${window.location.origin}${window.location.pathname}?${q}`);
      if (r === "off") setMsg(`Deleting a posted review needs sign-in, which isn't set up yet. Your review of ${what} is still on the site.`);
      if (r === "failed") setMsg(`The sign-in server couldn't be reached, so your review of ${what} is still on the site. Try again later.`);
      return;
    }
    q.delete("delete");
    window.history.replaceState(null, "", `${window.location.pathname}${q.toString() ? `?${q}` : ""}`);
    const mine = await loadMyData(token);
    if (!mine.ok) return setMsg(mine.signIn ? `Sign in again to delete your review of ${what}; it is still on the site.` : `Couldn't delete your review of ${what}, so it is still on the site: ${mine.message}`);
    const rows = mine.value.reviews.filter((x) => x.subject === d.s && String(x.number) === d.n && x.term === d.term);
    for (const x of rows) {
      const del = await deleteMyReview(token, String(x.public_id));
      if (!del.ok) return setMsg(`Couldn't delete your review of ${what}, so it is still on the site: ${del.message}`);
    }
    forgetPublicReviews(); // the next page reads the reviews again, without this one
    setDrafts(deleteDraft(list, draftKey(d)));
    setSaved(rows.length ? `Deleted your review of ${what} from the site.` : `Removed ${what} from this browser; the site had no review of it from this account.`);
  };

  /**
   * Posts a complete review and keeps it here, marked posted, or unposted with why. It uses the sign-in this tab already
   * has (#379); without one it's saved and the student goes to sign in, coming back to post it.
   */
  const send = async (d: ReviewDraft, list: ReviewDraft[], given?: string) => {
    const token = given ?? readSession()?.token;
    const what = `${d.s} ${d.n}, ${termLabel(d.term)}`;
    setMsg(null);
    setSaved(null);
    const contact = reviewContactProblem(d);
    if (contact) {
      setDrafts(saveDraft(list, d));
      return setMsg(`${contact} Your review of ${what} is saved under Your reviews; edit it there, then post it.`);
    }
    if (!token) {
      setDrafts(saveDraft(list, d));
      if (signInOn === false) return setMsg(`Posting opens once sign-in is set up. Your review of ${what} is saved under Your reviews.`);
      const r = await beginSignIn(backUrl(window.location, d));
      if (r === "off") return setMsg(`Posting opens once sign-in is set up. Your review of ${what} is saved under Your reviews.`);
      if (r === "failed") return setMsg(`The sign-in server couldn't be reached. Your review of ${what} is saved under Your reviews; post it from there later.`);
      return;
    }
    setPosting(draftKey(d));
    const r = await postReview(d, token);
    setPosting(null);
    const q = new URLSearchParams(window.location.search);
    q.delete("post");
    window.history.replaceState(null, "", `${window.location.pathname}?${q}`);
    if (r.ok && r.duplicate) {
      // the server keeps the earlier review: this one isn't on the site, so it must not say "Posted"
      setDrafts(saveDraft(list, d));
      return setMsg(`Your earlier review of ${what} is still on the site, so this one wasn't added. To replace it, delete the earlier one on Your data, then post this again from Your reviews.`);
    }
    if (r.ok) {
      forgetPublicReviews(); // the course page opened next reads the list again, with this review in it
      setDrafts(saveDraft(list, { ...d, posted: new Date().toISOString().slice(0, 10) }));
      setSaved(`Posted your review of ${what}. It shows on the course page and here.`);
      return;
    }
    setDrafts(saveDraft(list, d));
    if (r.signIn) clearSession();
    setMsg(`Couldn't post your review of ${what}: ${r.message} It's saved under Your reviews; post it from there later.`);
  };

  const submit = async () => {
    const code = parseCode(form.code);
    if (!code) return setMsg("Type a course code like CS 124, or pick one from the list.");
    if (index && !index.courses.some((c) => c.s === code[0] && c.n === code[1])) return setMsg(`${code[0]} ${code[1]} isn't in the course data this site has. Check the code.`);
    const ta = form.prof === TA_OPTION;
    const prof = ta ? null : (profs.find((p) => p.key === form.prof) ?? null);
    const d: ReviewDraft = {
      s: code[0],
      n: code[1],
      term: form.term,
      prof: prof?.key ?? null,
      profName: ta ? TA_LABEL : (prof?.name ?? null),
      ta,
      hours: form.hours.trim() === "" ? null : Number(form.hours),
      major: form.major,
      attendance: form.attendance,
      difficulty: form.difficulty,
      again: form.again,
      quality: form.quality,
      grade: form.grade || null,
      courseTags: sortCourseTags(form.courseTags),
      finalFormat: form.finalFormat,
      // the final's typed Other is starred like the comment too (#535)
      finalOther: form.finalFormat === "other" && form.finalOther.trim() ? filterComment(form.finalOther.trim()).text : null,
      midterms: form.midterms,
      midtermWhere: form.midterms ? form.midtermWhere : null,
      // a typed platform is starred like the comment (#456)
      platforms: formPlatforms(form).map((p) => filterComment(p).text),
      textbook: form.textbook,
      // a typed grade part is starred like the comment (#529)
      syllabus: starParts(factsFromForm(form.syllabus)),
      tags: sortTags(form.tags),
      // curse words and slurs are starred out here and again by the API (#376), so the draft matches what's posted
      comment: filterComment(form.comment.trim()).text,
      saved: new Date().toISOString().slice(0, 10),
    };
    const gaps = missing(d, profs.length);
    if (gaps.length) return setMsg(`Add ${gaps.join(", ")}.`);
    const contact = reviewContactProblem({ ...d, final_other: d.finalOther });
    if (contact) return setMsg(contact);
    if (drafts.some((x) => x.posted && draftKey(x) === draftKey(d))) return setMsg(`You already posted a review of ${d.s} ${d.n} for ${termLabel(d.term)}. Pick another term.`);
    await send(d, drafts);
    setForm(EMPTY);
  };

  const edit = (d: ReviewDraft) => {
    setForm({
      code: `${d.s} ${d.n}`,
      term: d.term,
      prof: d.ta ? TA_OPTION : (d.prof ?? ""),
      hours: d.hours === null ? "" : String(d.hours),
      major: d.major,
      attendance: d.attendance,
      difficulty: d.difficulty,
      again: d.again,
      quality: d.quality,
      grade: d.grade ?? "",
      courseTags: d.courseTags,
      finalFormat: d.finalFormat,
      finalOther: d.finalOther ?? "",
      midterms: d.midterms ?? null,
      midtermWhere: d.midtermWhere ?? null,
      platforms: d.platforms.filter((p) => (PLATFORMS as readonly string[]).includes(p)),
      other: d.platforms.some((p) => !(PLATFORMS as readonly string[]).includes(p)),
      otherText: d.platforms.find((p) => !(PLATFORMS as readonly string[]).includes(p)) ?? "",
      textbook: d.textbook,
      syllabus: syllabusFormFrom(d.syllabus),
      tags: d.tags,
      comment: d.comment,
    });
    setSyllabusOpen(Boolean(d.syllabus));
    setRunOpen(d.finalFormat !== null || d.midterms != null || d.platforms.length > 0 || d.textbook !== null);
    setMsg(null);
    setSaved(null);
    setEditing(true);
    window.scrollTo({ top: 0 });
  };

  const unpicked = (list: readonly string[]) => list.filter((t) => !form.tags.includes(t));
  // what's still unanswered as the student fills it in, so Post review doesn't come back with a list of gaps
  const code = parseCode(form.code);
  const facts = factsFromForm(form.syllabus);
  const syllabusGaps = facts ? syllabusProblems(facts) : [];
  const todo = missing({
    s: code?.[0] ?? "",
    n: code?.[1] ?? "",
    term: form.term,
    prof: form.prof,
    hours: form.hours.trim() === "" ? null : Number(form.hours),
    major: form.major,
    attendance: form.attendance,
    difficulty: form.difficulty,
    again: form.again,
    quality: form.quality,
    grade: form.grade || null,
    courseTags: form.courseTags,
    finalFormat: form.finalFormat,
    finalOther: form.finalFormat === "other" && form.finalOther.trim() ? form.finalOther.trim() : null,
    midterms: form.midterms,
    midtermWhere: form.midterms ? form.midtermWhere : null,
    platforms: formPlatforms(form),
    textbook: form.textbook,
    syllabus: facts,
    tags: form.tags,
    comment: form.comment,
  }, profs.length);
  const required = REQUIRED + (profs.length ? 1 : 0);
  const answered = required - Math.min(todo.length, required);
  const step1 = Boolean(code) && Boolean(form.term) && (Boolean(form.prof) || !profs.length);
  const step2 = !todo.some((t) => !syllabusGaps.includes(t) && /hours|major|attendance|difficulty|again|how good/.test(t));
  const step3 = form.finalFormat !== null || form.midterms !== null || formPlatforms(form).length > 0 || form.textbook !== null;
  const stepSyllabus = facts !== null && syllabusGaps.length === 0;

  return (
    <div className="space-y-6">
      {mine && editing && (
        <button type="button" className="inline-flex items-center gap-1 font-semibold text-action hover:underline" onClick={() => setEditing(false)}>
          Back to my reviews
        </button>
      )}
      {(!mine || editing) && (
      <form
        className="grid grid-cols-1 gap-x-6 gap-y-3 rounded bg-panel p-4 lg:grid-cols-2"
        aria-labelledby={`${id}-h`}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 lg:col-span-2">
          <h2 id={`${id}-h`} className="inline-flex items-center font-display text-xl font-bold text-heading">
            Write a review
            <Info label="About reviews">
              Posting asks you to sign in with your Illinois account, to show you&apos;re a student. Reviews show no name: the server checks your
              address ends in @illinois.edu, keeps only a keyed hash of it so you post one review per course and term, and deletes the sign-in. Your
              review shows at once, with its term and professor, on the course page and here.
            </Info>
          </h2>
          {/* what's still unanswered, as it's filled in, so Post review doesn't come back with a list of gaps */}
          <div className="flex min-w-0 items-center gap-2 text-sm" aria-live="polite" data-testid="review-progress">
            <span className="h-1.5 w-28 shrink-0 overflow-hidden rounded bg-white ring-1 ring-line ring-inset" aria-hidden>
              <span className="block h-full bg-action transition-[width] motion-reduce:transition-none" style={{ width: `${Math.round((answered / REQUIRED) * 100)}%` }} />
            </span>
            {todo.length === 0 ? <span className="font-semibold text-up">Ready to post</span> : <span className="font-semibold tnum">{answered} of {required} answered</span>}
          </div>
        </div>

        <div className="space-y-3">
          <Step n={1} title="The class" done={step1}>
            <CoursePicker id={id} index={index} value={form.code} onChange={(code) => set({ code, prof: code === form.code ? form.prof : "" })} />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor={`${id}-term`} className="block text-sm font-semibold">
                  When you took it
                </label>
                <select id={`${id}-term`} className="mt-1 w-full rounded border border-line bg-white px-2 py-1.5" value={form.term} onChange={(e) => set({ term: e.target.value })}>
                  <option value="">Choose a term</option>
                  {terms.map((t) => (
                    <option key={t} value={t}>
                      {termLabel(t)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`${id}-prof`} className="block text-sm font-semibold">
                  Professor
                </label>
                <select
                  id={`${id}-prof`}
                  className="mt-1 w-full rounded border border-line bg-white px-2 py-1.5 disabled:text-muted"
                  value={form.prof}
                  disabled={!course}
                  required={profs.length > 0}
                  onChange={(e) => set({ prof: e.target.value })}
                >
                  <option value="">{!course ? "Pick a course first" : profs.length ? "Pick your professor" : "None listed"}</option>
                  {profs.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.name}
                    </option>
                  ))}
                  {/* taught by a TA instead of a professor (D137) */}
                  {course && <option value={TA_OPTION}>{TA_LABEL} (TA)</option>}
                </select>
              </div>
              <div>
                <label htmlFor={`${id}-grade`} className="block text-sm font-semibold">
                  Your grade <span className="font-normal text-muted">(optional)</span>
                </label>
                <select
                  id={`${id}-grade`}
                  className="mt-1 w-full rounded border border-line bg-white px-2 py-1.5"
                  value={form.grade}
                  aria-describedby={`${id}-grade-hint`}
                  onChange={(e) => set({ grade: e.target.value as Grade | "" })}
                >
                  <option value="">Rather not say</option>
                  {GRADES.map((g) => (
                    <option key={g} value={g}>
                      {gradeLabel(g)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p id={`${id}-grade-hint`} className="text-sm text-muted">
              Your grade is never shown on your review, only in totals once 5 students give one.
            </p>
          </Step>

          <Step n={2} title="How it went" done={step2}>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={`${id}-hours`} className="block text-sm font-semibold">
                  Hours a week on this class
                </label>
                <input
                  id={`${id}-hours`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={MAX_HOURS}
                  step={1}
                  placeholder="With class time"
                  aria-describedby={`${id}-hours-hint`}
                  className="mt-1 w-full rounded border border-line bg-white px-3 py-1.5 placeholder:text-muted"
                  value={form.hours}
                  onChange={(e) => set({ hours: e.target.value })}
                />
                <span id={`${id}-hours-hint`} className="sr-only">
                  Every hour you spent on this class in a week: lectures, homework, projects and studying.
                </span>
              </div>
              <Choices
                legend="For your major?"
                name={`${id}-major`}
                options={[
                  [true, "Major"],
                  [false, "Non-major"],
                ]}
                value={form.major}
                onChange={(major) => set({ major })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Choices legend="Attendance" name={`${id}-attendance`} options={ATTENDANCE} value={form.attendance} onChange={(attendance) => set({ attendance })} />
              <Choices
                legend="Would you take it again?"
                name={`${id}-again`}
                options={[
                  [true, "Yes"],
                  [false, "No"],
                ]}
                value={form.again}
                onChange={(again) => set({ again })}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Choices
                legend={<>Overall quality{form.quality ? `: ${QUALITY[form.quality - 1]}` : " (1 poor, 5 excellent)"}</>}
                name={`${id}-quality`}
                options={QUALITY.map((label, i) => [i + 1, String(i + 1), `${i + 1}, ${label.toLowerCase()}`])}
                value={form.quality}
                onChange={(quality) => set({ quality })}
              />
              <Choices
                legend={<>Difficulty{form.difficulty ? `: ${DIFFICULTY[form.difficulty - 1]}` : " (1 very easy, 5 very hard)"}</>}
                name={`${id}-difficulty`}
                options={DIFFICULTY.map((label, i) => [i + 1, String(i + 1), `${i + 1}, ${label.toLowerCase()}`])}
                value={form.difficulty}
                onChange={(difficulty) => set({ difficulty })}
              />
            </div>
          </Step>

          <Step n={3} title="How the course is run" done={step3} open={runOpen} onToggle={() => setRunOpen((o) => !o)}>
            <Choices
              legend={
                <>
                  The final <span className="font-normal text-muted">(optional)</span>
                </>
              }
              name={`${id}-final`}
              options={FINAL_FORMATS.map(([v, label]) => [v, label] as const)}
              value={form.finalFormat}
              onChange={(finalFormat) => set({ finalFormat })}
              onClear={() => set({ finalFormat: null })}
            >
              {form.finalFormat === "other" && (
                <input
                  type="text"
                  maxLength={MAX_FINAL_TEXT}
                  aria-label="The final, as you'd describe it"
                  placeholder="What was it?"
                  className="min-h-9 w-44 rounded border border-line bg-white px-2 placeholder:text-muted"
                  value={form.finalOther}
                  onChange={(e) => set({ finalOther: e.target.value })}
                />
              )}
            </Choices>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              <Choices
                legend={
                  <>
                    Midterms <span className="font-normal text-muted">(optional)</span>
                  </>
                }
                name={`${id}-midterms`}
                options={MIDTERM_COUNTS}
                value={form.midterms}
                onChange={(midterms) => set({ midterms, midtermWhere: midterms ? form.midtermWhere : null })}
                onClear={() => set({ midterms: null, midtermWhere: null })}
              />
              {Boolean(form.midterms) && (
                <Choices
                  legend="Where they were"
                  name={`${id}-midterm-where`}
                  options={MIDTERM_WHERE.map(([v, label]) => [v, label] as const)}
                  value={form.midtermWhere}
                  onChange={(midtermWhere) => set({ midtermWhere })}
                  onClear={() => set({ midtermWhere: null })}
                />
              )}
            </div>
            <fieldset>
              <legend className="text-sm font-semibold">
                Assignment platform <span className="font-normal text-muted">(up to {MAX_PLATFORMS}, optional)</span>
              </legend>
              <div className="mt-1 flex flex-wrap items-center gap-1.5" data-testid="platform-options">
                {PLATFORMS.map((p) => (
                  <label key={p} className={`${choice} has-[:disabled]:cursor-default has-[:disabled]:opacity-40`}>
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={form.platforms.includes(p)}
                      disabled={!form.platforms.includes(p) && platformsPicked >= MAX_PLATFORMS}
                      onChange={() => togglePlatform(p)}
                    />
                    {p}
                  </label>
                ))}
                <label className={`${choice} has-[:disabled]:cursor-default has-[:disabled]:opacity-40`}>
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={form.other}
                    disabled={!form.other && platformsPicked >= MAX_PLATFORMS}
                    onChange={() => set({ other: !form.other })}
                    aria-controls={`${id}-other`}
                  />
                  Other platform
                </label>
                {form.other && (
                  <input
                    id={`${id}-other`}
                    type="text"
                    maxLength={MAX_PLATFORM_TEXT}
                    aria-label="The platform's name"
                    placeholder="Type its name"
                    className="min-h-9 w-40 rounded border border-line bg-white px-2 placeholder:text-muted"
                    value={form.otherText}
                    onChange={(e) => set({ otherText: e.target.value })}
                  />
                )}
              </div>
            </fieldset>
            <Choices
              legend={
                <>
                  The textbook <span className="font-normal text-muted">(optional)</span>
                </>
              }
              name={`${id}-textbook`}
              options={TEXTBOOKS.map(([v, label]) => [v, label] as const)}
              value={form.textbook}
              onChange={(textbook) => set({ textbook })}
              onClear={() => set({ textbook: null })}
            />
          </Step>
          <Step n={4} title="From the syllabus" done={stepSyllabus} open={syllabusOpen} onToggle={() => setSyllabusOpen((o) => !o)}>
            <SyllabusStep value={form.syllabus} onChange={(syllabus) => set({ syllabus })} />
          </Step>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <Step n={5} title="Tags and your words" done={form.courseTags.length > 0 || form.tags.length > 0 || form.comment.trim() !== ""}>
            <fieldset>
              <legend className="text-sm font-semibold">
                The course <span className="font-normal text-muted">(up to {MAX_TAGS}, optional)</span>
              </legend>
              <div className="mt-1 flex flex-wrap gap-1" data-testid="course-tag-options">
                {[...COURSE_TAGS.good, ...COURSE_TAGS.bad]
                  .filter((t) => !form.courseTags.includes(t))
                  .map((t) => (
                    <button key={t} type="button" className={`${tagClass(t)} disabled:opacity-40`} disabled={form.courseTags.length >= MAX_TAGS} onClick={() => toggleCourseTag(t)} aria-label={`Add ${t}`}>
                      <Icon name="plus" />
                      {t}
                    </button>
                  ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="text-sm font-semibold">
                The professor <span className="font-normal text-muted">(up to {MAX_TAGS}, optional)</span>
              </legend>
              <div className="mt-1 flex flex-wrap gap-1" data-testid="tag-options">
                {[...unpicked(TAGS.good), ...unpicked(TAGS.bad)].map((t) => (
                  <button key={t} type="button" className={`${tagClass(t)} disabled:opacity-40`} disabled={form.tags.length >= MAX_TAGS} onClick={() => toggleTag(t)} aria-label={`Add ${t}`}>
                    <Icon name="plus" />
                    {t}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-1 flex-col">
              <label htmlFor={`${id}-comment`} className="block text-sm font-semibold">
                Your review <span className="font-normal text-muted">(optional)</span>
              </label>
              <div className="mt-1 flex flex-col rounded border border-line bg-white focus-within:border-action">
                {form.courseTags.length + form.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 border-b border-line p-2" data-testid="picked-tags">
                    {sortCourseTags(form.courseTags).map((t) => (
                      <button key={t} type="button" className={tagClass(t)} onClick={() => toggleCourseTag(t)} aria-label={`Remove ${t}`}>
                        {t}
                        <Icon name="x" />
                      </button>
                    ))}
                    {sortTags(form.tags).map((t) => (
                      <button key={t} type="button" className={tagClass(t)} onClick={() => toggleTag(t)} aria-label={`Remove ${t}`}>
                        {t}
                        <Icon name="x" />
                      </button>
                    ))}
                  </div>
                )}
                <textarea
                  id={`${id}-comment`}
                  rows={3}
                  maxLength={MAX_COMMENT}
                  className="min-h-20 w-full resize-y rounded bg-white px-3 py-2 placeholder:text-muted focus:outline-none"
                  placeholder="What helped, what you wish you'd known. About the course and the teaching, nothing personal."
                  value={form.comment}
                  onChange={(e) => set({ comment: e.target.value })}
                  aria-describedby={`${id}-count`}
                />
              </div>
              <p id={`${id}-count`} className="flex justify-between gap-3 text-sm text-muted">
                <span data-testid="starred-note" aria-live="polite">
                  {starred > 0 && <>Curse words and slurs will show starred out, like &ldquo;sh*t&rdquo;.</>}
                </span>
                <span>
                  {form.comment.length} / {MAX_COMMENT}
                </span>
              </p>
            </div>
          </Step>

          <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
            <button
              type="submit"
              disabled={posting !== null}
              className="inline-flex min-h-10 items-center gap-1.5 rounded bg-action px-4 font-semibold text-white hover:bg-action-dark disabled:opacity-60"
            >
              <Icon name="check" />
              {posting ? "Posting..." : "Post review"}
            </button>
            <p className="min-w-0 flex-1 text-sm text-muted">
              {/*
                Posted reviews can't be edited (#426, DECISIONS D134.5, LIMITATIONS.md). If you add a way to edit a posted
                review, remove this note, and update D134.5, LIMITATIONS.md ("Reviews prove a student, not the class") and
                the terms page's "No edits" rule to match.
              */}
              <span className="font-semibold text-ink" data-testid="no-edit-note">
                You can&apos;t change a review once it&apos;s posted. To fix one, delete it on{" "}
                <Link className="text-action underline hover:text-action-dark" href="/your-data/">
                  Your data
                </Link>{" "}
                and post it again.
              </span>{" "}
              {todo.length > 0 && <span data-testid="review-todo">Still to do: {todo.join(", ")}. </span>}
              {signInOn === false ? "Posting opens once sign-in is set up." : "Sign in with your Illinois account. No name is shown."}{" "}
              <Link className="text-action underline hover:text-action-dark" href="/terms/#reviews">
                Rules for reviews
              </Link>
            </p>
          </div>
          {msg && (
            <p className="text-sm" role="alert">
              {msg}
            </p>
          )}
          {saved && (
            <p className="text-sm" role="status">
              {saved}
            </p>
          )}
        </div>
      </form>
      )}
      {mine && msg && !editing && (
        <p className="text-sm" role="alert">
          {msg}
        </p>
      )}
      {mine && saved && !editing && (
        <p className="text-sm" role="status">
          {saved}
        </p>
      )}

      <section aria-labelledby={`${id}-drafts`} data-testid="review-drafts">
        <h2 id={`${id}-drafts`} className={mine ? "sr-only" : "font-display text-xl font-bold text-heading"}>
          Your reviews
        </h2>
        {!drafts.length ? (
          <p className="mt-2 text-muted">
            None yet. A review you post shows here, in this browser only.
            {mine && (
              <>
                {" "}
                <Link href="/reviews/?write=1" className="font-semibold text-action underline">
                  Write a review
                </Link>
              </>
            )}
          </p>
        ) : (
          <ul className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
            {drafts.map((d) => (
              <DraftCard
                key={draftKey(d)}
                d={d}
                onEdit={() => edit(d)}
                onDelete={() => (d.posted ? void removePosted(d, drafts) : setDrafts(deleteDraft(drafts, draftKey(d))))}
                onPost={() => {
                  // saved before quality was asked (#426), or with no professor (D134.7): the form asks first
                  if (d.quality === null || (d.prof === null && !d.ta)) {
                    edit(d);
                    return setMsg(d.quality === null ? "Add how good the class was (1 to 5), then post it." : "Pick the professor you had, then post it.");
                  }
                  void send(d, drafts);
                }}
                posting={posting === draftKey(d)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
