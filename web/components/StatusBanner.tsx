"use client";
import Link from "next/link";
import { useState } from "react";
import { bannerFor, type Level, type Status } from "@/lib/status";
import { useLiveStatus } from "./useLiveStatus";

const STYLE: Record<Level, string> = {
  info: "bg-action-tint text-heading",
  maintenance: "bg-action-tint text-heading",
  warning: "bg-restricted-bg text-restricted",
  outage: "bg-down text-white",
};

/**
 * The notice at the top of every page (D124.1): a banner someone set, maintenance under way, the worst open incident,
 * or the build's own warning that its data came from the backup copy (D124.2). Hide closes it while the student moves
 * around the site (the layout stays mounted; nothing is stored) and the next message shows again.
 */
export default function StatusBanner({ initial, notice }: { initial: Status | null; notice: string | null }) {
  const { status, live } = useLiveStatus(initial);
  const [closed, setClosed] = useState<string | null>(null);
  const b = live ? bannerFor(status, notice) : null;
  if (!b || closed === b.key) return null;
  return (
    <div role="status" data-testid="status-banner" data-level={b.level} className={STYLE[b.level]}>
      <div className="mx-auto flex max-w-6xl items-start gap-3 px-4 py-2 text-sm">
        <p className="min-w-0 flex-1">
          <strong>{b.level === "maintenance" ? "Maintenance: " : b.level === "outage" ? "Outage: " : ""}</strong>
          {b.text}{" "}
          <Link href="/status/" className="font-semibold whitespace-nowrap underline">
            Status page
          </Link>
        </p>
        <button type="button" onClick={() => setClosed(b.key)} className="shrink-0 rounded px-2 font-semibold underline-offset-2 hover:underline">
          Hide
        </button>
      </div>
    </div>
  );
}
