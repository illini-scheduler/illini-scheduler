// A page's own state in its link (#475, D151.1). The degree checklist and the schedule builder keep what a student
// entered (taken courses, AP, IB and test scores, CRNs, rules) after `#`, which browsers never send to a server and
// never put in a Referer header. Links from before keep it after `?`: those are read once and moved behind `#`.
import { OLD_SITE_HASH } from "./oldsite";

/** The `key=value` pairs after `#`, or null when the fragment is empty, an anchor (`#sections`) or the old-site handover. */
export function hashParams(hash: string): URLSearchParams | null {
  const h = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!h.includes("=") || `#${h}`.startsWith(OLD_SITE_HASH)) return null;
  return new URLSearchParams(h);
}

/** The state a link carries: after `#`, or after `?` in a link from before #475. */
export function readLinkState(loc: { search: string; hash: string }): URLSearchParams {
  return hashParams(loc.hash) ?? new URLSearchParams(loc.search);
}

/** The address with this state after `#` and no query: `/degree/` alone when the state is empty. */
export function linkWithState(pathname: string, params: URLSearchParams): string {
  const qs = params.toString();
  return `${pathname}${qs ? `#${qs}` : ""}`;
}

/**
 * Write the state into the address bar without a request, a new history entry or a `hashchange` event. Skipped while
 * the old-site handover is still in the fragment (OldSiteImport reads it first). Returns what was written.
 */
export function writeLinkState(params: URLSearchParams): string | null {
  const { pathname, hash } = window.location;
  if (hash.startsWith(OLD_SITE_HASH)) return null;
  const to = linkWithState(pathname, params);
  if (to !== pathname + window.location.search + hash) window.history.replaceState(null, "", to);
  return to;
}

/**
 * Opening another share link in the same tab only changes the fragment, and the browser doesn't load the page again.
 * This reloads it when the fragment holds state the page didn't write itself.
 */
export function onLinkStateChange(written: () => string | null): () => void {
  const fn = () => {
    const { pathname, hash } = window.location;
    if (hashParams(hash) && pathname + hash !== written()) window.location.reload();
  };
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
}
