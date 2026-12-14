"use client";
import { writeMine } from "@/lib/mycourses";
import type { Check } from "./useChecklist";

/** A shared link's banner, on the degree checklist and the plan page: keep it, or go back to your own list. */
export function SharedBanner({ c }: { c: Check }) {
  const { st, setSt, shared, setShared } = c;
  if (!shared) return null;
  return (
    <div className="rounded bg-panel p-4" role="status">
      You opened a shared checklist. Your own list ({shared.courses.length} course{shared.courses.length === 1 ? "" : "s"}
      {shared.ap.length ? `, ${shared.ap.length} AP exam${shared.ap.length === 1 ? "" : "s"}` : ""}
      {shared.ib.length ? `, ${shared.ib.length} IB exam${shared.ib.length === 1 ? "" : "s"}` : ""}) is untouched.
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded bg-action px-3 py-1.5 font-semibold text-white hover:bg-action-dark"
          onClick={() => {
            writeMine(st);
            setShared(null);
          }}
        >
          Use this list
        </button>
        <button
          type="button"
          className="rounded border border-action bg-white px-3 py-1.5 font-semibold text-action hover:bg-action-tint"
          onClick={() => {
            setSt(shared);
            setShared(null);
          }}
        >
          Back to my list
        </button>
      </div>
    </div>
  );
}
