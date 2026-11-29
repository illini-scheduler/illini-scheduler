import type { Metadata } from "next";
import ReviewForm from "@/components/ReviewForm";
import { getMeta } from "@/lib/data";

export const metadata: Metadata = { title: "Reviews" };

export default function ReviewsPage() {
  const meta = getMeta();
  if (!meta) return <p>No data has been built yet.</p>;
  return (
    <div>
      <h1 className="font-display text-2xl font-bold text-heading">Reviews</h1>
      <p className="mt-2 mb-4 max-w-prose">Review a course you took: how much work it was, how hard, and whether you&apos;d take it again.</p>
      <ReviewForm currentTerm={meta.current_term} />
    </div>
  );
}
