import { NextResponse } from "next/server";
import { computeStats, getApprovedReviews } from "../../../lib/reviews";

export const runtime = "nodejs";

export async function GET() {
  const reviews = await getApprovedReviews(50);
  return NextResponse.json(
    { stats: computeStats(reviews), reviews: reviews.slice(0, 12) },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } }
  );
}
