"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { courseHref, fmtGpa } from "@/lib/format";
import type { TopGenedPick } from "@/lib/geneds";
import Icon from "../ui/Icon";

/** How long each page of picks shows before the next (D123). @public: D123.1 names it. */
export const ROTATE_MS = 5000;

/**
 * The Top gen-eds list (D123, D125): 4 courses a page, moving to the next page every ROTATE_MS, page 1 to 4 and round
 * again. It stops while the pointer or keyboard focus is in the box, after the pause icon, and from the start when the
 * system asks for reduced motion. Each row is the course alone, without its category or rank.
 */
export default function TopGenedsRotator({ pages }: { pages: TopGenedPick[][] }) {
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false); // pointer over the box, or focus inside it
  const [mounted, setMounted] = useState(false); // the static page doesn't move until it's running in the browser
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPaused(true);
    setMounted(true);
  }, []);
  const moving = mounted && !paused && !held && pages.length > 1;
  useEffect(() => {
    if (!moving) return;
    const t = setInterval(() => setAt((i) => (i + 1) % pages.length), ROTATE_MS);
    return () => clearInterval(t);
  }, [moving, pages.length]);
  const page = pages[at % pages.length] ?? [];
  return (
    <div
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setHeld(false)}
    >
      {pages.length > 1 && (
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? "Play" : "Pause"}
          title={paused ? "Play" : "Pause"}
          className="absolute top-3 right-3 grid size-8 place-items-center rounded text-action hover:bg-action-tint"
        >
          <Icon name={paused ? "play" : "pause"} />
        </button>
      )}
      <ul className="mt-2" aria-live={moving ? "off" : "polite"} data-testid="top-geneds-list" data-page={at + 1} data-moving={moving}>
        {page.map((r) => (
          <li key={`${r.s}${r.n}`} className="border-t border-line py-2 first:border-t-0">
            <Link href={courseHref(r.s, r.n)} className="group flex items-baseline justify-between gap-3 motion-safe:animate-[fade-in_300ms_ease-out]">
              <span className="min-w-0 truncate">
                <span className="font-semibold text-action group-hover:underline">
                  {r.s} {r.n}
                </span>{" "}
                <span className="text-sm">{r.t}</span>
              </span>
              <span className="shrink-0 text-sm tabular-nums" title="Average GPA">
                {fmtGpa(r.gpa)} GPA
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
