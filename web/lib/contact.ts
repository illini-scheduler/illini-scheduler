// The project's one contact address (#394, #283): every page that shows an address uses this, so they all agree.
// Read by the maintainers (docs/BACKEND.md, Moderating reviews); never a maintainer's personal address.
export const CONTACT_EMAIL = "illinischeduler@gmail.com";

/** A mailto: link asking for a review to come down, with the review's id in the subject so a maintainer can find it. */
export function removalMailto(reviewId: string): string {
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Removal request: review ${reviewId}`)}`;
}

/**
 * A mailto: link asking for reviews to be deleted (Your data, #380): their public ids in the subject, so a maintainer
 * can delete each as in docs/BACKEND.md, Deleting for a student. Reviews have no shared reviewer ID since #531.
 */
export function deletionMailto(reviewIds: string[]): string {
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(reviewIds.length ? `Deletion request: reviews ${reviewIds.join(" ")}` : "Deletion request")}`;
}
