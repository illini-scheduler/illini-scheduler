import type { Metadata } from "next";
import Link from "next/link";
import MyPostedReviews from "@/components/MyPostedReviews";
import ReviewForm from "@/components/ReviewForm";
import Icon from "@/components/ui/Icon";
import { getMeta } from "@/lib/data";

export const metadata: Metadata = { title: "My reviews" };

/** The student's own reviews, saved in this browser, linked from the account menu: edit or post a draft, remove any. */
export default function MyReviewsPage() {
  const meta = getMeta();
  if (!meta) return <p>No data has been built yet.</p>;
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="font-display text-2xl font-bold text-heading">My reviews</h1>
        <Link
          href="/reviews/?write=1"
          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded bg-action px-4 font-semibold text-white no-underline hover:bg-action-dark"
          data-testid="my-reviews-write"
        >
          <Icon name="plus" />
          Write a review
        </Link>
      </div>
      <p className="mt-1 mb-3 max-w-prose">
        Your posted reviews, read from the review database, and the drafts you saved in this browser. A posted review can&apos;t be
        changed: delete it and write it again. What the database holds about you is on{" "}
        <Link href="/your-data/" className="font-semibold text-action underline">
          Your data
        </Link>
        .
      </p>
      <MyPostedReviews>
        <ReviewForm currentTerm={meta.current_term} mine />
      </MyPostedReviews>
    </div>
  );
}
