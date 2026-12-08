// Who may open the contributors' page (D127, D149.2). The list is a function secret, never in the repository or the
// site's code: CONTRIBUTORS is JSON, one entry per contributor with the HMAC-SHA256 of their lower-case address keyed
// with CONTRIBUTOR_HASH_KEY (not REVIEWER_HASH_KEY), a handle and a role. A guess of an address can't be checked
// without the key. docs/BACKEND.md (Contributors' page) says how to add one.
import { reviewerHash } from "./reviews";

export type Contributor = { hash: string; handle: string; role: string };
/** The list and its key, as the API reads them from the function secrets. */
export type Contributors = { key: string; list: readonly Contributor[] };

/** CONTRIBUTORS as a list, or null when it's missing or not the right shape (the page then answers 503). */
export function parseContributors(json: string | undefined): Contributor[] | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json) as unknown;
    if (!Array.isArray(v)) return null;
    const ok = v.every(
      (c) => c && typeof c === "object" && /^[0-9a-f]{64}$/.test((c as Contributor).hash) && typeof (c as Contributor).handle === "string" && typeof (c as Contributor).role === "string",
    );
    return ok ? (v as Contributor[]) : null;
  } catch {
    return null;
  }
}

/** The HMAC-SHA256 of an address (trimmed, lower case) with the contributors' key, in hex: what CONTRIBUTORS holds. */
export const contributorHash = (key: string, email: string) => reviewerHash(key, email);

/** The contributor this address belongs to, or null. */
export async function contributorFor(c: Contributors | undefined, email: string): Promise<Contributor | null> {
  if (!c?.key || !c.list.length) return null;
  const h = await contributorHash(c.key, email);
  return c.list.find((x) => x.hash === h) ?? null;
}
