"use client";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { loadIndex } from "./SearchBox";
import Icon from "./ui/Icon";
import Info from "./ui/Info";
import { courseHref, fmtDate, termLabel } from "@/lib/format";
import { deleteDraft, draftKey, MAX_COMMENT, MAX_HOURS, missing, parseCode, readDrafts, recentTerms, saveDraft, type ReviewDraft } from "@/lib/reviews";
import type { SearchIndex } from "@/lib/types";

const DIFFICULTY = ["Very easy", "Easy", "Average", "Hard", "Very hard"];

type Form = { code: string; term: string; hours: string; difficulty: number | null; again: boolean | null; comment: string };
const EMPTY: Form = { code: "", term: "", hours: "", difficulty: null, again: null, comment: "" };

/**
 * The Reviews page's form (#128): a course code, the term it was taken, a few questions and a comment. Posting needs the
 * review backend (#89, #132), so for now a review is saved as a draft in this browser and nothing is sent anywhere.
 */
export default function ReviewForm({ currentTerm }: { currentTerm: string }) {
  const id = useId();
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [drafts, setDrafts] = useState<ReviewDraft[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const terms = recentTerms(currentTerm, 9);

  useEffect(() => {
    loadIndex().then(setIndex).catch(() => setIndex(null));
    setDrafts(readDrafts());
    // a link like /reviews/?course=CS124 starts the form on that course
    const c = parseCode(new URLSearchParams(window.location.search).get("course") ?? "");
    if (c) setForm((f) => ({ ...f, code: `${c[0]} ${c[1]}` }));
  }, []);

  const code = parseCode(form.code);
  const course = code && index ? index.courses.find((c) => c.s === code[0] && c.n === code[1]) : null;
  const set = (p: Partial<Form>) => {
    setForm((f) => ({ ...f, ...p }));
    setSaved(null);
  };

  const submit = () => {
    if (!code) return setMsg("Type a course code like CS 124.");
    if (index && !course) return setMsg(`${code[0]} ${code[1]} isn't in the course data this site has. Check the code.`);
    const hours = form.hours.trim() === "" ? null : Number(form.hours);
    const d: ReviewDraft = {
      s: code[0],
      n: code[1],
      term: form.term,
      hours,
      difficulty: form.difficulty,
      again: form.again,
      comment: form.comment.trim(),
      saved: new Date().toISOString().slice(0, 10),
    };
    const gaps = missing(d);
    if (gaps.length) return setMsg(`Add ${gaps.join(", ")}.`);
    setDrafts(saveDraft(drafts, d));
    setMsg(null);
    setSaved(`${d.s} ${d.n}, ${termLabel(d.term)}`);
    setForm(EMPTY);
  };

  const edit = (d: ReviewDraft) => {
    setForm({ code: `${d.s} ${d.n}`, term: d.term, hours: d.hours === null ? "" : String(d.hours), difficulty: d.difficulty, again: d.again, comment: d.comment });
    setMsg(null);
    setSaved(null);
    document.getElementById(`${id}-code`)?.focus();
  };

  const radio = "inline-flex min-h-10 cursor-pointer items-center rounded border px-3 text-sm font-semibold has-[:checked]:border-action has-[:checked]:bg-action-tint has-[:checked]:text-heading has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-action";

  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,36rem)_minmax(0,1fr)]">
      <form
        className="space-y-4 rounded bg-panel p-4 sm:p-5"
        aria-labelledby={`${id}-h`}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <h2 id={`${id}-h`} className="inline-flex items-center font-display text-xl font-bold text-heading">
          Write a review
          <Info label="About reviews">
            Reviews can&apos;t be posted yet: posting needs the review server, which isn&apos;t built. Until then, what you write is saved as a draft in
            this browser only. Nothing is sent anywhere. The questions may change before posting opens.
          </Info>
        </h2>

        <div>
          <label htmlFor={`${id}-code`} className="block text-sm font-semibold">
            Course
          </label>
          <input
            id={`${id}-code`}
            className="mt-1 w-full rounded border border-line bg-white px-3 py-2 placeholder:text-muted"
            placeholder="Course code, e.g. CS 124"
            value={form.code}
            onChange={(e) => set({ code: e.target.value })}
            autoComplete="off"
            aria-describedby={`${id}-course`}
          />
          <p id={`${id}-course`} className="mt-1 min-h-5 text-sm text-muted" data-testid="review-course">
            {course ? (
              <>
                <Link href={courseHref(course.s, course.n)} className="font-semibold text-action underline">
                  {course.s} {course.n}
                </Link>{" "}
                {course.t}
              </>
            ) : code && index ? (
              "Not in the course data this site has."
            ) : null}
          </p>
        </div>

        <div>
          <label htmlFor={`${id}-term`} className="block text-sm font-semibold">
            When you took it
          </label>
          <select id={`${id}-term`} className="mt-1 w-full rounded border border-line bg-white px-2 py-2" value={form.term} onChange={(e) => set({ term: e.target.value })}>
            <option value="">Choose a term</option>
            {terms.map((t) => (
              <option key={t} value={t}>
                {termLabel(t)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={`${id}-hours`} className="block text-sm font-semibold">
            Hours a week outside class
          </label>
          <input
            id={`${id}-hours`}
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_HOURS}
            step={1}
            className="mt-1 w-28 rounded border border-line bg-white px-3 py-2"
            value={form.hours}
            onChange={(e) => set({ hours: e.target.value })}
          />
        </div>

        <fieldset>
          <legend className="text-sm font-semibold">Difficulty</legend>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {DIFFICULTY.map((label, i) => (
              <label key={label} className={`${radio} border-line bg-white text-action`}>
                <input type="radio" name={`${id}-difficulty`} className="sr-only" checked={form.difficulty === i + 1} onChange={() => set({ difficulty: i + 1 })} />
                {i + 1} {label}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold">Would you take it again?</legend>
          <div className="mt-1 flex gap-1.5">
            {([true, false] as const).map((v) => (
              <label key={String(v)} className={`${radio} border-line bg-white text-action`}>
                <input type="radio" name={`${id}-again`} className="sr-only" checked={form.again === v} onChange={() => set({ again: v })} />
                {v ? "Yes" : "No"}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor={`${id}-comment`} className="block text-sm font-semibold">
            Your review <span className="font-normal text-muted">(optional)</span>
          </label>
          <textarea
            id={`${id}-comment`}
            rows={6}
            maxLength={MAX_COMMENT}
            className="mt-1 w-full rounded border border-line bg-white px-3 py-2 placeholder:text-muted"
            placeholder="How the course is run, the workload, the exams, what you wish you'd known. About the course and the teaching, nothing personal."
            value={form.comment}
            onChange={(e) => set({ comment: e.target.value })}
            aria-describedby={`${id}-count`}
          />
          <p id={`${id}-count`} className="text-right text-sm text-muted">
            {form.comment.length} / {MAX_COMMENT}
          </p>
        </div>

        <button type="submit" className="inline-flex min-h-10 items-center gap-1.5 rounded bg-action px-4 font-semibold text-white hover:bg-action-dark">
          <Icon name="check" />
          Save draft
        </button>
        <p className="text-sm text-muted">Posting opens once the review server is ready. Drafts stay in this browser only.</p>
        {msg && (
          <p className="text-sm" role="alert">
            {msg}
          </p>
        )}
        {saved && (
          <p className="text-sm" role="status">
            Saved your draft for {saved}.
          </p>
        )}
      </form>

      <section aria-labelledby={`${id}-drafts`} data-testid="review-drafts">
        <h2 id={`${id}-drafts`} className="font-display text-xl font-bold text-heading">
          Your drafts
        </h2>
        {!drafts.length ? (
          <p className="mt-2 text-muted">None yet. A review you save shows here.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {drafts.map((d) => (
              <li key={draftKey(d)} className="rounded border border-line bg-white p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold">
                    {d.s} {d.n}, {termLabel(d.term)}
                  </span>
                  <span className="flex shrink-0 gap-1">
                    <button type="button" className="rounded px-2 text-sm font-semibold text-action hover:underline" onClick={() => edit(d)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="inline-flex size-8 items-center justify-center rounded text-muted hover:text-action"
                      aria-label={`Delete the draft for ${d.s} ${d.n}, ${termLabel(d.term)}`}
                      onClick={() => setDrafts(deleteDraft(drafts, draftKey(d)))}
                    >
                      <Icon name="x" />
                    </button>
                  </span>
                </div>
                <p className="text-sm">
                  {d.hours} hours a week, difficulty {d.difficulty} of 5, {d.again ? "would take it again" : "wouldn't take it again"}
                </p>
                {d.comment && <p className="mt-1 text-sm whitespace-pre-line">{d.comment}</p>}
                <p className="mt-1 text-sm text-muted">Saved {fmtDate(d.saved)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
