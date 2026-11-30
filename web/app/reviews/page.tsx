import type { Metadata } from "next";
import ReviewsHome from "@/components/ReviewsHome";
import { getMeta } from "@/lib/data";

export const metadata: Metadata = { title: "Reviews" };

export default function ReviewsPage() {
  const meta = getMeta();
  if (!meta) return <p>No data has been built yet.</p>;
  return (
    <div>
      <h1 className="font-display text-2xl font-bold text-heading">Reviews</h1>
      <p className="mt-1 mb-3 max-w-prose">What students say about a class and its professors, and your own review of a class you took.</p>
      <ReviewsHome currentTerm={meta.current_term} />
    </div>
  );
}
