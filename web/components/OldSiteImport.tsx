"use client";
import { useEffect, useState } from "react";
import { bringOver, OLD_SITE_HASH, readOldSite, whatMoves } from "@/lib/oldsite";
import Icon from "./ui/Icon";

const BTN_MAIN = "rounded bg-action px-3 py-1.5 font-semibold text-white hover:bg-action-dark";
const BTN_SECOND = "rounded border border-action bg-white px-3 py-1.5 font-semibold text-action hover:bg-action-tint";

/**
 * A link to the old address arrives with what the student saved there in the fragment (#334, lib/oldsite.ts). This
 * puts the link's own fragment back at once, then asks, once, at the top of whichever page the link opened.
 */
export default function OldSiteImport() {
  const [saved, setSaved] = useState<Record<string, string> | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!window.location.hash.startsWith(OLD_SITE_HASH)) return;
    const old = readOldSite(window.location.hash);
    const { pathname, search } = window.location;
    window.history.replaceState(window.history.state, "", pathname + search + (old?.hash ?? ""));
    if (old?.hash) window.dispatchEvent(new HashChangeEvent("hashchange"));
    if (!old) return;
    const move = whatMoves(old.saved, (key) => window.localStorage.getItem(key));
    if (move.keys.length || move.plans.length) setSaved(old.saved);
  }, []);

  if (done)
    return (
      <p className="mb-6 flex items-start gap-2 rounded bg-panel p-3" role="status" data-testid="old-site-done">
        <Icon name="check" className="mt-1 text-heading" />
        Done: what you saved on the old address is here too.
      </p>
    );
  if (!saved) return null;
  return (
    <div className="mb-6 rounded bg-panel p-3" role="status" data-testid="old-site">
      <p className="font-semibold">Bring over what you saved on the old address?</p>
      <p className="mt-1">
        Your schedule, plans, My courses and settings from kamransingri.github.io, where the site used to be. Nothing you saved here is replaced.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className={BTN_MAIN}
          onClick={() => {
            bringOver(saved);
            setSaved(null);
            setDone(true);
          }}
        >
          Bring it over
        </button>
        <button type="button" className={BTN_SECOND} onClick={() => setSaved(null)}>
          No thanks
        </button>
      </div>
    </div>
  );
}
