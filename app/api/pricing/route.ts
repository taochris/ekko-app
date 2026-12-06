import { NextResponse } from "next/server";
import { getPublicPricingSnapshot } from "../../lib/pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  // Consultation publique pure : lit les tarifs et calcule les promotions actives à la seconde près
  // sans déclencher la réconciliation complète, Google Merchant ni Stripe.
  const snapshot = await getPublicPricingSnapshot();
  return NextResponse.json(snapshot, {
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
