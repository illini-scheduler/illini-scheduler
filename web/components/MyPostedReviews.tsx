"use client";
import { useEffect, useId, useState } from "react";
import { courseHref } from "@/lib/format";
import { beginSignIn, forgetPublicReviews, gradeLabel, loadCourse, REVIEWS_CHANGED, TA_LABEL, takeSignIn, type Grade } from "@/lib/reviews";
import { deleteMyReview, loadMyData, saveSession, type Row } from "@/lib/session";
import type { DetailsReview } from "./ReviewDetails";
import ReviewCard from "./ReviewCard";
import useSession from "./useSession";

type Posted = { row: Row; prof: string | null };

/**
 * My reviews (D169): signed in only. The posted reviews are the database's rows for this student (GET /v1/me), drawn
 * with the same card as everyone's, and deleting one deletes the row (DELETE /v1/me/reviews/{id}). `children`, the
 * drafts not yet posted, show only once signed in too.
 */
export default function MyPostedReviews({ children }: { children: React.ReactNode }) {
  const id = useId();
  const session = useSession();
  const [ready, setReady] = useState(false);
  const [posted, setPosted] = useState<Posted[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    // back from signing in: keep it for this tab
    const back = takeSignIn(window.location, window.history);
    if (back && "token" in back) saveSession(back.token);
    if (back && "error" in back) setMsg(`Signing in didn't work: ${back.error}.`);
    setReady(true);
  }, []);

  const token = session?.token;
  const load = async (t: string) => {
    const r = await loadMyData(t);
    if (!r.ok) {
      setPosted(null);
      return setMsg(r.signIn ? "Your sign-in ended. Sign in again to see your reviews." : `Couldn't read your reviews from the database: ${r.message}`);
    }
    const codes = [...new Set(r.value.reviews.map((x) => `${String(x.subject)} ${String(x.number)}`))];
    const courses = new Map(await Promise.all(codes.map(async (c) => [c, await loadCourse(...(c.split(" ") as [string, string]))] as const)));
    setPosted(
      r.value.reviews.map((row) => {
        const c = courses.get(`${String(row.subject)} ${String(row.number)}`);
        const key = row.professor ? String(row.professor) : null;
        return { row, prof: row.ta ? TA_LABEL : key ? (c?.instructors[key]?.name ?? "A former professor") : null };
      }),
    );
  };
  useEffect(() => {
    if (!token) return setPosted(null);
    void load(token);
    // a review posted from the form below is in the database now: read the list again
    const again = () => void load(token);
    window.addEventListener(REVIEWS_CHANGED, again);
    return () => window.removeEventListener(REVIEWS_CHANGED, again);
  }, [token]);

  const remove = async (row: Row) => {
    if (!token) return;
    const what = `${String(row.subject)} ${String(row.number)}`;
    setBusy(String(row.public_id));
    setMsg(null);
    setSaid(null);
    const r = await deleteMyReview(token, String(row.public_id));
    setBusy(null);
    if (!r.ok) return setMsg(`Couldn't delete your review of ${what}, so it is still on the site: ${r.message}`);
    forgetPublicReviews(); // the next page reads the reviews again, without this one
    setSaid(`Deleted your review of ${what} from the site.`);
    await load(token);
  };

  if (!ready) return <div className="min-h-40" aria-busy="true" />;
  if (!token)
    return (
      <div className="rounded border border-line p-4" data-testid="my-reviews-signin">
        <p>Sign in with your Illinois account to see your reviews. They are read from the review database, so they are the same in every browser.</p>
        {msg && (
          <p className="mt-2 text-sm" role="alert">
            {msg}
          </p>
        )}
        <button
          type="button"
          className="mt-3 inline-flex min-h-10 items-center rounded bg-action px-4 font-semibold text-white hover:bg-action-dark"
          onClick={async () => {
            const r = await beginSignIn(window.location.href);
            if (r === "off") setMsg("Sign-in isn't set up yet.");
            if (r === "failed") setMsg("The sign-in server couldn't be reached. Try again later.");
          }}
        >
          Sign in
        </button>
      </div>
    );
  return (
    <div className="space-y-6">
      <section aria-labelledby={`${id}-posted`} data-testid="my-posted-reviews">
        <h2 id={`${id}-posted`} className="font-display text-xl font-bold text-heading">
          Posted
        </h2>
        {msg && (
          <p className="mt-2 text-sm" role="alert">
            {msg}
          </p>
        )}
        {said && (
          <p className="mt-2 text-sm" role="status">
            {said}
          </p>
        )}
        {posted === null ? (
          !msg && <p className="mt-2 text-muted">Reading your reviews from the database…</p>
        ) : !posted.length ? (
          <p className="mt-2 text-muted">You have no posted reviews.</p>
        ) : (
          <ul className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
            {posted.map(({ row, prof }) => (
              <li key={String(row.public_id)} className="flex">
                <ReviewCard
                  className="w-full"
                  testId="my-posted-review"
                  r={row as unknown as DetailsReview}
                  profName={prof}
                  grade={row.grade ? gradeLabel(row.grade as Grade) : null}
                  href={courseHref(String(row.subject), String(row.number))}
                  footer={
                    <button
                      type="button"
                      className="font-semibold text-action underline disabled:opacity-60"
                      disabled={busy === String(row.public_id)}
                      onClick={() => void remove(row)}
                    >
                      {busy === String(row.public_id) ? "Deleting..." : "Delete from the site"}
                    </button>
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      {children}
    </div>
  );
}
