import type { Metadata } from "next";
import Link from "next/link";
import ReviewForm from "@/components/ReviewForm";
import { getMeta } from "@/lib/data";

export const metadata: Metadata = { title: "My reviews" };

/** The student's own reviews, saved in this browser, linked from the account menu: edit, post or delete each one. */
export default function MyReviewsPage() {
  const meta = getMeta();
  if (!meta) return <p>No data has been built yet.</p>;
  return (
    <div>
      <h1 className="font-display text-2xl font-bold text-heading">My reviews</h1>
      <p className="mt-1 mb-3 max-w-prose">
        The reviews you wrote in this browser: edit, post or delete them here. What the database holds under your reviewer ID is on{" "}
        <Link href="/your-data/" className="font-semibold text-action underline">
          Your data
        </Link>
        .
      </p>
      <ReviewForm currentTerm={meta.current_term} mine />
    </div>
  );
}
