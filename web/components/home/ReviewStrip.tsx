"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { courseHref } from "@/lib/format";
import { loadCourse, loadStripReviews, pickStripReviews, TA_LABEL, type StripReview } from "@/lib/reviews";
import Icon from "../ui/Icon";
import ReviewCard from "../ReviewCard";
import { useDragScroll } from "../useDragScroll";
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
  const dragStrip = useDragScroll<HTMLDivElement>();
  const scroller = useRef<HTMLDivElement | null>(null);
  const stripRef = useCallback(
    (el: HTMLDivElement | null) => {
      scroller.current = el;
      dragStrip(el);
    },
    [dragStrip],
  );
  const count = cards?.length ?? 0;
  const moving = !paused && count > 2;
  const running = moving && !hover && !focused;
  // enough sets of the cards to fill the widest page (under 4 cards) while one set scrolls past
  const sets = count > 2 ? 1 + Math.ceil(4 / count) : 1;
  // The strip moves by scrolling, so a pause holds it where it is, mid-card too, and it carries on from wherever it's
  // dragged to (#564). It wraps by one set, which looks the same.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !running) return;
    let at = el.scrollLeft; // kept here: scrollLeft rounds off the fraction a frame moves
    let last: number | null = null;
    const step = (now: number) => {
      const set = el.scrollWidth / sets;
      if (el.dataset.dragging) at = el.scrollLeft;
      else if (last !== null) {
        at -= ((now - last) / 1000) * (set / count / SECONDS_PER_CARD);
        at = ((at % set) + set) % set;
        el.scrollLeft = at;
      }
      last = now;
      frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [running, sets, count]);
  if (!cards?.length) return null;
  // the same card as the course and Reviews pages (#544); the moving copy is hidden from screen readers, and stays clickable because the loop shows either copy
  const card = (r: Card, copy: number) => (
    <li key={`${r.id}-${copy}`} className="flex w-80 shrink-0 pr-3" data-testid={copy ? undefined : "strip-review"}>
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
        ref={stripRef}
        className={`mt-2 ${running ? "overflow-hidden" : "overflow-x-auto"} [scrollbar-width:none] data-[dragging]:select-none [&::-webkit-scrollbar]:hidden`}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        data-testid="strip-scroll"
      >
        <ul className="flex w-max">
          {cards.map((r) => card(r, 0))}
          {sets > 1 && (
            <li className="contents" aria-hidden="true">
              <ul className="contents">{Array.from({ length: sets - 1 }, (_, i) => cards.map((r) => card(r, i + 1)))}</ul>
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}
