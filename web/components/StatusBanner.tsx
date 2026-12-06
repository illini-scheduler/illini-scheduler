"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { bannerFor, type Level, type Status } from "@/lib/status";
import { useLiveStatus } from "./useLiveStatus";

const STYLE: Record<Level, string> = {
  info: "bg-action-tint text-heading",
  operational: "bg-up text-white",
  maintenance: "bg-action-tint text-heading",
  warning: "bg-restricted-bg text-restricted",
  outage: "bg-down text-white",
};

const PREFIX: Record<Level, string> = { info: "", operational: "Fixed: ", maintenance: "Maintenance: ", warning: "", outage: "Outage: " };

/** Where the banners a student hid are kept (lib/privacy.ts lists it on Your data). */
export const HIDDEN_KEY = "illini-scheduler:banner-hidden:v1";
const KEEP = 20;

function readHidden(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

/**
 * The notice at the top of every page (D124.1): a banner someone set, maintenance under way, the worst open incident,
 * the build's own warning that its data came from the backup copy (D124.2), or a green "Fixed" for a day after an
 * incident ends. Green when something's fixed, yellow when part of the site is partly working, red when it's down
 * (D129). Hide keeps that message hidden in this browser for good, through reloads and new updates; another incident
 * shows a banner again.
 */
export default function StatusBanner({ initial, notice }: { initial: Status | null; notice: string | null }) {
  const { status, live } = useLiveStatus(initial);
  const [hidden, setHidden] = useState<string[] | null>(null);
  useEffect(() => setHidden(readHidden()), []);
  const b = live ? bannerFor(status, notice) : null;
  if (!b || !hidden || hidden.includes(b.key)) return null;
  const hide = () => {
    const next = [b.key, ...hidden.filter((k) => k !== b.key)].slice(0, KEEP);
    setHidden(next);
    try {
      localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    } catch {
      /* storage blocked: hidden until the page reloads */
    }
  };
  return (
    <div role="status" data-testid="status-banner" data-level={b.level} className={STYLE[b.level]}>
      <div className="mx-auto flex max-w-6xl items-start gap-3 px-4 py-2 text-sm">
        <p className="min-w-0 flex-1">
          <strong>{PREFIX[b.level]}</strong>
          {b.text}{" "}
          <Link href="/status/" className="font-semibold whitespace-nowrap underline">
            Status page
          </Link>
        </p>
        <button type="button" onClick={hide} className="shrink-0 rounded px-2 font-semibold underline-offset-2 hover:underline">
          Hide
        </button>
      </div>
    </div>
  );
}
