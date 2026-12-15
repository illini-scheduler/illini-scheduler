import type { Metadata } from "next";
import Link from "next/link";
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
        The reviews you wrote in this browser. Edit or post one you haven&apos;t posted yet. Deleting a posted review deletes it from the
        site too (you sign in first). A posted review can&apos;t be changed: delete it and write it again. Every review you posted, from any
        browser, is on{" "}
        <Link href="/your-data/" className="font-semibold text-action underline">
          Your data
        </Link>
        .
      </p>
      <ReviewForm currentTerm={meta.current_term} mine />
    </div>
  );
}
