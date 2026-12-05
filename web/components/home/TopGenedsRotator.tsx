"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { courseHref, fmtGpa } from "@/lib/format";

export type TopPick = { s: string; n: string; t: string; gpa: number | null };
export type TopCategory = { cat: string; label: string; picks: TopPick[] };

/** How long each set of picks shows before the next (D123). */
export const ROTATE_MS = 5000;

/**
 * The Top gen-eds list (D123): each category shows one of its top picks at a time, and every ROTATE_MS all of them move
 * to the next, #1 to #4 and round again. It stops while the pointer or keyboard focus is in the box, when Pause is
 * pressed, or from the start when the system asks for reduced motion; the numbered buttons jump to a rank.
 */
export default function TopGenedsRotator({ cats }: { cats: TopCategory[] }) {
  const ranks = Math.max(...cats.map((c) => c.picks.length));
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false); // pointer over the box, or focus inside it
  const [mounted, setMounted] = useState(false); // the static page doesn't move until it's running in the browser
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPaused(true);
    setMounted(true);
  }, []);
  const moving = mounted && !paused && !held && ranks > 1;
  useEffect(() => {
    if (!moving) return;
    const t = setInterval(() => setAt((i) => (i + 1) % ranks), ROTATE_MS);
    return () => clearInterval(t);
  }, [moving, ranks]);
  return (
    <div
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setHeld(false)}
    >
      {ranks > 1 && (
        <div className="mt-2 flex flex-wrap items-center gap-2" data-testid="top-geneds-controls">
          <span className="text-sm text-muted">Showing</span>
          {Array.from({ length: ranks }, (_, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={at === i}
              aria-label={`Show each category's number ${i + 1} pick`}
              onClick={() => setAt(i)}
              className={`size-7 rounded text-sm font-semibold tabular-nums ${at === i ? "bg-navy text-white" : "text-action hover:bg-action-tint"}`}
            >
              {i + 1}
            </button>
          ))}
          <button type="button" onClick={() => setPaused((p) => !p)} className="ml-auto rounded border border-line px-2 text-sm font-semibold leading-7 text-action hover:bg-action-tint">
            {paused ? "Play" : "Pause"}
          </button>
        </div>
      )}
      <ul className="mt-2" aria-live={moving ? "off" : "polite"} data-testid="top-geneds-list" data-rank={at + 1} data-moving={moving}>
        {cats.map(({ cat, label, picks }) => {
          const r = picks[at % picks.length];
          return (
            <li key={cat} className="border-t border-line py-2">
              <span className="block text-sm text-muted">
                {label}
                {picks.length > 1 && <span className="tabular-nums">, #{(at % picks.length) + 1}</span>}
              </span>
              <Link key={`${r.s}${r.n}`} href={courseHref(r.s, r.n)} className="group flex items-baseline justify-between gap-3 motion-safe:animate-[fade-in_300ms_ease-out]">
                <span className="min-w-0">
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
          );
        })}
      </ul>
    </div>
  );
}
