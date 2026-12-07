// The project's one contact address (#394, #283): every page that shows an address uses this, so they all agree.
// Read by the maintainers (docs/BACKEND.md, Moderating reviews); never a maintainer's personal address.
export const CONTACT_EMAIL = "illinischeduler@gmail.com";

/** A mailto: link asking for a review to come down, with the review's id in the subject so a maintainer can find it. */
export function removalMailto(reviewId: string): string {
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Removal request: review ${reviewId}`)}`;
}

/** A mailto: link asking for every review and report under one reviewer ID to be deleted (Your data, #380). The ID is in the subject, so a maintainer can run the SQL in docs/BACKEND.md, Deleting for a student. */
export function deletionMailto(reviewerId: string): string {
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Deletion request: reviewer ${reviewerId}`)}`;
}
