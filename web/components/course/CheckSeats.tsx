"use client";
import { useEffect, useState } from "react";
import { loadSeats, SEAT_CACHE_MS, type SeatAnswer } from "@/lib/seats";

export type Checked = { at: number; seats: Map<string, string> };

/**
 * "Check seats now" (#410, D115): one read of this course's Course Explorer page, through the API, only when the
 * student presses it. The answer stays on the page (never saved); the button rests for SEAT_CACHE_MS after a check,
 * because the API answers the same course from its cache for that long anyway.
 */
export default function CheckSeats({
  term,
  subject,
  number,
  checked,
  onChecked,
  load = loadSeats,
}: {
  term: string;
  subject: string;
  number: string;
  checked: Checked | null;
  onChecked: (c: Checked) => void;
  load?: typeof loadSeats;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resting, setResting] = useState(false);
  useEffect(() => {
    if (!checked) return;
    setResting(true);
    // from the press, not from read_at: the browser's clock needn't match the server's
    const t = setTimeout(() => setResting(false), SEAT_CACHE_MS);
    return () => clearTimeout(t);
  }, [checked]);
  const check = async () => {
    setBusy(true);
    setError("");
    try {
      const a: SeatAnswer = await load(term, subject, number);
      const at = Date.parse(a.read_at);
      onChecked({ at: Number.isNaN(at) ? Date.now() : at, seats: new Map(a.sections.map((s) => [s.crn, s.availability])) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // campus time, like every time on the site
  const when = checked ? new Date(checked.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" }) : "";
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <button
        type="button"
        className="rounded border border-action bg-white px-3 py-1 font-semibold text-action hover:bg-action-tint disabled:cursor-not-allowed disabled:opacity-60"
        onClick={check}
        disabled={busy || resting}
        data-testid="check-seats"
      >
        {busy ? "Checking…" : checked ? "Check again" : "Check seats now"}
      </button>
      <span role="status" className="text-sm" data-testid="check-seats-status">
        {error ? (
          <span className="text-heading">{error}</span>
        ) : when ? (
          `Checked in Course Explorer at ${when}`
        ) : (
          ""
        )}
      </span>
    </span>
  );
}
