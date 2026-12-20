"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { courseHref } from "@/lib/format";
import { loadCourse, loadStripReviews, pickStripReviews, TA_LABEL, type StripReview } from "@/lib/reviews";
import Icon from "../ui/Icon";
import ReviewCard from "../ReviewCard";
import { removalMailto } from "@/lib/contact";

/** Seconds each card takes to pass, so the strip moves at the same speed however many cards it has. */
const SECONDS_PER_CARD = 6;

type Card = StripReview & { prof: string | null };

/**
 * The home page's student reviews (D161): approved reviews from the Reviews page, each with its class and the professor
 * who taught it, sliding from left to right in a loop. It stops while the pointer is on it; keyboard focus and Details pause it while they last; the pause
 * button and a system asking for reduced motion stop it for good and turn it into a row that scrolls by hand. Nothing
 * shows until the reviews are read, and nothing at all when none can be. The Reviews page shows it too, below Find reviews
 * and Write a review (#562), without the All reviews link to itself.
 */
export default function ReviewStrip({ allLink = true }: { allLink?: boolean }) {
  const [cards, setCards] = useState<Card[] | null>(null);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPaused(true);
    let live = true;
    void loadStripReviews().then(async (rows) => {
      const picks = pickStripReviews(rows ?? []);
      const courses = new Map(
        await Promise.all(
          [...new Set(picks.map((r) => `${r.subject} ${r.number}`))].map(
            async (code) => [code, await loadCourse(...(code.split(" ") as [string, string]))] as const,
          ),
        ),
      );
      const out = picks.map((r) => {
        const c = courses.get(`${r.subject} ${r.number}`);
        const prof = r.ta ? TA_LABEL : r.professor ? (c?.instructors[r.professor]?.name ?? "A former professor") : null;
        return { ...r, prof };
      });
      if (live) setCards(out);
    });
    return () => {
      live = false;
    };
  }, []);
  if (!cards?.length) return null;
  const moving = !paused && cards.length > 2;
  // the same card as the course and Reviews pages (#544); the moving copy is hidden from screen readers, and stays clickable because the loop shows either copy
  const card = (r: Card, copy: boolean) => (
    <li key={copy ? `${r.id}-copy` : r.id} className="flex w-80 shrink-0 pr-3" data-testid={copy ? undefined : "strip-review"}>
      <ReviewCard
        r={r}
        profName={r.prof}
        href={courseHref(r.subject, r.number)}
        clamp
        className="w-full"
        footer={
          <a className="text-muted underline hover:text-action" href={removalMailto(r.id)}>
            Ask for removal
          </a>
        }
      />
    </li>
  );
  return (
    <section aria-labelledby="strip-h" className="relative mt-10" data-testid="home-reviews" data-moving={moving}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="strip-h" className="text-lg font-semibold text-heading">
          What students say
        </h2>
        <span className="flex items-center gap-3">
          {allLink && (
            <Link href="/reviews/" className="font-semibold text-action hover:underline">
              All reviews
            </Link>
          )}
          {cards.length > 2 && (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? "Play" : "Pause"}
              title={paused ? "Play" : "Pause"}
              className="grid size-8 place-items-center rounded text-action hover:bg-action-tint"
            >
              <Icon name={paused ? "play" : "pause"} />
            </button>
          )}
        </span>
      </div>
      <div
        className={`mt-2 ${moving ? "overflow-hidden" : "overflow-x-auto pb-2"}`}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        <ul
          className={`flex w-max ${moving ? "animate-[strip-right_linear_infinite]" : ""}`}
          style={moving ? { animationDuration: `${cards.length * SECONDS_PER_CARD}s`, animationPlayState: hover || focused ? "paused" : "running" } : undefined}
        >
          {cards.map((r) => card(r, false))}
          {moving && (
            <li className="contents" aria-hidden="true">
              <ul className="contents">{cards.map((r) => card(r, true))}</ul>
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}
