"use client";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { loadIndex } from "./SearchBox";
import Icon from "./ui/Icon";
import Info from "./ui/Info";
import { filterComment } from "@/lib/wordfilter";
import { courseHref, fmtDate, termLabel } from "@/lib/format";
import {
  ATTENDANCE,
  contactProblem,
  courseOptions,
  courseProfs,
  deleteDraft,
  draftKey,
  isGoodTag,
  loadCourse,
  MAX_COMMENT,
  MAX_HOURS,
  MAX_TAGS,
  missing,
  backUrl,
  beginSignIn,
  googleSignInOn,
  parseCode,
  postReview,
  takeSignIn,
  readDrafts,
  recentTerms,
  saveDraft,
  sortTags,
  TAGS,
  type Attendance,
  type ReviewDraft,
} from "@/lib/reviews";
import { clearSession, readSession, saveSession } from "@/lib/session";
import type { Course, SearchCourse, SearchIndex } from "@/lib/types";

const DIFFICULTY = ["Very easy", "Easy", "Average", "Hard", "Very hard"];

type Form = {
  code: string;
  term: string;
  prof: string;
  hours: string;
  major: boolean | null;
  attendance: Attendance | null;
  difficulty: number | null;
  again: boolean | null;
  tags: string[];
  comment: string;
};
const EMPTY: Form = { code: "", term: "", prof: "", hours: "", major: null, attendance: null, difficulty: null, again: null, tags: [], comment: "" };

const good = "border-up/40 bg-up/10 text-up hover:border-up";
const bad = "border-down/40 bg-down/10 text-down hover:border-down";
const tagClass = (t: string) => `inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-sm font-semibold ${isGoodTag(t) ? good : bad}`;
const choice =
  "inline-flex min-h-9 cursor-pointer items-center justify-center rounded border border-line bg-white px-3 text-sm font-semibold text-action has-[:checked]:border-action has-[:checked]:bg-action-tint has-[:checked]:text-heading has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-action";

/** A few one-tap answers (radio buttons styled as buttons), in one row. */
function Choices<T>({ legend, name, options, value, onChange, className = "" }: { legend: React.ReactNode; name: string; options: [T, string, string?][]; value: T | null; onChange: (v: T) => void; className?: string }) {
  return (
    <fieldset className={className}>
      <legend className="text-sm font-semibold">{legend}</legend>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {options.map(([v, label, aria]) => (
          <label key={label} className={choice}>
            <input type="radio" name={name} className="sr-only" checked={value === v} onChange={() => onChange(v)} aria-label={aria} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The course box: type a subject ("CS") for all its courses, a code ("CS 124") or words from a title, then pick one. */
export function CoursePicker({ id, index, value, onChange, label = "Course" }: { id: string; index: SearchIndex | null; value: string; onChange: (code: string) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const options = useMemo(() => (index ? courseOptions(index, value) : []), [index, value]);
  const code = parseCode(value);
  const exact = code && index ? index.courses.find((c) => c.s === code[0] && c.n === code[1]) : null;
  // the list closes once the box holds exactly the one course it offers
  const shown = open && options.length > 0 && !(exact && options.length === 1);
  const pick = (c: SearchCourse) => {
    onChange(`${c.s} ${c.n}`);
    setOpen(false);
  };
  useEffect(() => {
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <div className="relative">
      <label htmlFor={`${id}-code`} className="block text-sm font-semibold">
        {label}
      </label>
      <input
        id={`${id}-code`}
        type="text"
        role="combobox"
        aria-expanded={shown}
        aria-controls={`${id}-courses`}
        aria-autocomplete="list"
        aria-activedescendant={shown ? `${id}-opt-${active}` : undefined}
        aria-describedby={`${id}-course`}
        autoComplete="off"
        spellCheck={false}
        className="mt-1 w-full rounded border border-line bg-white px-3 py-1.5 placeholder:text-muted focus:border-action focus:outline-none"
        placeholder="Type a subject or code: CS, CS 124"
        value={value}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          onChange(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (e.key === "ArrowDown" ? Math.min(a + 1, options.length - 1) : Math.max(a - 1, 0)));
          } else if (e.key === "Enter" && shown && options[active]) {
            e.preventDefault();
            pick(options[active]);
          } else if (e.key === "Escape" && shown) {
            e.preventDefault();
            setOpen(false);
          }
        }}
      />
      {shown && (
        <ul
          ref={list}
          id={`${id}-courses`}
          role="listbox"
          aria-label="Courses"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto overscroll-contain rounded border border-line bg-white py-1 shadow-lg"
          data-testid="course-options"
        >
          {options.map((c, i) => (
            <li
              key={`${c.s}${c.n}`}
              id={`${id}-opt-${i}`}
              data-i={i}
              role="option"
              aria-selected={i === active}
              className={`cursor-pointer px-3 py-1 ${i === active ? "bg-action-tint" : "hover:bg-panel"}`}
              onMouseDown={(e) => e.preventDefault()} // keep focus in the box
              onMouseMove={() => setActive(i)}
              onClick={() => pick(c)}
            >
              <span className="font-semibold">
                {c.s} {c.n}
              </span>{" "}
              {c.t}
            </li>
          ))}
        </ul>
      )}
      <p id={`${id}-course`} className="mt-0.5 min-h-5 truncate text-sm text-muted" data-testid="review-course">
        {exact ? (
          <>
            <Link href={courseHref(exact.s, exact.n)} className="font-semibold text-action underline">
              {exact.s} {exact.n}
            </Link>{" "}
            {exact.t}
          </>
        ) : code && index && !options.length ? (
          "Not in the course data this site has."
        ) : null}
      </p>
    </div>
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
  return (
    <li className="rounded border border-line bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <span className="font-semibold">
          {d.s} {d.n}, {termLabel(d.term)}
          {d.profName && <span className="block font-normal">{d.profName}</span>}
        </span>
        <span className="flex shrink-0 gap-1">
          {onEdit && !d.posted && (
            <button type="button" className="rounded px-2 text-sm font-semibold text-action hover:underline" onClick={onEdit}>
              Edit
            </button>
          )}
          <button
            type="button"
            className="inline-flex size-8 items-center justify-center rounded text-muted hover:text-action"
            aria-label={d.posted ? `Remove your review of ${d.s} ${d.n}, ${termLabel(d.term)}, from this browser` : `Delete the draft for ${d.s} ${d.n}, ${termLabel(d.term)}`}
            title={d.posted ? "Removes it from this browser only. The posted review stays." : undefined}
            onClick={onDelete}
          >
            <Icon name="x" />
          </button>
        </span>
      </div>
      {d.tags.length > 0 && (
        <ul className="mt-1 flex flex-wrap gap-1" aria-label="The professor" data-testid="draft-tags">
          {d.tags.map((t) => (
            <li key={t} className={`rounded-full border px-2 text-sm font-semibold ${isGoodTag(t) ? "border-up/40 bg-up/10 text-up" : "border-down/40 bg-down/10 text-down"}`}>
              {t}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-sm">
        {d.hours} hours a week, difficulty {d.difficulty} of 5, {d.again ? "would take it again" : "wouldn't take it again"}. {d.major ? "For their major" : "Not for their major"}, attendance{" "}
        {d.attendance === "required" ? "required" : "not required"}.
      </p>
      {d.comment && <p className="mt-1 text-sm whitespace-pre-line">{d.comment}</p>}
      {d.posted ? (
        <p className="mt-1 text-sm text-muted" data-testid="review-status">
          Posted {fmtDate(d.posted)}.
        </p>
      ) : (
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted" data-testid="review-status">
          Saved {fmtDate(d.saved)}, not posted.
          {onPost && (
            <button type="button" className="font-semibold text-action underline disabled:opacity-60" onClick={onPost} disabled={posting}>
              {posting ? "Posting..." : "Post it"}
            </button>
          )}
        </p>
      )}
    </li>
  );
}

/**
 * The Reviews page (#128): a course, the term it was taken, a few one-tap questions, tags for the professor's teaching
 * and a comment, laid out to fit one screen at 1280px. "Post review" keeps it in this browser, sends the student to sign
 * in with their Illinois account, and posts it when they come back (#132, D100). Each sign-in posts one review.
 */
export default function ReviewForm({ currentTerm, initialCode = "", initialProf = "" }: { currentTerm: string; initialCode?: string; initialProf?: string }) {
  const id = useId();
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [form, setForm] = useState<Form>({ ...EMPTY, code: initialCode, prof: initialProf });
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const course = useCourse(form.code);
  const profs = useMemo(() => (course ? courseProfs(course, currentTerm, form.prof) : []), [course, currentTerm, form.prof]);

  const set = (p: Partial<Form>) => {
    setForm((f) => ({ ...f, ...p }));
    setSaved(null);
  };
  const toggleTag = (t: string) => set({ tags: form.tags.includes(t) ? form.tags.filter((x) => x !== t) : form.tags.length < MAX_TAGS ? [...form.tags, t] : form.tags });

  /**
   * Posts a complete review and keeps it here, marked posted, or unposted with why. It uses the sign-in this tab already
   * has (#379); without one it's saved and the student goes to sign in, coming back to post it.
   */
  const send = async (d: ReviewDraft, list: ReviewDraft[], given?: string) => {
    const token = given ?? readSession()?.token;
    const what = `${d.s} ${d.n}, ${termLabel(d.term)}`;
    setMsg(null);
    setSaved(null);
    const contact = contactProblem(d.comment);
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
    if (r.ok) {
      setDrafts(saveDraft(list, { ...d, posted: new Date().toISOString().slice(0, 10) }));
      setSaved(r.duplicate ? `You already posted a review of ${what}, so this one wasn't added.` : `Posted your review of ${what}. It shows on the course page and here.`);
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
    const prof = profs.find((p) => p.key === form.prof) ?? null;
    const d: ReviewDraft = {
      s: code[0],
      n: code[1],
      term: form.term,
      prof: prof?.key ?? null,
      profName: prof?.name ?? null,
      hours: form.hours.trim() === "" ? null : Number(form.hours),
      major: form.major,
      attendance: form.attendance,
      difficulty: form.difficulty,
      again: form.again,
      tags: sortTags(form.tags),
      // curse words and slurs are starred out here and again by the API (#376), so the draft matches what's posted
      comment: filterComment(form.comment.trim()).text,
      saved: new Date().toISOString().slice(0, 10),
    };
    const gaps = missing(d);
    if (gaps.length) return setMsg(`Add ${gaps.join(", ")}.`);
    const contact = contactProblem(d.comment);
    if (contact) return setMsg(contact);
    if (drafts.some((x) => x.posted && draftKey(x) === draftKey(d))) return setMsg(`You already posted a review of ${d.s} ${d.n} for ${termLabel(d.term)}. Pick another term.`);
    await send(d, drafts);
    setForm(EMPTY);
  };

  const edit = (d: ReviewDraft) => {
    setForm({ code: `${d.s} ${d.n}`, term: d.term, prof: d.prof ?? "", hours: d.hours === null ? "" : String(d.hours), major: d.major, attendance: d.attendance, difficulty: d.difficulty, again: d.again, tags: d.tags, comment: d.comment });
    setMsg(null);
    setSaved(null);
    window.scrollTo({ top: 0 });
  };

  const unpicked = (list: readonly string[]) => list.filter((t) => !form.tags.includes(t));

  return (
    <div className="space-y-6">
      <form
        className="grid grid-cols-1 gap-x-8 gap-y-3 rounded bg-panel p-4 lg:grid-cols-2"
        aria-labelledby={`${id}-h`}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2 id={`${id}-h`} className="inline-flex items-center font-display text-xl font-bold text-heading lg:col-span-2">
          Write a review
          <Info label="About reviews">
            Posting asks you to sign in with your Illinois account, to show you&apos;re a student. Reviews show no name: the server checks your
            address ends in @illinois.edu, keeps only a keyed hash of it so you post one review per course and term, and deletes the sign-in. Your
            review shows at once, with its term and professor, on the course page and here.
          </Info>
        </h2>

        <div className="space-y-3">
          <CoursePicker id={id} index={index} value={form.code} onChange={(code) => set({ code, prof: code === form.code ? form.prof : "" })} />
          <div className="grid grid-cols-2 gap-3">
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
                Professor <span className="font-normal text-muted">(optional)</span>
              </label>
              <select
                id={`${id}-prof`}
                className="mt-1 w-full rounded border border-line bg-white px-2 py-1.5 disabled:text-muted"
                value={form.prof}
                disabled={!profs.length}
                onChange={(e) => set({ prof: e.target.value })}
              >
                <option value="">{course ? "Not saying" : "Pick a course first"}</option>
                {profs.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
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
          <Choices
            legend={<>Difficulty{form.difficulty ? `: ${DIFFICULTY[form.difficulty - 1]}` : " (1 very easy, 5 very hard)"}</>}
            name={`${id}-difficulty`}
            options={DIFFICULTY.map((label, i) => [i + 1, String(i + 1), `${i + 1}, ${label.toLowerCase()}`])}
            value={form.difficulty}
            onChange={(difficulty) => set({ difficulty })}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <fieldset>
            <legend className="text-sm font-semibold">
              The professor <span className="font-normal text-muted">(up to {MAX_TAGS}, optional)</span>
            </legend>
            <div className="mt-1 flex flex-wrap gap-1.5" data-testid="tag-options">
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
            <div className="mt-1 flex flex-1 flex-col rounded border border-line bg-white focus-within:border-action">
              {form.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 border-b border-line p-2" data-testid="picked-tags">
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
                rows={4}
                maxLength={MAX_COMMENT}
                className="min-h-24 w-full flex-1 resize-y rounded bg-white px-3 py-2 placeholder:text-muted focus:outline-none"
                placeholder="How the course is run, the exams, what you wish you'd known. About the course and the teaching, nothing personal."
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
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="submit"
              disabled={posting !== null}
              className="inline-flex min-h-10 items-center gap-1.5 rounded bg-action px-4 font-semibold text-white hover:bg-action-dark disabled:opacity-60"
            >
              <Icon name="check" />
              {posting ? "Posting..." : "Post review"}
            </button>
            <p className="text-sm text-muted">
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

      <section aria-labelledby={`${id}-drafts`} data-testid="review-drafts">
        <h2 id={`${id}-drafts`} className="font-display text-xl font-bold text-heading">
          Your reviews
        </h2>
        {!drafts.length ? (
          <p className="mt-2 text-muted">None yet. A review you post shows here, in this browser only.</p>
        ) : (
          <ul className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
            {drafts.map((d) => (
              <DraftCard
                key={draftKey(d)}
                d={d}
                onEdit={() => edit(d)}
                onDelete={() => setDrafts(deleteDraft(drafts, draftKey(d)))}
                onPost={() => void send(d, drafts)}
                posting={posting === draftKey(d)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
